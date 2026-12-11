const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../extension/shared/site-theme.js"), "utf8");

// 虚构 DOM 只允许自有配色元信息；读取认证主体或扫描内容会立即失败。
function setup({ href = "https://tssproxy.ucsd.edu/idp/profile/SAML2/POST/SSO", head = true, root = true } = {}) {
  const observers = [], created = [];
  const native = { name: "color-scheme", content: "light" };
  const state = { colour: "dark", mode: "global", enabled: true };
  const newRoot = () => {
    const attributes = new Map();
    return {
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
      getAttribute: name => attributes.get(name) ?? null
    };
  };
  const newHead = () => ({
    children: [native],
    prepend(node) {
      if (node.parentNode) node.remove();
      this.children.unshift(node);
      node.parentNode = this;
    }
  });
  state.root = root ? newRoot() : null;
  state.head = head ? newHead() : null;
  const media = {
    matches: true,
    addEventListener(event, callback) { assert.equal(event, "change"); this.change = callback; }
  };
  const document = {
    get documentElement() { return state.root; },
    get head() { return state.head; },
    get body() { throw Error("Must not read authentication body"); },
    querySelector() { throw Error("Must not scan page content"); },
    createElement(tag) {
      assert.equal(tag, "meta");
      const attributes = new Map();
      const node = {
        name: "", content: "", parentNode: null,
        setAttribute: (name, value) => attributes.set(name, value),
        getAttribute: name => attributes.get(name) ?? null,
        remove() {
          if (!this.parentNode) return;
          this.parentNode.children = this.parentNode.children.filter(item => item !== this);
          this.parentNode = null;
        }
      };
      created.push(node);
      return node;
    }
  };
  let themeChanged, sitesChanged;
  const context = vm.createContext({
    URL, document, location: { href },
    window: { parent: { location: { href } }, addEventListener() {} },
    matchMedia(query) { assert.equal(query, "screen and (forced-colors: none)"); return media; },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe(target, options) {
        assert.deepEqual(Object.keys(options), ["childList"]);
        assert.equal(options.childList, true);
        this.target = target;
        this.active = true;
      }
      disconnect() { this.active = false; }
    },
    TritonCalTheme: {
      resolved: () => state.colour, preference: () => state.colour, ready: Promise.resolve(),
      onChange: callback => { themeChanged = callback; }
    },
    TritonCalSitePreferences: {
      forUrl(value) {
        try {
          const origin = new URL(value).origin;
          if (["https://tssproxy.ucsd.edu", "https://a5.ucsd.edu", "https://api-ce13a1a7.duosecurity.com"].includes(origin)) return "sso";
          return origin === "https://tss.ucsd.edu" ? "tss" : null;
        } catch { return null; }
      },
      excludedRoute: () => false, enabled: () => state.enabled, ready: Promise.resolve(),
      themePreference: () => state.mode, resolvedTheme: () => state.mode === "global" ? state.colour : state.mode,
      onChange: callback => { sitesChanged = callback; }
    },
    fetch() { throw Error("Must not request anything"); }
  });
  vm.runInContext(source, context);
  return {
    state, native, created, observers, context, newRoot, newHead, document,
    notify(target) { for (const observer of [...observers]) if (observer.active && observer.target === target) observer.callback(); },
    colour(value) { state.colour = value; themeChanged(); },
    mode(value) { state.mode = value; sitesChanged(); },
    enabled(value) { state.enabled = value; sitesChanged(); },
    environment(value) { media.matches = value; media.change(); },
    hint() { return state.head?.children.find(node => node !== native); }
  };
}

test("inserts only its own hint before native metadata without touching the body", () => {
  const state = setup();
  assert.equal(state.hint().name, "color-scheme");
  assert.equal(state.hint().content, "dark");
  assert.equal(state.hint().getAttribute("data-tritoncal-proxy-canvas"), "");
  assert.equal(state.state.head.children[1], state.native);
  assert.equal(state.native.content, "light");
});

test("late head is handled by observing only direct root children", () => {
  const state = setup({ head: false });
  assert.equal(state.created.length, 0);
  state.state.head = state.newHead();
  state.notify(state.state.root);
  assert.equal(state.hint().content, "dark");
  assert.ok(state.observers.every(observer => observer.target === state.document || observer.target === state.state.root));
});

test("manual Light, site-off and print/forced-colour mode remove only the owned hint", () => {
  const state = setup();
  for (const disable of [() => state.colour("light"), () => state.enabled(false), () => state.environment(false)]) {
    state.colour("dark");
    state.enabled(true);
    state.environment(true);
    assert.ok(state.hint());
    disable();
    assert.deepEqual(state.state.head.children, [state.native]);
    assert.equal(state.native.content, "light");
  }
});

test("only the exact Proxy origin receives the hint", () => {
  for (const href of [
    "https://a5.ucsd.edu/login", "https://api-ce13a1a7.duosecurity.com/prompt/SYNTHETIC",
    "https://tss.ucsd.edu/fiori", "https://tssproxy.ucsd.edu:444/",
    "https://tssproxy.ucsd.edu.evil.test/", "https://sub.tssproxy.ucsd.edu/"
  ]) assert.equal(setup({ href }).created.length, 0, href);
});

test("new roots and replacement heads get one hint and preserve native metadata", () => {
  const state = setup(), oldHead = state.state.head;
  state.state.head = state.newHead();
  state.state.root = state.newRoot();
  state.notify(state.document);
  assert.equal(state.hint().content, "dark");
  assert.deepEqual(oldHead.children, [state.native]);
  assert.equal(state.state.head.children.length, 2);
});

test("repeated installation and application do not duplicate the hint", () => {
  const state = setup(), first = state.hint(), count = state.observers.length;
  vm.runInContext(source, state.context);
  state.colour("dark");
  state.notify(state.state.root);
  assert.equal(state.hint(), first);
  assert.equal(state.state.head.children.length, 2);
  assert.equal(state.observers.length, count);
});

test("early Proxy canvas follows the site override independently of global theme",()=>{
 const state=setup();state.mode('light');assert.equal(state.hint(),undefined);
 state.colour('light');state.mode('dark');assert.equal(state.hint().content,'dark');
 state.colour('dark');state.mode('light');assert.equal(state.hint(),undefined);
 state.colour('light');state.mode('global');assert.equal(state.hint(),undefined);
 assert.equal(state.state.head.children[0],state.native);
});
