// 用固定的无内容状态回复验证真实弹窗；不连接用户浏览器或请求站点。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { catalogFor, getMessage } = require("../tests/helpers/i18n.cjs");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");

const { server } = createFixtureServer({ tss: "tss.ucsd.edu" });
const output = path.join(__dirname, "../out/popup");
const heights = [];
const tss = { id: 1, url: "https://tss.ucsd.edu/fiori?private=FAKE_SECRET#overview" };
const canvas = { id: 1, url: "https://canvas.ucsd.edu/courses/FAKE?private=FAKE_SECRET#sample" };

// 每个状态都量测真实DOM；重试只允许查询顶层固定协议。
async function checkContract(page) {
  const audit = await page.evaluate(() => ({ calls: window.__popupCalls, queries: window.__popupQueries, forbidden: window.__forbiddenTabActions }));
  const types = ["tritoncal:get-site-status", "tritoncal:get-schedule-status", "tritoncal:open-week-view"];
  for (const call of audit.calls) {
    assert.equal(call.tabId, 1);
    assert.deepEqual(call.options, { frameId: 0 }, "every popup message targets only the top frame");
    assert.ok(types.includes(call.message.type));
    assert.deepEqual(Object.keys(call.message), ["type"], "popup sends no page contents, schedule records or URLs");
  }
  assert.ok(audit.queries.every(query => query.active === true && query.currentWindow === true));
  assert.deepEqual(audit.forbidden, [], "popup never reloads or drives a website");
  assert.equal(await page.locator(".popup-shell").evaluate(node => getComputedStyle(node).borderRadius), "18px", "the visible popup surface has the requested rounded outline");
  const text = await page.locator("body").innerText();
  assert.doesNotMatch(text, /FAKE_SECRET|private=|\/courses\/FAKE|#overview/, "current card never exposes a full URL or query");
  const locale = await page.locator("html").getAttribute("lang");
  const removedNote = getMessage(catalogFor(locale), "localOnly", []);
  assert.ok(!text.includes(removedNote), "popup previews omit the removed schedule-only footer phrase");
  const height = await page.locator("body").evaluate(node => node.scrollHeight);
  heights.push(height);
  assert.ok(height <= 600, `every popup state fits the native 600px limit (actual ${height}px)`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  return audit;
}

async function waitState(page, expected) {
  await page.waitForFunction(expected => document.querySelector("#site-status")?.dataset.state === expected, expected);
}

async function runCase(browser, origin, locale, item) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin,
    { locale, colorScheme: item.system ?? "dark", viewport: { width: 360, height: 600 } }, item.mock);
  Object.assign(preferences, item.saved ?? {});
  try {
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/extension/popup/popup.html`);
    await page.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
    await waitState(page, item.appearance);
    assert.equal(await page.locator("#schedule-card").isVisible(), Boolean(item.schedule));
    if (item.schedule) await page.waitForFunction(expected => document.querySelector("#status")?.dataset.state === expected, item.schedule);
    const t = (key, ...values) => getMessage(catalogFor(locale), key, values);
    const appearanceKeys = { unsupported: "popupSiteUnsupported", browser: "popupBrowserPage", excluded: "popupSiteExcluded", disabled: "popupSiteDisabled", loading: "popupSiteLoading" };
    const preference = item.mock.siteReply?.preference ?? item.saved?.["tritoncal:theme"] ?? "auto";
    const appearanceKey = appearanceKeys[item.appearance] ?? (item.appearance === "unavailable" ? (item.mock.queryError || item.mock.tab === null || item.invalidTab ? "popupTabUnavailable" : "popupSiteUnavailable") : `popupSite${item.appearance === "dark" ? "Dark" : "Original"}${preference === "auto" ? "Auto" : ""}`);
    assert.equal(await page.locator("#site-status").textContent(), t(appearanceKey), "state text is translated, rather than just its test marker");
    if (item.schedule) assert.equal(await page.locator("#status").textContent(), t({ ready: "popupScheduleReady", waiting: "waitingRetry", unavailable: "popupScheduleUnavailable" }[item.schedule]));
    if (item.host) assert.equal(await page.locator("#page-host").textContent(), item.host);
    if (item.name || item.nameKey) assert.equal(await page.locator("#page-title").textContent(), item.name ?? t(item.nameKey));
    assert.equal((await page.evaluate(() => window.__messages)).some(message => message.type === "tritoncal:open-week-view"), false, "opening a popup does not automatically open the schedule");
    if (item.schedule === "ready") assert.equal(await page.locator("#open-week").isEnabled(), true, "an empty but valid received schedule is ready");
    if (item.schedule && item.schedule !== "ready") assert.equal(await page.locator("#open-week").isVisible(), false);
    if (item.noMessages) assert.deepEqual((await checkContract(page)).calls, []);
    await checkContract(page);
    if (item.preview) {
      const directory = path.join(output, locale); fs.mkdirSync(directory, { recursive: true });
      await page.locator("body").screenshot({ path: path.join(directory, `${item.id}.png`) });
    }
    if (item.exercise) await item.exercise(page);
    await checkContract(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreignRequests, []);
  } finally { await context.close(); }
}

// 延迟状态回复，检查重试不会丢失键盘焦点或抢回已移走的焦点。
async function checkPendingFocus(browser, origin, locale) {
  for (const [kind, moveFocus] of [["schedule", false], ["schedule", true], ["site", false], ["site", true], ["open", true]]) {
    const mock = kind === "site" ? { tab: canvas, siteError: true } : { tab: tss, scheduleReply: { ready: kind === "open" } };
    const { context, errors, foreignRequests } = await createThemeContext(browser, origin,
      { locale, colorScheme: "dark", viewport: { width: 360, height: 600 } }, mock);
    try {
      const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/extension/popup/popup.html`); await page.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
      await page.evaluate(kind => {
        window.__popupMock[`defer${kind[0].toUpperCase()}${kind.slice(1)}`] = true;
        window.__popupMock.siteError = false;
        window.__popupMock.scheduleReply = { ready: true };
        window.__popupMock.openError = kind === "open";
      }, kind);
      const action = page.locator(kind === "site" ? "#check-page" : kind === "schedule" ? "#check-schedule" : "#open-week");
      await action.focus(); await page.keyboard.press("Enter");
      await page.waitForFunction(kind => window.__popupPending[kind].length === 1, kind);
      if (kind !== "open") { assert.equal(await action.isVisible(), true, "the focused retry remains represented while querying"); assert.equal(await action.isDisabled(), true); }
      if (moveFocus) await page.locator("#open-interface-settings").focus();
      await page.evaluate(kind => { window.__popupMock[`defer${kind[0].toUpperCase()}${kind.slice(1)}`] = false; window.__popupPending[kind].splice(0).forEach(resolve => resolve()); }, kind);
      if (kind === "site") await waitState(page, "dark");
      else await page.waitForFunction(expected => document.querySelector("#status").dataset.state === expected, kind === "open" ? "unavailable" : "ready");
      await page.waitForFunction(({kind, moveFocus}) => {
        const expected = moveFocus ? "open-interface-settings" : kind === "site" ? "page-title" : "open-week";
        return document.activeElement.id === expected;
      }, { kind, moveFocus });
      await checkContract(page); assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
    } finally { await context.close(); }
  }
}

// 偏好未读完时的hash变化只更新目标，最终就绪必须聚焦最新的已知分类。
async function checkPendingHash(browser, origin, locale) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin,
    { locale, colorScheme: "light", viewport: { width: 390, height: 650 } }, { deferPreferences: true });
  preferences["tritoncal:theme"] = "dark";
  try {
    const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/extension/options/options.html#appearance-settings`);
    await page.waitForFunction(() => window.__storagePending.length === 3);
    assert.equal(await page.locator("#language-select").isDisabled(), true);
    assert.equal(await page.locator("#appearance-settings").evaluate(node => node.disabled), true);
    assert.notEqual(await page.locator("html").getAttribute("data-settings-ready"), "true");
    await page.evaluate(() => { location.hash = "#site-theme-settings"; });
    await page.evaluate(() => { window.__popupMock.deferPreferences = false; window.__storagePending.splice(0).forEach(resolve => resolve()); });
    await page.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
    assert.equal(await page.evaluate(() => document.readyState), "complete", "native fragment processing precedes the ready guarantee");
    assert.equal(await page.evaluate(() => document.activeElement.id), "site-tss", "a pre-ready hash change wins over the original URL hash");
    await page.locator("#site-canvas").focus();
    await page.evaluate(() => chrome.storage.local.set({ "tritoncal:theme": "light", "tritoncal:siteTheme:parking": false }));
    assert.equal(await page.evaluate(() => document.activeElement.id), "site-canvas", "ordinary preference broadcasts do not steal focus back to the hash target");
    assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
  } finally { await context.close(); }
}

// 从真正分类链接打开设置页，并验证键盘定位、存储同步与系统跟随。
async function checkSynchronization(browser, origin, locale) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin,
    { locale, colorScheme: "light", viewport: { width: 360, height: 600 } }, { tab: canvas });
  try {
    const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/extension/popup/popup.html`); await waitState(page, "original");
    assert.deepEqual(preferences, {}, "reading system/default status writes no inferred preference");
    const initialText = await page.locator("#site-status").textContent();
    await page.emulateMedia({ colorScheme: "dark" }); await waitState(page, "dark");
    assert.notEqual(await page.locator("#site-status").textContent(), initialText);
    assert.deepEqual(preferences, {}, "a live system change remains automatic");
    for (const [id, hash, control] of [["open-interface-settings", "appearance-settings", "language-select"], ["open-website-settings", "site-theme-settings", "site-tss"]]) {
      const link = page.locator(`#${id}`);
      assert.equal(await link.getAttribute("href"), `../options/options.html#${hash}`);
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.ok((await link.getAttribute("rel")).split(/\s+/).includes("noopener"));
      await page.bringToFront();
      for (let i = 0; i < 8 && !(await link.evaluate(node => document.activeElement === node)); i++) await page.keyboard.press("Tab");
      assert.equal(await link.evaluate(node => node.matches(":focus-visible") && getComputedStyle(node).outlineStyle !== "none"), true, "category link is keyboard reachable and has visible focus");
      const [settings] = await Promise.all([context.waitForEvent("page"), link.click()]);
      settings.on("pageerror", error => errors.push(error.message));
      await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
      assert.equal(new URL(settings.url()).hash, `#${hash}`);
      assert.equal(await settings.evaluate(() => document.activeElement.id), control, "deep link focuses the first real control when settings are ready");
      if (id === "open-interface-settings") {
        await settings.locator("#theme-select").focus();
        await settings.locator("#theme-select").selectOption("light"); await waitState(page, "original");
        assert.equal(await settings.evaluate(() => document.activeElement.id), "theme-select", "theme broadcasts preserve the control currently being edited");
        const t = key => getMessage(catalogFor(locale), key, []);
        assert.equal(await page.locator("#site-status").textContent(), t("popupSiteOriginal"), "manual Light is distinguished from automatic original styling");
        await settings.locator("#theme-select").selectOption("dark"); await waitState(page, "dark");
        await page.emulateMedia({ colorScheme: "light" }); await waitState(page, "dark");
        assert.equal(await page.locator("#site-status").textContent(), t("popupSiteDark"), "manual Dark survives a system change");
        const other = locale === "en-US" ? "zh_CN" : "en";
        await settings.locator("#language-select").focus();
        await settings.locator("#language-select").selectOption(other);
        assert.equal(await settings.evaluate(() => document.activeElement.id), "language-select", "translation updates do not reapply the initial hash focus");
        await page.waitForFunction(expected => document.documentElement.lang === expected, other === "en" ? "en-US" : "zh-CN");
        assert.equal(await page.locator("#site-status").textContent(), getMessage(catalogFor(other === "en" ? "en-US" : "zh-CN"), "popupSiteDark", []));
        await settings.locator("#language-select").selectOption("auto");
        await page.waitForFunction(expected => document.documentElement.lang === expected, locale);
        await settings.locator("#theme-select").selectOption("auto"); await waitState(page, "original");
      } else {
        await settings.locator("#site-canvas").uncheck(); await waitState(page, "disabled");
        assert.equal(await settings.evaluate(() => document.activeElement.id), "site-canvas", "site broadcasts preserve checkbox focus");
        assert.match(await page.locator("#website-summary").textContent(), /7/);
        await settings.locator("#site-canvas").check(); await waitState(page, "original");
      }
      await settings.close();
    }
    await page.locator("#open-options").click(); assert.equal(await page.evaluate(() => window.__optionsOpenCount), 1);
    await page.evaluate(() => { window.__popupMock.optionsError = true; }); await page.locator("#open-options").click();
    assert.equal(await page.locator("#options-error").isVisible(), true);
    await checkContract(page);
    const directory = path.join(output, locale); fs.mkdirSync(directory, { recursive: true });
    await page.locator("body").screenshot({ path: path.join(directory, "settings-error.png") });
    assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
  } finally { await context.close(); }
}

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}), headless: true,
      args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const cases = [
      { id: "unsupported", mock: { tab: { id: 1, url: "https://example.invalid/?private=FAKE_SECRET" } }, appearance: "unsupported", noMessages: true, preview: true },
      { id: "restricted", mock: { tab: { id: 1, url: "chrome://extensions/" } }, appearance: "browser", noMessages: true },
      { id: "query-error", mock: { queryError: true }, appearance: "unavailable", noMessages: true },
      { id: "missing-tab", mock: { tab: null }, appearance: "unavailable", noMessages: true },
      { id: "missing-url", mock: { tab: { id: 1 } }, appearance: "unavailable", invalidTab: true, noMessages: true },
      { id: "missing-id", mock: { tab: { url: canvas.url } }, appearance: "unavailable", invalidTab: true, noMessages: true },
      { id: "dark", mock: { tab: canvas }, appearance: "dark", host: "canvas.ucsd.edu", name: "Canvas", preview: true },
      ...[
        ["podcast", "podcast.ucsd.edu", "UCSD Podcasts"], ["campus", "students.ucsd.edu", null, "siteThemeCampus"],
        ["parking", "ucsd.aimsparking.com", null, "siteThemeParking"], ["prairielearn", "us.prairielearn.com", "PrairieLearn"],
        ["hdh", "pavo.ucsd.edu", "UCSD HDH"]
      ].map(([id, host, name, nameKey]) => ({ id: `group-${id}`, mock: { tab: { id: 1, url: `https://${host}/sample?private=FAKE_SECRET` } }, appearance: "dark", host, name, nameKey })),
      { id: "manual-light", mock: { tab: canvas }, saved: { "tritoncal:theme": "light" }, appearance: "original", host: "canvas.ucsd.edu", preview: true },
      { id: "disabled", mock: { tab: canvas }, saved: { "tritoncal:siteTheme:canvas": false }, appearance: "disabled", host: "canvas.ucsd.edu", preview: true },
      { id: "excluded", mock: { tab: { id: 1, url: "https://tss.ucsd.edu/login?private=FAKE_SECRET" }, siteReply: { site: "tss", state: "excluded", preference: "auto" } }, appearance: "excluded", noMessages: true, preview: true },
      { id: "sso-auth", mock: { tab: { id: 1, url: "https://a5.ucsd.edu/tritON/profile/SAML2/Redirect/SSO?private=FAKE_SECRET" } }, appearance: "dark", host: "a5.ucsd.edu", nameKey: "siteThemeSso" },
      { id: "sso-proxy-auth", mock: { tab: { id: 1, url: "https://tssproxy.ucsd.edu/Shibboleth.sso/Login?private=FAKE_SECRET" } }, appearance: "dark", host: "tssproxy.ucsd.edu", nameKey: "siteThemeSso", preview: true },
      { id: "sso-duo-auth", mock: { tab: { id: 1, url: "https://api-ce13a1a7.duosecurity.com/prompt/SYNTHETIC?private=FAKE_SECRET" } }, appearance: "dark", host: "api-ce13a1a7.duosecurity.com", nameKey: "siteThemeSso", preview: true },
      { id: "tss-acs-relay", mock: { tab: { id: 1, url: "https://tss.ucsd.edu/sap/saml2/sp/acs/500?private=FAKE_SECRET" } }, appearance: "dark", host: "tss.ucsd.edu", name: "TSS", preview: true, exercise: async page => {
        assert.deepEqual((await page.evaluate(() => window.__popupCalls)).map(call => call.message.type), ["tritoncal:get-site-status"], "the relay gets appearance status, never timetable queries or actions");
      } },
      { id: "loading", mock: { tab: canvas, siteReply: { site: "canvas", state: "loading", preference: "auto" } }, appearance: "loading", preview: true, exercise: async page => {
        const before = (await checkContract(page)).calls.length;
        await page.evaluate(() => { window.__popupMock.siteReply = { site: "canvas", state: "dark", preference: "auto" }; });
        await page.locator("#check-page").click(); await waitState(page, "dark");
        assert.equal((await checkContract(page)).calls.length, before + 1, "appearance retry makes exactly one status query");
      } },
      { id: "appearance-unavailable", mock: { tab: canvas, siteError: true }, appearance: "unavailable", preview: true, exercise: async page => {
        await page.evaluate(() => { window.__popupMock.siteError = false; }); await page.locator("#check-page").click(); await waitState(page, "dark");
      } },
      { id: "appearance-invalid", mock: { tab: canvas, siteReply: { site: "parking", state: "dark", preference: "auto" } }, appearance: "unavailable" },
      { id: "appearance-invalid-preference", mock: { tab: canvas, siteReply: { site: "canvas", state: "dark", preference: "invented" } }, appearance: "unavailable" },
      { id: "appearance-unknown-state", mock: { tab: canvas, siteReply: { site: "canvas", state: "invented", preference: "auto" } }, appearance: "unavailable" },
      { id: "tss-ready", mock: { tab: tss, scheduleReply: { ready: true } }, appearance: "dark", schedule: "ready", host: "tss.ucsd.edu", name: "TSS", preview: true, exercise: async page => {
        await page.locator("#open-week").click(); assert.equal(await page.evaluate(() => window.__closed), true);
      } },
      { id: "tss-waiting", mock: { tab: tss, scheduleReply: { ready: false } }, appearance: "dark", schedule: "waiting", preview: true, exercise: async page => {
        const before = (await checkContract(page)).calls.length;
        await page.evaluate(() => { window.__popupMock.scheduleReply = { ready: true }; }); await page.locator("#check-schedule").click();
        await page.waitForFunction(() => document.querySelector("#status").dataset.state === "ready");
        assert.equal((await checkContract(page)).calls.length, before + 1, "schedule retry makes one readiness query only");
      } },
      { id: "tss-unavailable", mock: { tab: tss, scheduleError: true }, appearance: "dark", schedule: "unavailable", preview: true, exercise: async page => {
        await page.evaluate(() => { window.__popupMock.scheduleError = false; window.__popupMock.scheduleReply = { ready: false }; });
        await page.locator("#check-schedule").click(); await page.waitForFunction(() => document.querySelector("#status").dataset.state === "waiting");
      } },
      { id: "tss-both-unavailable", mock: { tab: tss, siteError: true, scheduleError: true }, appearance: "unavailable", schedule: "unavailable", preview: true },
      { id: "tss-invalid", mock: { tab: tss, scheduleReply: { ready: "true" } }, appearance: "dark", schedule: "unavailable" },
      { id: "tss-open-waiting", mock: { tab: tss, openReply: { waiting: true } }, appearance: "dark", schedule: "ready", exercise: async page => {
        await page.locator("#open-week").click(); assert.equal(await page.locator("#status").getAttribute("data-state"), "waiting"); assert.equal(await page.locator("#open-week").isVisible(), false); assert.equal(await page.evaluate(() => Boolean(window.__closed)), false);
      } },
      { id: "tss-open-error", mock: { tab: tss, openError: true }, appearance: "dark", schedule: "ready", exercise: async page => {
        await page.locator("#open-week").click(); assert.equal(await page.locator("#status").getAttribute("data-state"), "unavailable"); assert.equal(await page.evaluate(() => document.activeElement.id), "check-schedule", "failed opening moves keyboard focus to the available retry"); assert.equal(await page.evaluate(() => Boolean(window.__closed)), false);
      } },
      { id: "tss-open-invalid", mock: { tab: tss, openReply: { opened: "yes" } }, appearance: "dark", schedule: "ready", exercise: async page => {
        await page.locator("#open-week").click(); assert.equal(await page.locator("#status").getAttribute("data-state"), "error"); assert.equal(await page.evaluate(() => document.activeElement.id), "check-schedule"); assert.equal(await page.evaluate(() => Boolean(window.__closed)), false);
      } }
    ];
    for (const locale of ["en-US", "zh-CN"]) {
      for (const item of cases) { try { await runCase(browser, origin, locale, item); } catch (error) { console.error(`Failed synthetic popup case: ${locale}/${item.id}`); throw error; } }
      console.log(`${locale} state matrix passed (${cases.length} states), max height ${Math.max(...heights)}px. Checking category focus and live synchronization.`);
      await checkSynchronization(browser, origin, locale);
      await checkPendingFocus(browser, origin, locale);
      await checkPendingHash(browser, origin, locale);
      console.log(`${locale} popup state matrix passed (${cases.length} states), settings/system/language sync, category deep links and pending keyboard focus. Max measured popup height so far: ${Math.max(...heights)}px.`);
    }
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
