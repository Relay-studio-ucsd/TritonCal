const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { catalogFor, getMessage, chromeFor } = require("./helpers/i18n.cjs");
const root = path.join(__dirname, "../extension");

const locales = {en:"en-US", zh_CN:"zh-CN", es:"es-US", zh_TW:"zh-TW", ko:"ko-KR", vi:"vi-VN", ja:"ja-JP", fil:"fil-PH"};

function createI18n(chrome, globals = {}) {
  const context = vm.createContext({ chrome, Intl, Date, ...globals });
  for (const file of ["shared/locales.js", "shared/i18n.js"]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
  return context.TritonCalI18n;
}

test("bundled translations match the source catalogs", () => {
  assert.equal(fs.readFileSync(path.join(root, "shared/locales.js"), "utf8"), require("../scripts/build-locales.cjs").buildLocales());
});

test("manual language overrides browser locale, synchronizes views and persists", async () => {
  const chrome = chromeFor("en-US");
  const first = createI18n(chrome), second = createI18n(chrome);
  await Promise.all([first.ready, second.ready]);
  let changes = 0;
  second.onChange(() => changes++);
  await first.setLanguage("zh_CN");
  assert.equal(first.locale(), "zh-CN");
  assert.equal(second.t("openWeek"), "打开课表");
  assert.equal(changes, 1);
  const reopened = createI18n(chrome);
  await reopened.ready;
  assert.equal(reopened.locale(), "zh-CN");
  await reopened.setLanguage("en");
  assert.equal(first.locale(), "en-US");
  assert.deepEqual(await chrome.storage.local.get(), { "tritoncal:language": "en" });
  await first.setLanguage("invalid");
  assert.equal(first.locale(), "en-US");
});

test("missing or unavailable storage follows the browser, with working session overrides", async () => {
  const chrome = chromeFor("en-US");
  chrome.storage.local.get = async () => ({});
  const empty = createI18n(chrome);
  await empty.ready;
  assert.equal(empty.locale(), "en-US");
  assert.equal(empty.languagePreference(), "auto");
  chrome.storage.local.get = async () => { throw Error("Unavailable"); };
  chrome.storage.local.set = async () => { throw Error("Unavailable"); };
  const failed = createI18n(chrome);
  await failed.ready;
  assert.equal(failed.locale(), "en-US");
  await failed.setLanguage("zh_CN");
  assert.equal(failed.t("openWeek"), "打开课表");
  await failed.setLanguage("auto");
  assert.equal(failed.locale(), "en-US");
});

test("browser language respects scripts, regions, Filipino aliases and English fallback", async () => {
  for (const [browser, expected] of [
    ["zh","zh-CN"], ["zh_TW","zh-TW"], ["zh_HK","zh-TW"], ["zh-MO","zh-TW"], ["zh-Hant-CN","zh-TW"],
    ["zh-Hans-HK","zh-CN"], ["zh-SG","zh-CN"], ["es-419","es-US"], ["es-MX","es-US"], ["tl-PH","fil-PH"],
    ["fil","fil-PH"], ["ja","ja-JP"], ["ko","ko-KR"], ["vi","vi-VN"], ["en-GB","en-US"], ["de-DE","en-US"]
  ]) {
    const current = createI18n(chromeFor(browser));
    await current.ready;
    assert.equal(current.locale(), expected, browser);
    assert.equal(current.languagePreference(), "auto");
  }
});

test("existing manual choices survive the update and auto synchronizes even when the language stays the same", async () => {
  const chrome = chromeFor("en-US", "zh_CN");
  const first = createI18n(chrome), second = createI18n(chrome);
  await Promise.all([first.ready, second.ready]);
  assert.equal(first.locale(), "zh-CN");
  await first.setLanguage("en");
  let changes = 0;
  second.onChange(() => changes++);
  await first.setLanguage("auto");
  assert.equal(second.locale(), "en-US");
  assert.equal(second.languagePreference(), "auto");
  assert.equal(changes, 1);
  const reopened = createI18n(chrome);
  await reopened.ready;
  assert.equal(reopened.languagePreference(), "auto");
  assert.deepEqual(await chrome.storage.local.get(), { "tritoncal:language": "auto" });
  await chrome.storage.local.set({ "tritoncal:language": "invalid" });
  assert.equal(first.languagePreference(), "auto");
});

test("language changes update automatic views but leave manual choices intact", async () => {
  const chrome = chromeFor("en-US");
  let changed;
  const context = vm.createContext({ chrome, Intl, Date, addEventListener(type, listener) { if (type === "languagechange") changed = listener; } });
  for (const file of ["shared/locales.js", "shared/i18n.js"]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
  const current = context.TritonCalI18n;
  await current.ready;
  chrome.i18n.getUILanguage = () => "zh-CN";
  changed();
  assert.equal(current.locale(), "zh-CN");
  await current.setLanguage("en");
  changed();
  assert.equal(current.locale(), "en-US");
});

test("unavailable browser language APIs fall back to navigator language and then English", async () => {
  const chrome = chromeFor("en-US");
  chrome.i18n.getUILanguage = () => { throw Error("Unavailable"); };
  const fallback = createI18n(chrome, { navigator: { language: "zh-CN" } });
  await fallback.ready;
  assert.equal(fallback.locale(), "zh-CN");
  delete chrome.i18n;
  const unavailable = createI18n(chrome);
  await unavailable.ready;
  assert.equal(unavailable.locale(), "en-US");
});

test("removing the saved choice restores browser language in every view", async () => {
  const chrome = chromeFor("en-US", "zh_CN");
  const first = createI18n(chrome), second = createI18n(chrome);
  await Promise.all([first.ready, second.ready]);
  await chrome.storage.local.set({ "tritoncal:language": undefined });
  for (const current of [first, second]) {
    assert.equal(current.languagePreference(), "auto");
    assert.equal(current.locale(), "en-US");
  }
});

test("a storage update wins over an older pending initial read", async () => {
  const chrome = chromeFor("zh-CN");
  let finishRead;
  chrome.storage.local.get = () => new Promise(resolve => { finishRead = resolve; });
  const current = createI18n(chrome);
  await chrome.storage.local.set({ "tritoncal:language": "en" });
  finishRead({ "tritoncal:language": "zh_CN" });
  await current.ready;
  assert.equal(current.languagePreference(), "en");
  assert.equal(current.locale(), "en-US");
});

test("a slow initial read cannot overwrite a new language choice", async () => {
  const chrome = chromeFor("en-US");
  let finishRead;
  chrome.storage.local.get = () => new Promise(resolve => { finishRead = resolve; });
  const current = createI18n(chrome);
  await current.setLanguage("zh_CN");
  finishRead({ "tritoncal:language": "en" });
  await current.ready;
  assert.equal(current.locale(), "zh-CN");
});

test("language catalogs have matching keys and resolvable placeholders", () => {
  const en = catalogFor("en-US");
  const tokens = entry => (entry.message.match(/\$[a-z0-9_]+\$/gi) || []).sort();
  const args = ["ONE", "TWO", "THREE", "FOUR"];
  for (const tag of Object.values(locales)) {
    const catalog = catalogFor(tag);
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(en).sort(), tag);
    assert.ok(catalog.description.message.length <= 132, tag);
    for (const key of Object.keys(en)) {
      const label = tag + " " + key;
      assert.ok(catalog[key].message.trim(), label);
      assert.deepEqual(catalog[key].placeholders, en[key].placeholders, label);
      assert.deepEqual(tokens(catalog[key]), tokens(en[key]), label);
      const result = getMessage(catalog, key, args);
      assert.doesNotMatch(result, /\$[a-z0-9_]+\$/i);
      for (const def of Object.values(catalog[key].placeholders || {})) {
        assert.ok(result.includes(args[Number(def.content.slice(1)) - 1]), label);
      }
    }
  }
  assert.doesNotMatch(JSON.stringify(en), /\p{Script=Han}/u);
});

test("manifest messages resolve and the helper loads before consumers", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.default_locale, "en");
  for (const value of [manifest.name, manifest.description, manifest.action.default_title]) {
    const key = value.match(/^__MSG_(\w+)__$/)[1];
    for (const locale of Object.values(locales)) assert.ok(getMessage(catalogFor(locale), key));
  }
  const timetable = manifest.content_scripts.find(script => script.js.includes("sites/tss/content.js"));
  assert.deepEqual(timetable.js.slice(0, 2), ["shared/locales.js", "shared/i18n.js"]);
  const popup = fs.readFileSync(path.join(root, "popup/popup.html"), "utf8");
  assert.ok(popup.indexOf('src="../shared/i18n.js"') < popup.indexOf('src="popup.js"'));
});

for (const locale of Object.values(locales)) {
  test(`${locale}: dates stay on the requested day and offline output embeds its language`, async () => {
    const context = vm.createContext({ chrome: chromeFor(locale), Intl, Date });
    for (const file of ["shared/locales.js", "shared/i18n.js", "shared/theme.js", "shared/offline.js"]) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
    await context.TritonCalI18n.ready;
    assert.equal(context.TritonCalI18n.date("2026-12-07", { weekday: "short" }), new Intl.DateTimeFormat(locale, { weekday:"short", timeZone:"UTC" }).format(new Date("2026-12-07T12:00Z")));
    const html = context.TritonCalOffline.generateOfflineHtml([]);
    assert.ok(html.includes(`<html lang="${locale}" data-theme="auto">`));
    const translations = JSON.parse(html.match(/id="schedule-i18n">([^<]*)<\/script>/)[1]);
    assert.equal(translations.locale, locale);
    assert.ok(translations.strings.offlineRange.includes("{3}"));
    assert.doesNotMatch(html, /chrome\.i18n/);
    if (locale === "en-US") assert.doesNotMatch(html, /\p{Script=Han}/u);
  });
}

test("all manual languages sync while native-style TSS controls stay in English", async () => {
  const chrome = chromeFor("ja-JP");
  const settings = createI18n(chrome), view = createI18n(chrome);
  await Promise.all([settings.ready, view.ready]);
  assert.deepEqual(Object.keys(settings.languages), Object.keys(locales));
  assert.deepEqual(require("../scripts/build-locales.cjs").languages, Object.keys(locales));
  for (const [id, tag] of Object.entries(locales)) {
    await settings.setLanguage(id);
    const fresh = createI18n(chrome);
    await fresh.ready;
    for (const current of [view, fresh]) {
      assert.equal(current.locale(), tag);
      assert.equal(current.t("dialogTitle"), catalogFor(tag).dialogTitle.message);
      assert.equal(current.languageName(), current.languages[id][1]);
      for (const key of ["exportEntry","showAddress","addressHideShort","copyStudentId","studentIdCopied","headerCard05","headerCardsMenu"]) {
        assert.equal(current.tssLabel(key), catalogFor("en-US")[key].message);
      }
    }
  }
  await settings.setLanguage("auto");
  assert.equal(view.locale(), "ja-JP");
});
