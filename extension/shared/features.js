(() => {
  if (globalThis.TritonCalFeatures) return;
  const tssControls = {
    scheduleExport: ["schedule-export", "scheduleExportFeature"],
    smartLayout: ["smart-layout", "smartLayoutFeature"],
    // 头像和地址共用原有开关，保留已保存的 hideAddress 偏好。
    hideAddress: ["hide-address", "profilePrivacyFeature"],
    copyStudentId: ["copy-student-id", "copyStudentIdFeature"],
    headerCards: ["header-cards", "headerCardsFeature"]
  };
  const controls = {
    tss: tssControls,
    podcast: { podcastPlayer: ["podcast-player", "podcastPlayerFeature"] },
    podcastFixes: {
      podcastFullscreen: ["podcast-fullscreen", "podcastFullscreenFeature"],
      podcastWindowed: ["podcast-windowed", "podcastWindowedFeature"],
      podcastVolume: ["podcast-volume", "podcastVolumeFeature"]
    }
  };
  // 总开关和每张卡片单独存储，关闭总开关时保留用户的卡片选择。
  const cardIds = Object.freeze(["02", "00", "01", "03", "12", "05", "08"]);
  const cardKey = code => `headerCard:${code}`;
  const defaults = { scheduleExport:true, smartLayout:true, hideAddress:true, copyStudentId:true, headerCards:false,
    podcastPlayer:true, podcastFullscreen:true, podcastWindowed:true, podcastVolume:true };
  for (const code of cardIds) defaults[cardKey(code)] = code === "02" || code === "00";
  const ids = Object.keys(defaults);
  const choices = { ...defaults };
  const revisions = Object.fromEntries(ids.map(id => [id, 0]));
  const keyFor = id => `tritoncal:feature:${id}`;
  const listeners = new Set();
  function apply(id, value) {
    const next = typeof value === "boolean" ? value : defaults[id];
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
    } catch { /* 存储不可用时保留各项默认值，本次会话仍能操作。 */ }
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
  function headerCards() { return choices.headerCards; }
  function podcastPlayer() { return choices.podcastPlayer; }
  // 设置页直接显示子项选择，播放器同时检查沿用旧偏好的总开关。
  function podcastFullscreen() { return podcastPlayer() && choices.podcastFullscreen; }
  function podcastWindowed() { return podcastPlayer() && choices.podcastWindowed; }
  function podcastVolume() { return podcastPlayer() && choices.podcastVolume; }
  function inHeader(code) { return choices[cardKey(code)] === true; }
  function setInHeader(code, value) {
    if (cardIds.includes(code)) return set(cardKey(code), value);
  }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }

  // 弹窗和设置页共用开关绑定，只有详细设置显示说明。内容脚本不调用此函数。
  function bindSwitches(container, site = "tss") {
    const i18n = globalThis.TritonCalI18n;
    const template = document.getElementById("feature-switch-template");
    for (const [id, [name, key]] of Object.entries(controls[site])) {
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
  globalThis.TritonCalFeatures = { ready, scheduleExport, setScheduleExport, smartLayout, setSmartLayout, profilePrivacy, copyStudentId,
    headerCards, podcastPlayer, podcastFullscreen, podcastWindowed, podcastVolume, cardIds, inHeader, setInHeader, onChange, bindSwitches };
})();
