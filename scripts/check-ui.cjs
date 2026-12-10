// 可选浏览器回归：使用外部已有的 Playwright，不给插件添加运行依赖。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const { catalogFor, getMessage } = require("../tests/helpers/i18n.cjs");
const root = path.join(__dirname, "..");
const fixture = JSON.parse(fs.readFileSync(path.join(root, "fixtures/term-events.json"), "utf8"));
const scripts = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).content_scripts.find(script => script.world !== "MAIN").js;
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].slice(1);
  if (scripts.includes(file) || ["popup/popup.html", "popup/popup.js"].includes(file)) {
    res.setHeader("Content-Type", file.endsWith("js") ? "text/javascript" : "text/html");
    res.end(fs.readFileSync(path.join(root, "extension", file)));
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><meta charset="utf-8"><title>TritonCal fixture preview</title><body style="background:#f5f7fa">${scripts.map(file => `<script src="/${file}"></script>`).join("")}</body>`);
  }
});

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({
      ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}),
      headless: true,
      args: ["--disable-features=OverlayScrollbar"]
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const locale of ["en-US", "zh-CN"]) {
    const catalog = catalogFor(locale);
    const t = (key, ...values) => getMessage(catalog, key, values);
    const output = path.join(root, "out/i18n", locale);
    fs.mkdirSync(output, { recursive: true });
    const context = await browser.newContext({ locale, colorScheme: "light", viewport: { width: 1366, height: 900 } });
    const preferences = {};
    await context.exposeBinding("__getPreferences", () => ({ ...preferences }));
    await context.exposeBinding("__setPreferences", async (_, values) => {
      const changes = {};
      for (const [key, value] of Object.entries(values)) {
        changes[key] = { oldValue: preferences[key], newValue: value };
        preferences[key] = value;
      }
      await Promise.all(context.pages().map(tab => tab.evaluate(changes => {
        window.__storageListeners?.forEach(listener => listener(changes, "local"));
      }, changes)));
    });
    // 仅测试环境打开 Shadow DOM 以量测布局；发行代码保留 closed。
    await context.addInitScript(({ locale, catalog }) => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: "open" }); };
      window.__listeners = [];
      window.__messages = [];
      window.__storageListeners = [];
      window.chrome = { i18n: {
        getUILanguage: () => locale,
        getMessage: (key, values = []) => catalog[key]?.message.replace(/\$([a-z0-9_]+)\$/gi, (_, name) =>
          (catalog[key].placeholders?.[name.toLowerCase()]?.content ?? "").replace(/\$([1-9])/g, (_, index) => String(values[Number(index) - 1] ?? ""))) ?? ""
      }, storage: {
        local: { get: () => window.__getPreferences(), set: values => window.__setPreferences(values) },
        onChanged: { addListener: listener => window.__storageListeners.push(listener) }
      }, runtime: { onMessage: { addListener(fn) { window.__listeners.push(fn); } } }, tabs: {
        async query() { return [{ id: 1, url: new URLSearchParams(location.search).get("tab") || "https://tss.ucsd.edu/fiori" }]; },
        async sendMessage(id, message) { window.__messages.push(message); return window.__popupResponse ?? { opened: true }; }
      } };
      window.close = () => { window.__closed = true; };
    }, { locale, catalog });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin);
    await page.waitForFunction(() => window.TritonCalI18n && document.getElementById("tritoncal-week-root"));
    assert.equal(await page.locator("#tritoncal-extension-root").count(), 0, "no floating entry is added to TSS");
    assert.equal(await page.evaluate(() => TritonCalI18n.locale()), locale, "default language follows the browser");
    const send = message => page.evaluate(message => new Promise(resolve => window.__listeners[0](message, {}, resolve)), message);
    assert.deepEqual(await send({ type: "tritoncal:open-week-view" }), { waiting: true });
    async function capture(events = fixture) {
      await page.evaluate(events => {
        const results = events.map((event, index) => ({
          EventId: String(index), EventDate: `/Date(${Date.parse(event.date)})/`,
          StartTime: `PT${event.start.slice(0, 2)}H${event.start.slice(3)}M00S`,
          EndTime: `PT${event.end.slice(0, 2)}H${event.end.slice(3)}M00S`,
          EventName: event.name, CourseName: event.title, Room: event.room, EventIsExam: event.isExam
        }));
        window.postMessage({ channel: "tritoncal:timetable:v1", url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results } }) }, location.origin);
      }, events);
      await page.waitForFunction(count => {
        let latest;
        window.__listeners[0]({ type: "tritoncal:get-timetable" }, {}, result => { latest = result; });
        return latest?.events?.length === count;
      }, events.length);
    }
    await capture();
    assert.deepEqual(await send({ type: "tritoncal:open-week-view" }), { opened: true });
    const view = page.locator("#tritoncal-week-root");
    assert.equal(await view.locator(".language-select").inputValue(), "auto");
    assert.equal(await view.getAttribute("data-theme"), "light");
    assert.equal(await view.locator(".theme-select").inputValue(), "auto");
    assert.equal(preferences["tritoncal:theme"], undefined, "inferred theme is not persisted");
    assert.equal(await view.locator(".event").count(), 13);
    await page.screenshot({ path: path.join(output, "typical-default.png") });
    // 从真正的导出按钮下载，确保当前视图筛选不会丢掉已读取的日期。
    const [calendarDownload] = await Promise.all([
      page.waitForEvent("download"),
      view.getByRole("button", { name: t("exportIcs", fixture.length), exact: true }).click()
    ]);
    assert.equal(calendarDownload.suggestedFilename(), "tritoncal-courses.ics");
    const calendarPath = path.join(output, "fixture-courses.ics");
    await calendarDownload.saveAs(calendarPath);
    assert.equal((fs.readFileSync(calendarPath, "utf8").match(/BEGIN:VEVENT\r\n/g) || []).length, fixture.length);
    const [offlineDownload] = await Promise.all([
      page.waitForEvent("download"),
      view.getByRole("button", { name: t("exportOffline"), exact: true }).click()
    ]);
    assert.equal(offlineDownload.suggestedFilename(), "tritoncal-offline.html");
    const offlinePath = path.join(output, "fixture-offline.html");
    await offlineDownload.saveAs(offlinePath);
    const downloadedHtml = fs.readFileSync(offlinePath, "utf8");
    // 系统切换即时生效；手动模式优先并同步到另一个视图，不改变 TSS 页面本身。
    const themePopup = await context.newPage();
    await themePopup.goto(`${origin}/popup/popup.html`);
    await themePopup.locator("#theme-select").waitFor();
    const pageBackground = await page.locator("body").evaluate(node => getComputedStyle(node).backgroundColor);
    await page.emulateMedia({ colorScheme: "dark" });
    await themePopup.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.getElementById("tritoncal-week-root").dataset.theme === "dark");
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.equal(await view.locator(".shell").evaluate(node => getComputedStyle(node).colorScheme), "dark");
    assert.equal(await themePopup.locator("#theme-select").inputValue(), "auto");
    assert.equal(await page.locator("body").evaluate(node => getComputedStyle(node).backgroundColor), pageBackground);
    assert.equal(await page.locator("html").getAttribute("data-theme"), null);
    const contrast = await view.evaluate(host => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d");
      const rgb = value => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const luminance = values => values.map(v => {
        const n = v / 255;
        return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
      }).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
      return [...host.shadowRoot.querySelectorAll(".shell, .event, .export-button.primary")].map(node => {
        const css = getComputedStyle(node);
        const a = luminance(rgb(css.color)), b = luminance(rgb(css.backgroundColor));
        return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      });
    });
    assert.ok(contrast.every(value => value >= 4.5), `dark text contrast: ${contrast.join(", ")}`);
    await page.screenshot({ path: path.join(output, "typical-dark.png") });
    await themePopup.locator("body").screenshot({ path: path.join(output, "popup-dark.png") });
    await themePopup.locator("#theme-select").selectOption("light");
    await page.waitForFunction(() => document.getElementById("tritoncal-week-root").dataset.theme === "light");
    await page.emulateMedia({ colorScheme: "light" });
    await page.emulateMedia({ colorScheme: "dark" });
    assert.equal(await view.getAttribute("data-theme"), "light", "manual light survives a dark system");
    await view.locator(".theme-select").selectOption("dark");
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    await themePopup.reload();
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.equal(await themePopup.locator("#theme-select").inputValue(), "dark");
    const manualThemeHtml = await page.evaluate(events => TritonCalOffline.generateOfflineHtml(events), fixture);
    assert.ok(manualThemeHtml.includes('data-theme="dark"'));
    await themePopup.locator("#theme-select").selectOption("auto");
    await page.waitForFunction(() => document.getElementById("tritoncal-week-root").shadowRoot.querySelector(".theme-select").value === "auto");
    await page.emulateMedia({ colorScheme: "light" });
    await themePopup.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.getElementById("tritoncal-week-root").dataset.theme === "light");
    assert.equal(preferences["tritoncal:theme"], "auto");
    await themePopup.close();
    assert.deepEqual(await view.locator(".day-title").allTextContents(), locale === "en-US" ? ["Mon", "Tue", "Wed", "Thu", "Fri"] : ["周一", "周二", "周三", "周四", "周五"]);
    assert.equal(await view.getByRole("button", { name: /上周|下周|本周/ }).count(), 0);
    const first = await view.locator(".hour-label").first().boundingBox();
    const header = await view.locator(".corner").boundingBox();
    assert.ok(first.y >= header.y + header.height, "first hour must sit below sticky header");
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)), "cards must show complete text");
    const courseBorder = await view.locator(".event").first().evaluate(node => node.style.borderColor);
    await view.getByRole("button", { name: t("mono"), exact: true }).click();
    await view.getByRole("button", { name: t("swatchLabel", t("lavender")), exact: true }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem("tritoncal:mono-color")), "#8c80ac");
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.style.borderColor === "rgb(140, 128, 172)")));
    await view.getByLabel(t("customColor")).fill("#386a59");
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(56, 106, 89)");
    await view.getByRole("button", { name: t("courseColors"), exact: true }).click();
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), courseBorder);
    await page.reload();
    await capture();
    await send({ type: "tritoncal:open-week-view" });
    await view.getByRole("button", { name: t("mono"), exact: true }).click();
    assert.equal(await view.getByLabel(t("customColor")).inputValue(), "#386a59");
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(56, 106, 89)");
    await page.screenshot({ path: path.join(output, "typical.png") });
    await view.locator(".scroll").evaluate(node => { node.scrollTop = node.scrollHeight; });
    const last = await view.locator(".hour-label").last().boundingBox();
    const scroll = await view.locator(".scroll").boundingBox();
    assert.ok(last.y + last.height <= scroll.y + scroll.height, "last hour must be fully visible at bottom");
    await view.getByRole("button", { name: t("final"), exact: true }).click();
    assert.equal(await view.locator(".event").count(), 2);
    assert.equal(await view.locator(".day-title").count(), 6);
    const dateLabel = date => new Intl.DateTimeFormat(locale, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }).format(new Date(date + "T12:00:00Z"));
    assert.equal(await view.locator(".range").textContent(), t("finalRange", dateLabel("2026-12-07"), dateLabel("2026-12-12"), 2));
    assert.ok((await view.locator(".event strong").allTextContents()).every(text => text.includes(t("exam"))));
    await page.screenshot({ path: path.join(output, "final.png") });
    // 回归真实故障：日期与时间已存在，但 TSS 将期末的考试标记写成 false。
    await capture(fixture.map(event => ({ ...event, isExam: false })));
    assert.equal(await view.locator(".event").count(), 2);
    assert.ok((await view.locator(".event strong").allTextContents()).every(text => text.includes(t("finalEvent"))));
    assert.ok((await view.locator(".note").textContent()).includes(t("unmarkedNote", 2)));
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    await page.screenshot({ path: path.join(output, "final-unmarked.png") });
    if (locale === "en-US") assert.doesNotMatch(await view.innerText(), /\p{Script=Han}/u);
    // 手动选择覆盖浏览器默认语言，课表和工具栏同步；可随时恢复跟随浏览器。
    const otherLocale = locale === "en-US" ? "zh-CN" : "en-US";
    const otherT = (key, ...values) => getMessage(catalogFor(otherLocale), key, values);
    const languagePopup = await context.newPage();
    await languagePopup.goto(`${origin}/popup/popup.html?tab=https://example.com`);
    await languagePopup.getByRole("combobox", { name: t("interfaceLanguage"), exact: true }).waitFor();
    await view.locator(".language-select").focus();
    await view.locator(".language-select").selectOption(otherLocale === "en-US" ? "en" : "zh_CN");
    await view.getByRole("button", { name: otherT("typical"), exact: true }).waitFor();
    await languagePopup.getByRole("combobox", { name: otherT("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await view.locator(".event").count(), 2);
    assert.equal(await view.locator(".language-select").evaluate(select => select.getRootNode().activeElement === select), true);
    assert.equal(await languagePopup.locator("#status").textContent(), otherT("openTss"));
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(56, 106, 89)");
    const switchedHtml = await page.evaluate(events => TritonCalOffline.generateOfflineHtml(events), fixture);
    assert.ok(switchedHtml.includes(`<html lang="${otherLocale}"`));
    await page.screenshot({ path: path.join(output, "switched-final.png") });
    await languagePopup.reload();
    await languagePopup.getByRole("combobox", { name: otherT("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await languagePopup.locator("#language-select").inputValue(), otherLocale === "en-US" ? "en" : "zh_CN");
    await languagePopup.locator("#language-select").selectOption("auto");
    await view.getByRole("button", { name: t("typical"), exact: true }).waitFor();
    assert.equal(await view.locator(".language-select").inputValue(), "auto");
    assert.equal(preferences["tritoncal:language"], "auto");
    await languagePopup.reload();
    await languagePopup.getByRole("combobox", { name: t("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await languagePopup.locator("#language-select").inputValue(), "auto");
    await languagePopup.close();
    // 键盘焦点始终留在对话框内，Escape 可以退出，再次打开仍可用。
    await view.locator(".language-select").focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await view.evaluate(host => host.shadowRoot.activeElement.dataset.focus), "offline");
    await page.keyboard.press("Tab");
    assert.equal(await view.evaluate(host => host.shadowRoot.activeElement.dataset.focus), "language");
    await page.keyboard.press("Escape");
    assert.equal(await view.isVisible(), false);
    await send({ type: "tritoncal:open-week-view" });
    // 同一套布局在窄屏下仍能读全课程文本。
    await page.setViewportSize({ width: 600, height: 800 });
    await view.getByRole("button", { name: t("typical"), exact: true }).click();
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    await page.screenshot({ path: path.join(output, "narrow.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    assert.ok(await view.locator("header").evaluate(node => node.scrollWidth <= node.clientWidth), "header controls fit a narrow screen");
    await page.screenshot({ path: path.join(output, "mobile.png") });
    // 弹窗覆盖成功、等待数据、非 TSS 与连接失败四条用户路径。
    const popup = await context.newPage();
    await popup.goto(`${origin}/popup/popup.html`);
    await popup.getByText(t("popupHint"), { exact: true }).waitFor();
    await popup.locator("body").screenshot({ path: path.join(output, "popup-ready.png") });
    await popup.getByRole("button", { name: t("openWeek") }).click();
    assert.deepEqual(await popup.evaluate(() => window.__messages), [{ type: "tritoncal:open-week-view" }]);
    assert.equal(await popup.evaluate(() => window.__closed), true);
    await popup.reload();
    await popup.evaluate(() => { window.__popupResponse = { waiting: true }; });
    await popup.getByRole("button", { name: t("openWeek") }).click();
    assert.equal(await popup.locator("#status").textContent(), t("waitingRetry"));
    await popup.screenshot({ path: path.join(output, "popup.png") });
    await popup.locator("body").screenshot({ path: path.join(output, "popup-card.png") });
    assert.equal(await popup.evaluate(() => Boolean(window.__closed)), false);
    await popup.goto(`${origin}/popup/popup.html?tab=https://example.com`);
    assert.equal(await popup.locator("#open-week").isVisible(), false);
    assert.equal(await popup.locator("#status").textContent(), t("openTss"));
    await popup.goto(`${origin}/popup/popup.html`);
    await popup.evaluate(() => { chrome.tabs.sendMessage = async () => { throw Error("No receiver"); }; });
    await popup.getByRole("button", { name: t("openWeek") }).click();
    assert.equal(await popup.locator("#status").textContent(), t("openError"));
    // 导出的文件在没有扩展 API、禁止网络的浏览器环境中独立运行。
    const html = downloadedHtml;
    const offlineContext = await browser.newContext({ locale: locale === "en-US" ? "zh-CN" : "en-US", colorScheme: "dark" });
    await offlineContext.route("**/*", route => route.abort());
    const offline = await offlineContext.newPage();
    offline.on("pageerror", error => errors.push(error.message));
    await offline.setContent(html);
    assert.equal(await offline.locator("html").getAttribute("data-theme"), "auto");
    assert.equal(await offline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "dark", "automatic export follows the receiving device");
    await offline.emulateMedia({ colorScheme: "light" });
    assert.equal(await offline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "light");
    await offline.locator("#theme-select").selectOption("dark");
    assert.equal(await offline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "dark");
    await offline.emulateMedia({ colorScheme: "dark" });
    await offline.emulateMedia({ colorScheme: "light" });
    assert.equal(await offline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "dark", "manual offline theme is respected");
    await offline.screenshot({ path: path.join(output, "offline-dark.png") });
    await offline.locator("#theme-select").selectOption("light");
    assert.equal(await offline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "light");
    await offline.locator("#theme-select").selectOption("auto");
    const manualOffline = await offlineContext.newPage();
    await manualOffline.emulateMedia({ colorScheme: "light" });
    await manualOffline.setContent(manualThemeHtml);
    assert.equal(await manualOffline.locator("#theme-select").inputValue(), "dark");
    assert.equal(await manualOffline.locator("body").evaluate(node => getComputedStyle(node).colorScheme), "dark", "manual preference survives export");
    await manualOffline.close();
    assert.equal(await offline.title(), t("offlineTitle"));
    assert.equal(await offline.locator("html").getAttribute("lang"), locale);
    assert.ok((await offline.locator("#source").textContent()).includes(String(fixture.length)));
    assert.doesNotMatch(await offline.locator("#range").textContent(), /undefined|\{[1-3]\}/);
    const initialRange = await offline.locator("#range").textContent();
    await offline.getByRole("button", { name: t("nextWeek") }).click();
    assert.notEqual(await offline.locator("#range").textContent(), initialRange);
    await offline.getByRole("button", { name: t("previousWeek") }).click();
    assert.equal(await offline.locator("#range").textContent(), initialRange);
    await offline.getByRole("button", { name: t("mono"), exact: true }).click();
    assert.equal(await offline.locator("body").getAttribute("data-mode"), "mono");
    if (locale === "en-US") assert.doesNotMatch(await offline.locator("body").innerText(), /\p{Script=Han}/u);
    await offline.screenshot({ path: path.join(output, "offline.png") });
    await offlineContext.close();
    // 存储被浏览器禁止时，选色仍能工作；空考试数据不画伪考试。
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => { throw new DOMException("Blocked", "SecurityError"); };
      Storage.prototype.setItem = () => { throw new DOMException("Blocked", "SecurityError"); };
    });
    await page.reload();
    await capture();
    await send({ type: "tritoncal:open-week-view" });
    await view.getByRole("button", { name: t("mono"), exact: true }).click();
    await view.getByRole("button", { name: t("swatchLabel", t("rose")), exact: true }).click();
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(165, 121, 149)");
    await page.evaluate(() => window.postMessage({ channel: "tritoncal:timetable:v1", url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: [] } }) }, location.origin));
    await view.getByRole("button", { name: t("final"), exact: true }).click();
    await view.getByText(t("finalEmpty"), { exact: true }).waitFor();
    assert.equal(await view.locator(".event").count(), 0);
    assert.equal(await view.locator(".day-title").count(), 0);
    assert.deepEqual(errors, []);
    console.log(`${locale} UI checks passed: system/light/dark themes, live system changes, manual overrides, dark contrast, language sync, keyboard navigation, responsive layouts, exports and popup paths.`);
    await context.close();
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
