(() => {
  const catalogs = globalThis.TritonCalMessages;
  const storageKey = "tritoncal:language";
  let preference = "auto";
  let language = browserLanguage();
  let revision = 0;
  const listeners = new Set();
  const valid = value => value === "auto" || value === "en" || value === "zh_CN";
  // 优先读取浏览器界面语言；未支持的语言回退到英文，不使用页面的语言。
  function browserLanguage() {
    let value;
    try { value = chrome.i18n?.getUILanguage(); } catch { /* 浏览器 API 不可用时使用本地语言。 */ }
    value ||= globalThis.navigator?.language || "en";
    return /^zh(?:[-_]|$)/i.test(value) ? "zh_CN" : "en";
  }
  // 分别保存用户偏好与实际语言，同语言下切换自动/手动也要同步控件。
  function applyLanguage(value) {
    const next = valid(value) ? value : "auto";
    const resolved = next === "auto" ? browserLanguage() : next;
    if (next === preference && resolved === language) return;
    preference = next;
    language = resolved;
    listeners.forEach(listener => listener());
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[storageKey]) return;
    revision++;
    applyLanguage(changes[storageKey].newValue);
  });
  const ready = (async () => {
    const initialRevision = revision;
    try {
      const saved = await chrome.storage.local.get(storageKey);
      if (revision === initialRevision) applyLanguage(saved[storageKey]);
    } catch { /* 存储不可用时仍能在当前界面切换。 */ }
  })();
  async function setLanguage(value) {
    if (!valid(value)) return;
    revision++;
    applyLanguage(value);
    try { await chrome.storage.local.set({ [storageKey]: value }); }
    catch { /* 本次选择仍然生效。 */ }
  }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  function t(key, ...values) {
    return (catalogs[language][key] ?? catalogs.en[key] ?? "")
      .replace(/\$([1-9])/g, (_, index) => String(values[Number(index) - 1] ?? ""));
  }
  function locale() { return language === "en" ? "en-US" : "zh-CN"; }
  function languagePreference() { return preference; }
  globalThis.addEventListener?.("languagechange", () => {
    if (preference === "auto") applyLanguage("auto");
  });
  function date(ymd, options = { year: "numeric", month: "numeric", day: "numeric" }) {
    return new Intl.DateTimeFormat(locale(), { timeZone: "UTC", ...options })
      .format(new Date(`${ymd}T12:00:00Z`));
  }
  globalThis.TritonCalI18n = { t, locale, date, ready, setLanguage, languagePreference, onChange };
})();
