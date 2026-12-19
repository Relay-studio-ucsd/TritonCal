const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromeFor } = require('./helpers/i18n.cjs');
const source = fs.readFileSync(`${__dirname}/../extension/shared/features.js`, 'utf8');
const key = 'tritoncal:feature:scheduleExport';
function create(chrome) { const context = vm.createContext({ chrome }); vm.runInContext(source, context); return context.TritonCalFeatures; }
test('schedule export defaults on without persisting a default, and synchronizes independently of appearance', async () => {
 const chrome = chromeFor(), a = create(chrome), b = create(chrome);
 await Promise.all([a.ready,b.ready]); assert.equal(a.scheduleExport(),true); assert.deepEqual(await chrome.storage.local.get(),{});
 await chrome.storage.local.set({'tritoncal:siteTheme:tss':false});
 await a.setScheduleExport(false); assert.equal(b.scheduleExport(),false);
 const reopened=create(chrome); await reopened.ready; assert.equal(reopened.scheduleExport(),false);
 await a.setScheduleExport(true); assert.equal(b.scheduleExport(),true);
 assert.deepEqual(await chrome.storage.local.get(),{'tritoncal:siteTheme:tss':false,[key]:true});
});
test('removed and invalid feature preferences restore enabled, invalid setters are ignored', async () => {
 const chrome=chromeFor(), features=create(chrome); await features.ready;
 await features.setScheduleExport(false); await features.setScheduleExport('true'); assert.equal(features.scheduleExport(),false);
 await chrome.storage.local.set({[key]:undefined}); assert.equal(features.scheduleExport(),true);
 await features.setScheduleExport(false); await chrome.storage.local.set({[key]:'invalid'}); assert.equal(features.scheduleExport(),true);
});
test('slow initial feature reads cannot overwrite a newer local or remote choice', async () => {
 for (const remote of [false,true]) {
  const chrome=chromeFor(); let finish; chrome.storage.local.get=()=>new Promise(resolve=>{finish=resolve;});
  const features=create(chrome);
  if(remote) await chrome.storage.local.set({[key]:false}); else await features.setScheduleExport(false);
  finish({[key]:true}); await features.ready; assert.equal(features.scheduleExport(),false);
 }
});
test('storage failures leave a working session switch, and repeated injection is idempotent', async () => {
 const chrome=chromeFor(); chrome.storage.local.get=async()=>{throw Error('Unavailable');}; chrome.storage.local.set=async()=>{throw Error('Unavailable');};
 const context=vm.createContext({chrome}); vm.runInContext(source,context); const features=context.TritonCalFeatures; await features.ready;
 let calls=0; const stop=features.onChange(()=>calls++); await features.setScheduleExport(false); assert.equal(calls,1); stop(); await features.setScheduleExport(true); assert.equal(calls,1);
 vm.runInContext(source,context); assert.equal(context.TritonCalFeatures,features);
});
test('smart layout is default-on and its changes cannot overwrite schedule export or appearance',async()=>{
 const chrome=chromeFor(),a=create(chrome),b=create(chrome);await Promise.all([a.ready,b.ready]);
 assert.equal(a.smartLayout(),true);
 await a.setScheduleExport(false);await b.setSmartLayout(false);
 assert.equal(a.smartLayout(),false);assert.equal(b.scheduleExport(),false);
 await a.setSmartLayout(true);assert.equal(b.smartLayout(),true);assert.equal(a.scheduleExport(),false);
 assert.deepEqual(await chrome.storage.local.get(),{'tritoncal:feature:scheduleExport':false,'tritoncal:feature:smartLayout':true});
});

test('photo and address privacy and student ID switches load, change and reset independently', async () => {
  const chrome = chromeFor(), features = create(chrome);
  const hide = 'tritoncal:feature:hideAddress', copy = 'tritoncal:feature:copyStudentId';
  await features.ready;
  assert.equal(features.profilePrivacy(), true);
  assert.equal(features.copyStudentId(), true);
  await chrome.storage.local.set({ [hide]: false });
  assert.equal(features.profilePrivacy(), false);
  assert.equal(features.copyStudentId(), true);
  await chrome.storage.local.set({ [copy]: false });
  const reopened = create(chrome);
  await reopened.ready;
  assert.equal(reopened.profilePrivacy(), false);
  assert.equal(reopened.copyStudentId(), false);
  await chrome.storage.local.set({ [hide]: undefined });
  assert.equal(features.profilePrivacy(), true);
  assert.equal(reopened.copyStudentId(), false);
  assert.equal(features.smartLayout(), true);
  assert.equal(features.scheduleExport(), true);
});

test('Podcast controls default on, sync independently and restore the default on reset', async () => {
  const chrome = chromeFor(), a = create(chrome), b = create(chrome);
  const key = 'tritoncal:feature:podcastPlayer';
  await Promise.all([a.ready, b.ready]);
  assert.equal(a.podcastPlayer(), true);
  await chrome.storage.local.set({ [key]:false });
  assert.equal(a.podcastPlayer(), false);
  assert.equal(b.podcastPlayer(), false);
  assert.equal(a.smartLayout(), true);
  const reopened = create(chrome);
  await reopened.ready;
  assert.equal(reopened.podcastPlayer(), false);
  await chrome.storage.local.set({ [key]:undefined });
  assert.equal(reopened.podcastPlayer(), true);
});

test('Podcast windowed shortcuts default on and persist independently across views and master toggles', async () => {
  const chrome = chromeFor(), a = create(chrome), b = create(chrome);
  const master = 'tritoncal:feature:podcastPlayer', windowed = 'tritoncal:feature:podcastWindowed';
  await Promise.all([a.ready,b.ready]);
  assert.equal(a.podcastWindowed(), true);
  assert.deepEqual(await chrome.storage.local.get(), {});
  await chrome.storage.local.set({ [windowed]:false });
  assert.equal(a.podcastWindowed(), false);
  assert.equal(b.podcastWindowed(), false);
  assert.equal(a.podcastFullscreen(), true);
  assert.equal(a.podcastVolume(), true);
  await chrome.storage.local.set({ [master]:false });
  await chrome.storage.local.set({ [master]:true });
  const reopened = create(chrome);
  await reopened.ready;
  assert.equal(reopened.podcastWindowed(), false);
  await chrome.storage.local.set({ [windowed]:undefined });
  assert.equal(reopened.podcastWindowed(), true);
});

test('Podcast master retains suboptions and respects an existing opt-out', async () => {
  const chrome = chromeFor();
  const master = 'tritoncal:feature:podcastPlayer';
  const fullscreen = 'tritoncal:feature:podcastFullscreen', volume = 'tritoncal:feature:podcastVolume';
  await chrome.storage.local.set({ [master]: false });
  const features = create(chrome);
  await features.ready;
  const active = () => [features.podcastFullscreen(), features.podcastVolume()];
  assert.deepEqual(active(), [false, false]);
  assert.equal(features.podcastWindowed(), false);
  await chrome.storage.local.set({ [master]: true });
  assert.deepEqual(active(), [true, true]);
  await chrome.storage.local.set({ [fullscreen]: false });
  assert.deepEqual(active(), [false, true]);
  assert.equal(features.podcastWindowed(), true);
  await chrome.storage.local.set({ [master]: false });
  await chrome.storage.local.set({ [fullscreen]: true, [volume]: false });
  assert.deepEqual(active(), [false, false]);
  await chrome.storage.local.set({ [master]: true });
  assert.deepEqual(active(), [true, false]);
  assert.deepEqual(await chrome.storage.local.get(), { [master]:true, [fullscreen]:true, [volume]:false });
});

test('header cards default off and remember independent selections across views', async () => {
  const chrome = chromeFor(), a = create(chrome), b = create(chrome);
  await Promise.all([a.ready, b.ready]);
  const selected = view => Array.from(view.cardIds).filter(view.inHeader);
  const master = 'tritoncal:feature:headerCards';
  assert.equal(a.headerCards(), false);
  assert.deepEqual(selected(a), ['02', '00']);
  assert.deepEqual(await chrome.storage.local.get(), {});
  await chrome.storage.local.set({ [master]: true });
  assert.equal(b.headerCards(), true);
  await a.setInHeader('02', false);
  await b.setInHeader('12', true);
  await b.setInHeader('99', true);
  assert.deepEqual(selected(a), ['00', '12']);
  await chrome.storage.local.set({ [master]: false });
  const reopened = create(chrome);
  await reopened.ready;
  assert.equal(reopened.headerCards(), false);
  assert.deepEqual(selected(reopened), ['00', '12']);
  assert.equal(reopened.smartLayout(), true);
  assert.deepEqual(await chrome.storage.local.get(), {
    [master]:false, 'tritoncal:feature:headerCard:02':false, 'tritoncal:feature:headerCard:12':true
  });
  await chrome.storage.local.set({ [master]:'invalid', 'tritoncal:feature:headerCard:02':undefined, 'tritoncal:feature:headerCard:12':'invalid' });
  assert.deepEqual(selected(b), ['02','00']);
  assert.equal(b.headerCards(), false);
});
