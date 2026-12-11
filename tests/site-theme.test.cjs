const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromeFor } = require("./helpers/i18n.cjs");
const source = fs.readFileSync(path.join(__dirname, "../extension/shared/site-theme.js"), "utf8");
const policyContext = vm.createContext({ chrome: chromeFor(), URL });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension/shared/site-preferences.js"), "utf8"), policyContext);
const excludedRoute = policyContext.TritonCalSitePreferences.excludedRoute;
const attribute = "data-tritoncal-site-theme";
const siteOrigins = {
  tss: ["https://tss.ucsd.edu"], canvas: ["https://canvas.ucsd.edu"], podcast: ["https://podcast.ucsd.edu"], sso: ["https://a5.ucsd.edu", "https://tssproxy.ucsd.edu", "https://api-ce13a1a7.duosecurity.com"],
  campus: ["https://students.ucsd.edu", "https://blink.ucsd.edu", "https://catalog.ucsd.edu", "https://www.ucsd.edu", "https://ucsd.edu"],
  parking: ["https://ucsd.aimsparking.com"], prairielearn: ["https://us.prairielearn.com"], hdh: ["https://hdh-web.ucsd.edu", "https://hdhughousing.ucsd.edu", "https://pavo.ucsd.edu"]
};
const siteForOrigin = Object.fromEntries(Object.entries(siteOrigins).flatMap(([id, origins]) => origins.map(origin => [origin, id])));
const darkRoot = ':root[data-tritoncal-site-theme="dark"]';
const filterTargets = {
  tss: ["#shell-header-icon", 'img.sapMImg.sapMSLIImg[src="/sap/public/bc/ui2/logon/img/disability_services.png"]'],
  canvas: [],
  parking: ["#site_logo", "#upper_header .sprite-image.icon-shopping_cart", ".shortcut_buttons_container .sprite-image", ".navbar .sprite-image.icon-account", ".navbar .sprite-image.icon-car", ".navbar .sprite-image.icon-ticket", ".navbar .sprite-image.icon-permit", ".navbar .sprite-image.icon-credit_card", ".modal .btn-close"],
  prairielearn: [],
  hdh: ['.layout-header img[src="/ssoAD/rmsportal/Images/UCSDLogo-ResidentialServices-BlueGold.png"]', ".layout-header a.title-logo", ".drawer.light-theme > h2::after"],
  podcast: ["#tdr_title_ucsd_title"],
  sso: ["a.title-logo", '#main-content img[src="https://tssproxy.ucsd.edu/UCSanDiegoExtendedStudies.svg"]', '#main-content img[src="https://a5.ucsd.edu/ucsd_incommon_logo.png"]'],
  campus: [".layout-header a.title-logo:not(#logo-container a.title-logo)", ".layout-header #logo-container", '.navbar-brand > span > img[alt="UC San Diego"]', '.navbar-brand.visible-xs.visible-sm > span > img[alt="Brand"]', ".navbar a.search-icon.search-expand > span.search-icon"]
};

// 每个滤镜选择器必须是已观察的字标或公共导航图标，不能夹带普通图片。
function assertTargetedFilters(id, css) {
  const allowed = new Set(filterTargets[id].map(selector => `${darkRoot} ${selector}`));
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const rule of clean.match(/[^{}]+\{[^{}]*\bfilter\s*:[^{}]*\}/gi) || []) {
    for (const selector of rule.slice(0, rule.indexOf("{")).split(",").map(value => value.trim().replace(/\s*>\s*/g, " > ").replace(/\s+/g, " "))) {
      assert.ok(allowed.has(selector), `${id}: only exact wordmark or navigation glyph selectors may be filtered: ${selector}`);
    }
  }
}

function setup({ href = "https://tss.ucsd.edu/fiori#YStudent-Overview", present = true, parentHref = "https://tss.ucsd.edu/fiori", themeReady = Promise.resolve(), sitesReady = Promise.resolve(), runtime = true } = {}) {
  const attributes = new Map();
  const root = { setAttribute: (name, value) => attributes.set(name, value), removeAttribute: name => attributes.delete(name), getAttribute: name => attributes.get(name) ?? null };
  const document = { documentElement: present ? root : null };
  const listeners = new Map();
  const runtimeListeners = [];
  let colour = "dark", preference = "global", themeChanged, sitesChanged, rootChanged, observation;
  const enabled = Object.fromEntries(Object.keys(siteOrigins).map(id => [id, true]));
  const context = vm.createContext({
    URL, location: { href }, document,
    chrome: runtime ? { runtime: { onMessage: { addListener: listener => runtimeListeners.push(listener) } } } : undefined,
    window: { parent: { location: { href: parentHref } }, addEventListener: (event, listener) => listeners.set(event, listener) },
    MutationObserver: class {
      constructor(listener) { rootChanged = listener; }
      observe(target, options) { observation = { target, options }; }
    },
    TritonCalTheme: { ready: themeReady, resolved: () => colour, preference: () => preference, onChange: listener => { themeChanged = listener; } },
    TritonCalSitePreferences: { ready: sitesReady, excludedRoute, themePreference: () => preference, resolvedTheme: () => ["light", "dark"].includes(preference) ? preference : colour, enabled: id => enabled[id], forUrl: href => {
      try { return siteForOrigin[new URL(href).origin] ?? null; }
      catch { return null; }
    }, onChange: listener => { sitesChanged = listener; } },
    fetch() { throw Error("Theme must never request anything"); },
    XMLHttpRequest: class { constructor() { throw Error("Theme must never request anything"); } }
  });
  vm.runInContext(source, context);
  return { context, attributes, root, document, listeners, observation, runtimeListeners, ready: Promise.all([themeReady, sitesReady]).then(() => new Promise(resolve => setImmediate(resolve))),
    change: value => { colour = value; themeChanged(); }, rootChanged: () => rootChanged(),
    choose: value => { preference = value; themeChanged(); },
    enable: (id, value) => { enabled[id] = value; sitesChanged(); },
    request: message => { const responses = []; for (const listener of runtimeListeners) listener(message, {}, value => responses.push(JSON.parse(JSON.stringify(value)))); return responses; } };
}

test("site theme applies immediately and follows the shared preference without reading page content", async () => {
  const state = setup();
  assert.equal(state.attributes.get(attribute), "dark");
  state.change("light");
  assert.equal(state.attributes.get(attribute), "light");
  await Promise.resolve();
  assert.equal(state.attributes.get(attribute), "light");
  assert.equal(state.observation.target, state.document);
  assert.deepEqual(Object.keys(state.observation.options), ["childList"]);
  assert.equal(state.observation.options.childList, true);
});

test("all normal paths and SPA fragments are eligible, while authentication URLs are excluded", () => {
  const state = setup();
  const { excludedRoute } = state.context.TritonCalSiteTheme;
  assert.equal(excludedRoute, state.context.TritonCalSitePreferences.excludedRoute, "public compatibility alias uses the shared policy");
  for (const route of ["/", "/fiori#YStudent-Overview", "/fiori#YSchedule-view", "/sap/bc/ui5_ui5/example/index.html", "/any/nested/path?course=FAKE", "/ssoAD/rmsportal/home/index/U"]) {
    assert.equal(excludedRoute(`https://tss.ucsd.edu${route}`), false, route);
  }
  for (const route of ["/login", "/Login.aspx", "/login/saml", "/logon", "/fiori#login", "/oauth2/authorize", "/sap/bc/sec/saml2", "/logout"]) {
    assert.equal(excludedRoute(`https://tss.ucsd.edu${route}`), true, route);
  }
  assert.equal(excludedRoute("not a URL"), true);
});

test("routing out of and back into an application updates only the owned root marker", () => {
  const state = setup();
  state.context.location.href = "https://tss.ucsd.edu/fiori#login";
  state.listeners.get("hashchange")();
  assert.equal(state.attributes.has(attribute), false);
  state.context.location.href = "https://tss.ucsd.edu/fiori#YSchedule-view";
  state.listeners.get("popstate")();
  assert.equal(state.attributes.get(attribute), "dark");
});

test("only the explicitly supported SSO origins theme authentication routes", () => {
  for (const origin of siteOrigins.sso) for (const route of ["/login", "/Login.aspx", "/oauth2/authorize", "/sso/ssologin.htm", "/synthetic/SAML2/POST/SSO"]) {
    const state = setup({ href: `${origin}${route}` });
    assert.equal(state.attributes.get(attribute), "dark", route);
    state.enable("sso", false);
    assert.equal(state.attributes.has(attribute), false);
    state.change("light");
    state.enable("sso", true);
    assert.equal(state.attributes.get(attribute), "light");
  }
  for (const origin of Object.keys(siteForOrigin).filter(origin => siteForOrigin[origin] !== "sso")) {
    assert.equal(setup({ href: `${origin}/login` }).attributes.has(attribute), false, origin);
  }
  for (const href of ["https://a5.ucsd.edu.evil.test/login", "https://a5.ucsd.edu:444/login", "https://tssproxy.ucsd.edu.evil.test/login", "https://tssproxy.ucsd.edu:444/login", "https://sub.tssproxy.ucsd.edu/login", "https://unknown.ucsd.edu/login"]) assert.equal(setup({ href }).attributes.has(attribute), false, href);
});

test("late document roots and root replacement retain the theme without observing student data", () => {
  const state = setup({ present: false });
  assert.equal(state.attributes.size, 0);
  state.document.documentElement = state.root;
  state.rootChanged();
  assert.equal(state.attributes.get(attribute), "dark");
  const replacement = new Map();
  state.document.documentElement = { setAttribute: (name, value) => replacement.set(name, value) };
  state.rootChanged();
  assert.equal(replacement.get(attribute), "dark");
});

test("the exact TSS ACS relay follows TSS appearance while other authentication routes stay excluded", async () => {
  const relay = "https://tss.ucsd.edu/sap/saml2/sp/acs/500";
  const state = setup({ href: relay });
  await state.ready;
  assert.equal(state.attributes.get(attribute), "dark");
  assert.deepEqual(state.request({ type: "tritoncal:get-site-status" }), [{ site: "tss", state: "dark", preference: "global" }]);
  state.change("light");
  assert.equal(state.attributes.get(attribute), "light");
  state.enable("tss", false);
  assert.equal(state.attributes.has(attribute), false);
  state.change("dark");
  state.enable("tss", true);
  assert.equal(state.attributes.get(attribute), "dark");
  assert.equal(setup({ href: "about:blank", parentHref: relay }).attributes.get(attribute), "dark");
  for (const href of [relay.replace("500", "501"), relay + "/next", "https://tss.ucsd.edu/sap/bc/sec/saml2"]) {
    assert.equal(setup({ href }).attributes.has(attribute), false, href);
  }
});

test("Duo's appearance stylesheet avoids broad form selectors and filters only the observed wordmark", () => {
  const css = fs.readFileSync(path.join(__dirname, "../extension/sites/sso/duo-theme.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /@media screen and \(forced-colors: none\)/);
  assert.match(css, /data-tritoncal-site-theme="dark"/);
  assert.doesNotMatch(css, /@import|url\(|\*/i);
  const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(match => match[1]).join("\n");
  assert.doesNotMatch(selectors, /\b(?:input|button|iframe|form|svg)\b/i);
  const imageSelectors = [...css.matchAll(/([^{}]+)\{[^{}]*filter\s*:/g)].map(match => match[1].trim());
  assert.deepEqual(imageSelectors, [':root[data-tritoncal-site-theme="dark"] #pwl-prompt-root .logo--white-label img']);
});

test("repeated installation does not add new subscriptions or replace the controller", () => {
  const state = setup();
  const controller = state.context.TritonCalSiteTheme;
  const count = state.listeners.size;
  vm.runInContext(source, state.context);
  state.context.TritonCalSiteTheme.start();
  assert.equal(state.context.TritonCalSiteTheme, controller);
  assert.equal(state.listeners.size, count);
  assert.equal(state.runtimeListeners.length, 1);
});

test("site status waits for both preferences and a root, then reads only its own marker", async () => {
  let resolveTheme, resolveSites;
  const themeReady = new Promise(resolve => { resolveTheme = resolve; });
  const sitesReady = new Promise(resolve => { resolveSites = resolve; });
  const state = setup({ href: "https://canvas.ucsd.edu/", themeReady, sitesReady });
  const request = () => state.request({ type: "tritoncal:get-site-status" });
  assert.deepEqual(request(), [{ site: "canvas", state: "loading", preference: "global" }]);
  resolveTheme();
  await Promise.resolve();
  assert.equal(request()[0].state, "loading", "site preferences are still pending");
  resolveSites();
  await state.ready;
  assert.deepEqual(request(), [{ site: "canvas", state: "dark", preference: "global" }]);
  state.attributes.set(attribute, "light");
  assert.equal(request()[0].state, "original", "reports the actual owned marker, not the dark system preference");
  state.attributes.delete(attribute);
  assert.equal(request()[0].state, "loading", "an absent marker must not be reported as adapted");
  state.document.documentElement = null;
  assert.equal(request()[0].state, "loading");
  state.document.documentElement = state.root;
  state.rootChanged();
  state.choose("dark");
  assert.deepEqual(request(), [{ site: "canvas", state: "dark", preference: "dark" }]);
  state.choose("light");
  state.change("light");
  assert.deepEqual(request(), [{ site: "canvas", state: "original", preference: "light" }]);
});

test("site status preserves policy and reason priority across supported origins and related frames", async () => {
  for (const [site, origins] of Object.entries(siteOrigins)) for (const origin of origins) {
    const state = setup({ href: `${origin}/login` });
    await state.ready;
    assert.deepEqual(state.request({ type: "tritoncal:get-site-status" }), [{ site, state: site === "sso" ? "dark" : "excluded", preference: "global" }]);
    state.enable(site, false);
    assert.equal(state.request({ type: "tritoncal:get-site-status" })[0].state, site === "sso" ? "disabled" : "excluded", "route exclusion takes precedence over a disabled group");
    state.context.location.href = `${origin}/normal`;
    state.listeners.get("popstate")();
    assert.equal(state.request({ type: "tritoncal:get-site-status" })[0].state, "disabled");
  }
  for (const href of ["about:blank", "about:srcdoc"]) {
    for (const [parentHref, site, expected] of [["https://canvas.ucsd.edu/login", "canvas", "excluded"], ["https://a5.ucsd.edu/login", "sso", "dark"], ["https://tssproxy.ucsd.edu/synthetic/SAML2/POST/SSO", "sso", "dark"], ["https://pavo.ucsd.edu/normal", "hdh", "dark"]]) {
      const state = setup({ href, parentHref });
      await state.ready;
      assert.deepEqual(state.request({ type: "tritoncal:get-site-status" }), [{ site, state: expected, preference: "global" }]);
    }
  }
  const unsupported = setup({ href: "https://unknown.ucsd.edu/" });
  await unsupported.ready;
  assert.deepEqual(unsupported.request({ type: "tritoncal:get-site-status" }), [{ site: null, state: "excluded", preference: "global" }]);
});

test("site status ignores unrelated messages, responds once and requires no page content APIs", async () => {
  const state = setup();
  await state.ready;
  Object.defineProperties(state.document, { body: { get() { throw Error("Must not inspect body"); } }, forms: { get() { throw Error("Must not inspect forms"); } } });
  for (const message of [null, undefined, {}, "tritoncal:get-site-status", { type: "other" }, { type: 1 }]) assert.deepEqual(state.request(message), []);
  vm.runInContext(source, state.context);
  state.context.TritonCalSiteTheme.start();
  assert.equal(state.runtimeListeners.length, 1);
  assert.deepEqual(state.request({ type: "tritoncal:get-site-status" }), [{ site: "tss", state: "dark", preference: "global" }]);
  const withoutRuntime = setup({ runtime: false });
  await withoutRuntime.ready;
  assert.equal(withoutRuntime.attributes.get(attribute), "dark", "appearance still runs in harnesses without runtime messaging");
});

test("related blank/srcdoc frames use their parent's authentication exclusion", () => {
  for (const href of ["about:blank", "about:srcdoc"]) {
    assert.equal(setup({ href }).attributes.get(attribute), "dark");
    assert.equal(setup({ href, parentHref: "https://tss.ucsd.edu/login" }).attributes.has(attribute), false);
    for (const origin of siteOrigins.sso) assert.equal(setup({ href, parentHref: `${origin}/login` }).attributes.get(attribute), "dark");
    assert.equal(setup({ href, parentHref: "https://students.ucsd.edu/login" }).attributes.has(attribute), false);
  }
});

test("site adaptation is entirely local and scoped away from printing and forced colours", () => {
  for (const id of Object.keys(siteOrigins)) {
    const css = fs.readFileSync(path.join(__dirname, `../extension/sites/${id}/site-theme.css`), "utf8");
    assert.match(css, /@media screen and \(forced-colors: none\)/);
    assert.match(css, /data-tritoncal-site-theme="dark"/);
    assert.doesNotMatch(css, /@import|url\(/i);
    assertTargetedFilters(id, css);
  }
  assert.throws(() => assertTargetedFilters("campus", `${darkRoot} img { filter: invert(1); }`));
  assert.throws(() => assertTargetedFilters("campus", `${darkRoot} img, ${darkRoot} .layout-header #logo-container { filter: invert(1); }`), "an allowed wordmark cannot conceal a broad image selector in the same rule");
  assert.throws(() => assertTargetedFilters("canvas", `${darkRoot} #shell-header-icon { filter: invert(1); }`), "wordmark exceptions are site-specific");
  assert.throws(() => assertTargetedFilters("sso", `${darkRoot} #main-content img { filter: invert(1); }`), "proxy wordmarks must not authorize filters on ordinary page images");
  assert.throws(() => assertTargetedFilters("tss", `${darkRoot} img.sapMImg.sapMSLIImg { filter: brightness(0) invert(.9); }`), "one transparent navigation asset does not authorize filtering every list image");
  assert.throws(() => assertTargetedFilters("tss", `${darkRoot} img.sapMImg.sapMSLIImg[src="/sap/public/bc/ui2/logon/img/other.png"] { filter: brightness(0) invert(.9); }`), "navigation asset exception requires the exact observed path");
  assert.throws(() => assertTargetedFilters("parking", `${darkRoot} .sprite-image { filter: invert(1); }`), "parking pictograms require their observed header or shortcut context");
  assert.throws(() => assertTargetedFilters("hdh", `${darkRoot} .layout-header img { filter: invert(1); }`), "one housing wordmark must not permit filtering ordinary header photography");
  assert.throws(() => assertTargetedFilters("campus", `${darkRoot} span.search-icon { filter: brightness(0) invert(1); }`), "monochrome glyph exception requires the exact observed navbar context");
  assert.throws(() => assertTargetedFilters("campus", `${darkRoot} img[alt="Brand"] { filter: invert(1); }`), "a generic Brand alt does not authorize filtering ordinary images");
  assert.throws(() => assertTargetedFilters("campus", `${darkRoot} .navbar-brand.visible-xs.visible-sm > img[alt="Brand"] { filter: invert(1); }`), "mobile wordmark exception requires the observed span wrapper");
  assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|applyTheme\(|innerHTML|textContent|querySelector/);
});

test("each site's switch removes its theme marker and leaves other sites enabled", () => {
  for (const [id, origins] of Object.entries(siteOrigins)) for (const origin of origins) {
    const state = setup({ href: `${origin}/` });
    assert.equal(state.attributes.get(attribute), "dark");
    state.enable(id, false);
    assert.equal(state.attributes.has(attribute), false);
    state.change("light");
    assert.equal(state.attributes.has(attribute), false);
    state.enable(id, true);
    assert.equal(state.attributes.get(attribute), "light");
  }
  assert.equal(setup({ href: "https://example.com/" }).attributes.has(attribute), false);
});
