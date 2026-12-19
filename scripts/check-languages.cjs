// 使用本地合成页面检查语言切换、窄屏布局及 TSS 注入控件。不会连接真实站点。
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");
const { languages } = require("./build-locales.cjs");
const { server } = createFixtureServer({tss:"tss.ucsd.edu"}, {tss:"fixtures/tss-export.html"});
const output = path.join(__dirname, "../out/languages");
fs.mkdirSync(output, { recursive:true });
const rows = Array.from({length:25}, (_,i) => ({
  EventId:"EXAMPLE-" + i%5, ModuleId:"0001",
  EventDate:`/Date(${Date.UTC(2026,8,28+i%5+7*Math.floor(i/5))})/`,
  StartTime:"PT09H30M00S", EndTime:"PT10H20M00S",
  EventName:"TEST-101-LE (001-000)", CourseName:"Example course", Room:"DEMO 101", EventIsExam:false
}));

// 既检查可见文本，也检查选择框中当前选项的可用宽度。
function inspect(root) {
  const issues = [];
  const canvas = document.createElement("canvas").getContext("2d");
  for (const node of (root.shadowRoot || root).querySelectorAll("button,select,h1,h2,h3,.site-name,.tc-switch,.overview-row,.setting-group,.toggle-row,.feature-toggle,.nav-link,.day-title,.timezone-value")) {
    if (!node.getClientRects().length || !node.clientWidth) continue;
    if (node.tagName === "SELECT") {
      const css = getComputedStyle(node);
      // 时区选择框是透明点击层，实际显示的时区由上方的 .timezone-value 验收。
      if (css.opacity === "0" && node.closest(".timezone")) continue;
      canvas.font = css.font;
      const available = node.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 16;
      const text = node.selectedOptions[0]?.text || "";
      if (canvas.measureText(text).width > available + 1) issues.push([node.id || node.dataset.focus,text,Math.ceil(canvas.measureText(text).width - available)]);
    } else if (node.scrollWidth > node.clientWidth + 2) issues.push([node.id || node.className,node.innerText.slice(0,40),node.scrollWidth-node.clientWidth]);
  }
  return issues;
}
async function run() {
  const browser = await chromium.launch({executablePath:process.env.TRITONCAL_CHROME});
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const origin = "http://127.0.0.1:" + server.address().port;
    const {context,errors,foreignRequests} = await createThemeContext(browser,origin,{
      locale:"en-US",viewport:{width:1280,height:820},reducedMotion:"reduce",timezoneId:"America/Los_Angeles"
    });
    context.setDefaultTimeout(6000);
    await context.addInitScript(() => {
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options){ return attach.call(this,{...options,mode:"open"}); };
    });
    await context.route("**/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?*",route=>route.fulfill({json:{d:{results:[]}}}));
    const [popup,settings,page] = await Promise.all([context.newPage(),context.newPage(),context.newPage()]);
    for (const tab of [popup,settings,page]) tab.on("pageerror",e=>errors.push(e.message));
    await popup.setViewportSize({width:360,height:600});
    await Promise.all([popup.goto(origin+"/extension/popup/popup.html"),settings.goto(origin+"/extension/options/options.html"),page.goto(origin+"/tss/overview")]);
    await settings.waitForFunction(()=>document.documentElement.dataset.settingsReady === "true");
    await popup.waitForFunction(()=>document.documentElement.dataset.popupReady === "true");
    const language = settings.locator("#language-select");
    assert.deepEqual(await language.locator("option").evaluateAll(list=>list.map(n=>n.value)),["auto",...languages]);
    const button = page.locator("#tritoncal-export-button"), view = page.locator("#tritoncal-week-root");
    await button.waitFor();
    await page.evaluate(rows=>{
      window.postMessage({channel:"tritoncal:timetable:v1",url:location.origin+"/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet",body:JSON.stringify({d:{results:rows}})},location.origin);
    },rows);
    await button.click();
    const issues = [];
    for (const [index,id] of languages.entries()) {
      const pathFor = type=>path.join(output,id+"-"+type+".png");
      const scheme = index%2 ? "dark" : "light";
      await Promise.all([popup,settings,page].map(tab=>tab.emulateMedia({ colorScheme:scheme })));
      await language.selectOption(id);
      const strings = require("../extension/_locales/"+id+"/messages.json");
      await popup.waitForFunction(expected=>document.getElementById("schedule-export-label").textContent===expected,strings.scheduleExportFeature.message);
      await view.getByText(strings.dialogTitle.message,{exact:true}).waitFor();
      assert.equal(await button.textContent(),"Export");
      assert.equal(await button.getAttribute("aria-label"),"Preview and export schedule");
      assert.equal(await view.getAttribute("lang"), await settings.locator("html").getAttribute("lang"));
      assert.equal(await popup.locator("html").getAttribute("lang"),await view.getAttribute("lang"));
      assert.ok(await view.locator(".picture-canvas").innerText().then(text=>text.includes("TEST")));
      assert.ok((await popup.locator("body").boundingBox()).height <= 600,id+" popup height");
      const check = async (node,name) => {
        const problems = await node.evaluate(inspect);
        if (problems.length) { console.log(id,name,JSON.stringify(problems)); issues.push([id,name,problems]); }
      };
      await check(popup.locator("body"),"popup");
      await check(settings.locator("body"),"settings");
      await check(view,"export");
      await popup.locator("body").screenshot({path:pathFor("popup")});
      await settings.locator("#panel-global").screenshot({path:pathFor("settings")});
      await settings.locator("#panel-tss .settings-card").first().screenshot({path:pathFor("features")});
      await settings.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:pathFor("export")});
      await view.locator('[data-focus="ics"]').scrollIntoViewIfNeeded();
      await view.locator(".controls").screenshot({path:pathFor("downloads")});
      await view.locator('[data-focus="view:week"]').click();
      await check(view,"week");
      await view.locator('[data-focus="view:final"]').click();
      await check(view,"final");
      await view.locator('[data-focus="view:typical"]').click();
      await settings.setViewportSize({width:320,height:760});
      await page.setViewportSize({width:390,height:844});
      await check(settings.locator("body"),"mobile settings");
      await check(view,"mobile export");
      for(const tab of [settings,page]) assert.equal(await tab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,id+" width");
      await view.locator(".controls").evaluate(node=>{node.scrollTop=0});
      await page.screenshot({path:pathFor("mobile")});
      await settings.setViewportSize({width:1280,height:820});
      await page.setViewportSize({width:1280,height:820});
      console.log(id,"rendered");
    }
    await language.selectOption("auto");
    await view.getByText("Timetable preview & export",{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    assert.deepEqual(foreignRequests,[]);
    assert.equal(issues.length,0,"visible control overflow");
    await context.close();
  } finally { await browser.close();server.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
