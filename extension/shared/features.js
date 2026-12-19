(() => {
  if (globalThis.TritonCalFeatures) return;
  const controls = {
    scheduleExport: ["schedule-export", "scheduleExportFeature"],
    smartLayout: ["smart-layout", "smartLayoutFeature"],
    // 头像和地址共用原有开关，保留已保存的 hideAddress 偏好。
    hideAddress: ["hide-address", "profilePrivacyFeature"],
    copyStudentId: ["copy-student-id", "copyStudentIdFeature"]
  };
  const ids = Object.keys(controls);
  const choices = Object.fromEntries(ids.map(id => [id, true]));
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
  function profilePrivacy() { return choices.hideAddress; }
  function copyStudentId() { return choices.copyStudentId; }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }

  // 弹窗和设置页共用开关绑定，只有详细设置显示说明。内容脚本不调用此函数。
  function bindSwitches(container) {
    const i18n = globalThis.TritonCalI18n;
    const template = container.querySelector("template");
    for (const id of ids) {
      const [name, key] = controls[id];
      const row = template.content.firstElementChild.cloneNode(true);
      const input = row.querySelector("input");
      const label = row.querySelector("[data-label]");
      const hint = row.querySelector("[data-hint]");
      input.id = name;
      label.id = name + "-label";
      input.setAttribute("aria-labelledby", label.id);
      if (hint) {
        hint.id = name + "-hint";
        input.setAttribute("aria-describedby", hint.id);
      }
      input.addEventListener("change", () => set(id, input.checked));
      const sync = () => { input.checked = choices[id]; };
      const translate = () => {
        label.textContent = i18n.t(key);
        if (hint) hint.textContent = i18n.t(key + "Hint");
      };
      onChange(sync);
      i18n.onChange(translate);
      sync();
      translate();
      container.append(row);
    }
  }
  globalThis.TritonCalFeatures = { ready, scheduleExport, setScheduleExport, smartLayout, setSmartLayout, profilePrivacy, copyStudentId, onChange, bindSwitches };
})();
