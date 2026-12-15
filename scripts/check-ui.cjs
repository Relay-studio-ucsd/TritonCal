// 可选浏览器回归：使用外部已有的 Playwright，不给插件添加运行依赖。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const { catalogFor, getMessage } = require("../tests/helpers/i18n.cjs");
const { installFixtureChrome } = require("./site-theme-fixtures.cjs");
const root = path.join(__dirname, "..");
const fixture = JSON.parse(fs.readFileSync(path.join(root, "fixtures/term-events.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"));
const scripts = manifest.content_scripts.find(script => script.js.includes("sites/tss/content.js")).js;
const siteThemeEntry = manifest.content_scripts.find(script => script.css?.includes("sites/tss/site-theme.css"));
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].slice(1).replace(/^extension\//, "");
  if (file === "fixtures/tss-ui.html") {
    res.setHeader("Content-Type", "text/html");
    res.end(fs.readFileSync(path.join(root, file)));
  } else if (scripts.includes(file) || ["popup/popup.html", "popup/popup.js", "options/options.html", "options/options.js", "shared/site-preferences.js"].includes(file)) {
    res.setHeader("Content-Type", file.endsWith("js") ? "text/javascript" : "text/html");
    res.end(fs.readFileSync(path.join(root, "extension", file)));
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><meta charset="utf-8"><title>TritonCal fixture preview</title><body style="background:#f5f7fa">${scripts.map(file => `<script src="/${file}"></script>`).join("")}</body>`);
  }
});

// 等真实设置页的偏好加载与标签渲染完成，再执行交互。
async function waitForSettings(settings) {
  await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
  await settings.locator("#theme-select").waitFor();
}

// 首帧及每层加载外壳都采样，不能只凭 html 背景判断没有白屏。
async function checkLoadingStages(browser, origin) {
  const output = path.join(root, "out/i18n/loading");
  fs.mkdirSync(output, { recursive: true });
  const themeCss = fs.readFileSync(path.join(root, "extension", siteThemeEntry.css[0]), "utf8");
  const readScript = file => fs.readFileSync(path.join(root, "extension", file), "utf8");
  const captureIndex = manifest.content_scripts.findIndex(entry => entry.world === "MAIN");
  const themeIndex = manifest.content_scripts.indexOf(siteThemeEntry);
  const timetableIndex = manifest.content_scripts.findIndex(entry => entry.js.includes("sites/tss/content.js"));
  assert.ok(captureIndex < themeIndex && themeIndex < timetableIndex, "the root theme starts before the timetable UI");
  const layerIds = ["navigationBar-shellArea", "sample-loading-block", "sample-fe-placeholder", "sample-fe-header", "sample-fe-content", "sample-fe-card", "sample-fe-text", "sample-fe-action", "sample-fe-vertical", "sample-fe-avatar", "sample-fe-donut", "sample-fe-chart-vert", "sample-fe-chart-hor"];
  const productHomeIds = ["sample-php-placeholder", "sample-php-header", "sample-php-content", "sample-php-card-1", "sample-php-card-2", "sample-php-card-3", "sample-php-card-4", "sample-php-card-header", "sample-php-text", "sample-php-action", "sample-php-vertical", "sample-php-avatar", "sample-php-donut", "sample-php-chart-vert", "sample-php-chart-hor"];
  layerIds.push(...productHomeIds);
  const shimmerIds = ["sample-fe-text", "sample-fe-action", "sample-fe-vertical", "sample-fe-avatar", "sample-fe-donut", "sample-php-text", "sample-php-action", "sample-php-vertical", "sample-php-avatar", "sample-php-donut"];
  const chartPseudos = [["sample-fe-chart-vert", "before"], ["sample-fe-chart-hor", "after"], ["sample-php-chart-vert", "before"], ["sample-php-chart-hor", "after"]];
  const rgb = value => { const channels = value.match(/[\d.]+/g)?.map(Number); return channels?.length >= 3 ? [...channels.slice(0, 3), channels[3] ?? 1] : null; };
  const over = (front, back) => front.slice(0, 3).map((channel, i) => channel * front[3] + back[i] * (1 - front[3]));
  const luminance = channels => channels.slice(0, 3).map(channel => { const n = channel / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }).reduce((total, value, i) => total + value * [.2126, .7152, .0722][i], 0);
  function assertDarkLayers(frame, required, label) {
    for (const id of required) {
      const layer = frame.layers[id];
      assert.ok(layer, `${label}: loading layer ${id} is present`);
      for (const [part, paint] of [["element", layer], ...["before", "after"].filter(name => layer[name].painted).map(name => [name, layer[name]])]) {
        assert.ok(luminance(paint.effectiveBackground) < .25, `${label}: ${id} ${part} has a light loading background ${paint.background} over ${JSON.stringify(paint.effectiveBackground)}`);
        for (const colour of paint.backgroundImage.match(/rgba?\([^)]*\)/g) || []) assert.ok(luminance(over(rgb(colour), paint.effectiveBackground)) < .25, `${label}: ${id} ${part} shimmer contains a light stop ${colour}`);
        for (const colour of paint.borders) assert.ok(luminance(over(rgb(colour), paint.effectiveBackground)) < .25, `${label}: ${id} ${part} has a light loading border`);
      }
    }
  }
  function assertOriginalLayers(frame, required, label) {
    for (const id of required) {
      const layer = frame.layers[id];
      assert.ok(layer, `${label}: original layer ${id} remains present`);
      const expected = id === "sample-loading-block" ? "rgba(245, 246, 247, 0.72)" : shimmerIds.includes(id) ? "rgb(204, 204, 204)" : id.includes("chart-") ? "rgba(0, 0, 0, 0)" : id === "sample-php-card-header" ? "rgb(234, 236, 238)" : id === "sample-php-placeholder" && !["late-css", "resolved", "ready"].includes(frame.phase) ? "rgb(245, 247, 250)" : "rgb(255, 255, 255)";
      assert.equal(layer.background, expected, `${label}: original ${id} colour is restored`);
    }
    for (const [id, pseudo] of chartPseudos) {
      const paint = frame.layers[id][pseudo];
      assert.equal(paint.background, "rgb(204, 204, 204)", `${label}: original chart pseudo background`);
      assert.match(paint.backgroundImage, /rgb\(153, 153, 153\)/, `${label}: original grey shimmer is restored`);
    }
  }
  function layoutSignature(frame) {
    return Object.fromEntries(Object.entries(frame.layers).map(([id, layer]) => [id, [layer.layout, layer.before.layout, layer.after.layout]]));
  }
  function paintSignature(frame) {
    const paint = layer => ({ background: layer.background, backgroundImage: layer.backgroundImage, effectiveBackground: layer.effectiveBackground, borders: layer.borders, content: layer.content });
    return { root: frame.rootBackground, body: frame.bodyBackground, layers: Object.fromEntries(Object.entries(frame.layers).map(([id, layer]) => [id, [paint(layer), paint(layer.before), paint(layer.after)]])) };
  }
  const cases = [
    { id: "auto-dark", system: "dark", saved: {}, marker: "dark" },
    { id: "auto-dark-no-php-root", system: "dark", saved: {}, marker: "dark", standaloneHome: true },
    { id: "manual-light", system: "dark", saved: { "tritoncal:theme": "light" }, marker: "light" },
    { id: "manual-dark", system: "light", saved: { "tritoncal:theme": "dark" }, marker: "dark" },
    { id: "site-off", system: "dark", saved: { "tritoncal:siteTheme:tss": false }, marker: null }
  ];
  for (const item of cases) {
    const context = await browser.newContext({ colorScheme: item.system, viewport: { width: 1100, height: 760 } });
    const requests = [], errors = [];
    try {
      await context.route("**/*", route => {
        if (route.request().url().startsWith(`${origin}/`)) return route.continue();
        requests.push(route.request().url()); return route.abort();
      });
      await context.addInitScript(({ saved, css, sources, ids }) => {
        const pending = [], listeners = [];
        window.__loadingSamples = [];
        window.__releaseLoadingStorage = () => pending.splice(0).forEach(resolve => resolve({ ...saved }));
        window.chrome = { storage: { local: { get: () => new Promise(resolve => pending.push(resolve)), set: async () => {} }, onChanged: { addListener: listener => listeners.push(listener) } } };
        const style = document.createElement("style");
        style.id = "tritoncal-loading-test-theme"; style.textContent = css;
        const install = () => { if (!document.documentElement) return false; document.documentElement.prepend(style); return true; };
        if (!install()) { const roots = new MutationObserver(() => { if (install()) roots.disconnect(); }); roots.observe(document, { childList: true }); }
        (0, eval)(sources[0]); (0, eval)(sources[1]);
        window.TritonCalSitePreferences.forUrl = () => "tss"; // Only the localhost resolver is stubbed.
        (0, eval)(sources[2]);
        const rgba = value => { const parts = value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return [...parts.slice(0, 3), parts[3] ?? 1]; };
        const blend = (front, back) => front.slice(0, 3).map((value, i) => value * front[3] + back[i] * (1 - front[3]));
        function background(node) { return node ? blend(rgba(getComputedStyle(node).backgroundColor), background(node.parentElement)) : [255, 255, 255]; }
        function paint(node, pseudo = null) {
          const computed = getComputedStyle(node, pseudo ? `::${pseudo}` : null);
          const base = pseudo ? background(node) : background(node.parentElement);
          const borders = ["Top", "Right", "Bottom", "Left"].filter(edge => parseFloat(computed[`border${edge}Width`]) > 0 && !["none", "hidden"].includes(computed[`border${edge}Style`])).map(edge => computed[`border${edge}Color`]);
          return {
            background: computed.backgroundColor, effectiveBackground: blend(rgba(computed.backgroundColor), base),
            backgroundImage: computed.backgroundImage, backgroundPosition: computed.backgroundPosition, borders, content: computed.content,
            painted: !pseudo || !["none", "normal"].includes(computed.content),
            layout: { display: computed.display, visibility: computed.visibility, opacity: computed.opacity, pointerEvents: computed.pointerEvents, position: computed.position, zIndex: computed.zIndex, width: computed.width, height: computed.height, animationName: computed.animationName, animationDuration: computed.animationDuration, animationIterationCount: computed.animationIterationCount, backgroundSize: computed.backgroundSize, backgroundRepeat: computed.backgroundRepeat, content: computed.content }
          };
        }
        window.__takeLoadingSample = time => {
          const root = document.documentElement;
          const surface = document.getElementById("fixture-loading-surface");
          return { time, phase: window.__tssLoadingFixture?.phase ?? "parser", marker: root?.getAttribute("data-tritoncal-site-theme"), rootBackground: root ? getComputedStyle(root).backgroundColor : null, bodyPresent: Boolean(document.body), bodyBackground: document.body ? getComputedStyle(document.body).backgroundColor : null, surfaceBackground: surface ? getComputedStyle(surface).backgroundColor : null, pendingReads: pending.length, layers: Object.fromEntries(ids.flatMap(id => { const node = document.getElementById(id); return node ? [[id, { ...paint(node), before: paint(node, "before"), after: paint(node, "after") }]] : []; })) };
        };
        function sample(time) {
          if (window.__stopLoadingSamples) return;
          if (document.documentElement && !window.__pauseLoadingSamples) window.__loadingSamples.push(window.__takeLoadingSample(time));
          requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      }, { saved: item.saved, css: themeCss, sources: siteThemeEntry.js.map(readScript), ids: layerIds });
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/fixtures/tss-ui.html?loading-fixture${item.standaloneHome ? "&loading-no-php-root" : ""}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.__loadingSamples?.length >= 3 && window.__tssLoadingFixture);
      const first = await page.evaluate(() => window.__loadingSamples.slice(0, 3));
      assert.equal(first[0].marker, item.system, `${item.id}: first observed frame follows the available system preference`);
      assert.ok(first.every(frame => frame.pendingReads === 2), `${item.id}: storage is still pending at the first frames`);
      assert.ok(first.some(frame => !frame.bodyPresent), `${item.id}: body is deliberately delayed`);
      if (item.system === "dark") assert.ok(first.every(frame => frame.rootBackground === "rgb(20, 27, 36)"), `${item.id}: initial root is dark`);
      await page.screenshot({ path: path.join(output, `${item.id}-root.png`) });
      for (const phase of ["body", "navigation", "placeholder", "product-home", "late-css"]) {
        await page.evaluate(phase => window.__tssLoadingFixture.advance(phase), phase);
        await page.waitForFunction(phase => window.__loadingSamples.filter(frame => frame.phase === phase).length >= 3, phase);
        const frames = await page.evaluate(phase => window.__loadingSamples.filter(frame => frame.phase === phase), phase);
        const placeholderPhase = ["placeholder", "product-home", "late-css"].includes(phase);
        const required = placeholderPhase ? layerIds.slice(1) : layerIds;
        assert.ok(frames.every(frame => frame.pendingReads === 2), `${item.id}: ${phase} precedes preference reads`);
        if (item.system === "dark") for (const frame of frames) assertDarkLayers(frame, required, `${item.id}/${phase}/frame${frame.time}`);
        else for (const frame of frames) assertOriginalLayers(frame, required, `${item.id}/${phase}`);
        if (phase === "body") await page.evaluate(ids => { window.__loadingOriginalNodes = Object.fromEntries(ids.map(id => [id, document.getElementById(id)])); }, layerIds);
        if (placeholderPhase) {
          for (const id of shimmerIds) {
            const states = frames.map(frame => frame.layers[id]);
            assert.ok(states.every(state => state.layout.animationName === "fixturePlaceholderShift" && state.layout.animationDuration === "1.8s" && state.layout.animationIterationCount === "infinite"), `${id}: shimmer keeps its animation`);
            assert.ok(new Set(states.map(state => state.backgroundPosition)).size > 1, `${id}: shimmer remains visibly animated across frames`);
          }
          for (const [id, pseudo] of chartPseudos) assert.ok(frames.every(frame => frame.layers[id][pseudo].layout.animationName === "fixturePlaceholderShift" && frame.layers[id][pseudo].painted), `${id}: chart pseudo remains present and animated`);
        }
        await page.screenshot({ path: path.join(output, `${item.id}-${phase}.png`) });
      }
      await page.evaluate(async () => { window.__tssLoadingFixture.phase = "resolved"; window.__releaseLoadingStorage(); await Promise.all([TritonCalTheme.ready, TritonCalSitePreferences.ready]); });
      await page.waitForFunction(() => window.__loadingSamples.filter(frame => frame.phase === "resolved").length >= 3);
      const resolved = await page.evaluate(() => window.__loadingSamples.filter(frame => frame.phase === "resolved"));
      for (const frame of resolved) {
        assert.equal(frame.marker, item.marker); assert.equal(frame.pendingReads, 0);
        if (item.marker === "dark") assertDarkLayers(frame, layerIds.slice(1), `${item.id}/resolved`);
        else assertOriginalLayers(frame, layerIds.slice(1), `${item.id}/resolved`);
      }
      await page.screenshot({ path: path.join(output, `${item.id}-resolved.png`) });
      await page.evaluate(() => window.__tssLoadingFixture.advance("ready"));
      await page.waitForFunction(() => window.__loadingSamples.filter(frame => frame.phase === "ready").length >= 3);
      const ready = await page.evaluate(() => window.__loadingSamples.filter(frame => frame.phase === "ready"));
      for (const frame of ready) {
        assert.equal(frame.surfaceBackground, null, "the temporary fullscreen fixture is gone at ready");
        if (item.marker === "dark") assertDarkLayers(frame, layerIds, `${item.id}/ready`); else assertOriginalLayers(frame, layerIds, `${item.id}/ready`);
      }
      assert.equal(await page.evaluate(ids => ids.every(id => document.getElementById(id) === window.__loadingOriginalNodes[id]), layerIds), true, "startup phase changes move the same nodes instead of replacing them");
      await page.screenshot({ path: path.join(output, `${item.id}-ready.png`) });
      const samples = await page.evaluate(() => { window.__stopLoadingSamples = true; return window.__loadingSamples; });
      fs.writeFileSync(path.join(output, `${item.id}-frames.json`), JSON.stringify(samples, null, 2) + "\n");
      // Compare to the same fake document with only the adapter stylesheet disabled.
      async function withoutAdapter() {
        await page.evaluate(() => { document.getElementById("tritoncal-loading-test-theme").sheet.disabled = true; });
        const original = await page.evaluate(() => window.__takeLoadingSample(performance.now()));
        await page.evaluate(() => { document.getElementById("tritoncal-loading-test-theme").sheet.disabled = false; });
        return original;
      }
      const active = await page.evaluate(() => window.__takeLoadingSample(performance.now()));
      const original = await withoutAdapter();
      assert.deepEqual(layoutSignature(active), layoutSignature(original), `${item.id}: colours do not alter geometry, visibility, pointer events or animations`);
      for (const mode of ["print", "forced-colors"]) {
        await page.emulateMedia(mode === "print" ? { media: "print" } : { media: "screen", forcedColors: "active" });
        const themed = await page.evaluate(() => window.__takeLoadingSample(performance.now()));
        const baseline = await withoutAdapter();
        assert.deepEqual(paintSignature(themed), paintSignature(baseline), `${item.id}/${mode}: adapter preserves original site/UA paints`);
        assert.deepEqual(layoutSignature(themed), layoutSignature(baseline), `${item.id}/${mode}: adapter preserves layout and animation`);
        assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).getPropertyValue("--tritoncal-tss-canvas").trim()), "");
        await page.screenshot({ path: path.join(output, `${item.id}-${mode}.png`) });
      }
      await page.emulateMedia({ media: "screen", forcedColors: "none" });
      if (item.marker === null) {
        await page.emulateMedia({ colorScheme: "light" }); await page.emulateMedia({ colorScheme: "dark" });
        assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), null);
        assertOriginalLayers(await page.evaluate(() => window.__takeLoadingSample(performance.now())), layerIds, "site-off after system changes");
      }
      assert.deepEqual(errors, []); assert.deepEqual(requests, []);
    } finally { await context.close(); }
  }
  console.log("TSS loading-phase checks passed: delayed shell navigation, Fiori Elements and Product Home placeholder families, four home card variants, animated skeletons/chart pseudos, late SAP CSS, stored light/dark/site-off restoration, original print/forced-colour paints, and unchanged layout/animation. Phase screenshots and frame samples: out/i18n/loading/.");
}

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
    await checkLoadingStages(browser, origin);
    if (process.env.TRITONCAL_LOADING_ONLY === "1" || process.argv.includes("--loading-only")) return;
    for (const locale of ["en-US", "zh-CN"]) {
    const catalog = catalogFor(locale);
    const t = (key, ...values) => getMessage(catalog, key, values);
    const output = path.join(root, "out/i18n", locale);
    fs.mkdirSync(output, { recursive: true });
    const context = await browser.newContext({ locale, timezoneId: "America/Los_Angeles", colorScheme: "light", viewport: { width: 1366, height: 900 } });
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
    // 仅测试环境打开 Shadow DOM；弹窗使用无页面内容的顶层状态协议。
    await context.addInitScript(installFixtureChrome, { locale, version: manifest.version, openShadow: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin);
    await page.waitForFunction(() => window.TritonCalI18n && document.getElementById("tritoncal-week-root"));
    assert.equal(await page.locator("#tritoncal-extension-root").count(), 0, "no floating entry is added to TSS");
    assert.equal(await page.evaluate(() => TritonCalI18n.locale()), locale, "default language follows the browser");
    const send = message => page.evaluate(message => new Promise(resolve => window.__listeners[0](message, {}, resolve)), message);
    assert.deepEqual(await send({ type: "tritoncal:open-week-view" }), { waiting: true });
    assert.deepEqual(await send({ type: "tritoncal:get-schedule-status" }), { ready: false }, "readiness exposes no timetable content before passive capture");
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
    assert.deepEqual(await send({ type: "tritoncal:get-schedule-status" }), { ready: true }, "readiness returns only a boolean after capture");
    assert.deepEqual(await send({ type: "tritoncal:open-week-view" }), { opened: true });
    const view = page.locator("#tritoncal-week-root");
    assert.equal(await view.locator(".language-select, .language-field").count(), 0, "export dialog has no language selector");
    assert.equal(await view.locator(".picture-canvas").getAttribute("data-theme"), "light");
    assert.equal(await view.locator(".theme-select").inputValue(), "light");
    assert.equal(preferences["tritoncal:theme"], undefined, "inferred theme is not persisted");
    assert.equal(await view.locator(".brand").textContent(), t("dialogTitle"));
    assert.equal(await view.locator(".brand-mark svg").count(), 1);
    assert.equal(await view.locator('[data-focus="style"]').inputValue(), "classic");
    assert.equal(await view.locator('[data-focus="time-mode"]').inputValue(), "compact");
    assert.equal(await view.locator(".event").count(), 13);
    await page.screenshot({ path: path.join(output, "classic-default.png") });
    await view.locator('[data-focus="style"]').selectOption("fiori");
    await page.screenshot({ path: path.join(output, "typical-default.png") });
    // 从真正的导出按钮下载，确保当前视图筛选不会丢掉已读取的日期。
    const [calendarDownload] = await Promise.all([
      page.waitForEvent("download"),
      view.getByRole("button", { name: t("exportIcs", fixture.length), exact: true }).click()
    ]);
    assert.equal(calendarDownload.suggestedFilename(), "tritoncal-fall-2026-schedule.ics");
    const calendarPath = path.join(output, "fixture-courses.ics");
    await calendarDownload.saveAs(calendarPath);
    assert.equal((fs.readFileSync(calendarPath, "utf8").match(/BEGIN:VEVENT\r\n/g) || []).length, fixture.length);
    const [offlineDownload] = await Promise.all([
      page.waitForEvent("download"),
      view.getByRole("button", { name: t("exportOffline"), exact: true }).click()
    ]);
    assert.equal(offlineDownload.suggestedFilename(), "tritoncal-fall-2026-schedule.html");
    const offlinePath = path.join(output, "fixture-offline.html");
    await offlineDownload.saveAs(offlinePath);
    const downloadedHtml = fs.readFileSync(offlinePath, "utf8");
    // 课表初始读取当前配色，之后是独立画面选择，不改写全局或 TSS 偏好。
    const themePopup = await context.newPage();
    await themePopup.goto(`${origin}/popup/popup.html`);
    const settings = await context.newPage();
    await settings.goto(`${origin}/extension/options/options.html`);
    await waitForSettings(settings);
    const pageBackground = await page.locator("body").evaluate(node => getComputedStyle(node).backgroundColor);
    await page.emulateMedia({ colorScheme: "dark" });
    await themePopup.emulateMedia({ colorScheme: "dark" });
    await settings.emulateMedia({ colorScheme: "dark" });
    assert.equal(await view.locator(".picture-canvas").getAttribute("data-theme"), "light", "picture default is a snapshot, not a live Auto option");
    await view.locator(".theme-select").selectOption("dark");
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.equal(await view.locator(".shell").evaluate(node => getComputedStyle(node).colorScheme), "dark");
    await settings.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.equal(await settings.locator("#theme-select").inputValue(), "auto");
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
    await settings.screenshot({ path: path.join(output, "settings-dark.png"), fullPage: true });
    await settings.locator("#theme-select").selectOption("light");
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "light");
    assert.equal(await view.locator(".picture-canvas").getAttribute("data-theme"), "dark", "global changes leave picture choice intact");
    await view.locator(".theme-select").selectOption("light");
    await page.emulateMedia({ colorScheme: "light" });
    await page.emulateMedia({ colorScheme: "dark" });
    assert.equal(await view.locator(".picture-canvas").getAttribute("data-theme"), "light", "manual light survives a dark system");
    await view.locator(".theme-select").selectOption("dark");
    assert.equal(await themePopup.locator('html').getAttribute('data-theme'),'light','picture appearance leaves global popup appearance unchanged');
    await settings.reload();
    await waitForSettings(settings);
    assert.equal(await settings.locator("#theme-select").inputValue(), "light");
    assert.equal(await settings.locator("#site-theme-tss").inputValue(), "global");
    await settings.locator("#theme-select").selectOption("dark");
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    const manualThemeHtml = await page.evaluate(events => TritonCalOffline.generateOfflineHtml(events), fixture);
    assert.ok(manualThemeHtml.includes('data-theme="dark"'));
    await settings.locator("#theme-select").selectOption("auto");
    await page.emulateMedia({ colorScheme: "light" });
    await themePopup.emulateMedia({ colorScheme: "light" });
    await settings.emulateMedia({ colorScheme: "light" });
    await themePopup.waitForFunction(() => document.documentElement.dataset.theme === "light");
    assert.equal(await view.locator(".picture-canvas").getAttribute("data-theme"), "dark", "artifact never switches to automatic mode");
    await view.locator(".theme-select").selectOption("light");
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
    await view.locator('[data-focus="style"]').selectOption("fiori");
    await view.getByRole("button", { name: t("mono"), exact: true }).click();
    assert.equal(await view.getByLabel(t("customColor")).inputValue(), "#386a59");
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(56, 106, 89)");
    await page.screenshot({ path: path.join(output, "typical.png") });
    const last = await view.locator(".hour-label").last().boundingBox();
    const scroll = await view.locator(".scroll").boundingBox();
    assert.ok(last.y + last.height <= scroll.y + scroll.height, "last hour must fit without scrolling");
    await view.locator('[data-focus="weekdays"]').selectOption("full");
    await view.getByRole("button", { name: t("final"), exact: true }).click();
    assert.equal(await view.locator(".final-disclaimer").textContent(), t("finalReliabilityNote"));
    assert.equal(await view.locator(".event").count(), 2);
    assert.equal(await view.locator(".day-title").count(), 6);
    const dateLabel = date => new Intl.DateTimeFormat(locale, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }).format(new Date(date + "T12:00:00Z"));
    assert.equal(await view.locator(".range").textContent(), t("finalRange", dateLabel("2026-12-07"), dateLabel("2026-12-12"), 2));
    const sourceFinalCards = await view.locator(".event").allTextContents();
    assert.deepEqual(await view.locator(".event strong").allTextContents(), ["CSE-101 Final", "TEST-999 Final"]);
    await page.screenshot({ path: path.join(output, "final.png") });
    // 回归真实故障：日期与时间已存在，但 TSS 将期末的考试标记写成 false。
    await capture(fixture.map(event => ({ ...event, isExam: false })));
    assert.equal(await view.locator(".event").count(), 2);
    assert.deepEqual(await view.locator(".event").allTextContents(), sourceFinalCards, "exam flags affect metadata and notes, not source course wording");
    assert.ok((await view.locator(".note").textContent()).includes(t("unmarkedNote", 2)));
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    await page.screenshot({ path: path.join(output, "final-unmarked.png") });
    if (locale === "en-US") assert.doesNotMatch(await view.innerText(), /\p{Script=Han}/u);
    // 手动选择覆盖浏览器默认语言，课表和工具栏同步；可随时恢复跟随浏览器。
    const otherLocale = locale === "en-US" ? "zh-CN" : "en-US";
    const otherT = (key, ...values) => getMessage(catalogFor(otherLocale), key, values);
    const languagePopup = await context.newPage();
    await languagePopup.goto(`${origin}/popup/popup.html?tab=https://example.com`);
    await settings.getByRole("combobox", { name: t("interfaceLanguage"), exact: true }).waitFor();
    await settings.locator("#language-select").focus();
    await settings.locator("#language-select").selectOption(otherLocale === "en-US" ? "en" : "zh_CN");
    await view.getByRole("button", { name: otherT("typical"), exact: true }).waitFor();
    assert.equal(await view.locator(".final-disclaimer").textContent(), otherT("finalReliabilityNote"), "reliability note follows interface language without changing source events");
    await settings.getByRole("combobox", { name: otherT("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await view.locator(".event").count(), 2);
    assert.deepEqual(await view.locator(".event").allTextContents(), sourceFinalCards, "changing interface language leaves course text untouched");
    assert.equal(await settings.locator("#language-select").evaluate(select => document.activeElement === select), true);
    assert.equal(await languagePopup.locator("#site-status").textContent(), otherT("popupSiteUnsupported"));
    assert.equal(await languagePopup.locator("#schedule-export-control").isVisible(), false);
    assert.equal(await view.locator(".event").first().evaluate(node => node.style.borderColor), "rgb(56, 106, 89)");
    const switchedHtml = await page.evaluate(events => TritonCalOffline.generateOfflineHtml(events), fixture);
    assert.ok(switchedHtml.includes(`<html lang="${otherLocale}"`));
    await page.screenshot({ path: path.join(output, "switched-final.png") });
    await settings.reload();
    await waitForSettings(settings);
    await settings.getByRole("combobox", { name: otherT("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await settings.locator("#language-select").inputValue(), otherLocale === "en-US" ? "en" : "zh_CN");
    await settings.locator("#language-select").selectOption("auto");
    await view.getByRole("button", { name: t("typical"), exact: true }).waitFor();
    assert.equal(await view.locator(".language-select, .language-field").count(), 0, "export dialog has no language selector");
    assert.equal(preferences["tritoncal:language"], "auto");
    await settings.reload();
    await waitForSettings(settings);
    await settings.getByRole("combobox", { name: t("interfaceLanguage"), exact: true }).waitFor();
    assert.equal(await settings.locator("#language-select").inputValue(), "auto");
    await languagePopup.close();
    await settings.close();
    // 键盘焦点始终留在对话框内，Escape 可以退出，再次打开仍可用。
    await view.locator(".close").focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await view.evaluate(host => host.shadowRoot.activeElement.dataset.focus), "timezone");
    await page.keyboard.press("Tab");
    assert.equal(await view.evaluate(host => host.shadowRoot.activeElement.dataset.focus), "close");
    await page.keyboard.press("Escape");
    assert.equal(await view.isVisible(), false);
    await send({ type: "tritoncal:open-week-view" });
    // 同一套布局在窄屏下仍能读全课程文本。
    await page.setViewportSize({ width: 600, height: 800 });
    await page.waitForFunction(() => { const host = document.getElementById("tritoncal-week-root"); const grid = host.shadowRoot.querySelector(".grid"), frame = grid.parentElement; const a = grid.getBoundingClientRect(), b = frame.getBoundingClientRect(); return a.right <= b.right + 1 && a.bottom <= b.bottom + 1 && [...grid.querySelectorAll(".event")].every(card => card.scrollHeight <= card.clientHeight + 1); });
    await view.getByRole("button", { name: t("typical"), exact: true }).click();
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    await page.screenshot({ path: path.join(output, "narrow.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => { const host = document.getElementById("tritoncal-week-root"); const grid = host.shadowRoot.querySelector(".grid"), frame = grid.parentElement; const a = grid.getBoundingClientRect(), b = frame.getBoundingClientRect(); return a.right <= b.right + 1 && a.bottom <= b.bottom + 1 && [...grid.querySelectorAll(".event")].every(card => card.scrollHeight <= card.clientHeight + 1); });
    assert.ok(await view.locator(".event").evaluateAll(cards => cards.every(card => card.scrollHeight <= card.clientHeight + 1)));
    assert.ok(await view.locator("header").evaluate(node => node.scrollWidth <= node.clientWidth), "header controls fit a narrow screen");
    await page.screenshot({ path: path.join(output, "mobile.png") });
    // 弹窗只控制功能开关，不再请求或执行课表操作。
    const popup = await context.newPage();
    await popup.goto(`${origin}/popup/popup.html`);
    await popup.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
    assert.equal(await popup.locator("#schedule-export").isChecked(), true);
    await popup.locator("#schedule-export").uncheck();
    assert.equal(preferences["tritoncal:feature:scheduleExport"], false);
    await popup.locator("#schedule-export").check();
    assert.equal(preferences["tritoncal:feature:scheduleExport"], true);
    assert.deepEqual(await popup.evaluate(() => window.__messages), [{ type: "tritoncal:get-site-status" }]);
    assert.equal(await popup.locator("#schedule-card, #open-week").count(), 0);
    assert.ok(await popup.locator("body").evaluate(node => node.scrollHeight <= 600));
    await popup.locator("body").screenshot({ path: path.join(output, "popup-ready.png") });
    await popup.goto(`${origin}/popup/popup.html?tab=https://example.com`);
    await popup.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
    assert.equal(await popup.locator("#page-controls").isVisible(), false);
    assert.equal(await popup.locator("#site-status").textContent(), t("popupSiteUnsupported"));
    assert.deepEqual(await popup.evaluate(() => window.__forbiddenTabActions), []);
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
    assert.deepEqual(await send({ type: "tritoncal:get-schedule-status" }), { ready: true }, "a valid empty capture remains ready without returning courses");
    assert.equal(await view.locator(".event").count(), 0);
    assert.equal(await view.locator(".day-title").count(), 0);
    // 同一份中英混合源数据在两种界面语言下生成完全相同的课程内容。
    const mixed = [
      {date:"2026-12-07",start:"10:00",end:"11:00",name:"TEST-ENG-LE (001)",title:"Original English title",room:"Example room",isExam:true},
      {date:"2026-12-08",start:"11:00",end:"12:00",name:"测试课-DI (002)",title:"读取的中文课名",room:"教室 · Salle 108",isExam:true}
    ];
    await capture(mixed);
    await view.locator('[data-focus="style"]').selectOption("fiori");
    const courseText = await view.locator(".event").allTextContents();
    assert.ok(courseText.some(text => text.includes("读取的中文课名")));
    const snapshot = () => page.evaluate(() => {
      let latest; window.__listeners[0]({type:"tritoncal:get-timetable"},{},value => {latest=value;});
      return {ics:TritonCalIcs.generateCalendar(latest.events,{now:new Date("2026-12-11T00:00:00Z")}),html:TritonCalOffline.generateOfflineHtml(latest.events)};
    });
    const before = await snapshot();
    await page.evaluate(value => TritonCalI18n.setLanguage(value), locale === "en-US" ? "zh_CN" : "en");
    assert.deepEqual(await view.locator(".event").allTextContents(), courseText);
    const after = await snapshot();
    assert.equal(after.ics, before.ics, "the generated calendar is independent of the interface language");
    const mixedOffline = await browser.newContext(); await mixedOffline.route("**/*", route => route.abort());
    const document = await mixedOffline.newPage();
    const cardTexts = [];
    for (const html of [before.html, after.html]) {
      await document.setContent(html);
      cardTexts.push(await document.locator(".event").allTextContents());
    }
    assert.deepEqual(cardTexts[0], cardTexts[1]);
    assert.ok(cardTexts[0].some(text => text.includes("教室 · Salle 108")));
    await mixedOffline.close();
    await page.screenshot({path:path.join(output,"source-language.png")});
    assert.deepEqual(errors, []);
    console.log(`${locale} UI checks passed: system/light/dark themes, live system changes, manual overrides, dark contrast, language sync, keyboard navigation, responsive layouts, exports and popup paths.`);
    await context.close();
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
