const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromeFor } = require("./helpers/i18n.cjs");
const source = fs.readFileSync(path.join(__dirname, "../extension/shared/site-preferences.js"), "utf8");
const key = id => `tritoncal:siteTheme:${id}`;
function setup(chrome = chromeFor(), { dark = false, colour = "light" } = {}) {
  const listeners = new Set();
  const media = { matches:dark, addEventListener: (_event, listener) => listeners.add(listener) };
  const context = vm.createContext({ chrome, URL, matchMedia: () => media, TritonCalTheme:{ resolved:() => colour } });
  vm.runInContext(source, context);
  return { chrome, context, sites: context.TritonCalSitePreferences,
    system: value => { media.matches = value; listeners.forEach(listener => listener()); },
    global: value => { colour = value; } };
}

test("site appearance defaults to enabled without saving inferred or default preferences", async () => {
  const { chrome, sites } = setup();
  await sites.ready;
  assert.deepEqual(Array.from(sites.ids), ["tss", "canvas", "podcast", "sso", "campus", "parking", "prairielearn", "hdh"]);
  for (const id of sites.ids) assert.equal(sites.enabled(id), true);
  assert.deepEqual(await chrome.storage.local.get(), {});
});

test("site resolution accepts only explicitly supported HTTPS origins and groups campus hosts", () => {
  const { sites } = setup();
  const hosts = {
    tss: ["tss.ucsd.edu"], canvas: ["canvas.ucsd.edu"], podcast: ["podcast.ucsd.edu"], sso: ["a5.ucsd.edu", "tssproxy.ucsd.edu", "api-ce13a1a7.duosecurity.com"],
    campus: ["students.ucsd.edu", "blink.ucsd.edu", "catalog.ucsd.edu", "www.ucsd.edu", "ucsd.edu"],
    parking: ["ucsd.aimsparking.com"], prairielearn: ["us.prairielearn.com"], hdh: ["hdh-web.ucsd.edu", "hdhughousing.ucsd.edu", "pavo.ucsd.edu"]
  };
  for (const [id, names] of Object.entries(hosts)) for (const host of names) {
    assert.equal(sites.forUrl(`https://${host}/any/path?sample=1#view`), id);
    for (const href of [`http://${host}/`, `https://${host}:444/`, `https://${host}.evil.test/`, `https://${host}@evil.test/`]) assert.equal(sites.forUrl(href), null, href);
  }
  const displayedHosts = sites.hostsFor("hdh");
  assert.deepEqual(Array.from(displayedHosts), hosts.hdh);
  displayedHosts.push("untrusted.example");
  assert.equal(sites.forUrl("https://untrusted.example/"), null, "editing a settings-page copy cannot expand the origin registry");
  assert.deepEqual(Array.from(sites.hostsFor("unknown")), []);
  for (const href of ["https://unknown.ucsd.edu/", "https://another.duosecurity.com/", "https://sub.api-ce13a1a7.duosecurity.com/", "https://sub.tssproxy.ucsd.edu/", "https://sub.pavo.ucsd.edu/", "https://hdhdining.ucsd.edu/", "https://sub.students.ucsd.edu/", "https://ucsd.edu.evil.test/", "https://sso.ucsd.edu/", "https://campus.ucsd.edu/", "about:blank", "invalid"]) assert.equal(sites.forUrl(href), null, href);
});

test("shared authentication route policy keeps existing path, hash and invalid-URL decisions", () => {
  const { sites } = setup();
  for (const route of ["/", "/fiori#YStudent-Overview", "/fiori#YSchedule-view", "/sap/bc/ui5_ui5/example/index.html", "/any/nested/path?course=FAKE", "/ssoAD/rmsportal/home/index/U"]) {
    assert.equal(sites.excludedRoute(`https://tss.ucsd.edu${route}`), false, route);
  }
  for (const route of ["/login", "/Login.aspx", "/login/saml", "/logon", "/fiori#login", "/oauth2/authorize", "/sap/bc/sec/saml2", "/logout"]) {
    assert.equal(sites.excludedRoute(`https://tss.ucsd.edu${route}`), true, route);
  }
  for (const host of ["a5.ucsd.edu", "tssproxy.ucsd.edu", "api-ce13a1a7.duosecurity.com"]) {
    assert.equal(sites.excludedRoute(`https://${host}/login`), true, "the exact SSO-group exemption is applied by consumers, not by changing the shared route policy");
  }
  assert.equal(sites.excludedRoute("not a URL"), true);
});

test("switches persist and synchronize independently without altering theme or language", async () => {
  const chrome = chromeFor("en-US", "zh_CN");
  await chrome.storage.local.set({ "tritoncal:theme": "auto", [key("canvas")]: false });
  const first = setup(chrome).sites, second = setup(chrome).sites;
  await Promise.all([first.ready, second.ready]);
  assert.equal(first.enabled("canvas"), false);
  await Promise.all([first.setEnabled("tss", false), second.setEnabled("podcast", false), first.setEnabled("sso", false), second.setEnabled("campus", false), first.setEnabled("parking", false), second.setEnabled("prairielearn", false), first.setEnabled("hdh", false)]);
  for (const sites of [first, second]) for (const id of sites.ids) assert.equal(sites.enabled(id), false);
  await second.setEnabled("canvas", true);
  assert.equal(first.enabled("canvas"), true);
  assert.equal(first.enabled("tss"), false);
  const saved = await chrome.storage.local.get();
  assert.equal(saved["tritoncal:theme"], "auto");
  assert.equal(saved["tritoncal:language"], "zh_CN");
  assert.equal(saved[key("sso")], false);
  assert.equal(saved[key("campus")], false);
  const reopened = setup(chrome).sites;
  await reopened.ready;
  for (const id of reopened.ids) assert.equal(reopened.enabled(id), id === "canvas");
});

test("only the exact TSS ACS client route is an appearance relay exception", () => {
  const { sites } = setup();
  const relay = "https://tss.ucsd.edu/sap/saml2/sp/acs/500";
  for (const href of [relay, relay + "/", relay + "?synthetic=1#handoff"]) {
    assert.equal(sites.isTssRelay(href), true);
    assert.equal(sites.excludedRoute(href), false);
    assert.equal(sites.forUrl(href), "tss");
  }
  for (const href of [
    "http://tss.ucsd.edu/sap/saml2/sp/acs/500", "https://tss.ucsd.edu:444/sap/saml2/sp/acs/500",
    "https://tss.ucsd.edu.evil.test/sap/saml2/sp/acs/500", "https://a5.ucsd.edu/sap/saml2/sp/acs/500",
    relay + "0", relay + "/other", relay.replace("500", "501"),
    "https://tss.ucsd.edu/login", "https://tss.ucsd.edu/sap/bc/sec/saml2", "not a URL"
  ]) {
    assert.equal(sites.isTssRelay(href), false, href);
    assert.equal(sites.excludedRoute(href), true, href);
  }
});

test("removed and invalid site values restore enabled defaults; invalid setters do nothing", async () => {
  const { sites, chrome } = setup();
  await sites.ready;
  await sites.setEnabled("tss", false);
  await chrome.storage.local.set({ [key("tss")]: undefined });
  assert.equal(sites.enabled("tss"), true);
  await sites.setEnabled("canvas", false);
  await chrome.storage.local.set({ [key("canvas")]: "false" });
  assert.equal(sites.enabled("canvas"), true);
  const before = await chrome.storage.local.get();
  await sites.setEnabled("unknown", false);
  await sites.setEnabled("tss", "false");
  assert.deepEqual(await chrome.storage.local.get(), before);
  assert.equal(sites.enabled("unknown"), false);
});

test("a late initial read cannot overwrite newer choices but still initializes untouched sites", async () => {
  const chrome = chromeFor();
  let resolveRead;
  chrome.storage.local.get = () => new Promise(resolve => { resolveRead = resolve; });
  const { sites } = setup(chrome);
  await sites.setEnabled("tss", false);
  resolveRead({ [key("tss")]: true, [key("canvas")]: false });
  await sites.ready;
  assert.equal(sites.enabled("tss"), false);
  assert.equal(sites.enabled("canvas"), false);
  assert.equal(sites.enabled("podcast"), true);
});

test("external changes win over pending initial reads even if the resolved default is unchanged", async () => {
  const chrome = chromeFor();
  let resolveRead;
  chrome.storage.local.get = () => new Promise(resolve => { resolveRead = resolve; });
  const { sites } = setup(chrome);
  await chrome.storage.local.set({ [key("canvas")]: true });
  resolveRead({ [key("canvas")]: false });
  await sites.ready;
  assert.equal(sites.enabled("canvas"), true);
});

test("storage failures retain usable session switches and listeners can unsubscribe", async () => {
  const chrome = chromeFor();
  chrome.storage.local.get = async () => { throw Error("Unavailable"); };
  chrome.storage.local.set = async () => { throw Error("Unavailable"); };
  const { sites } = setup(chrome);
  await sites.ready;
  let updates = 0;
  const stop = sites.onChange(() => updates++);
  await sites.setEnabled("podcast", false);
  assert.equal(sites.enabled("podcast"), false);
  assert.equal(updates, 1);
  stop();
  await sites.setEnabled("podcast", true);
  assert.equal(updates, 1);
});

test("repeated manifest injection reuses one preferences object and one subscription", async () => {
  const chrome = chromeFor();
  let reads = 0, subscriptions = 0;
  const get = chrome.storage.local.get, listen = chrome.storage.onChanged.addListener;
  chrome.storage.local.get = async (...args) => { reads++; return get(...args); };
  chrome.storage.onChanged.addListener = listener => { subscriptions++; listen(listener); };
  const { context, sites } = setup(chrome);
  vm.runInContext(source, context);
  await sites.ready;
  assert.equal(context.TritonCalSitePreferences, sites);
  assert.equal(reads, 1);
  assert.equal(subscriptions, 1);
});

const modeKey = id => `tritoncal:siteThemeMode:${id}`;
test("existing enable choices survive and absent site themes follow global without inferred writes", async () => {
  const chrome=chromeFor();await chrome.storage.local.set({[key('canvas')]:false});
  const state=setup(chrome,{dark:false,colour:'dark'});await state.sites.ready;
  for(const id of state.sites.ids){assert.equal(state.sites.themePreference(id),'global');assert.equal(state.sites.resolvedTheme(id),'dark');}
  assert.equal(state.sites.enabled('canvas'),false);
  assert.deepEqual(await chrome.storage.local.get(),{[key('canvas')]:false});
});

test("site global, manual and system modes resolve independently and react to system changes", async () => {
  const state=setup(chromeFor(),{dark:false,colour:'dark'}),s=state.sites;await s.ready;
  await s.setThemePreference('canvas','auto');await s.setThemePreference('tss','light');
  assert.equal(s.resolvedTheme('canvas'),'light');assert.equal(s.resolvedTheme('tss'),'light');assert.equal(s.resolvedTheme('podcast'),'dark');
  let changes=0;s.onChange(()=>changes++);state.system(true);
  assert.equal(s.resolvedTheme('canvas'),'dark');assert.equal(s.resolvedTheme('tss'),'light');assert.equal(changes,1);
  state.global('light');assert.equal(s.resolvedTheme('podcast'),'light');assert.equal(s.resolvedTheme('canvas'),'dark');
  await s.setThemePreference('canvas','global');assert.equal(s.resolvedTheme('canvas'),'light');
});

test("site theme modes persist and synchronize without overwriting other sites, switches or global preferences", async () => {
  const chrome=chromeFor();await chrome.storage.local.set({'tritoncal:theme':'light'});
  const first=setup(chrome).sites,second=setup(chrome).sites;await Promise.all([first.ready,second.ready]);
  await Promise.all([first.setThemePreference('tss','dark'),second.setThemePreference('canvas','light'),first.setEnabled('tss',false)]);
  for(const s of [first,second]){assert.equal(s.themePreference('tss'),'dark');assert.equal(s.themePreference('canvas'),'light');assert.equal(s.enabled('tss'),false);}
  assert.equal((await chrome.storage.local.get())['tritoncal:theme'],'light');
  const reopened=setup(chrome).sites;await reopened.ready;assert.equal(reopened.themePreference('tss'),'dark');
  await reopened.setEnabled('tss',true);assert.equal(reopened.themePreference('tss'),'dark');
});

test("late reads cannot overwrite newer site modes and switch revisions do not discard untouched modes", async () => {
  const chrome=chromeFor();let resolveRead;chrome.storage.local.get=()=>new Promise(resolve=>{resolveRead=resolve});
  const {sites}=setup(chrome);await sites.setThemePreference('tss','dark');await sites.setEnabled('canvas',false);
  resolveRead({[modeKey('tss')]:'light',[modeKey('canvas')]:'auto',[key('tss')]:false});await sites.ready;
  assert.equal(sites.themePreference('tss'),'dark');assert.equal(sites.themePreference('canvas'),'auto');assert.equal(sites.enabled('canvas'),false);assert.equal(sites.enabled('tss'),false);
});

test("invalid or removed site modes follow global, while invalid setters and storage failure remain safe", async () => {
  const state=setup(),s=state.sites;await s.ready;await s.setThemePreference('tss','dark');
  await state.chrome.storage.local.set({[modeKey('tss')]:undefined});assert.equal(s.themePreference('tss'),'global');
  await state.chrome.storage.local.set({[modeKey('tss')]:'invented'});assert.equal(s.themePreference('tss'),'global');
  const before=await state.chrome.storage.local.get();await s.setThemePreference('unknown','dark');await s.setThemePreference('tss','off');assert.deepEqual(await state.chrome.storage.local.get(),before);
  state.chrome.storage.local.set=async()=>{throw Error('Unavailable')};await s.setThemePreference('tss','dark');assert.equal(s.themePreference('tss'),'dark');
});
