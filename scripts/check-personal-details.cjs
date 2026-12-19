// 只打开本地虚构资料，剪贴板用内存替身，避免读写系统剪贴板。
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");
const { server } = createFixtureServer({ tss: "tss.ucsd.edu" }, { tss: "fixtures/tss-personal-details.html" });

async function check(browser, origin, colorScheme, locale, width) {
  const { context, errors, foreignRequests, preferences } = await createThemeContext(browser, origin,
    { colorScheme, locale, viewport: { width, height: 500 } });
  preferences["tritoncal:feature:smartLayout"] = false;
  preferences["tritoncal:feature:scheduleExport"] = false;
  await context.addInitScript(() => {
    window.copies = [];
    Object.defineProperty(navigator, "clipboard", { value: {
      async writeText(value) {
        if (window.deny) throw Error("Clipboard blocked");
        window.copies.push(value);
      }
    } });
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`${origin}/tss/overview#YStudent-Overview`);
  const card = page.locator(".personalDetClass");
  const photo = card.locator(".sapFAvatarImageHolder");
  const filter = node => getComputedStyle(node).filter;
  const checkPhoto = async enabled => {
    assert.equal(await photo.evaluate(filter), enabled ? "blur(10px)" : "none");
    assert.equal(await card.locator(".sapMQuickViewThumbnail").evaluate(filter), "none");
    assert.equal(await page.locator("header .sapFAvatarImageHolder").evaluate(filter), "none");
  };
  const address = card.locator(".sapUiFormResGridCont .sapMText");
  const number = card.locator(".sapUiVltCell .sapMText");
  const toggle = page.locator("#tritoncal-address-toggle");
  const copy = page.locator("#tritoncal-copy-id");
  const zh = locale === "zh-CN";
  assert.equal(await toggle.getAttribute("aria-controls"), "__form0--FC-NoHead--Grid-wrapperfor-__text28");
  assert.equal(await toggle.getAttribute("aria-label"), "Show address");
  assert.equal(await copy.getAttribute("aria-label"), "Copy student ID");
  await checkPhoto(true);
  await photo.hover();
  await checkPhoto(false);
  assert.equal(await address.isVisible(), false, "hover reveals only the photo");
  await number.hover();
  await checkPhoto(true);
  assert.equal(await address.isVisible(), false);
  assert.equal(await card.locator("a[href^=mailto]").isVisible(), true);
  assert.equal(await number.evaluate(n => getComputedStyle(n).userSelect), "text");
  assert.equal(await card.evaluate(n => n.scrollWidth <= n.clientWidth), true);
  const bounds = await number.boundingBox(), icon = await copy.boundingBox();
  assert.ok(Math.abs(bounds.x + bounds.width - icon.x) <= 6, "icon follows the number");
  assert.equal((await copy.locator("svg").boundingBox()).width, 16, "SAP span width must not squeeze the icon");
  await page.locator("section").screenshot({ path: path.join(__dirname, "../out/personal-details", colorScheme + ".png") });
  await card.evaluate(node => {
    window.cardClicks = 0;
    node.addEventListener("click", () => window.cardClicks++);
  });
  await toggle.evaluate(n => n.click());
  assert.equal(await address.isVisible(), false, "scripted activation cannot reveal the address");
  await toggle.press("Enter");
  assert.equal(await address.isVisible(), true);
  await photo.hover();
  await checkPhoto(false);
  await number.hover();
  await checkPhoto(true);
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await toggle.press("Space");
  assert.equal(await address.isVisible(), false);
  await copy.evaluate(n => n.click());
  assert.deepEqual(await page.evaluate(() => window.copies), [], "no automatic or synthetic copy");
  await copy.click();
  assert.deepEqual(await page.evaluate(() => window.copies), ["001234567"]);
  assert.equal(await copy.innerText(), "Copied");
  assert.equal(await page.evaluate(() => window.cardClicks), 0);
  assert.equal(await address.isVisible(), false);
  await toggle.click();
  await card.evaluate(node => {
    const replacement = node.cloneNode(true);
    replacement.querySelector("#__text29").textContent = " 009876543 ";
    for (const n of replacement.querySelectorAll('[id*="__text"]')) n.id += "7";
    node.replaceWith(replacement);
  });
  assert.equal(await address.isVisible(), false, "new card must start collapsed");
  await checkPhoto(true);
  assert.equal(await toggle.count(), 1);
  assert.equal(await copy.count(), 1);
  await copy.press("Enter");
  assert.deepEqual(await page.evaluate(() => window.copies), ["001234567", "009876543"]);
  await page.evaluate(() => { window.deny = true; });
  await copy.click();
  assert.equal(await copy.innerText(), "Copy failed");
  await page.evaluate(() => TritonCalI18n.setLanguage("zh_CN"));
  await page.locator('#tritoncal-copy-id[aria-label="Copy student ID"]').waitFor();
  assert.equal(await copy.getAttribute("aria-label"), "Copy student ID");
  await toggle.click();
  assert.equal(await toggle.innerText(), "Hide");
  await page.evaluate(() => { location.hash = "#YOther-page"; });
  await toggle.waitFor({ state: "detached" });
  assert.equal(await copy.count(), 0);
  await checkPhoto(false);
  await page.evaluate(() => { location.hash = "#YStudent-Overview"; });
  await toggle.waitFor();
  assert.equal(await address.isVisible(), false);
  await checkPhoto(true);

  // 两个设置入口各改一项，核对已打开的个人信息卡、另一入口及刷新后的原生行为。
  await page.evaluate(() => TritonCalI18n.setLanguage("auto"));
  const popup = await context.newPage(), settings = await context.newPage();
  for (const view of [popup, settings]) view.on("pageerror", e => errors.push(e.message));
  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.goto(`${origin}/extension/popup/popup.html`);
  await popup.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
  await settings.goto(`${origin}/extension/options/options.html#tss`);
  await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
  const hideSwitch = "#hide-address", copySwitch = "#copy-student-id";
  for (const view of [popup, settings]) {
    assert.equal(await view.locator("#hide-address-label").innerText(), zh ? "隐私增强" : "Enhanced privacy");
    assert.equal(await view.locator("#copy-student-id-label").innerText(), zh ? "学号复制" : "Student ID copy");
    assert.equal(await view.locator(hideSwitch).isChecked(), true);
    assert.equal(await view.locator(copySwitch).isChecked(), true);
  }
  await toggle.click();
  await popup.locator(copySwitch).uncheck();
  await copy.waitFor({ state: "detached" });
  assert.equal(await settings.locator(copySwitch).isChecked(), false);
  assert.equal(await number.evaluate(n => getComputedStyle(n).userSelect), "none");
  assert.equal(await toggle.getAttribute("aria-expanded"), "true", "disabling copy preserves the expanded address");
  await checkPhoto(true);
  await toggle.click();
  await settings.locator(hideSwitch).uncheck();
  await toggle.waitFor({ state: "detached" });
  assert.equal(await popup.locator(hideSwitch).isChecked(), false);
  assert.equal(await address.isVisible(), true);
  await checkPhoto(false);
  assert.deepEqual(await page.evaluate(() => window.copies), ["001234567", "009876543"]);
  await page.reload();
  await page.evaluate(() => TritonCalFeatures.ready);
  assert.equal(await card.locator(".tritoncal-detail-action").count(), 0);
  await checkPhoto(false);
  assert.equal(await address.isVisible(), true);
  await settings.locator(copySwitch).check();
  await copy.waitFor();
  assert.equal(await popup.locator(copySwitch).isChecked(), true);
  assert.equal(await toggle.count(), 0);
  assert.equal(await address.isVisible(), true);
  await checkPhoto(false);
  // SAP 可以先渲染头像，稍后才挂载地址表单。
  const form = await card.locator(".sapUiFormResGridCont").elementHandle();
  await form.evaluate(node => node.remove());
  await popup.locator(hideSwitch).check();
  await page.waitForFunction(() => TritonCalFeatures.profilePrivacy());
  await checkPhoto(true);
  assert.equal(await toggle.count(), 0);
  await card.evaluate((node, form) => node.append(form), form);
  await toggle.waitFor();
  assert.equal(await address.isVisible(), false);
  await checkPhoto(true);
  await settings.locator(hideSwitch).uncheck();
  await toggle.waitFor({ state: "detached" });
  await checkPhoto(false);
  assert.equal(await copy.isVisible(), true);
  await popup.locator(hideSwitch).check();
  await toggle.waitFor();
  await checkPhoto(true);
  assert.equal(await settings.locator(hideSwitch).isChecked(), true);
  assert.equal(await copy.count(), 1);
  assert.equal(preferences["tritoncal:feature:scheduleExport"], false);
  assert.equal(preferences["tritoncal:feature:smartLayout"], false);
  assert.equal(preferences["tritoncal:feature:copyStudentId"], true);
  assert.equal(preferences["tritoncal:feature:hideAddress"], true);
  assert.deepEqual(errors, []);
  assert.deepEqual(foreignRequests, []);
  await context.close();
}

// 触屏会在轻触后模拟 :hover，不能因此让照片持续显示。
async function checkTouch(browser, origin) {
  const { context, errors, foreignRequests } = await createThemeContext(browser, origin,
    { hasTouch: true, viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await page.goto(`${origin}/tss/overview#YStudent-Overview`);
  const photo = page.locator(".personalDetClass .sapFAvatarImageHolder");
  await photo.tap();
  assert.equal(await photo.evaluate(node => getComputedStyle(node).filter), "blur(10px)");
  assert.deepEqual(errors, []);
  assert.deepEqual(foreignRequests, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.TRITONCAL_CHROME });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await check(browser, origin, "light", "zh-CN", 320);
    await check(browser, origin, "dark", "en-US", 1024);
    await checkTouch(browser, origin);
    console.log("Personal details passed in both themes and languages, including hover and touch.");
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
