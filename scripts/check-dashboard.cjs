// 本地虚构卡片复现 SAP 的绝对定位；不访问真实 TSS 或用户资料。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFixtureServer,createThemeContext}=require('./site-theme-fixtures.cjs');
const {server}=createFixtureServer({tss:'tss.ucsd.edu'},{tss:'fixtures/tss-layout.html'});
const id='application-YStudent-Overview-component---mainView--ovpLayout';
const output=path.join(__dirname,'../out/dashboard');fs.mkdirSync(output,{recursive:true});
async function nextFrames(page) {await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function settle(page) {
 await nextFrames(page);
 await page.evaluate(async()=>{
  const moves=()=>document.getAnimations().filter(a=>a.id==='tritoncal-card-move');
  for(let i=0;i<4&&moves().length;i++){
   await Promise.all(moves().map(a=>a.finished.catch(()=>{})));
   await new Promise(resolve=>requestAnimationFrame(resolve));
  }
 });
}
async function checkGeometry(page) {
 await settle(page);
 const state=await page.evaluate(id=>{
  const root=document.getElementById(id),grid=root.querySelector('.sapUshellEasyScanLayoutInner');
  const cards=[...grid.children].filter(n=>n.classList.contains('sapOvpDashboardLayoutItem')).map(n=>{const r=n.getBoundingClientRect();return{id:n.id.slice(-6),x:r.x,y:r.y,w:r.width,h:r.height,position:getComputedStyle(n).position,transform:getComputedStyle(n).transform,contentHeight:n.firstElementChild.getBoundingClientRect().height};});
  const bounds=root.getBoundingClientRect();return{originX:bounds.x,originY:bounds.y,columns:+root.dataset.tritoncalColumns,layoutWidth:root.clientWidth,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,cards};
 },id);
 assert.ok(state.columns>=1&&state.columns<=5);assert.ok(state.scrollWidth<=state.viewport+1,`page overflows at ${state.viewport}px: ${JSON.stringify(state)}`);
 assert.equal(state.cards.length,7);assert.deepEqual(state.cards.map(n=>n.id),['card12','card05','card01','card03','card08','card02','card00']);
 for(const a of state.cards){assert.ok(a.contentHeight<=a.h+1,`${a.id} clips content`);assert.equal(a.transform,'none');assert.ok(a.w>0&&a.w<=state.layoutWidth+1);}
 for(let i=0;i<state.cards.length;i++)for(let j=i+1;j<state.cards.length;j++){
  const a=state.cards[i],b=state.cards[j];const x=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),y=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  assert.ok(x<=.5||y<=.5,`overlap at ${state.viewport}px: ${a.id}/${b.id}`);
 }
 const inside=await page.evaluate(id=>{
  const root=document.getElementById(id);
  return [...root.querySelectorAll('*')].filter(n=>{const c=getComputedStyle(n);return /auto|scroll/.test(c.overflowX+' '+c.overflowY)&&(n.scrollHeight>n.clientHeight+2||n.scrollWidth>n.clientWidth+2);}).map(n=>({tag:n.tagName,classes:n.className}));
 },id);
 assert.deepEqual(inside,[],'cards must have no internal scrolling areas');
 const upcoming=await page.evaluate(()=>{
  const card=document.querySelector('[id$="--card12"]'),columns=card.querySelector('.columns'),list=card.querySelector('.sapMListUl');
  const parent=card.querySelector('.sapOvpBaseCard').getBoundingClientRect(),box=columns.getBoundingClientRect(),events=columns.lastElementChild.getBoundingClientRect(),rows=list.getBoundingClientRect();
  const calendar=card.querySelector('.sapUiCal').getBoundingClientRect();
  const legend=card.querySelector('.sapUiUnifiedLegend').getBoundingClientRect();
  return {unused:parent.width-box.width,listWidth:rows.width,eventWidth:events.width,calendarRight:calendar.right,cardRight:card.getBoundingClientRect().right,cardWidth:card.getBoundingClientRect().width,calendarBottom:calendar.bottom,eventBottom:events.bottom,legendX:legend.x,legendY:legend.y,eventX:events.x,grid:getComputedStyle(columns).display==='grid'};
 });
 assert.ok(Math.abs(upcoming.unused)<=2,'Upcoming Classes columns must fill the card apart from its border');
 assert.ok(upcoming.eventWidth-upcoming.listWidth<=18,'event list must fill the event column apart from its padding');
 assert.ok(upcoming.calendarRight<=upcoming.cardRight+1,'calendar must fit inside the card');
 assert.ok(upcoming.cardWidth<=624+1,'Upcoming Classes must not stretch beyond its content-sized width');
 if(upcoming.grid){assert.ok(upcoming.legendX>=upcoming.eventX,'wide card places legend in the event column');assert.ok(upcoming.legendY>=upcoming.eventBottom-1,'legend follows events instead of extending the calendar column');}
 return state;
}
function signature(state){const round=value=>Math.round(value*100)/100;return state.cards.map(n=>[n.id,round(n.x-state.originX),round(n.y-state.originY),round(n.w),round(n.h)]);}

// 三列概览中，DES 临时改占一列会让滚动容器在测量时截断 scrollTop。
async function checkPersonalScroll(context, origin) {
 const page = await context.newPage();
 await page.setViewportSize({width:1202, height:1142});
 await page.goto(`${origin}/tss/overview#YStudent-Overview`);
 const fixture = fs.readFileSync(path.join(__dirname, '../fixtures/tss-personal-details.html'), 'utf8');
 await page.evaluate(html => {
   const sample = new DOMParser().parseFromString(html, 'text/html');
   document.querySelector('.profile').replaceChildren(sample.querySelector('.personalDetClass'));
   Object.defineProperty(navigator, 'clipboard', {value:{writeText:async () => {}}});
   const frame = document.querySelector('.frame');
   frame.style.cssText = 'overflow:auto;overflow-anchor:none';
 }, fixture);
 const frame = page.locator('.frame'), toggle = page.locator('#tritoncal-address-toggle'), copy = page.locator('#tritoncal-copy-id');
 await toggle.waitFor();
 await settle(page);
 assert.equal(await page.locator('[id$="--card02"]').getAttribute('data-tritoncal-card-columns'), '2');
 const start = await frame.evaluate(n => {
   n.style.height = (n.scrollHeight - 280) + 'px';
   n.scrollTop = 240;
   return n.scrollTop;
 });
 assert.equal(start, 240);
 async function checkPosition(action) {
   await settle(page);
   assert.equal(await frame.evaluate(n => n.scrollTop), start, action + ' must not move the overview');
 }
 await checkPosition('Initial scroll');
 await toggle.click();
 await checkPosition('Showing address');
 await toggle.click();
 await checkPosition('Hiding address');
 await copy.click();
 assert.equal(await copy.innerText(), 'Copied');
 await checkPosition('Copy feedback');
 await copy.locator('span').waitFor({state:'hidden'});
 await checkPosition('Clearing copy feedback');
 await page.close();
}

(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true,...(process.env.TRITONCAL_CHROME?{executablePath:process.env.TRITONCAL_CHROME}:{})});
 try{
 for(const scheme of ['light','dark']){
  const {context,preferences,errors,foreignRequests}=await createThemeContext(browser,origin,{locale:'en-US',colorScheme:scheme,viewport:{width:1920,height:1080}});
  await checkPersonalScroll(context,origin);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(`${origin}/tss/overview#YStudent-Overview`);
  await page.waitForFunction(id=>document.getElementById(id)?.hasAttribute('data-tritoncal-layout'),id);
  const backdrop=await page.evaluate(()=>{
   const image=document.querySelector('.sapUiShellBackgroundImage'),c=getComputedStyle(image);
   return {image:c.backgroundImage,opacity:c.opacity,blend:c.backgroundBlendMode,layers:['canvas','application-YStudent-Overview-component---host','application-YStudent-Overview-component---mainView--ovpMain','application-YStudent-Overview-component---mainView--ovpMain-contentFitContainer'].map(id=>getComputedStyle(document.getElementById(id)).backgroundColor),card:getComputedStyle(document.querySelector('.sapOvpBaseCard')).backgroundColor};
  });
  assert.ok(backdrop.image.includes('linear-gradient'));assert.equal(backdrop.opacity,'0.4');assert.equal(backdrop.blend,'normal');
  assert.ok(backdrop.layers.every(c=>c==='rgba(0, 0, 0, 0)'),'overview wrappers must reveal the existing backdrop');
  assert.notEqual(backdrop.card,'rgba(0, 0, 0, 0)','cards retain readable opaque surfaces');
  if(scheme==='dark'){
   await page.locator('.sapUiShellBackgroundImage').evaluate(n=>n.classList.remove('sapUiGlobalBackgroundImageForce'));
   assert.equal(await page.locator('#canvas').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(20, 27, 36)','no chosen backdrop retains the dark loading canvas');
   await page.locator('.sapUiShellBackgroundImage').evaluate(n=>n.classList.add('sapUiGlobalBackgroundImageForce'));
  }
  for(const [width,height] of [[1920,1080],[1600,900],[1536,900],[1535,900],[1280,720],[1024,768],[800,600],[640,760],[624,740],[623,740],[608,740],[480,600],[360,640],[320,640],[1235,720],[1248,1100]]){
   await page.setViewportSize({width,height});const state=await checkGeometry(page);assert.ok(state.cards.every(n=>n.w>=Math.min(288,state.layoutWidth)-1));
   await page.screenshot({path:path.join(output,`${scheme}-${width}.png`),fullPage:true});
  }
  // 卡片平移并保留中途重排的当前位置，不以克隆/遮罩模拟，也不缩放内容。
  await page.setViewportSize({width:1280,height:800});await checkGeometry(page);
  const beforeMove=await page.evaluate(id=>{const root=document.getElementById(id).getBoundingClientRect(),r=document.querySelector('[id$="--card05"]').getBoundingClientRect();return{x:r.x-root.x,y:r.y-root.y};},id);
  await page.locator('.frame').evaluate(n=>{n.style.width='600px';});
  await page.waitForFunction(()=>document.getAnimations().some(a=>a.id==='tritoncal-card-move'&&a.playState==='running'),null,{timeout:3000});
  const firstMove=await page.evaluate(id=>{
   const node=document.querySelector('[id$="--card05"]'),root=document.getElementById(id).getBoundingClientRect(),r=node.getBoundingClientRect(),animation=node.firstElementChild.getAnimations().find(a=>a.id==='tritoncal-card-move');
   return {x:r.x-root.x,y:r.y-root.y,start:animation.effect.getKeyframes()[0].translate.split(' ').map(parseFloat),duration:animation.effect.getTiming().duration,overflow:document.documentElement.scrollWidth>innerWidth};
  },id);
  assert.ok(Math.abs(firstMove.x+firstMove.start[0]-beforeMove.x)<1);assert.ok(Math.abs(firstMove.y+firstMove.start[1]-beforeMove.y)<1);
  assert.equal(firstMove.duration,280);assert.equal(firstMove.overflow,false,'moving cards cannot create horizontal page scroll');
  const paused=await page.evaluate(async(id)=>{
   const animations=document.getAnimations().filter(a=>a.id==='tritoncal-card-move');animations.forEach(a=>a.pause());await Promise.all(animations.map(a=>a.ready));
   const r=document.querySelector('[id$="--card05"]>.sapUiComponentContainer').getBoundingClientRect(),root=document.getElementById(id).getBoundingClientRect();
   document.querySelector('.frame').style.width='900px';return {x:r.x-root.x,y:r.y-root.y};
  },id);
  await page.waitForFunction(()=>document.querySelector('[id$="--card05"]>.sapUiComponentContainer').getAnimations().some(a=>a.id==='tritoncal-card-move'&&a.playState==='running'),null,{timeout:3000});
  const resumed=await page.evaluate(id=>{const node=document.querySelector('[id$="--card05"]'),root=document.getElementById(id).getBoundingClientRect(),r=node.getBoundingClientRect(),a=node.firstElementChild.getAnimations().find(a=>a.id==='tritoncal-card-move');return{x:r.x-root.x,y:r.y-root.y,start:a.effect.getKeyframes()[0].translate.split(' ').map(parseFloat)};},id);
  assert.ok(Math.abs(resumed.x+resumed.start[0]-paused.x)<1,'retargeted motion starts at the currently drawn x position');
  assert.ok(Math.abs(resumed.y+resumed.start[1]-paused.y)<1,'retargeted motion starts at the currently drawn y position');
  await page.screenshot({path:path.join(output,`${scheme}-moving.png`)});
  await page.emulateMedia({reducedMotion:'reduce'});await nextFrames(page);
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.id==='tritoncal-card-move').length),0,'reducing motion cancels active moves');
  await page.locator('.frame').evaluate(n=>{n.style.width='600px';});await nextFrames(page);
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.id==='tritoncal-card-move').length),0,'reduced motion applies the final layout immediately');
  await page.emulateMedia({reducedMotion:'no-preference'});await checkGeometry(page);
  await page.locator('.frame').evaluate(n=>{n.style.width='900px';});
  await page.waitForFunction(()=>document.getAnimations().some(a=>a.id==='tritoncal-card-move'),null,{timeout:3000});
  await page.evaluate(()=>window.__setPreferences({'tritoncal:feature:smartLayout':false}));await nextFrames(page);
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.id==='tritoncal-card-move').length),0,'disabling layout cancels only its owned motion');
  assert.equal(await page.locator('#canvas').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)','background preservation is independent of Smart card layout');
  await page.evaluate(()=>window.__setPreferences({'tritoncal:feature:smartLayout':true}));
  await page.locator('.frame').evaluate(n=>{n.style.width='';});await checkGeometry(page);
  // 少量课程使用窄卡片；长列表仅在宽度足够时分成两栏。
  await page.setViewportSize({width:1920,height:1080});await checkGeometry(page);
  const booked=page.locator('[id$="--card05"]'),des=page.locator('[id$="--card02"]');
  assert.equal(await booked.getAttribute('data-tritoncal-card-columns'),'1');
  assert.equal(await des.getAttribute('data-tritoncal-card-columns'),'2');
  const list=booked.locator('.sapMListUl');
  assert.equal(await list.evaluate(n=>n.scrollHeight<=n.clientHeight+1),true);
  const normalRows=await booked.locator('.sapMObjLItem').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
  assert.ok(normalRows.every(height=>height<85),'native object-list rows should be compact');
  await list.evaluate(n=>{window.originalCourseRows=[...n.children];const sample=n.children[0];for(let i=0;i<12;i++)n.append(sample.cloneNode(true));});
  await checkGeometry(page);
  assert.equal(await booked.getAttribute('data-tritoncal-card-columns'),'2');
  await page.screenshot({path:path.join(output,`${scheme}-booked-two-columns.png`),fullPage:true});
  await page.setViewportSize({width:360,height:740});await checkGeometry(page);
  assert.equal(await booked.getAttribute('data-tritoncal-card-columns'),'1');
  const title=booked.locator('.sapMTextMaxLine').first();
  await title.evaluate(n=>{n.dataset.original=n.textContent;n.textContent='A long invented course title that must wrap fully rather than get cut off or require a card scrollbar '.repeat(3);});
  await checkGeometry(page);
  assert.equal(await title.evaluate(n=>n.scrollHeight<=n.clientHeight+1),true,'long course titles remain fully visible');
  await title.evaluate(n=>{n.textContent=n.dataset.original;delete n.dataset.original;});
  await list.evaluate(n=>n.replaceChildren(...window.originalCourseRows));
  // 模拟临界高度附近的换行差异：分栏后行变矮，不能因此反复切回单栏。
  await page.setViewportSize({width:1920,height:1080});await checkGeometry(page);
  const wrapping=await page.addStyleTag({content:'#application-YStudent-Overview-component---card05Original--ovpCardControl .sapMObjLItem{height:126px!important}[data-tritoncal-card-columns="2"] #application-YStudent-Overview-component---card05Original--ovpCardControl .sapMObjLItem{height:100px!important}'});
  await settle(page);await settle(page);
  const columnChanges=await booked.evaluate(n=>new Promise(resolve=>{
   let changes=0,frames=0;const observer=new MutationObserver(records=>{changes+=records.length;});
   observer.observe(n,{attributes:true,attributeFilter:['data-tritoncal-card-columns']});
   function sample(){if(++frames<24)requestAnimationFrame(sample);else{observer.disconnect();resolve(changes);}}
   requestAnimationFrame(sample);
  }));
  assert.equal(columnChanges,0,'wrapping near the height threshold must settle without alternating columns');
  assert.equal(await booked.getAttribute('data-tritoncal-card-columns'),'2');
  await wrapping.evaluate(n=>n.remove());
  await page.setViewportSize({width:1280,height:800});await checkGeometry(page);
  // 延迟出现的重要卡片引起重新排序时，保留已聚焦原始控件。
  await page.evaluate(()=>{const n=document.querySelector('[id$="--card12"]');window.savedCard=n;n.remove();});await settle(page);
  const focused=page.locator('[id$="card01Original"] .sample-action').first();await focused.focus();
  await page.evaluate(()=>document.querySelector('.sapUshellEasyScanLayoutInner').append(window.savedCard));await checkGeometry(page);
  assert.equal(await focused.evaluate(n=>document.activeElement===n),true,'card ordering preserves keyboard focus');
  const beforeRerender=signature(await checkGeometry(page));
  // 真实故障：SAP 在同一容器上重绘时清除未知 data 标记。
  await page.evaluate(id=>document.getElementById(id).removeAttribute('data-tritoncal-layout'),id);
  await settle(page);
  assert.equal(await page.locator(`[id="${id}"]`).getAttribute('data-tritoncal-layout'),'smart','cached SAP container must recover its removed layout marker');
  assert.deepEqual(signature(await checkGeometry(page)),beforeRerender,'marker recovery preserves visual arrangement');
  // 原站覆盖 style 属性时，也会移除列变量和已经分配的网格跨度。
  await page.evaluate(id=>{
   const root=document.getElementById(id);root.style.cssText='height:154px;margin-left:40px;position:relative;transform:translateZ(0)';
   root.removeAttribute('data-tritoncal-columns');
   for(const node of root.querySelectorAll('.sapOvpDashboardLayoutItem')) node.style.cssText='position:absolute;width:306px;height:720px;transform:translate(300px,200px)';
  },id);
  assert.deepEqual(signature(await checkGeometry(page)),beforeRerender,'style recovery preserves visual arrangement');
  // 内容异步变高时，ResizeObserver 应重新给后续卡片分配空间。
  await page.evaluate(()=>{const extra=document.createElement('div');extra.style.height='130px';document.querySelector('[id$="card08Original"] .profile').append(extra);});await checkGeometry(page);
  await page.setViewportSize({width:1280,height:800});await checkGeometry(page);
  const popup=await context.newPage();await popup.goto(`${origin}/extension/popup/popup.html`);await popup.waitForFunction(()=>document.documentElement.dataset.popupReady==='true');
  const settings=await context.newPage();await settings.goto(`${origin}/extension/options/options.html#feature-settings`);await settings.waitForFunction(()=>document.documentElement.dataset.settingsReady==='true');
  await popup.locator('#smart-layout').uncheck();await page.waitForFunction(id=>!document.getElementById(id).hasAttribute('data-tritoncal-layout'),id);
  assert.equal(await settings.locator('#smart-layout').isChecked(),false);assert.equal(await popup.locator('#schedule-export').isChecked(),true);
  assert.deepEqual(await page.locator('.sapUshellEasyScanLayoutInner>.sapOvpDashboardLayoutItem').evaluateAll(nodes=>nodes.map(n=>n.id.slice(-6))),['card00','card01','card02','card03','card05','card08','card12']);
  assert.equal(await page.locator('[id$="--card00"]').evaluate(n=>getComputedStyle(n).position),'absolute');
  await settings.locator('#smart-layout').check();await page.waitForFunction(id=>document.getElementById(id).hasAttribute('data-tritoncal-layout'),id);await checkGeometry(page);
  // 父容器改变宽度（侧栏/分屏）而 window 不变，也必须重新布局。
  await page.locator('.frame').evaluate(n=>{n.style.width='600px';});await checkGeometry(page);
  assert.equal(await page.locator(`[id="${id}"]`).getAttribute('data-tritoncal-columns'),'1');
  await page.locator('.frame').evaluate(n=>{n.style.width='';});await checkGeometry(page);
  await page.evaluate(()=>{location.hash='#YOther-page';});await page.waitForFunction(id=>!document.getElementById(id).hasAttribute('data-tritoncal-layout'),id);
  await page.evaluate(()=>{location.hash='#YStudent-Overview';});await page.waitForFunction(id=>document.getElementById(id).hasAttribute('data-tritoncal-layout'),id);await checkGeometry(page);
  await page.locator('[id$="card00Original"] .sample-action').first().click();assert.equal(await page.evaluate(()=>window.fixtureActions),1,'original click handler survives card moves');
  // 返回时先创建新容器，再在下一次绘制清掉标记，不能只验证 hash 改变。
  await page.evaluate(id=>{
   const old=document.getElementById(id),replacement=old.cloneNode(true);
   replacement.removeAttribute('data-tritoncal-layout');replacement.removeAttribute('data-tritoncal-columns');
   const inner=replacement.querySelector('.sapUshellEasyScanLayoutInner');
   for(const node of [...inner.children].reverse()){node.style.removeProperty('grid-row-end');inner.append(node);}
   old.replaceWith(replacement);
  },id);
  await page.waitForFunction(id=>document.getElementById(id).getAttribute('data-tritoncal-layout')==='smart',id);
  await page.evaluate(id=>document.getElementById(id).removeAttribute('data-tritoncal-layout'),id);
  await checkGeometry(page);
  assert.equal(await page.locator(`[id="${id}"]`).getAttribute('data-tritoncal-layout'),'smart');
  // 修复不得持续自触发布局循环。
  await page.evaluate(id=>{window.dashboardMutations=0;window.dashboardAudit=new MutationObserver(records=>{window.dashboardMutations+=records.length;});window.dashboardAudit.observe(document.getElementById(id),{attributes:true,childList:true,subtree:true});},id);
  await settle(page);await settle(page);
  assert.equal(await page.evaluate(()=>window.dashboardMutations),0,'settled dashboard must not keep mutating itself');
  await page.evaluate(()=>window.dashboardAudit.disconnect());
  await page.locator('.profile').evaluate(n=>{for(const child of [...n.children])if(child.tagName==='DIV')child.remove();});
  const beforeReload=signature(await checkGeometry(page));
  await page.reload();await page.waitForFunction(id=>document.getElementById(id).getAttribute('data-tritoncal-layout')==='smart',id);
  assert.deepEqual(signature(await checkGeometry(page)),beforeReload,'refresh and returning to the same content use identical visual placement');
  assert.equal(preferences['tritoncal:feature:smartLayout'],true);assert.deepEqual(errors,[]);assert.deepEqual(foreignRequests,[]);
  await context.close();
 }
 const off=await createThemeContext(browser,origin,{locale:'zh-CN',colorScheme:'dark'});off.preferences['tritoncal:feature:smartLayout']=false;
 const p=await off.context.newPage();await p.goto(`${origin}/tss/overview#YStudent-Overview`);await p.waitForFunction(()=>document.getElementById('tritoncal-week-root'));
 assert.equal(await p.locator(`[id="${id}"]`).getAttribute('data-tritoncal-layout'),null);await off.context.close();
 console.log('Dashboard passed: 320–1920px, preserved backdrop, compact cards, no inner scrollbars, stable adaptive columns, continuous retargeted movement, reduced-motion cancellation, independent switches, native restoration, route changes and original click handlers.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
