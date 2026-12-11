const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { chromeFor } = require("./helpers/i18n.cjs");
const context = vm.createContext({ JSON, chrome: chromeFor() });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension/shared/locales.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension/shared/i18n.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension/shared/theme.js"), "utf8"), context);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension/shared/offline.js"), "utf8"), context);
const { generateOfflineHtml } = context.TritonCalOffline;

test("离线课表只带显示字段，独立打开不需网络资源", () => {
  const html = generateOfflineHtml([{
    id: "private-tss-id", moduleId: "private-module-id", date: "2026-10-20",
    start: "11:00", end: "12:20", code: "TEST-001", type: "LE",
    name: "TEST-001-LE", title: "Example Course", room: "Room 108", isExam: false
  }]);
  const payload = html.match(/<script type="application\/json" id="schedule-data">([^<]*)<\/script>/);
  assert.ok(payload);
  const events = JSON.parse(payload[1]);
  assert.equal(events.length, 1);
  assert.equal(events[0].room, "Room 108");
  assert.equal(events[0].id, undefined);
  assert.equal(events[0].moduleId, undefined);
  assert.doesNotMatch(html, /private-tss-id|private-module-id|<link|<script src=/);
  assert.match(html, /@media\(max-width:650px\)/);
  const runtime = html.match(/<script>\n([\s\S]*?)<\/script>/);
  assert.ok(runtime);
  assert.doesNotThrow(() => new vm.Script(runtime[1]));
});

test("课程文本不能提前结束数据脚本或注入页面", () => {
  const attack = "</script><script>globalThis.injected=true</script>&__TRITONCAL_I18N__";
  const html = generateOfflineHtml([{
    date: "2026-10-20", start: "11:00", end: "12:20", code: "TEST-001",
    type: "LE", name: "TEST-001-LE", title: attack, room: "", isExam: false
  }]);
  assert.doesNotMatch(html, /<script>globalThis\.injected=true<\/script>/);
  const payload = html.match(/<script type="application\/json" id="schedule-data">([^<]*)<\/script>/);
  assert.equal(JSON.parse(payload[1])[0].title, attack);
});

test("offline HTML retains automatic or manual theme preferences without browser APIs", async () => {
  const theme = context.TritonCalTheme;
  await theme.ready;
  const automatic = generateOfflineHtml([]);
  assert.match(automatic, /data-theme="auto"/);
  assert.match(automatic, /@media\(prefers-color-scheme:dark\)/);
  assert.match(automatic, /id="theme-select"/);
  await theme.setPreference("dark");
  const manual = generateOfflineHtml([]);
  assert.match(manual, /<html[^>]*data-theme="dark"/);
  assert.doesNotMatch(manual, /chrome\.storage|matchMedia\(|<script src=/);
});

test("interface language never rewrites source schedule fields or adds translated exam labels", async () => {
  const event = {date:"2026-12-07",start:"11:00",end:"12:00",name:"测试课-DI (001)",code:"测试课",type:"DI",title:"Original title / 原始标题",room:"教室 · Salle 108",isExam:true};
  const payloads = [];
  for (const language of ["en", "zh_CN"]) {
    await context.TritonCalI18n.setLanguage(language);
    const html = generateOfflineHtml([event]);
    payloads.push(JSON.parse(html.match(/id="schedule-data">([^<]*)<\/script>/)[1]));
    assert.doesNotMatch(html, /t\("exam"\)|t\("roomUnknown"\)|t\("titleUnknown"\)/);
  }
  assert.deepEqual(payloads[0], payloads[1]);
  assert.deepEqual(payloads[0], [event]);
});
