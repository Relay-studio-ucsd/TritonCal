// 本地 SAP 形状的合成顶栏和卡片，不连接 TSS 或使用真实资料。
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");
const { server } = createFixtureServer({ tss: "tss.ucsd.edu" }, { tss: "fixtures/tss-layout.html" });
const out = path.join(__dirname, "../out/header-cards");
const marker = "data-tritoncal-header-card";
const bar = "#tritoncal-header-cards";
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

// 按实页的左右区和中间弹性搜索区复现空间约束。
async function shell(page) {
  await page.addStyleTag({ content:`
    #shell-header { display:flex; align-items:center; height:52px; padding:0 24px; overflow:hidden; position:relative; background:#17334d; color:white }
    #shell-header-hdr-begin { display:flex; align-items:center; gap:18px; white-space:nowrap; overflow:hidden; height:100%; width:438px }
    #shell-header-hdr-begin b { font:21px Georgia,serif; border-bottom:1px solid #ffcd00 }
    #shell-header-hdr-begin strong { font-size:17px }
    #shell-header-hdr-search-container { flex:1 10 auto; overflow:hidden }
    #shell-header-hdr-end { display:flex; flex:none; justify-content:space-around; align-items:center; width:140px; font-size:19px }
    #shell-header-hdr-end b { border-radius:100%; background:#304356; padding:8px; font-size:13px }
    @media(max-width:650px) { #shell-header { padding:0 8px } #shell-header-hdr-begin strong { display:none } #shell-header-hdr-end { width:96px } }
  ` });
  await page.locator("header").evaluate(header => {
    header.id = "shell-header";
    header.className = "sapUshellShellHeader sapContrastPlus";
    header.innerHTML = '<div id="shell-header-hdr-begin">‹ <b>UC San Diego</b><strong>Triton Student System</strong></div>' +
      '<div id="shell-header-hdr-search-container"></div><div id="shell-header-hdr-end"><span>⌕</span><span>♢</span><b>EX</b></div>';
  });
}
// SAP 按位置复用顶栏子节点，先恢复三个原生区域，再丢弃多出的节点。
async function redrawShell(page, reuseBar = false) {
  await page.locator("#shell-header").evaluate((header, reuseBar) => {
    const end = header.querySelector("#shell-header-hdr-end");
    const actions = reuseBar ? header.querySelector("#tritoncal-header-cards") : header.children[2];
    if (actions !== end) {
      actions.id = end.id;
      actions.replaceChildren(...end.childNodes);
      end.remove();
    }
    while (header.children.length > 3) header.lastElementChild.remove();
  }, reuseBar);
  await settle(page);
  assert.equal(await page.locator("#shell-header-hdr-end > *").count(), 3, "SAP actions must survive an in-place redraw");
  assert.equal(await page.locator("#shell-header > :nth-child(3)").getAttribute("id"), "shell-header-hdr-end");
  assert.equal(await page.locator("#shell-header-hdr-end").evaluate(end => {
    let clicked = false;
    const onClick = () => { clicked = true; };
    end.parentElement.addEventListener("click", onClick);
    end.lastElementChild.click();
    end.parentElement.removeEventListener("click", onClick);
    return clicked;
  }), true, "native menu events still reach SAP");
  assert.equal(await page.locator(bar).count(), 1);
  assert.equal(await page.locator("head style").evaluateAll(styles =>
    styles.filter(s => s.textContent.includes("#tritoncal-header-cards")).length), 1, "no orphaned header styles");
}
async function run(browser, origin, locale, colorScheme) {
  const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin,
    { locale, colorScheme, viewport: { width:1202, height:810 }, reducedMotion:"reduce" });
  context.setDefaultTimeout(4500);
  try {
    const page = await context.newPage(), popup = await context.newPage(), settings = await context.newPage();
    for (const view of [page, popup, settings]) view.on("pageerror", e => errors.push(e.message));
    const card = code => page.locator('[id$="--ovpLayout--card' + code + '"]');
    const trigger = code => page.locator(bar + ' [aria-controls$="--card' + code + '"]');
    const option = code => settings.locator("#header-card-" + code);
    const master = popup.locator("#header-cards");
    const group = page.locator(bar);
    const menu = page.locator(bar + " > button");
    await page.goto(origin + "/tss/overview#YStudent-Overview");
    await shell(page);
    await popup.setViewportSize({width:360,height:600});
    await popup.goto(origin + "/extension/popup/popup.html");
    await popup.waitForFunction(() => document.documentElement.dataset.popupReady === "true");
    await settings.goto(origin + "/extension/options/options.html#tss");
    await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
    assert.equal(await master.isChecked(), false);
    assert.equal(await group.count(), 0);
    assert.equal(await page.locator("[popover]").count(), 0);
    assert.equal(await settings.locator("#header-card-list input").count(), 7);
    assert.equal(await popup.locator("#header-card-list input").count(), 0);
    const codes = ["02","00","01","03","12","05","08"];
    for (const code of codes) assert.equal(await option(code).isChecked(), ["02","00"].includes(code));
    await master.check();
    await trigger("02").waitFor();
    await settle(page);
    assert.equal(await settings.locator("#header-cards").isChecked(), true);
    await settings.locator("#header-card-settings").screenshot({path:path.join(out,colorScheme + "-choices.png")});
    assert.equal(await group.locator(".tc-card-trigger").count(), 2);
    assert.equal(await card("02").isVisible(), false);
    assert.equal(await card("00").isVisible(), false);
    assert.equal(await card("01").isVisible(), true);
    assert.equal(await card("02").evaluate(n => n.style.gridRowEnd), "");
    assert.equal(await card("02").getAttribute("data-tritoncal-card-columns"), null);
    await redrawShell(page);
    await settings.locator("#smart-layout").uncheck();
    await redrawShell(page);
    await settings.locator("#smart-layout").check();
    await redrawShell(page);
    await redrawShell(page, true);
    await page.setViewportSize({width:360,height:530});
    await menu.waitFor();
    await menu.click();
    await trigger("02").waitFor();
    await page.screenshot({path:path.join(out,colorScheme + "-default-narrow.png")});
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:1202,height:810});
    await trigger("02").waitFor();
    await trigger("02").hover();
    assert.equal(await card("02").isVisible(), false);
    await trigger("02").click();
    await card("02").waitFor();
    assert.equal(await trigger("02").getAttribute("aria-expanded"), "true");
    // 模拟迟到的 Upcoming Classes 触发网格重新排序，展开的 DES 不能被搬动。
    await card("12").evaluate(n => {
      const grid = n.parentElement;
      window.movedPanels = [];
      window.panelAudit = new MutationObserver(records => {
        for (const record of records) for (const child of record.removedNodes) {
          if (child.hasAttribute?.("data-tritoncal-header-card")) window.movedPanels.push(child.id);
        }
      });
      window.panelAudit.observe(grid, {childList:true});
      grid.append(n);
    });
    await settle(page);
    assert.deepEqual(await page.evaluate(() => {
      window.panelAudit.disconnect();
      return window.movedPanels;
    }), []);
    assert.equal(await card("02").isVisible(), true);
    assert.deepEqual(await page.locator(".sapOvpDashboardLayoutItem:not([" + marker + "])").evaluateAll(nodes =>
      nodes.map(n => n.id.slice(-2))), ["12","05","01","03","08"]);
    assert.equal(await trigger("02").evaluate(n=>n.getBoundingClientRect().right <= document.querySelector("#shell-header-hdr-end").getBoundingClientRect().left),true);
    assert.equal(await card("02").evaluate(n=>n.scrollWidth <= n.clientWidth + 1),true);
    await page.screenshot({path:path.join(out,colorScheme + "-des.png")});
    await trigger("00").click();
    await card("00").waitFor();
    assert.equal(await card("02").isVisible(), false);
    await card("00").locator("button").first().click();
    assert.equal(await page.evaluate(() => window.fixtureActions), 1);
    await page.keyboard.press("Escape");
    assert.equal(await card("00").isVisible(), false);
    await trigger("00").press("Enter");
    await card("00").waitFor();
    await trigger("00").click();
    assert.equal(await card("00").isVisible(), false);
    await option("02").uncheck();
    await card("02").waitFor();
    await settle(page);
    assert.match(await card("02").evaluate(n => n.style.gridRowEnd), /^span \d+$/);
    assert.equal(await card("02").getAttribute("data-tritoncal-card-columns"), "2");
    await option("12").check();
    await trigger("12").click();
    await page.locator("#tritoncal-export-button").waitFor();
    await page.locator("#shell-header-hdr-begin").click();
    assert.equal(await card("12").isVisible(), false);
    await master.uncheck();
    await group.waitFor({state:"detached"});
    assert.equal(await page.locator("[" + marker + "], [popover]").count(), 0);
    assert.equal(await card("12").isVisible(), true);
    assert.equal(await option("12").isChecked(), true);
    await settings.locator("#header-cards").check();
    await trigger("12").waitFor();
    assert.equal(await master.isChecked(), true);
    assert.equal(await trigger("02").count(), 0);
    await page.setViewportSize({width:360,height:530});
    await menu.waitFor();
    await menu.click();
    await trigger("00").waitFor();
    await page.screenshot({path:path.join(out,colorScheme + "-narrow.png")});
    await trigger("00").click();
    await card("00").waitFor();
    assert.equal(await page.locator(":popover-open").count(), 1);
    const box = await card("00").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 360 && box.y + box.height <= 530);
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:1202,height:810});
    await trigger("12").waitFor();
    await settings.locator("#smart-layout").uncheck();
    await trigger("00").click();
    await card("00").waitFor();
    assert.equal(await card("00").evaluate(n=>getComputedStyle(n).position), "fixed");
    await settings.locator("#smart-layout").check();
    await page.evaluate(() => { location.hash = "#YStudent-Other"; });
    await group.waitFor({state:"detached"});
    assert.equal(await page.locator("[" + marker + "], [popover]").count(), 0);
    await page.evaluate(() => { location.hash = "#YStudent-Overview"; });
    await trigger("00").waitFor();
    await group.locator(".tc-card-tray").evaluate(node=>node.replaceChildren());
    await trigger("00").waitFor();
    await card("00").evaluate(n => n.replaceWith(n.cloneNode(true)));
    await page.locator("#shell-header").evaluate(n => n.replaceWith(n.cloneNode(true)));
    await trigger("00").click();
    await card("00").waitFor();
    assert.equal(await group.count(), 1);
    await page.locator("#shell-header").evaluate(n => n.remove());
    await group.waitFor({state:"detached"});
    assert.equal(await page.locator("[" + marker + "], [popover]").count(), 0);
    assert.equal(await card("00").isVisible(), true);
    await page.reload();
    await shell(page);
    await trigger("00").waitFor();
    assert.equal(await trigger("02").count(), 0);
    for (const code of codes) await option(code).check();
    await settle(page);
    assert.equal(await page.locator("[" + marker + "]").count(), 7);
    for (const code of codes) {
      if (await menu.isVisible()) await menu.click();
      await trigger(code).click();
      await card(code).waitFor();
      assert.equal(await page.locator(":popover-open").count(), 1);
      await page.keyboard.press("Escape");
    }
    for (const code of codes) await option(code).uncheck();
    await group.waitFor({state:"detached"});
    assert.equal(await page.locator(".sapOvpDashboardLayoutItem:visible").count(), 7);
    assert.equal(preferences["tritoncal:feature:headerCards"],true);
    assert.deepEqual(errors, []);
    assert.deepEqual(foreignRequests, []);
  } finally {
    if (errors.length) console.error(errors);
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({executablePath:process.env.TRITONCAL_CHROME});
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const origin = "http://127.0.0.1:" + server.address().port;
    await run(browser,origin,"en-US","dark");
    await run(browser,origin,"zh-CN","light");
    console.log("Header cards passed in both languages and themes.");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
