const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../extension/sites/tss/content.js"), "utf8");

// 使用虚构课表和最小文档接口，验证状态消息不传课程或读取页面。
function setup({ body = {}, pending = false, events = [{ title: "Invented lesson" }] } = {}) {
  const pageListeners = new Map(), documentListeners = new Map(), messageListeners = [];
  const opened = [], updated = [], closed = [], featureListeners = [];
  let featureEnabled = true;
  let resolvePreferences;
  const ready = pending ? new Promise(resolve => { resolvePreferences = resolve; }) : Promise.resolve();
  const document = { body, addEventListener: (type, listener) => documentListeners.set(type, listener) };
  const page = { addEventListener: (type, listener) => pageListeners.set(type, listener) };
  const context = vm.createContext({
    URL, Date, document, window: page, location: { origin: "https://tss.ucsd.edu" },
    chrome: { runtime: { onMessage: { addListener: listener => messageListeners.push(listener) } } },
    TritonCalI18n: { ready }, TritonCalTheme: { ready },
    TritonCalFeatures: { ready, scheduleExport: () => featureEnabled, onChange: fn => featureListeners.push(fn) },
    TritonCalDashboard: { start() {} },
    TritonCalExportEntry: { create: () => ({ sync() {}, update() {} }) },
    TritonCalParser: { parseTimetable: () => ({ events, syntheticOnly: "must not appear in status" }) },
    TritonCalWeekView: { create: () => ({ open: value => opened.push(value), update: value => updated.push(value), close: () => closed.push(true) }) },
    fetch() { throw Error("Content status must never issue requests"); },
    XMLHttpRequest: class { constructor() { throw Error("Content status must never issue requests"); } }
  });
  vm.runInContext(source, context);
  return {
    context, document, opened, updated, closed, messageListeners, documentListeners,
    setFeature(value) { featureEnabled = value; featureListeners.forEach(fn => fn()); },
    ready: Promise.all([ready, ready]).then(() => new Promise(resolve => setImmediate(resolve))), resolvePreferences,
    request: message => { const responses = []; for (const listener of messageListeners) listener(message, {}, value => responses.push(JSON.parse(JSON.stringify(value)))); return responses; },
    capture: (overrides = {}) => pageListeners.get("message")({ source: page, origin: "https://tss.ucsd.edu", data: { channel: "tritoncal:timetable:v1", url: "https://tss.ucsd.edu/sap/opu/odata/FAKE/EVENT_TIMETABLE_SRV/EventListSet", body: "invented response" }, ...overrides })
  };
}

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
