const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromeFor } = require("./helpers/i18n.cjs");
const source = fs.readFileSync(path.join(__dirname, "../extension/shared/theme.js"), "utf8");
const key = "tritoncal:theme";

function mediaFor(dark = false) {
  const listeners = new Set();
  return {
    matches: dark,
    addEventListener(type, listener) { if (type === "change") listeners.add(listener); },
    change(value) { this.matches = value; listeners.forEach(listener => listener({ matches: value })); }
  };
}
function createTheme(chrome = chromeFor(), media = mediaFor(), globals = {}) {
  const context = vm.createContext({ chrome, matchMedia: () => media, ...globals });
  vm.runInContext(source, context);
  return context.TritonCalTheme;
}

test("toolbar icons follow system scheme independently of manual interface theme", async () => {
  const chrome = chromeFor();
  const media = mediaFor(true), calls = [];
  chrome.runtime = { getURL: file => `chrome-extension://test/${file}` };
  chrome.action = { setIcon: async details => calls.push(JSON.parse(JSON.stringify(details.path))) };
  const theme = createTheme(chrome, media);
  await theme.ready;
  assert.deepEqual(calls.at(-1), { 16: "chrome-extension://test/icons/icon-dark-16.png", 32: "chrome-extension://test/icons/icon-dark-32.png" });
  await theme.setPreference("light");
  assert.equal(calls.length, 1, "manual UI appearance cannot overwrite the system toolbar scheme");
  media.change(false);
  assert.deepEqual(calls.at(-1), { 16: "chrome-extension://test/icons/icon-16.png", 32: "chrome-extension://test/icons/icon-32.png" });
  media.change(true);
  assert.equal(theme.resolved(), "light");
  assert.equal(calls.at(-1)[16], "chrome-extension://test/icons/icon-dark-16.png");
});

test("unavailable or rejected toolbar icon updates do not break theme initialization or changes", async () => {
  for (const setIcon of [() => { throw Error("unavailable"); }, async () => { throw Error("rejected"); }]) {
    const chrome = chromeFor(), media = mediaFor();
    chrome.runtime = { getURL: file => `chrome-extension://test/${file}` };
    chrome.action = { setIcon };
    const theme = createTheme(chrome, media);
    await theme.ready;
    media.change(true);
    assert.equal(theme.resolved(), "dark");
    await theme.setPreference("light");
    assert.equal(theme.resolved(), "light");
  }
});

test("theme follows system light and dark by default without saving an inferred choice", async () => {
  for (const dark of [false, true]) {
    const chrome = chromeFor();
    const theme = createTheme(chrome, mediaFor(dark));
    await theme.ready;
    assert.equal(theme.preference(), "auto");
    assert.equal(theme.resolved(), dark ? "dark" : "light");
    assert.deepEqual(await chrome.storage.local.get(), {});
  }
});

test("automatic mode reacts live to system changes", async () => {
  const media = mediaFor();
  const theme = createTheme(chromeFor(), media);
  await theme.ready;
  let changes = 0;
  const stop = theme.onChange(() => changes++);
  media.change(true);
  assert.equal(theme.resolved(), "dark");
  media.change(false);
  assert.equal(theme.resolved(), "light");
  assert.equal(changes, 2);
  stop();
  media.change(true);
  assert.equal(changes, 2);
});

test("manual choices synchronize across views, survive reopening and preserve language", async () => {
  const chrome = chromeFor("zh-CN", "zh_CN");
  const first = createTheme(chrome), second = createTheme(chrome);
  await Promise.all([first.ready, second.ready]);
  await first.setPreference("dark");
  assert.equal(second.preference(), "dark");
  assert.equal(second.resolved(), "dark");
  const reopened = createTheme(chrome);
  await reopened.ready;
  assert.equal(reopened.preference(), "dark");
  assert.equal(reopened.resolved(), "dark");
  assert.deepEqual(await chrome.storage.local.get(), { "tritoncal:language": "zh_CN", [key]: "dark" });
});

test("manual mode ignores system changes until the user restores automatic mode", async () => {
  const media = mediaFor(true);
  const theme = createTheme(chromeFor(), media);
  await theme.ready;
  await theme.setPreference("light");
  media.change(false);
  media.change(true);
  assert.equal(theme.resolved(), "light");
  await theme.setPreference("auto");
  assert.equal(theme.resolved(), "dark");
  assert.equal(theme.preference(), "auto");
});

test("automatic and explicit light synchronize even when their resolved colours match", async () => {
  const chrome = chromeFor();
  const first = createTheme(chrome), second = createTheme(chrome);
  await Promise.all([first.ready, second.ready]);
  let changes = 0;
  second.onChange(() => changes++);
  await first.setPreference("light");
  assert.equal(second.resolved(), "light");
  assert.equal(second.preference(), "light");
  await first.setPreference("auto");
  assert.equal(second.preference(), "auto");
  assert.equal(changes, 2);
  await first.setPreference("invalid");
  assert.equal(second.preference(), "auto");
  assert.equal(changes, 2);
});

test("invalid or removed saved choices restore the system preference", async () => {
  const chrome = chromeFor();
  await chrome.storage.local.set({ [key]: "invalid" });
  const theme = createTheme(chrome, mediaFor(true));
  await theme.ready;
  assert.equal(theme.preference(), "auto");
  assert.equal(theme.resolved(), "dark");
  await theme.setPreference("light");
  await chrome.storage.local.set({ [key]: undefined });
  assert.equal(theme.preference(), "auto");
  assert.equal(theme.resolved(), "dark");
});

test("a slow initial read cannot overwrite a newer local choice", async () => {
  const chrome = chromeFor();
  let finish;
  chrome.storage.local.get = () => new Promise(resolve => { finish = resolve; });
  const theme = createTheme(chrome);
  await theme.setPreference("dark");
  finish({ [key]: "light" });
  await theme.ready;
  assert.equal(theme.resolved(), "dark");
  assert.equal(theme.preference(), "dark");
});

test("storage notifications win over an older pending initial read", async () => {
  const chrome = chromeFor();
  let finish;
  chrome.storage.local.get = () => new Promise(resolve => { finish = resolve; });
  const theme = createTheme(chrome, mediaFor(true));
  await chrome.storage.local.set({ [key]: "light" });
  finish({ [key]: "dark" });
  await theme.ready;
  assert.equal(theme.resolved(), "light");
  assert.equal(theme.preference(), "light");
});

test("storage failure retains system defaults and working session overrides", async () => {
  const chrome = chromeFor();
  chrome.storage.local.get = async () => { throw Error("Unavailable"); };
  chrome.storage.local.set = async () => { throw Error("Unavailable"); };
  const theme = createTheme(chrome, mediaFor(true));
  await theme.ready;
  assert.equal(theme.resolved(), "dark");
  await theme.setPreference("light");
  assert.equal(theme.resolved(), "light");
  await theme.setPreference("auto");
  assert.equal(theme.resolved(), "dark");
});

test("unavailable colour preference APIs safely fall back to light with manual dark available", async () => {
  for (const matchMedia of [undefined, () => { throw Error("Unavailable"); }]) {
    const theme = createTheme(chromeFor(), null, { matchMedia });
    await theme.ready;
    assert.equal(theme.resolved(), "light");
    await theme.setPreference("dark");
    assert.equal(theme.resolved(), "dark");
  }
});

test("shared styles cover native controls, matching tokens and scoped automatic/explicit modes", () => {
  const theme = createTheme();
  const css = theme.styles();
  const light = css.match(/:root\{([^}]+)\}/)[1];
  const dark = css.match(/:root\[data-theme="dark"\]\{([^}]+)\}/)[1];
  const names = block => [...block.matchAll(/(--tc-[\w-]+):/g)].map(match => match[1]).sort();
  assert.deepEqual(names(light), names(dark));
  assert.ok(names(light).length > 20);
  assert.match(light, /--tc-scheme:light;/);
  assert.match(dark, /--tc-scheme:dark;/);
  assert.match(css, /color-scheme:var\(--tc-scheme\)/);
  assert.match(css, /@media\(prefers-color-scheme:dark\)/);
  assert.match(css, /:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\)/);
  assert.doesNotMatch(css, /:host/);
  const scoped = theme.styles(true);
  assert.match(scoped, /:host\(\[data-theme="dark"\]\)/);
  assert.doesNotMatch(scoped, /:root/);
});

test("duplicate manifest entries reuse one theme state and one set of listeners", async () => {
  const chrome = chromeFor();
  let reads = 0, subscriptions = 0;
  const get = chrome.storage.local.get, listen = chrome.storage.onChanged.addListener;
  chrome.storage.local.get = async (...args) => { reads++; return get(...args); };
  chrome.storage.onChanged.addListener = listener => { subscriptions++; listen(listener); };
  const context = vm.createContext({ chrome, matchMedia: () => mediaFor() });
  vm.runInContext(source, context);
  const first = context.TritonCalTheme;
  vm.runInContext(source, context);
  assert.equal(context.TritonCalTheme, first);
  await first.ready;
  assert.equal(reads, 1);
  assert.equal(subscriptions, 1);
});

test("owned shadow editors use standalone inset material while host-style canvases stay scoped", () => {
  const theme = createTheme();
  const editor = theme.styles(true, "standalone");
  assert.match(editor, /:host\{[^}]*--tc-inset:/);
  assert.match(editor, /input\.tc-switch:checked/);
  assert.doesNotMatch(theme.styles(true, "standalone", ".picture-canvas"), /tc-switch/);
  assert.match(editor, /--tc-accent:#c73572/);
  assert.match(editor, /:host\(\[data-theme="dark"\]\)/);
  const canvas = theme.styles(true, "host", '.scroll[data-style="fiori"]');
  assert.match(canvas, /\.scroll\[data-style="fiori"\]\{[^}]*--tc-accent:#0070b1/);
  assert.ok(canvas.includes('.scroll[data-style="fiori"][data-theme="dark"]'));
  assert.doesNotMatch(canvas, /:host\{/);
  assert.doesNotMatch(theme.styles(true), /--tc-inset:/, "ordinary host components retain the existing default");
});
