// 设置页与独立站点主题的本地回归；所有网页、偏好和内容均为虚构。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const {createFixtureServer,createThemeContext,installFixtureChrome,settingsPanel}=require('./site-theme-fixtures.cjs');
const root=path.join(__dirname,'..'),output=path.join(root,'out/options');fs.mkdirSync(output,{recursive:true});
const hosts={tss:'tss.ucsd.edu',canvas:'canvas.ucsd.edu',podcast:'podcast.ucsd.edu',sso:'a5.ucsd.edu',campus:'students.ucsd.edu',parking:'ucsd.aimsparking.com',prairielearn:'us.prairielearn.com',hdh:'hdh-web.ucsd.edu'};

// 本地视觉预览只模拟自己的偏好 API，不连接已安装扩展或任何真实站点。
function servePreview(){
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'extension/manifest.json'),'utf8'));
 const files=new Set(manifest.content_scripts.flatMap(e=>[...(e.js||[]),...(e.css||[])]).concat(['options/options.html','options/options.js']));
 const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.replace(/^\/extension\//,'');
  if(!files.has(file)){res.writeHead(404);res.end();return}
  let body=fs.readFileSync(path.join(root,'extension',file),'utf8');
  if(file==='options/options.html'){
   const mock=`<script>let previewPrefs={};window.__getPreferences=async()=>({...previewPrefs});window.__setPreferences=async values=>{const changes=Object.fromEntries(Object.entries(values).map(([key,newValue])=>[key,{oldValue:previewPrefs[key],newValue}]));Object.assign(previewPrefs,values);for(const listener of window.__storageListeners||[])listener(changes,'local')};(${installFixtureChrome.toString()})(${JSON.stringify({version:manifest.version,locale:'zh-CN'})});</script>`;
   body=body.replace('<head>','<head>'+mock);
  }
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8');res.end(body);
 });
 server.listen(0,'127.0.0.1',()=>console.log(`Options preview: http://127.0.0.1:${server.address().port}/extension/options/options.html`));
}
async function run(){
 const {server}=createFixtureServer(hosts);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true,...(process.env.TRITONCAL_CHROME?{executablePath:process.env.TRITONCAL_CHROME}:{})});
 try{
 for(const locale of ['en-US','zh-CN'])for(const scheme of ['light','dark']){
  const {context,preferences,errors,foreignRequests}=await createThemeContext(browser,origin,{locale,colorScheme:scheme,viewport:{width:1440,height:1000}});
  const settings=await context.newPage();await settings.goto(`${origin}/extension/options/options.html`);await settings.waitForFunction(()=>document.documentElement.dataset.settingsReady==='true');
  assert.deepEqual(preferences,{},'defaults are inferred without storage writes');
  assert.equal(await settings.locator('[data-panel]:visible').count(),11);assert.equal(await settings.locator('#nav-global').getAttribute('aria-current'),'location');
  assert.equal(await settings.locator('.sidebar').evaluate(n=>getComputedStyle(n).boxShadow.includes('inset')),false,'sidebar is raised');
  assert.equal(await settings.locator('#nav-global').evaluate(n=>getComputedStyle(n).boxShadow.includes('inset')),true,'selected navigation is recessed');
  assert.equal(await settings.locator('#panel-global .settings-card').evaluate(n=>getComputedStyle(n).boxShadow.includes('inset')),true);
  await settings.screenshot({path:path.join(output,`${locale}-${scheme}-global.png`)});
  for(const id of Object.keys(hosts)){
   await settingsPanel(settings,id);assert.equal(await settings.locator('[data-panel]:visible').count(),11);assert.equal(await settings.locator(`#site-theme-${id}`).inputValue(),'global');
   assert.equal(await settings.locator(`#site-${id}`).isChecked(),true);assert.equal(await settings.locator(`#site-theme-${id} option`).count(),4);
   const domains=await settings.locator(`#site-${id}-domains`).textContent();assert.ok(domains.includes(hosts[id]));
  }
  assert.equal(await settings.locator('#site-navigation .nav-link').count(),4);
  assert.equal(await settings.locator('#panel-other [data-panel]').count(),5);
  assert.equal(await settings.locator('#panel-other .settings-card').count(),1,'minor sites share one compact card');
  assert.ok(await settings.locator('.other-sites-card').evaluate(n=>n.getBoundingClientRect().height<650),'five collapsed rows fit in a compact desktop group');
  await settingsPanel(settings,'tss');await settings.screenshot({path:path.join(output,`${locale}-${scheme}-tss.png`)});
  // 手动阅读只改变位置高亮；点击相同 hash 仍可重新定位，且兼容减少动态效果。
  await settingsPanel(settings,'other');
  await settings.screenshot({path:path.join(output,`${locale}-${scheme}-other.png`)});
  await settings.locator('#site-theme-tss').focus();
  await settings.locator('#panel-canvas').evaluate(n=>n.scrollIntoView({block:'start',behavior:'instant'}));
  await settings.waitForFunction(()=>document.querySelector('#nav-canvas').getAttribute('aria-current')==='location');
  assert.equal(new URL(settings.url()).hash,'#other','scroll spy must not add history entries');
  assert.equal(await settings.evaluate(()=>document.activeElement.id),'site-theme-tss','scroll spy never steals focus');
  await settings.locator('#nav-other').click();
  await settings.waitForFunction(()=>Math.abs(document.querySelector('#panel-other').getBoundingClientRect().top-32)<2);
  assert.equal(await settings.locator('#nav-other').getAttribute('aria-current'),'location');
  await settings.emulateMedia({reducedMotion:'reduce'});await settings.locator('#nav-tss').click();
  await settings.waitForFunction(()=>document.activeElement.id==='section-tss-title');
  assert.ok(Math.abs(await settings.locator('#panel-tss').evaluate(n=>n.getBoundingClientRect().top)-32)<2);
  await settings.emulateMedia({reducedMotion:'no-preference'});
  const tss=await context.newPage(),canvas=await context.newPage();await tss.goto(`${origin}/tss/overview`);await canvas.goto(`${origin}/canvas/normal`);
  const marker=page=>page.locator('html').getAttribute('data-tritoncal-site-theme');
  await settingsPanel(settings,'global');await settings.locator('#theme-select').focus();await settings.locator('#theme-select').selectOption('dark');
  assert.equal(await settings.evaluate(()=>document.activeElement.id),'theme-select');
  await tss.waitForFunction(()=>document.documentElement.dataset.tritoncalSiteTheme==='dark');assert.equal(await marker(canvas),'dark');
  await settingsPanel(settings,'tss');await settings.locator('#site-theme-tss').focus();await settings.locator('#site-theme-tss').selectOption('light');
  await tss.waitForFunction(()=>document.documentElement.dataset.tritoncalSiteTheme==='light');assert.equal(await marker(canvas),'dark');
  assert.equal(await settings.evaluate(()=>document.activeElement.id),'site-theme-tss');assert.equal(preferences['tritoncal:theme'],'dark');
  await settings.locator('#site-theme-tss').selectOption('auto');
  for(const page of [settings,tss,canvas])await page.emulateMedia({colorScheme:'light'});
  await tss.waitForFunction(()=>document.documentElement.dataset.tritoncalSiteTheme==='light');assert.equal(await marker(canvas),'dark');
  for(const page of [settings,tss,canvas])await page.emulateMedia({colorScheme:'dark'});
  await tss.waitForFunction(()=>document.documentElement.dataset.tritoncalSiteTheme==='dark');
  await settings.locator('#site-theme-tss').selectOption('light');await settings.locator('#site-tss').uncheck();
  await tss.waitForFunction(()=>!document.documentElement.hasAttribute('data-tritoncal-site-theme'));
  for(const id of ['schedule-export','smart-layout','hide-address','copy-student-id']){
   assert.equal(await settings.locator('#'+id).isChecked(),true);
   assert.ok((await settings.locator('#'+id+'-hint').innerText()).trim());
  }
  await settings.locator('#site-tss').check();await tss.waitForFunction(()=>document.documentElement.dataset.tritoncalSiteTheme==='light');
  await settings.reload();await settings.waitForFunction(()=>document.documentElement.dataset.settingsReady==='true');assert.equal(await settings.locator('#site-theme-tss').inputValue(),'light');
  await settingsPanel(settings,'global');await settings.locator('#language-select').focus();await settings.locator('#language-select').selectOption(locale==='en-US'?'zh_CN':'en');
  assert.equal(await settings.evaluate(()=>document.activeElement.id),'language-select');assert.equal(await settings.locator('[data-panel]:visible').count(),11);
  await settings.locator('#language-select').selectOption('auto');
  for(const [hash,control]of [['appearance-settings','language-select'],['feature-settings','schedule-export'],['site-theme-settings','site-tss']]){
   await settings.evaluate(hash=>{location.hash=hash},hash);await settings.waitForFunction(control=>document.activeElement.id===control,control);
  }
  await settingsPanel(settings,'about');assert.ok((await settings.locator('#extension-version').textContent()).includes(require('../extension/manifest.json').version));
  await settings.screenshot({path:path.join(output,`${locale}-${scheme}-about.png`)});
  await settings.setViewportSize({width:390,height:844});assert.equal(await settings.locator('#section-select').isVisible(),true);assert.equal(await settings.locator('.desktop-nav').isVisible(),false);
  await settings.locator('#section-select').selectOption('tss');await settings.waitForFunction(()=>Math.abs(document.querySelector('#panel-tss').getBoundingClientRect().top-190)<2);
  assert.ok(await settings.locator('.sidebar').evaluate(n=>n.getBoundingClientRect().top>=11&&n.getBoundingClientRect().top<=13),'mobile navigation stays visible above the anchored section');
  await settings.screenshot({path:path.join(output,`${locale}-${scheme}-narrow.png`)});
  await settings.locator('#section-select').selectOption('other');
  await settings.waitForFunction(()=>Math.abs(document.querySelector('#panel-other').getBoundingClientRect().top-190)<2,null,{timeout:5000}).catch(async error=>{
   error.message+=JSON.stringify(await settings.evaluate(()=>({hash:location.hash,selected:document.querySelector('#section-select').value,top:document.querySelector('#panel-other').getBoundingClientRect().top,scrollY,scrollHeight:document.documentElement.scrollHeight,innerHeight})));throw error;
  });
  await settings.locator('#panel-sso summary').click();assert.equal(await settings.locator('#site-sso-domains').isVisible(),true);
  await settings.locator('#panel-sso summary').click();
  await settings.screenshot({path:path.join(output,`${locale}-${scheme}-other-narrow.png`)});
  await settings.setViewportSize({width:320,height:700});assert.equal(await settings.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  for(const id of ['sso','campus','parking','prairielearn','hdh']){
   const bounds=await settings.locator(`#panel-${id}`).evaluate(n=>{const select=n.querySelector('select').getBoundingClientRect(),toggle=n.querySelector('input').getBoundingClientRect(),panel=n.getBoundingClientRect();return{left:select.left,right:select.right,panelLeft:panel.left,panelRight:panel.right,separated:select.top>=toggle.bottom}});
   assert.ok(bounds.left>=bounds.panelLeft&&bounds.right<=bounds.panelRight&&bounds.separated,'narrow selectors fit below switches');
  }
  await settings.emulateMedia({forcedColors:'active'});assert.equal(await settings.locator('.sidebar').evaluate(n=>getComputedStyle(n).boxShadow),'none');
  assert.deepEqual(errors,[]);assert.deepEqual(foreignRequests,[]);await context.close();
 }
 console.log('Options passed: bilingual light/dark, continuous sections, scroll spy, grouped minor sites, raised navigation, independent site modes, global/system independence, persistence, focus, legacy links, 320/390px and forced colours.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
}
if(process.argv.includes('--serve'))servePreview();else run().catch(error=>{console.error(error);process.exitCode=1});
