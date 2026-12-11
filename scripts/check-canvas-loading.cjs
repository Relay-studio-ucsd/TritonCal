// 外部 Playwright 只访问本地虚构页，不使用用户浏览器或课程信息。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");
const root = path.join(__dirname, "..");
const output = path.join(root, "out/canvas-loading");
const negative = process.argv.includes("--negative");
const cssPath = "/extension/sites/canvas/site-theme.css";
const css = fs.readFileSync(path.join(root, "extension", cssPath.slice("/extension/".length)), "utf8");
const { server } = createFixtureServer({ canvas: "canvas.ucsd.edu" }, { canvas: "fixtures/canvas-loading.html" });
const cases = [
  { id: "auto-dark", system: "dark", saved: {}, marker: "dark" },
  { id: "stored-dark", system: "light", saved: { "tritoncal:theme": "dark" }, marker: "dark" },
  { id: "manual-light", system: "dark", saved: { "tritoncal:theme": "light" }, marker: "light" },
  { id: "site-off", system: "dark", saved: { "tritoncal:siteTheme:canvas": false }, marker: null }
];

// 颜色是待修复项，动画与几何不应被深色适配改写。
function geometry(frame) {
  return { cards: frame.cards, shapes: frame.shapes.map(({ fill, opacity, ...shape }) => shape) };
}
function assertFills(frames, expected, label) {
  for (const frame of frames) {
    assert.equal(frame.shapes.length, 15, `${label}: five cards keep all invented SVG shapes`);
    for (const shape of frame.shapes) assert.equal(shape.fill, expected, `Canvas skeleton fill ${label}: ${shape.tag}`);
  }
}

async function checkCase(browser, origin, item, negativeCss) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin, { colorScheme: item.system, viewport: { width: 1250, height: 600 } });
  Object.assign(preferences, item.saved);
  try {
    if (negativeCss) await context.route(`${origin}${cssPath}`, route => route.fulfill({ contentType: "text/css", body: negativeCss }));
    await context.addInitScript(() => {
      let assignedChrome = window.chrome;
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      window.__canvasStorageReads = 0;
      window.__canvasReleaseStorage = release;
      const wrap = value => {
        const original = value?.storage?.local?.get;
        if (original && !original.__canvasDelayed) {
          const get = async (...args) => {
            window.__canvasStorageReads++;
            const start = performance.now();
            const saved = await original(...args);
            await new Promise(resolve => setTimeout(resolve, 150));
            await gate;
            window.__canvasStorageElapsed = performance.now() - start;
            window.__canvasStorageReads--;
            return saved;
          };
          get.__canvasDelayed = true;
          value.storage.local.get = get;
        }
        return value;
      };
      // Init-script order is unspecified; wrap both an existing and a later Chrome stub.
      assignedChrome = wrap(assignedChrome);
      Object.defineProperty(window, "chrome", { configurable: true, get: () => assignedChrome, set: value => { assignedChrome = wrap(value); } });
      window.__canvasFrames = [];
      const box = node => { const r = node.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
      const pseudo = (node, name) => { const s = getComputedStyle(node, `::${name}`); return [s.content, s.display, s.backgroundColor, s.width, s.height]; };
      window.__canvasSample = time => ({
        time, phase: window.__canvasLoadingFixture?.phase || "parser", bodyPresent: Boolean(document.body),
        marker: document.documentElement?.getAttribute("data-tritoncal-site-theme"),
        canvas: document.documentElement ? getComputedStyle(document.documentElement).backgroundColor : null,
        storageReads: window.__canvasStorageReads,
        cards: [...document.querySelectorAll('[data-fixture-card]')].map(box),
        shapes: [...document.querySelectorAll('.ic-DashboardCard__placeholder-animates > :where(path,rect,circle)')].map(node => {
          const s = getComputedStyle(node);
          return { tag: node.tagName, fill: s.fill, opacity: s.opacity, box: box(node), animation: [s.animationName, s.animationDuration, s.animationIterationCount, s.animationTimingFunction], display: s.display, visibility: s.visibility, pointerEvents: s.pointerEvents, attributes: [...node.attributes].map(a => [a.name, a.value]), before: pseudo(node, 'before'), after: pseudo(node, 'after'), svgRole: node.ownerSVGElement.getAttribute('role'), svgLabel: node.ownerSVGElement.getAttribute('aria-label') };
        })
      });
      const sample = time => { if (window.__canvasStop) return; if (document.documentElement) window.__canvasFrames.push(window.__canvasSample(time)); requestAnimationFrame(sample); };
      requestAnimationFrame(sample);
    });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/canvas/loading`, { waitUntil: "domcontentloaded" });
    const prefix = `${negativeCss ? "negative-" : ""}${item.id}`;
    async function framesFor(phase) {
      await page.waitForFunction(phase => window.__canvasFrames.filter(frame => frame.phase === phase).length >= 4, phase);
      const frames = await page.evaluate(phase => window.__canvasFrames.filter(frame => frame.phase === phase), phase);
      fs.writeFileSync(path.join(output, `${prefix}-${phase}.json`), JSON.stringify(frames, null, 2) + "\n");
      await page.screenshot({ path: path.join(output, `${prefix}-${phase}.png`) });
      return frames;
    }
    const first = await framesFor("root");
    assert.ok(first.every(frame => !frame.bodyPresent && frame.marker === item.system && frame.storageReads === 2));
    if (item.system === "dark") assert.ok(first.every(frame => frame.canvas === "rgb(20, 27, 36)"));
    for (const phase of ["skeleton", "late-css"]) {
      await page.evaluate(phase => window.__canvasLoadingFixture.advance(phase), phase);
      const frames = await framesFor(phase);
      assert.ok(frames.every(frame => frame.marker === item.system && frame.storageReads === 2));
      assertFills(frames, item.system === "dark" ? "rgb(54, 71, 89)" : "rgb(234, 237, 237)", `${item.id}/${phase}`);
      for (const frame of frames) for (const shape of frame.shapes) {
        assert.deepEqual(shape.animation, ["placeholder", "0.5s", "infinite", "linear"]);
        assert.ok(Number(shape.opacity) >= .54 && Number(shape.opacity) <= .96);
      }
      assert.ok(new Set(frames.map(frame => frame.shapes[0].opacity)).size > 1, `${phase}: placeholder opacity still animates`);
    }
    await page.evaluate(async () => { window.__canvasReleaseStorage(); await Promise.all([TritonCalTheme.ready, TritonCalSitePreferences.ready]); window.__canvasLoadingFixture.phase = "resolved"; });
    const resolved = await framesFor("resolved");
    assert.ok(resolved.every(frame => frame.marker === item.marker && frame.storageReads === 0));
    assert.ok(await page.evaluate(() => window.__canvasStorageElapsed >= 150), "storage really remains slow");
    assertFills(resolved, item.marker === "dark" ? "rgb(54, 71, 89)" : "rgb(234, 237, 237)", `${item.id}/resolved`);
    const adapter = page.locator(`link[href="${cssPath}"]`);
    async function withoutAdapter(read) {
      await adapter.evaluate(node => { node.sheet.disabled = true; });
      const result = await read();
      await adapter.evaluate(node => { node.sheet.disabled = false; });
      return result;
    }
    const sample = () => page.evaluate(() => window.__canvasSample(performance.now()));
    const current = await sample();
    const baseline = await withoutAdapter(sample);
    assert.deepEqual(geometry(current), geometry(baseline), "colour-only rule preserves SVG shapes, ARIA, animation, pseudos and layout");
    assertFills([baseline], "rgb(234, 237, 237)", "adapter-disabled baseline");
    for (const mode of ["print", "forced-colors"]) {
      await page.emulateMedia(mode === "print" ? { media: "print" } : { media: "screen", forcedColors: "active" });
      const themed = await sample(), original = await withoutAdapter(sample);
      assert.deepEqual(themed.shapes.map(shape => shape.fill), original.shapes.map(shape => shape.fill), `${mode}: original site/UA SVG fills`);
      assert.deepEqual(geometry(themed), geometry(original), `${mode}: original geometry and animation`);
      assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).getPropertyValue("--tc-site-divider").trim()), "");
      await page.screenshot({ path: path.join(output, `${prefix}-${mode}.png`) });
    }
    await page.emulateMedia({ media: "screen", forcedColors: "none" });
    await page.evaluate(() => window.__canvasLoadingFixture.advance("ready"));
    await framesFor("ready");
    const ready = () => page.locator('.ic-DashboardCard__header_image, .ic-DashboardCard__header_hero').evaluateAll(nodes => nodes.map(node => {
      const s = getComputedStyle(node), r = node.getBoundingClientRect();
      return { id: node.id, background: s.backgroundColor, image: s.backgroundImage, opacity: s.opacity, filter: s.filter, box: [r.x, r.y, r.width, r.height] };
    }));
    assert.equal(await page.locator(".ic-DashboardCard__placeholder-svg").count(), 0);
    assert.equal((await ready()).find(node => node.id === "sample-ready-image-4").image, "none", "image is deliberately still pending");
    await page.evaluate(() => window.__canvasLoadingFixture.advance("image"));
    await framesFor("image");
    const readyPaint = await ready();
    assert.deepEqual(readyPaint.filter(node => node.id.startsWith("sample-ready-hero-")).map(node => node.background), ["rgb(122, 78, 154)", "rgb(44, 107, 125)", "rgb(128, 106, 53)", "rgb(76, 108, 79)", "rgb(71, 97, 118)"]);
    assert.notEqual(readyPaint.find(node => node.id === "sample-ready-image-4").image, "none");
    assert.equal(readyPaint.find(node => node.id === "sample-ready-hero-4").opacity, "0.6");
    assert.ok(readyPaint.every(node => node.filter === "none"));
    assert.deepEqual(readyPaint, await withoutAdapter(ready), "ready artwork, course colours, opacity and geometry remain original");
    await page.locator("#sample-loading-action").click();
    assert.equal(await page.locator("#sample-loading-action-status").textContent(), "1 synthetic actions");
    await page.emulateMedia({ colorScheme: item.system === "dark" ? "light" : "dark" });
    if (item.marker === null) assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), null, "disabled group stays off after system change");
    if (Object.hasOwn(item.saved, "tritoncal:theme")) assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), item.marker, "manual preference survives system change");
    for (const mode of ["print", "forced-colors"]) {
      await page.emulateMedia(mode === "print" ? { media: "print" } : { media: "screen", forcedColors: "active" });
      assert.deepEqual(await ready(), await withoutAdapter(ready), `${mode}: ready colours and artwork remain original`);
    }
    assert.equal(await page.locator("#sample-loading-action-status").textContent(), "1 synthetic actions");
    assert.deepEqual(preferences, item.saved, "automatic inference does not persist or change preferences");
    assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
    await page.evaluate(() => { window.__canvasStop = true; });
  } finally { await context.close(); }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    let negativeCss;
    if (negative) {
      const rules = css.match(/[^{}]*\.ic-DashboardCard__placeholder-svg[^{}]*\.ic-DashboardCard__placeholder-animates[^{}]*\{[^{}]*\}/g) || [];
      assert.equal(rules.length, 1, "negative check removes exactly the new targeted SVG placeholder rule");
      negativeCss = css.replace(rules[0], "");
    }
    browser = await chromium.launch({ ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}), headless: true, args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
    const origin = `http://127.0.0.1:${server.address().port}`;
    for (const item of negative ? cases.slice(0, 1) : cases) {
      try { await checkCase(browser, origin, item, negativeCss); }
      catch (error) {
        if (negative && error.code === "ERR_ASSERTION" && error.message.startsWith("Canvas skeleton fill") && error.actual === "rgb(234, 237, 237)") {
          console.log("Canvas loading negative detected the original light SVG fill after removing only the new placeholder rule. Product CSS was unchanged; fake frame JSON/screenshots are in out/canvas-loading/."); return;
        }
        throw error;
      }
    }
    assert.equal(negative, false, "negative check must detect the white placeholder regression");
    console.log("Canvas loading checks passed (4 cases): delayed root/body, five SVG skeletons, late site CSS, preserved animation/opacity/geometry/ARIA, original Light/off/print/forced colours, and delayed invented ready artwork/course colours/local action. No real course data or site requests; fake frames/screenshots: out/canvas-loading/.");
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
