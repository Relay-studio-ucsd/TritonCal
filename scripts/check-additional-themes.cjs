// 只在本地合成页面检查新增站点和真实SSO布局的主题，不读取真实账户或凭据。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext, contrast, settingsPanel } = require("./site-theme-fixtures.cjs");

const configs = {
  sso: { host: "tssproxy.ucsd.edu", surfaces: ["#sample-sso-screen", ".panel", "#sample-user", "#sample-password", "#sample-proxy-navmenu"], text: ["#sample-sso-type", "label", ".help-block", "#sample-proxy-nav-link", "#sample-proxy-yellow"], preserved: ["#sample-footer-image", "#sample-proxy-yellow"] },
  parking: { host: "ucsd.aimsparking.com", surfaces: ["#upper_header", "#lower_header", "#parking-news", "#parking-home-card", "#parking-input", "#parking-table-cell"], text: ["#parking-news-text", "#parking-input", "#parking-category-button", "#parking-category-disabled", "#parking-nav-sprite"], preserved: ["#parking-artwork"] },
  prairielearn: { host: "us.prairielearn.com", surfaces: ["body", "#sample-card", "#sample-course-table", "#sample-footer", "#sample-code-wrapper"], text: ["#sample-plain-row td", "#sample-footer", "#sample-code-plain", "#sample-code-green", "#sample-code-magenta", ".linenodiv pre", ".highlight pre"], preserved: ["#sample-course-header", "#sample-course-colour", "#sample-course-image", "#sample-semantic-row", "#sample-danger-button"] },
  hdh: { host: "pavo.ucsd.edu", surfaces: ["#sample-hdh-panel", "#sample-hdh-portal-header > section", "#sample-hdh-navbar", "#sample-hdh-navmenu", "#sample-hdh-breadcrumb", "#sample-hdh-sidebar", "#sample-hdh-drawer-title", "#sample-hdh-table", "#LiveStepContainer", "#sample-rms-top", "#sample-rms-table th", "#sample-rms-cell", "#sample-rms-finish"], text: ["#sample-hdh-panel-text", "#sample-hdh-muted", "#sample-hdh-portal-title", "#sample-hdh-drawer-text", "#sample-hdh-input", "#sample-hdh-button", "#sample-rms-body", "#sample-rms-heading", "#sample-rms-neutral", "#sample-rms-warning", "#sample-rms-accent", "#sample-rms-cell"], preserved: ["#sample-hdh-artwork"], backgroundArt: ["#sample-hdh-photo"], pseudos: [{ selector: "#sample-hdh-drawer-title", pseudo: "::after" }] }
};
const requested = process.argv.find(value => value.startsWith("--sites="))?.slice(8).split(",") ?? Object.keys(configs);
assert.ok(requested.length && requested.every(id => configs[id]), "--sites must name known fixture groups");
const selected = Object.fromEntries(requested.map(id => [id, configs[id].host]));
const { server } = createFixtureServer(selected);
const output = path.join(__dirname, "../out/additional-themes");

// 检查实际绘制值，而非仅检查根标记或样式表字符串。
async function paints(page, config) {
  return page.evaluate(config => {
    const paint = selector => {
      const node = document.querySelector(selector);
      if (!node) throw new Error(`Missing synthetic control: ${selector}`);
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, foreground: style.color, border: style.borderColor, filter: style.filter };
    };
    return { surfaces: config.surfaces.map(paint), text: config.text.map(paint), pseudos: (config.pseudos ?? []).map(({ selector, pseudo }) => {
      const style = getComputedStyle(document.querySelector(selector), pseudo);
      return { filter: style.filter, backgroundImage: style.backgroundImage, width: style.width, height: style.height, content: style.content };
    }), backgroundArt: (config.backgroundArt ?? []).map(selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return { backgroundImage: style.backgroundImage, filter: style.filter };
    }), preserved: config.preserved.map(selector => {
      const node = document.querySelector(selector);
      if (!node) throw new Error(`Missing synthetic artwork: ${selector}`);
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, backgroundImage: style.backgroundImage, filter: style.filter };
    }) };
  }, config);
}

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}), headless: true,
      args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
    const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin, { colorScheme: "light", viewport: { width: 1000, height: 900 } });
    fs.mkdirSync(output, { recursive: true });
    const pages = {}, original = {};
    for (const id of requested) {
      const page = pages[id] = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/${id}/fixture`);
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "light");
      if (id === "hdh") await page.locator("#sample-hdh-drawer-title a").click();
      original[id] = await paints(page, configs[id]);
    }
    const popup = await context.newPage();
    popup.on("pageerror", error => errors.push(error.message));
    await popup.setViewportSize({ width: 360, height: 600 });
    await popup.goto(`${origin}/extension/popup/popup.html`);
    await popup.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
    assert.equal(await popup.locator("#page-title").textContent(), "TSS", "the current-page heading identifies the actual group");
    assert.equal(await popup.locator("#site-status").getAttribute("data-state"), "original", "initial system-light appearance is confirmed independently of schedule readiness");
    assert.equal(await popup.locator("#schedule-export").isChecked(), true);
    assert.equal(await popup.evaluate(() => window.__popupCalls.every(call => call.options?.frameId === 0 && Object.keys(call.message).length === 1)), true, "state queries target only the top frame and contain no page data");
    assert.equal(await popup.locator('#site-theme-settings input[id^="site-"]').count(), 0, "popup contains category summaries, not detailed site switches");
    assert.equal(await popup.locator("#language-select").count(), 0, "detailed interface controls live on the options page");
    for (const [id, section] of [["open-interface-settings", "global"], ["open-website-settings", "tss"]]) {
      assert.equal(await popup.locator(`#${id}`).getAttribute("href"), `../options/options.html#${section}`);
      assert.equal(await popup.locator(`#${id}`).getAttribute("target"), "_blank");
    }
    await popup.locator("#open-options").click();
    assert.equal(await popup.evaluate(() => window.__optionsOpenCount), 1, "the actual details button invokes Chrome's options-page entry point");
    const settings = await context.newPage();
    settings.on("pageerror", error => errors.push(error.message));
    await settings.goto(`${origin}/extension/options/options.html`);
    await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
    assert.deepEqual(preferences, {}, "automatic defaults must not be saved as inferred manual choices");
    assert.equal(await settings.locator('#site-theme-settings input[id^="site-"]').count(), 8);
    const housingDomains = await settings.locator("#site-hdh-domains").textContent();
    assert.ok(["hdh-web.ucsd.edu", "hdhughousing.ucsd.edu", "pavo.ucsd.edu"].every(host => housingDomains.includes(host)), "one HDH category lists all three exact housing hosts");
    for (const locale of ["en", "zh_CN"]) {
      await settings.locator("#language-select").selectOption(locale);
      assert.equal(await settings.locator("#site-parking-appearance-title").textContent(), locale === "en" ? "UCSD Parking" : "UCSD 停车");
      assert.equal(await popup.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${locale}: settings must not overflow horizontally`);
      await Promise.all([popup, settings].map(page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))));
      await popup.locator("body").screenshot({ path: path.join(output, `popup-${locale}.png`) });
      await settings.screenshot({ path: path.join(output, `site-settings-${locale}.png`), fullPage: true });
      const popupHeight = await popup.evaluate(() => document.body.scrollHeight);
      assert.ok(popupHeight <= 600, `${locale}: category overview fits the popup height (${popupHeight}px)`);
    }
    await settings.locator("#language-select").selectOption("en");
    await settings.setViewportSize({ width: 390, height: 844 });
    assert.equal(await settings.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "narrow options page must not overflow horizontally");
    await settings.screenshot({ path: path.join(output, "settings-narrow.png"), fullPage: true });
    await settings.setViewportSize({ width: 1100, height: 900 });
    for (const id of requested) {
      const page = pages[id], config = configs[id];
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "dark");
      await page.bringToFront(); await page.mouse.move(0, 0);
      const dark = await paints(page, config);
      for (const surface of dark.surfaces) {
        const rgb = surface.background.match(/[\d.]+/g)?.slice(0, 3).map(Number);
        assert.ok(rgb && Math.max(...rgb) < 180, `${id}: real surface must be dark, got ${surface.background}`);
      }
      for (const selector of config.text) assert.ok(await contrast(page.locator(selector).first()) >= 4.5, `${id} ${selector}: readable actual foreground/background`);
      assert.deepEqual(dark.preserved, original[id].preserved, `${id}: artwork and semantic-colour regions must retain their original paints`);
      assert.deepEqual(dark.backgroundArt, original[id].backgroundArt, `${id}: photographic backgrounds retain their pixels and colour`);
      if (id === "parking") {
        const button = page.locator("#parking-category-button");
        assert.equal(await button.evaluate(node => getComputedStyle(node).color), "rgb(237, 242, 247)", "category text defeats the site's important black rule");
        assert.equal(await page.locator("#parking-nav-sprite").evaluate(node => getComputedStyle(node).filter), "brightness(0) invert(0.9)");
        assert.equal(await page.locator("#parking-category-disabled").isDisabled(), true);
        await button.hover();
        assert.equal(await button.evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
        assert.ok(await contrast(button) >= 4.5, "parking category hover text stays readable");
        await page.mouse.move(0, 0); await page.keyboard.press("Tab"); await button.focus();
        assert.equal(await button.evaluate(node => node.matches(":focus-visible")), true);
        assert.ok(await contrast(button) >= 4.5, "parking category keyboard focus stays readable");
        await button.evaluate(node => node.blur());
      }
      if (id === "prairielearn") {
        assert.equal(await page.locator("#sample-code-wrapper").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)");
        for (const [selector, colour] of [["#sample-code-plain", "rgb(237, 242, 247)"], ["#sample-code-green", "rgb(145, 206, 130)"], ["#sample-code-magenta", "rgb(231, 163, 217)"]]) {
          assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).color), colour, "code syntax distinctions remain visible");
        }
      }
      if (id === "hdh") {
        assert.equal(dark.pseudos[0].filter, "brightness(0) invert(0.9)", "the observed FAQ glyph remains visible on the dark drawer");
        assert.deepEqual({ ...dark.pseudos[0], filter: original[id].pseudos[0].filter }, original[id].pseudos[0], "FAQ glyph geometry, content and original asset are preserved");
      }
      if (id === "hdh") {
        await page.locator("#sample-hdh-button").click();
        assert.equal(await page.locator("#sample-hdh-action-count").textContent(), "1");
        const drawer = page.locator("#sample-hdh-drawer-title a");
        await drawer.click(); await drawer.click();
        assert.equal(await drawer.getAttribute("aria-expanded"), "true");
        await page.mouse.move(0, 0);
      }
      if (id === "sso") {
        for (const id of ["sample-proxy-logo-extended", "sample-proxy-logo-campus"]) {
          assert.equal(await page.locator(`#${id}`).evaluate(node => getComputedStyle(node).filter), "invert(1) hue-rotate(180deg)");
          assert.ok(await page.locator(`#${id}`).evaluate(node => node.complete && node.naturalWidth > 0), "invented wordmark renders without requesting the real asset");
        }
        await page.locator("#sample-proxy-yellow").hover();
        assert.ok(await contrast(page.locator("#sample-proxy-yellow")) >= 4.5, "the distinct yellow provider option stays readable on hover");
        await page.mouse.move(0, 0);
        assert.equal(dark.surfaces[0].background, "rgb(30, 40, 52)", "the real login card family must not stay cream");
        assert.equal(dark.text[0].foreground, "rgb(189, 202, 216)", "the nested directory label must not stay dark grey");
        await page.locator("#sample-user").fill("FAKE-edited-user");
        await page.locator("#sample-password").fill("FAKE-edited-password");
        await page.locator("#sample-submit").click();
        assert.equal(await page.locator("#sample-submit-status").textContent(), "1 synthetic submissions");
      }
      await page.screenshot({ path: path.join(output, `${id}-dark.png`), fullPage: true });
      await settingsPanel(settings,id);
      await settings.locator(`#site-${id}`).uncheck();
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-tritoncal-site-theme"));
      assert.equal(Number((await popup.locator("#website-summary").textContent()).match(/\d+/)?.[0]), 7, "popup summary follows detailed settings without reopening");
      await page.bringToFront(); await page.mouse.move(0, 0);
      assert.deepEqual(await paints(page, config), original[id], `${id}: its switch restores original styles`);
      for (const other of requested.filter(other => other !== id)) {
        if (await pages[other].evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)) assert.equal(await pages[other].locator("html").getAttribute("data-tritoncal-site-theme"), "dark", `${id}: switching one group leaves ${other} enabled`);
      }
      await settings.locator(`#site-${id}`).check();
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "dark");
      await page.emulateMedia({ media: "print" });
      assert.deepEqual(await paints(page, config), original[id], `${id}: printing keeps original colours`);
      await page.emulateMedia({ media: "screen", forcedColors: "active" });
      const forced = await paints(page, config);
      await page.locator(`link[href="/extension/sites/${id}/site-theme.css"]`).evaluate(node => { node.sheet.disabled = true; });
      assert.deepEqual(await paints(page, config), forced, `${id}: forced colours match the unadapted site under the same user agent`);
      await page.locator(`link[href="/extension/sites/${id}/site-theme.css"]`).evaluate(node => { node.sheet.disabled = false; });
      await page.emulateMedia({ forcedColors: "none" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: path.join(output, `${id}-narrow.png`), fullPage: true });
    }
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("light");
    for (const id of requested) {
      await pages[id].waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "light");
      await pages[id].bringToFront(); await pages[id].mouse.move(0, 0);
      assert.deepEqual(await paints(pages[id], configs[id]), original[id], `${id}: manual Light restores the original site even when the system is dark`);
    }
    await settings.locator("#theme-select").focus();
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("dark");
    assert.equal(await settings.locator("#theme-select").evaluate(node => document.activeElement === node), true, "synchronized settings updates preserve the focused control");
    for (const page of Object.values(pages)) {
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "dark");
    }
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("auto");
    for (const page of Object.values(pages)) {
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "light");
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.tritoncalSiteTheme === "dark");
    }
    if (pages.sso) assert.equal(await pages.sso.locator("#sample-password").inputValue(), "FAKE-edited-password");
    await settings.locator("#language-select").selectOption("zh_CN");
    for (const current of [settings, popup]) {
      await current.emulateMedia({ colorScheme: "dark" });
      await current.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      await current.bringToFront(); await current.mouse.move(0, 0);
      await current.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    await settings.screenshot({ path: path.join(output, "settings-dark-zh_CN.png"), fullPage: true });
    await popup.locator("body").screenshot({ path: path.join(output, "popup-dark-zh_CN.png") });
    assert.deepEqual(errors, []);
    assert.deepEqual(foreignRequests, []);
    console.log(`Additional theme fixtures passed: ${requested.join(", ")}; eight settings-page switches, system/manual themes, site-off, contrast, print, forced colours and colour preservation. Only synthetic local pages were opened.`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
