(() => {
  if (globalThis.TritonCalFeatures) return;
  const choices = { scheduleExport: true, smartLayout: true };
  const ids = Object.keys(choices);
  const revisions = Object.fromEntries(ids.map(id => [id, 0]));
  const keyFor = id => `tritoncal:feature:${id}`;
  const listeners = new Set();
  function apply(id, value) {
    const next = typeof value === "boolean" ? value : true;
    if (next === choices[id]) return;
    choices[id] = next;
    listeners.forEach(listener => listener());
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const id of ids) if (Object.hasOwn(changes, keyFor(id))) {
      revisions[id]++;
      apply(id, changes[keyFor(id)].newValue);
    }
  });
  const ready = (async () => {
    const initial = { ...revisions };
    try {
      const saved = await chrome.storage.local.get(ids.map(keyFor));
      for (const id of ids) if (initial[id] === revisions[id]) apply(id, saved[keyFor(id)]);
    } catch { /* 存储不可用时默认开启，本次会话仍能操作。 */ }
  })();
  // 每项功能独立保存，不覆盖另一页面刚刚修改的开关。
  async function set(id, value) {
    if (typeof value !== "boolean") return;
    revisions[id]++;
    apply(id, value);
    try { await chrome.storage.local.set({ [keyFor(id)]: value }); }
    catch { /* 保留本次选择。 */ }
  }
  function scheduleExport() { return choices.scheduleExport; }
  function setScheduleExport(value) { return set("scheduleExport", value); }
  function smartLayout() { return choices.smartLayout; }
  function setSmartLayout(value) { return set("smartLayout", value); }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  globalThis.TritonCalFeatures = { ready, scheduleExport, setScheduleExport, smartLayout, setSmartLayout, onChange };
})();
