// 用合成 PlayKit 控件测试窗口和全屏快捷键、焦点和原生按钮，不加载课程媒体。
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");
const { createFixtureServer, createThemeContext } = require("./site-theme-fixtures.cjs");
const { server } = createFixtureServer({ podcast:"podcast.ucsd.edu" }, { podcast:"fixtures/podcast-player.html" });
const out = path.join(__dirname, "../out/podcast-player");
const waitFrames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function run(browser, origin, locale, colorScheme) {
  const { context, errors, foreignRequests, preferences } = await createThemeContext(browser, origin,
    { locale, colorScheme, viewport:{width:1180,height:760} }, { tab:{id:1,url:"https://podcast.ucsd.edu/watch/example"} });
  context.setDefaultTimeout(4000);
  try {
    const popup = await context.newPage(), settings = await context.newPage(), page = await context.newPage();
    for (const view of [popup,settings,page]) view.on("pageerror", e => errors.push(e.message));
    await popup.setViewportSize({width:360,height:600});
    await popup.goto(origin + "/extension/popup/popup.html");
    await settings.goto(origin + "/extension/options/options.html#podcast");
    await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
    const pref = settings.locator("#panel-podcast #podcast-player"), quick = popup.locator("#podcast-player");
    await quick.waitFor();
    assert.equal(await quick.isChecked(), true);
    assert.equal(await pref.isChecked(), true);
    assert.equal(await popup.locator("#tss-features").isVisible(), false);
    const english = locale === "en-US";
    assert.equal(await popup.locator("#podcast-player-label").textContent(), english ? "Button & shortcut fixes" : "按键修复");
    assert.equal(await popup.locator("#podcast-features input").count(), 1);
    const fullscreen = settings.locator("#podcast-fullscreen"), windowed = settings.locator("#podcast-windowed");
    const volume = settings.locator("#podcast-volume");
    assert.deepEqual(await settings.locator("#podcast-fixes [data-label]").allTextContents(),
      english ? ["Fullscreen controls", "Windowed shortcuts", "Volume memory"] : ["全屏操作", "非全屏快捷键", "音量记忆"]);
    assert.ok(await fullscreen.isChecked() && await windowed.isChecked() && await volume.isChecked());
    await popup.screenshot({path:path.join(out,locale + "-popup.png")});
    await settings.locator("#podcast-features").screenshot({path:path.join(out,locale + "-settings.png")});
    await settings.locator("#site-podcast").uncheck();
    assert.equal(await quick.isChecked(), true);
    const root = page.locator(".kaltura-player-container"), player = page.locator(".playkit-player");
    const marked = page.locator("[data-tritoncal-player]");
    const play = page.getByRole("button",{name:"Play",exact:true}), cue = page.locator(".playkit-cue-bottom");
    const full = page.getByRole("button",{name:"Fullscreen"});
    const isPlaying = () => player.evaluate(n => n.classList.contains("playing"));
    const focused = () => play.evaluate(n => n === document.activeElement);
    const press = key => page.keyboard.press(key);
    const click = async target => {await target.click();await waitFrames(page)};
    const audio = () => page.evaluate(() => {
      const video = document.querySelector("video");
      return [video.volume, video.muted, localStorage.getItem("@playkit-js/kaltura-player-js_volume")];
    });
    const silence = async () => {
      await page.evaluate(() => {
        const video = document.querySelector("video");
        video.volume = 0;
        video.muted = true;
        localStorage.setItem("@playkit-js/kaltura-player-js_volume", "0");
        localStorage.setItem("@playkit-js/kaltura-player-js_muted", "true");
      });
      await page.getByRole("button", {name:"Unmute"}).waitFor();
      assert.deepEqual(await audio(), [0, true, "0"]);
    };
    const unmute = () => click(page.getByRole("button", {name:"Unmute"}));
    const hover = async visible => player.evaluate((n,on)=>n.classList.toggle("playkit-hover",on),visible);
    const open = async route => {
      await page.goto(origin + route);
      await page.evaluate(() => TritonCalFeatures.ready);
      assert.equal(await marked.count(),0);
    };
    const start = async route => {
      await open(route);
      await click(full);
      assert.equal(await root.evaluate(n=>document.fullscreenElement===n),true);
    };
    // 检查浏览器默认滚动行为，不用假键盘事件替代真实按键。
    const handled = async key => {
      await page.evaluate(() => {
        window.keyHandled = null;
        const check = event => {
          if (!event.isTrusted) return;
          window.keyHandled = event.defaultPrevented;
          window.removeEventListener("keydown",check);
        };
        window.addEventListener("keydown",check);
      });
      await press(key);
      return page.evaluate(()=>window.keyHandled);
    };
    await open("/watch/example");
    assert.ok(await page.evaluate(()=>document.activeElement===document.body && document.body.scrollHeight>innerHeight));
    assert.equal(await handled("Space"),true);
    assert.equal(await isPlaying(),true);
    await page.keyboard.down("Space"); await page.keyboard.down("Space"); await page.keyboard.up("Space");
    assert.equal(await isPlaying(),false,"holding Space toggles playback just once");
    assert.equal(await handled("ArrowRight"),true);
    assert.equal(await player.getAttribute("data-seconds"),"31");
    assert.equal(await handled("ArrowLeft"),true);
    assert.equal(await player.getAttribute("data-seconds"),"30");
    await waitFrames(page);
    assert.ok(await page.evaluate(()=>scrollX===0 && scrollY===0 && document.activeElement===document.body));
    await press("Control+ArrowRight");
    assert.equal(await player.getAttribute("data-seconds"),"30");
    const input = page.getByRole("textbox"), slider = page.getByRole("slider");
    await click(input); await press("Space"); await press("ArrowLeft");
    assert.equal(await input.inputValue()," ");
    await input.fill("");
    await click(slider); assert.equal(await handled("ArrowRight"),false);
    assert.equal(await player.getAttribute("data-seconds"),"30");
    await play.focus(); await press("ArrowRight");
    assert.equal(await player.getAttribute("data-seconds"),"31","no double seek when PlayKit has focus");
    await click(page.locator(".playkit-overlay-action"));
    assert.equal(await isPlaying(),true);
    assert.equal(await handled("Space"),true);
    assert.equal(await isPlaying(),false);
    await play.evaluate(node=>node.disabled=true);
    assert.equal(await handled("ArrowRight"),false);
    await play.evaluate(node=>node.disabled=false);
    await root.evaluate(node=>node.hidden=true);
    assert.equal(await handled("ArrowRight"),false);
    await root.evaluate(node=>node.hidden=false);
    assert.equal(await handled("ArrowLeft"),true);
    assert.equal(await player.getAttribute("data-seconds"),"30");
    await windowed.uncheck();
    await quick.uncheck(); await quick.check();
    assert.equal(await windowed.isChecked(),false);
    await open("/watch/example");
    assert.equal(await handled("Space"),false);
    await page.waitForFunction(()=>scrollY>0);
    assert.equal(await isPlaying(),false,"windowed switch off restores page scroll");
    await open("/watch/example");
    await fullscreen.uncheck(); await windowed.check();
    assert.equal(await handled("ArrowRight"),true,"works with fullscreen fixes off");
    await quick.uncheck();
    assert.equal(await handled("ArrowLeft"),false,"master off");
    await quick.check();
    assert.equal(await handled("ArrowLeft"),true);
    await fullscreen.check();
    await open("/watch/login"); assert.equal(await handled("Space"),false);
    await open("/podcast/"); assert.equal(await handled("ArrowRight"),false);
    await start("/watch/example");
    assert.equal(await marked.count(),1);
    assert.equal(await focused(),true);
    assert.equal(await player.evaluate(n=>{n.scrollTop=238;return n.scrollTop}),0);
    assert.equal(await page.locator(".transcript").evaluate(n=>{n.scrollTop=42;return n.scrollTop}),42);
    // 在鼠标按下和松开之间切换淡出状态，验证边缘点击不会掉到按钮外。
    for (const [button,expected] of [["Forward",40],["Back",30],["Play",30]]) {
      await hover(true);
      const b = page.getByRole("button",{name:button,exact:true}), before = await b.boundingBox();
      await page.mouse.move(before.x + before.width - 4, before.y + 4);
      await page.mouse.down();
      await hover(false);
      assert.deepEqual(await b.boundingBox(),before);
      await page.mouse.up();
      await waitFrames(page);
      assert.equal(await focused(), true);
      assert.equal(await player.getAttribute("data-seconds"),String(expected));
    }
    assert.equal(await isPlaying(),true);
    // 即使进度条透明，字幕下缘也必须落在画面上。
    const c = await cue.boundingBox(), seek = await page.locator(".playkit-seek-bar").boundingBox();
    assert.ok(c.y+c.height<seek.y);
    await page.mouse.click(c.x+c.width/2,c.y+c.height-3);
    await waitFrames(page);
    assert.equal(await isPlaying(),false);
    assert.equal(await focused(),true);
    await press("ArrowRight"); assert.equal(await player.getAttribute("data-seconds"),"31");
    await press("ArrowLeft"); assert.equal(await player.getAttribute("data-seconds"),"30");
    await hover(true);
    const cc = page.getByRole("button",{name:"CC"});
    await click(cc); await click(cc);
    await press("Space");
    assert.equal(await isPlaying(),true);
    assert.equal(await cue.isVisible(),true);
    await click(page.getByRole("button",{name:"Settings"}));
    assert.equal(await focused(),false);
    await cc.focus(); await press("Space"); await waitFrames(page);
    assert.equal(await cue.isVisible(),false,"keyboard activation of CC stays native");
    await click(input); await press("Space"); await press("ArrowRight");
    assert.equal(await input.inputValue()," ");
    assert.equal(await player.getAttribute("data-seconds"),"30");
    await click(slider); assert.ok(await slider.evaluate(n=>document.activeElement===n));
    // 在页面内通过模拟存储广播开关变化，避免切换浏览器标签导致自动退出全屏。
    const key = "tritoncal:feature:podcastPlayer";
    const change = async value => page.evaluate(([key,value])=>window.__setPreferences({[key]:value}),[key,value]);
    await change(false);
    assert.equal(await marked.count(),0);
    assert.equal(await pref.isChecked(),false);
    await click(cc); assert.equal(await cc.evaluate(n=>n===document.activeElement),true);
    const visible = await play.boundingBox();
    await hover(false); assert.notDeepEqual(await play.boundingBox(),visible);
    await hover(true);
    await change(true); await waitFrames(page);
    assert.equal(await marked.count(),1);
    await click(full);
    assert.equal(await marked.count(),0);
    assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
    await click(page.locator(".playkit-overlay-action"));
    assert.equal(await handled("ArrowRight"),true,"windowed shortcuts resume on fullscreen exit");
    assert.equal(await player.getAttribute("data-seconds"),"31");
    await quick.uncheck(); assert.equal(await pref.isChecked(),false);
    await start("/watch/example");
    assert.equal(await marked.count(),0);
    await silence(); await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0"], "master off leaves PlayKit unchanged");
    await click(full);
    await pref.check();assert.equal(await quick.isChecked(),true);
    assert.equal(preferences["tritoncal:siteTheme:podcast"],false);
    await volume.uncheck();
    await start("/watch/example");
    assert.equal(await marked.count(),1);
    await silence(); await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0"], "volume fix can be disabled independently");
    await click(full);
    await fullscreen.uncheck();
    await volume.check();
    await quick.uncheck(); await quick.check();
    assert.equal(await fullscreen.isChecked(),false);
    assert.equal(await volume.isChecked(),true);
    await start("/watch/example");
    assert.equal(await marked.count(),0);
    await silence(); await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0.5"], "volume fix works with fullscreen controls off");
    await click(full);
    await page.reload();
    await page.evaluate(() => TritonCalFeatures.ready);
    assert.deepEqual(await audio(), [0.5, false, "0.5"], "unmuted level survives refresh");
    await silence();
    await page.goto(origin + "/watch/next");
    await page.evaluate(() => TritonCalFeatures.ready);
    assert.deepEqual(await audio(), [0, true, "0"], "deliberate zero survives switching lectures");
    await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0.5"], "unmute works after changing lectures");
    await silence();
    await settings.evaluate(() => localStorage.setItem("@playkit-js/kaltura-player-js_volume", "0.37"));
    await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0.37"], "a different tab's newer level wins");
    await fullscreen.check();
    await start("/watch/login");
    assert.equal(await marked.count(),0);
    await silence(); await unmute();
    assert.deepEqual(await audio(), [0.5, false, "0"]);
    await click(full);
    assert.deepEqual(errors,[]);
    assert.deepEqual(foreignRequests,[]);
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.TRITONCAL_CHROME});
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const origin="http://127.0.0.1:"+server.address().port;
    await run(browser,origin,"en-US","dark");
    await run(browser,origin,"zh-CN","light");
    console.log("Podcast controls passed in English and Chinese: windowed shortcuts, fullscreen, captions, focus, volume memory, exclusions and nested switches.");
  } finally { await browser.close(); server.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
