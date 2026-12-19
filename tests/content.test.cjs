const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../extension/sites/tss/content.js"), "utf8");

// 使用虚构课表和最小文档接口，验证状态消息不传课程或读取页面。
function setup({ body = {}, pending = false, events = [{ title: "Invented lesson" }], fetcher = () => { throw Error("Content status must never issue requests"); }, parseCourses = () => [] } = {}) {
  const pageListeners = new Map(), documentListeners = new Map(), messageListeners = [];
  const opened = [], updated = [], closed = [], featureListeners = [], courseStates = [], requests = [];
  let retryQuarters, personalStarts = 0;
  let featureEnabled = true;
  let resolvePreferences;
  const ready = pending ? new Promise(resolve => { resolvePreferences = resolve; }) : Promise.resolve();
  const document = { body, addEventListener: (type, listener) => documentListeners.set(type, listener) };
  const page = { addEventListener: (type, listener) => pageListeners.set(type, listener) };
  const context = vm.createContext({
    URL, Date, AbortController, setTimeout, clearTimeout, document, window: page, location: { origin: "https://tss.ucsd.edu" },
    chrome: { runtime: { onMessage: { addListener: listener => messageListeners.push(listener) } } },
    TritonCalI18n: { ready }, TritonCalTheme: { ready },
    TritonCalFeatures: { ready, scheduleExport: () => featureEnabled, onChange: fn => featureListeners.push(fn) },
    TritonCalDashboard: { start() {} },
    TritonCalHeaderCards: { start() {} },
    TritonCalPersonalDetails: { start() { personalStarts++; } },
    TritonCalExportEntry: { create: () => ({ sync() {}, update() {} }) },
    TritonCalParser: { parseTimetable: () => ({ events, syntheticOnly: "must not appear in status" }), parseBookedModules: parseCourses },
    TritonCalWeekView: { create: () => ({ open: value => opened.push(value), update: value => updated.push(value), close: () => closed.push(true), setCourses: (value, state = "ready") => courseStates.push({ value, state }), setQuarterLoader: loader => { retryQuarters = loader; } }) },
    fetch(url, options) { requests.push({ url, options }); return fetcher(url, options); },
    XMLHttpRequest: class { constructor() { throw Error("Content status must never issue requests"); } }
  });
  vm.runInContext(source, context);
  return {
    context, document, opened, updated, closed, messageListeners, documentListeners, courseStates, requests,
    retryQuarters: () => retryQuarters(), personalStarts: () => personalStarts,
    setFeature(value) { featureEnabled = value; featureListeners.forEach(fn => fn()); },
    ready: Promise.all([ready, ready]).then(() => new Promise(resolve => setImmediate(resolve))), resolvePreferences,
    request: message => { const responses = []; for (const listener of messageListeners) listener(message, {}, value => responses.push(JSON.parse(JSON.stringify(value)))); return responses; },
    capture: (overrides = {}) => pageListeners.get("message")({ source: page, origin: "https://tss.ucsd.edu", data: { channel: "tritoncal:timetable:v1", url: "https://tss.ucsd.edu/sap/opu/odata/FAKE/EVENT_TIMETABLE_SRV/EventListSet", body: "invented response" }, ...overrides })
  };
}

test("个人信息保护在 DOM 和设置就绪前启动，课表开关不重复挂载", async () => {
  const state = setup({ body: null, pending: true });
  assert.equal(state.personalStarts(), 1);
  state.resolvePreferences();
  await state.ready;
  state.document.body = {};
  state.documentListeners.get("DOMContentLoaded")();
  state.setFeature(false);
  state.setFeature(true);
  assert.equal(state.personalStarts(), 1);
  assert.deepEqual(state.requests, []);
});

test("学期读取仅由打开 Export 触发，并发合并、成功缓存且不影响课表状态", async () => {
  let resolveResponse;
  const courses = [{ moduleId: "FAKE", academicYear: "2026", academicSession: "002" }];
  const state = setup({ events: [{ moduleId: "FAKE" }], fetcher: () => new Promise(resolve => { resolveResponse = resolve; }), parseCourses: body => { assert.equal(body, "invented course response"); return courses; } });
  await state.ready; state.capture();
  state.request({ type: "tritoncal:get-schedule-status" });
  assert.equal(state.requests.length, 0);
  state.request({ type: "tritoncal:open-week-view" }); state.request({ type: "tritoncal:open-week-view" });
  assert.equal(state.requests.length, 1);
  const url = new URL(state.requests[0].url);
  assert.equal(url.origin, "https://tss.ucsd.edu");
  assert.equal(url.pathname, "/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet");
  assert.equal(url.searchParams.get("$format"), "json");
  assert.equal(url.searchParams.get("$select"), "SmObjid,AcademicYear,AcademicSession,AcademicYearText,AcademicSessionText");
  assert.equal(state.requests[0].options.credentials, "same-origin");
  state.setFeature(false);
  resolveResponse({ ok: true, text: async () => "invented course response" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.courseStates.at(-1).value, courses);
  assert.equal(state.courseStates.at(-1).state, "ready");
  assert.equal(state.opened.length, 2, "late metadata does not reopen a disabled dialog");
  state.setFeature(true); state.request({ type: "tritoncal:open-week-view" });
  assert.equal(state.requests.length, 1);
  state.capture(); state.request({ type: "tritoncal:open-week-view" });
  assert.equal(state.requests.length, 2, "a new timetable invalidates the cached metadata");
  state.capture();
  resolveResponse({ ok: true, text: async () => "invented course response" });
  await new Promise(resolve => setImmediate(resolve));
  state.request({ type: "tritoncal:open-week-view" });
  assert.equal(state.requests.length, 3, "a late metadata response cannot cache an older timetable revision");
  resolveResponse({ ok: true, text: async () => "invented course response" });
  await new Promise(resolve => setImmediate(resolve));
});

test("学期查询失败不轮询，显式重试后可恢复", async () => {
  let attempt = 0;
  const state = setup({ events: [{ moduleId: "FAKE" }], fetcher: async () => (++attempt === 1 ? { ok: false } : { ok: true, text: async () => "valid" }) });
  await state.ready; state.capture(); state.request({ type: "tritoncal:open-week-view" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.courseStates.at(-1).state, "error"); assert.equal(state.requests.length, 1);
  await state.retryQuarters();
  assert.equal(state.courseStates.at(-1).state, "ready"); assert.equal(state.requests.length, 2);
});

test("schedule status remains false until both passive data and the week view are ready", async () => {
  const state = setup({ pending: true });
  const request = () => state.request({ type: "tritoncal:get-schedule-status" });
  assert.deepEqual(request(), [{ ready: false }]);
  assert.deepEqual(state.request({ type: "tritoncal:open-week-view" }), [{ waiting: true }]);
  state.capture();
  assert.deepEqual(request(), [{ ready: false }], "data alone does not mean the view can open");
  state.resolvePreferences();
  await state.ready;
  assert.deepEqual(request(), [{ ready: true }]);
  assert.deepEqual(state.request({ type: "tritoncal:open-week-view" }), [{ opened: true }]);
  assert.equal(state.opened.length, 1);
  assert.deepEqual(state.opened[0], [{ title: "Invented lesson" }]);
});

test("a mounted view without data is waiting; a received empty timetable is ready", async () => {
  const state = setup({ events: [] });
  await state.ready;
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: false }]);
  state.capture();
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: true }]);
  assert.deepEqual(state.request({ type: "tritoncal:open-week-view" }), [{ opened: true }]);
  assert.deepEqual(state.opened, [[]]);
});

test("schedule status waits for a late body and does not inspect page or return timetable content", async () => {
  const state = setup({ body: null });
  await state.ready;
  state.capture();
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: false }]);
  state.document.body = {};
  state.documentListeners.get("DOMContentLoaded")();
  Object.defineProperties(state.document, { body: { get() { throw Error("Status must not inspect body"); } }, forms: { get() { throw Error("Status must not inspect forms"); } } });
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: true }]);
  assert.equal(state.opened.length, 0, "a status request must never open the view");
  assert.equal(state.messageListeners.length, 1);
  for (const message of [null, undefined, {}, "tritoncal:get-schedule-status", { type: 1 }, { type: "other" }]) assert.deepEqual(state.request(message), []);
});

test("foreign messages cannot make schedule status ready", async () => {
  const state = setup();
  await state.ready;
  state.capture({ source: {} });
  state.capture({ origin: "https://unknown.example" });
  state.capture({ data: { channel: "other", url: "https://tss.ucsd.edu/any" } });
  state.capture({ data: { channel: "tritoncal:timetable:v1", url: "https://unknown.example/EVENT_TIMETABLE_SRV/EventListSet" } });
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: false }]);
  assert.deepEqual(state.opened, []);
  assert.deepEqual(state.updated, []);
});

test("disabling schedule export closes its dialog and gates opening without discarding passive data", async () => {
  const state = setup(); await state.ready; state.capture();
  state.request({ type: "tritoncal:open-week-view" }); assert.equal(state.opened.length, 1);
  state.setFeature(false); assert.equal(state.closed.length, 1);
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: false }]);
  assert.deepEqual(state.request({ type: "tritoncal:open-week-view" }), [{ waiting: true }]);
  assert.equal(state.opened.length, 1);
  state.setFeature(true);
  assert.deepEqual(state.request({ type: "tritoncal:get-schedule-status" }), [{ ready: true }]);
  assert.deepEqual(state.request({ type: "tritoncal:open-week-view" }), [{ opened: true }]);
});
