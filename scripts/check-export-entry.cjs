// 只使用虚构卡片结构与课表，覆盖入口重绘、开关同步和本地导出。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixtureServer,createThemeContext}=require('./site-theme-fixtures.cjs');
const {server}=createFixtureServer({tss:'tss.ucsd.edu'},{tss:'fixtures/tss-export.html'});
const output=path.join(__dirname,'../out/export-entry');fs.mkdirSync(output,{recursive:true});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true,...(process.env.TRITONCAL_CHROME?{executablePath:process.env.TRITONCAL_CHROME}:{})});
 try {
 for(const locale of ['en-US','zh-CN']) for(const colorScheme of ['light','dark']) {
  const {context,preferences,errors,foreignRequests}=await createThemeContext(browser,origin,{locale,colorScheme,viewport:{width:900,height:700}});
  await context.addInitScript(()=>{const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'});};});
  const page=await context.newPage(); page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${origin}/tss/overview`);
  const button=page.locator('#tritoncal-export-button'); await button.waitFor(); assert.equal(await button.isDisabled(),true);
  const more=page.locator('#application-YStudent-Overview-component---card12Original--idMoreButton');
  const original=await more.evaluate(n=>n.outerHTML);
  await page.evaluate(()=>window.postMessage({channel:'tritoncal:timetable:v1',url:`${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`,body:JSON.stringify({d:{results:[{EventId:'FAKE',EventDate:'/Date(1796601600000)/',StartTime:'PT11H00M00S',EndTime:'PT12H00M00S',EventName:'TEST-101-LE (001)',CourseName:'Invented lesson',Room:'Example room',EventIsExam:false}]}})},location.origin));
  await button.waitFor({state:'visible'}); await page.waitForFunction(()=>!document.getElementById('tritoncal-export-button').disabled);
  await button.focus(); await page.keyboard.press('Enter');
  const view=page.locator('#tritoncal-week-root'); assert.equal(await view.isVisible(),true);
  const download=page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
  const file=await (await download).path();assert.match(fs.readFileSync(file,'utf8'),/BEGIN:VEVENT/);
  await page.keyboard.press('Escape'); assert.equal(await button.evaluate(n=>document.activeElement===n),true);
  const popup=await context.newPage();await popup.goto(`${origin}/extension/popup/popup.html`);await popup.waitForFunction(()=>document.documentElement.dataset.popupReady==='true');
  const settings=await context.newPage();await settings.goto(`${origin}/extension/options/options.html#feature-settings`);await settings.waitForFunction(()=>document.documentElement.dataset.settingsReady==='true');
  assert.equal(await settings.evaluate(()=>document.activeElement.id),'schedule-export');
  await popup.locator('#schedule-export').uncheck(); await button.waitFor({state:'detached'});assert.equal(await settings.locator('#schedule-export').isChecked(),false);
  assert.equal(await more.evaluate(n=>n.outerHTML),original,'original More remains untouched');
  await settings.locator('#schedule-export').check();await button.waitFor();assert.equal(await popup.locator('#schedule-export').isChecked(),true);
  assert.equal(preferences['tritoncal:feature:scheduleExport'],true);
  await button.click(); await popup.locator('#schedule-export').uncheck();assert.equal(await view.isVisible(),false,'disabling closes an open export dialog');
  await settings.locator('#schedule-export').check(); await button.waitFor();
  await page.evaluate(()=>{const old=document.getElementById('__box52');const replacement=old.cloneNode(true);replacement.id='__box999';replacement.querySelector('#tritoncal-export-entry')?.remove();old.replaceWith(replacement);});
  await button.waitFor();assert.equal(await button.count(),1);assert.equal(await page.locator('#__box999 #tritoncal-export-button').count(),1,'stable More survives regenerated box ids');
  await page.evaluate(()=>{location.hash='#/login';});await button.waitFor({state:'detached'});
  await page.evaluate(()=>{location.hash='#YStudent-Overview';});await button.waitFor();
  assert.equal(await button.evaluate(n=>getComputedStyle(n).boxShadow),'none','entry keeps host styling');
  await page.screenshot({path:path.join(output,`${locale}-${colorScheme}.png`)});
  await popup.locator('body').screenshot({path:path.join(output,`popup-${locale}-${colorScheme}.png`)});
  await settings.screenshot({path:path.join(output,`settings-${locale}-${colorScheme}.png`),fullPage:true});
  assert.deepEqual(await popup.evaluate(()=>window.__messages.map(m=>m.type)),['tritoncal:get-site-status']);
  assert.deepEqual(errors,[]);assert.deepEqual(foreignRequests,[]);
  await context.close();
 }
 const savedOff=await createThemeContext(browser,origin,{locale:'en-US',colorScheme:'dark'});
 savedOff.preferences['tritoncal:feature:scheduleExport']=false;
 const savedPage=await savedOff.context.newPage();await savedPage.goto(`${origin}/tss/overview`);
 await savedPage.waitForFunction(()=>document.getElementById('tritoncal-week-root'));
 assert.equal(await savedPage.locator('#tritoncal-export-button').count(),0,'a saved disabled choice is respected before mounting');
 await savedPage.evaluate(()=>TritonCalFeatures.setScheduleExport(true));
 await savedPage.locator('#tritoncal-export-button').waitFor();
 assert.equal(await savedPage.locator('#tritoncal-export-button').isDisabled(),true);
 await savedOff.context.close();
 console.log('Export entry passed: both languages and themes, passive readiness, actual ICS download, independent popup/options switches, dialog cleanup, host styling, authentication exclusion and SAP container replacement.');
 } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
