// 使用完全本地生成的 HTTPS 页面，验证认证中转页和真实观察过的 Duo 加载容器。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createThemeContext, contrast } = require("./site-theme-fixtures.cjs");
const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8"));
const fixture = fs.readFileSync(path.join(root, "fixtures/auth-loading.html"), "utf8");
const duoShell = fixture.match(/<template id="duo-loading-shell">([\s\S]*?)<\/template>/)[1];
const output = path.join(root, "out/auth-loading");
const targets = [
  { id: "duo", group: "sso", shell: true, url: "https://api-ce13a1a7.duosecurity.com/prompt/SYNTHETIC" },
  { id: "acs", group: "tss", url: "https://tss.ucsd.edu/sap/saml2/sp/acs/500" },
  { id: "proxy", group: "sso", headOnly: true, url: "https://tssproxy.ucsd.edu/idp/profile/SAML2/POST/SSO" }
];
const choices = [
  { id: "auto-dark", system: "dark", dark: true },
  { id: "auto-light", system: "light", dark: false },
  { id: "manual-dark", system: "light", preference: "dark", dark: true },
  { id: "manual-light", system: "dark", preference: "light", dark: false },
  { id: "site-off", system: "dark", off: true, dark: false }
];

// 只采样颜色、扩展标记和虚构控件尺寸，不读取表单或身份信息。
const sample = () => {
  const paint = node => {
    if (!node) return null;
    const s = getComputedStyle(node), r = node.getBoundingClientRect();
    return { bg: s.backgroundColor, image: s.backgroundImage, colour: s.color, filter: s.filter, fill: s.fill, shadow: s.boxShadow, box: [r.x, r.y, r.width, r.height] };
  };
  return { marker: document.documentElement.getAttribute("data-tritoncal-site-theme"),
    root: paint(document.documentElement), body: paint(document.body),
    prompt: paint(document.querySelector("#pwl-prompt-root")), card: paint(document.querySelector(".card--white-label__prompt")),
    wordmark: paint(document.querySelector(".logo--white-label img")), artwork: paint(document.querySelector(".verification-art")),
    heading: paint(document.querySelector(".synthetic-security-key h1")), link: paint(document.querySelector(".Card__SecondaryButton")),
    key: paint(document.querySelector(".synthetic-key-outline")),
    primary: paint(document.querySelector(".synthetic-error-view .c--primary")), help: paint(document.querySelector(".Card__Footer__link")),
    diagnostic: paint(document.querySelector(".event_id_container")), copy: paint(document.querySelector(".event_id_copy_button")),
    checkbox: paint(document.querySelector(".checkbox--accessible")), warning: paint(document.querySelector(".color-theme-warning-amber")),
    panel: paint(document.querySelector(".native-panel")), button: paint(document.querySelector(".native-panel button")) };
};

async function check(browser, target, choice) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, "https://synthetic.invalid",
    { colorScheme: choice.system, viewport: target.viewport || { width: 800, height: 600 } });
  if (choice.preference) preferences["tritoncal:theme"] = choice.preference;
  if (choice.off) preferences[`tritoncal:siteTheme:${target.group}`] = false;
  const saved = { ...preferences }, denied = [];
  const origin = new URL(target.url).origin;
  const entries = manifest.content_scripts.filter(entry => entry.css && entry.matches.includes(`${origin}/*`));
  assert.equal(entries.length, 1, `${target.id}: exact manifest appearance match exists`);
  const files = new Set(entries.flatMap(entry => [...entry.js, ...entry.css]));
  const assets = entries.flatMap(entry => entry.css.map(file => `<link data-theme rel="stylesheet" href="/__tc/${file}">`)
    .concat(entry.js.map(file => `<script src="/__tc/${file}"></script>`))).join("");
  // 此处理器优先于共享默认处理器：全部请求都本地 fulfill 或 abort，不允许真实网络回退。
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === new URL(target.url).pathname) {
      const body = fixture.replace(/<template id="duo-loading-shell">[\s\S]*?<\/template>/, "")
        .replace("<!-- auth-view -->", target.shell ? duoShell : "<p>Synthetic loading view</p>")
        .replace("<!-- appearance-assets -->", assets)
        .replace("<!-- relay-loading-stage -->", target.headOnly ? "<script>window.__relayBody=document.body;document.body.remove();</script>" : "");
      return route.fulfill({ contentType: "text/html", body });
    }
    const file = url.pathname.startsWith("/__tc/") ? url.pathname.slice(6) : "";
    if (url.origin === origin && files.has(file)) {
      return route.fulfill({ contentType: file.endsWith(".css") ? "text/css" : "text/javascript", body: fs.readFileSync(path.join(root, "extension", file), "utf8") });
    }
    if (url.origin === origin && url.pathname === "/favicon.ico") return route.fulfill({ status: 204, body: "" });
    denied.push(url.origin); return route.abort();
  });
  try {
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(target.url);
    await page.evaluate(() => Promise.all([TritonCalTheme.ready, TritonCalSitePreferences.ready]));
    const baseline = async () => {
      await page.locator("link[data-theme]").evaluateAll(nodes => nodes.forEach(node => { node.sheet.disabled = true; }));
      const result = await page.evaluate(sample);
      await page.locator("link[data-theme]").evaluateAll(nodes => nodes.forEach(node => { node.sheet.disabled = false; }));
      return result;
    };
    const originalShell = await baseline();
    if (target.headOnly) {
      await page.waitForFunction(wanted => document.querySelectorAll("meta[data-tritoncal-proxy-canvas]").length === wanted, choice.dark ? 1 : 0);
      // 复现真实 Proxy 已有深色根标记、但 body 尚未出现的阶段。
      const head = await page.evaluate(sample);
      assert.equal(head.body, null, "the relay body is deliberately delayed");
      if (choice.dark) assert.equal(head.root.bg, "rgb(20, 27, 36)", "Proxy root keeps its dark colour before its body exists");
      else assert.deepEqual(head, originalShell, "manual Light and site-off retain the original head-only document");
      if (choice.id === "auto-dark") await page.screenshot({ path: path.join(output, "proxy-before-body-dark.png") });
      for (const mode of ["print", "forced-colors"]) {
        await page.emulateMedia(mode === "print" ? { media: "print" } : { media: "screen", forcedColors: "active" });
      if (target.headOnly) await page.waitForFunction(() => !document.querySelector("meta[data-tritoncal-proxy-canvas]"));
        assert.deepEqual(await page.evaluate(sample), await baseline(), `Proxy head-only ${mode} keeps original styles`);
      }
      await page.emulateMedia({ media: "screen", forcedColors: "none" });
      await page.evaluate(() => { document.documentElement.append(window.__relayBody); delete window.__relayBody; });
    }
    const samples = [];
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      samples.push(await page.evaluate(sample));
    }
    const expected = choice.dark && !target.excluded ? "rgb(20, 27, 36)" : "rgb(255, 255, 255)";
    const checkShell = frame => {
      if (!target.shell) return;
      assert.equal(frame.prompt.bg, choice.dark ? expected : "rgb(231, 233, 237)", `${target.id}/${choice.id}: opaque full-screen prompt layer`);
      assert.equal(frame.card.bg, choice.dark ? "rgb(27, 37, 50)" : "rgb(255, 255, 255)", `${target.id}/${choice.id}: opaque card layer`);
      assert.equal(frame.wordmark.filter, choice.dark ? "brightness(0) invert(1)" : "none", "only the university wordmark is adapted");
      for (const part of ["prompt", "card", "wordmark"]) assert.deepEqual(frame[part].box, originalShell[part].box, `${part} geometry is preserved`);
    };
    for (const frame of samples) {
      assert.equal(frame.root.bg, expected, `${target.id}/${choice.id}: root loading canvas`);
      assert.equal(frame.body.bg, expected, `${target.id}/${choice.id}: body loading canvas`);
      checkShell(frame);
    }
    const marker = choice.off || target.excluded ? null : choice.dark ? "dark" : "light";
    assert.equal(samples[0].marker, marker);
    await page.addStyleTag({ content: "html,body{background:#fff;color:#222}#pwl-prompt-root{background:#e7e9ed}.card--white-label__prompt{background:#fff}" });
    const late = await page.evaluate(sample);
    assert.equal(late.body.bg, expected, "late original white page CSS cannot override active dark loading paint");
    checkShell(late);
    if (choice.id === "auto-dark" && !target.excluded) await page.screenshot({ path: path.join(output, `${target.id}-loading-dark.png`) });
    if (target.shell) {
      // 模拟主体比加载卡片更晚出现，保留真实观察到的变量用法，内容和图形全部虚构。
      await page.locator(".synthetic-loading").evaluate(node => node.replaceWith(document.querySelector("#duo-security-key-view").content.cloneNode(true)));
      const original = await baseline(), adapted = await page.evaluate(sample);
      assert.equal(adapted.heading.colour, choice.dark ? "rgb(237, 242, 247)" : original.heading.colour, "late-loaded title remains readable");
      assert.equal(adapted.link.colour, choice.dark ? "rgb(117, 183, 229)" : original.link.colour, "late-loaded link uses the prompt's semantic colour");
      assert.equal(adapted.key.fill, choice.dark ? "rgb(188, 201, 216)" : original.key.fill, "the observed illustration token remains visible");
      for (const part of ["heading", "link", "key"]) assert.deepEqual(adapted[part].box, original[part].box, `${part} geometry is preserved`);
      const link = page.locator(".Card__SecondaryButton");
      for (const selector of [".synthetic-security-key h1", ".Card__SecondaryButton"]) assert.ok(await contrast(page.locator(selector)) >= 4.5, `${selector} text contrast`);
      await link.hover();
      assert.equal((await page.evaluate(sample)).link.colour, choice.dark ? "rgb(154, 197, 234)" : "rgb(2, 93, 212)", "hover does not revert to an unreadable dark link");
      assert.ok(await contrast(link) >= 4.5, "hover text contrast");
      assert.deepEqual((await page.evaluate(sample)).link.box, original.link.box, "hover preserves link geometry");
      await page.mouse.move(0, 0);
      await link.focus();
      assert.notEqual((await page.evaluate(sample)).link.shadow, "none", "keyboard focus ring is preserved");
      await link.evaluate(node => node.blur());
      if (choice.id === "auto-dark") await page.screenshot({ path: path.join(output, `${target.id}-security-key-dark.png`) });
      // 再切换到虚构错误态，验证后来出现的主按钮、复选框、页脚和诊断条。
      await page.locator(".synthetic-security-key").evaluate(node => node.replaceWith(document.querySelector("#duo-error-view").content.cloneNode(true)));
      const originalError = await baseline(), errorPaint = await page.evaluate(sample);
      for (const part of ["primary", "help", "diagnostic", "copy", "checkbox"]) assert.deepEqual(errorPaint[part].box, originalError[part].box, `${part} geometry is preserved`);
      assert.equal(errorPaint.warning.fill, originalError.warning.fill, "warning colour is preserved");
      if (choice.dark) {
        assert.equal(errorPaint.primary.bg, "rgb(38, 52, 66)", "primary action has no white surface");
        assert.equal(errorPaint.primary.image, "none", "primary gradient cannot conceal a white surface");
        assert.equal(errorPaint.diagnostic.bg, "rgb(34, 48, 62)", "diagnostic strip has no white surface");
        assert.equal(errorPaint.checkbox.bg, "rgb(38, 52, 66)", "unchecked preference has no white surface");
        for (const selector of [".synthetic-error-view h1", ".c--primary", ".Card__Footer__link", ".event_id_container", ".event_id_copy_button", ".synthetic-error-view label"]) assert.ok(await contrast(page.locator(selector)) >= 4.5, `${selector} error-state contrast`);
      }
      for (const selector of [".c--primary", ".Card__Footer__link", ".event_id_copy_button", ".checkbox--accessible"]) {
        const control = page.locator(selector);
        await control.hover();
        if (choice.dark && selector !== ".checkbox--accessible") assert.ok(await contrast(control) >= 4.5, `${selector} hover contrast`);
        if (choice.dark && selector === ".c--primary") {
          const hover = await page.evaluate(sample);
          assert.equal(hover.primary.bg, "rgb(53, 74, 95)");
          assert.equal(hover.primary.image, "none", "hover does not restore a light gradient");
        }
        await page.mouse.move(0, 0);
        await control.focus();
        assert.notEqual(await control.evaluate(node => getComputedStyle(node).boxShadow), "none", `${selector} focus ring remains visible`);
        await control.evaluate(node => node.blur());
      }
      const primary = page.locator(".c--primary");
      await primary.evaluate(node => { node.disabled = true; });
      if (choice.dark) assert.equal((await page.evaluate(sample)).primary.bg, "rgb(36, 49, 63)", "disabled primary retains its dark surface");
      await primary.evaluate(node => { node.disabled = false; });
      const checkbox = page.locator(".checkbox--accessible");
      assert.equal(await checkbox.isChecked(), false, "painting does not select the preference");
      await checkbox.check();
      const checked = await page.evaluate(sample), checkedOriginal = await baseline();
      assert.equal(checked.checkbox.bg, checkedOriginal.checkbox.bg, "checked appearance is preserved");
      assert.equal(await checkbox.isChecked(), true, "painting does not clear the preference");
      await checkbox.uncheck();
      await checkbox.evaluate(node => node.blur());
      await page.mouse.move(0, 0);
      if (choice.id === "auto-dark") await page.screenshot({ path: path.join(output, `${target.id}-error-dark.png`), fullPage: true });
    }
    await page.locator(".native-panel").evaluate(node => { node.hidden = false; });
    if (target.shell) {
      const adapted = await page.evaluate(sample), original = await baseline();
      assert.deepEqual(adapted.panel, original.panel, "Duo keeps the provider panel's explicit styling and geometry");
      assert.deepEqual(adapted.button, original.button, "Duo keeps the provider control's explicit styling and geometry");
      assert.deepEqual(adapted.artwork, original.artwork, "verification artwork is not filtered");
    }
    for (const mode of ["print", "forced-colors"]) {
      await page.emulateMedia(mode === "print" ? { media: "print" } : { media: "screen", forcedColors: "active" });
      if (target.headOnly) await page.waitForFunction(() => !document.querySelector("meta[data-tritoncal-proxy-canvas]"));
      assert.deepEqual(await page.evaluate(sample), await baseline(), `${target.id}: ${mode} uses original page/browser paints`);
    }
    assert.deepEqual(preferences, saved, "appearance checks do not write inferred preferences");
    assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []); assert.deepEqual(denied, []);
  } finally { await context.close(); }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}), headless: true });
  try {
    for (const target of targets) for (const choice of choices) await check(browser, target, choice);
    await check(browser, { ...targets[0], id: "duo-narrow", viewport: { width: 390, height: 740 } }, choices[0]);
    for (const pathname of ["/sap/saml2/sp/acs/501", "/sap/bc/sec/saml2"]) {
      await check(browser, { ...targets[1], id: "excluded", url: `https://tss.ucsd.edu${pathname}`, excluded: true }, choices[0]);
    }
    console.log("Authentication appearance checks passed (18 cases): Proxy colours before its body exists; Duo loading, late security-key and error views at wide/narrow widths; TSS ACS relay; system/manual choices, site-off, text contrast, hover/focus, checkbox state, preserved artwork/geometry, print/forced colours and excluded neighbouring routes. All HTTPS responses were synthetic and intercepted; no real authentication requests.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
