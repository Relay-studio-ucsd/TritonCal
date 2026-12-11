(() => {
  if (globalThis.TritonCalSitePreferences) return;
  const hosts = {
    tss: ["tss.ucsd.edu"],
    canvas: ["canvas.ucsd.edu"],
    podcast: ["podcast.ucsd.edu"],
    sso: ["a5.ucsd.edu", "tssproxy.ucsd.edu", "api-ce13a1a7.duosecurity.com"],
    campus: ["students.ucsd.edu", "blink.ucsd.edu", "catalog.ucsd.edu", "www.ucsd.edu", "ucsd.edu"],
    parking: ["ucsd.aimsparking.com"],
    prairielearn: ["us.prairielearn.com"],
    hdh: ["hdh-web.ucsd.edu", "hdhughousing.ucsd.edu", "pavo.ucsd.edu"]
  };
  const ids = Object.freeze(Object.keys(hosts));
  const keyFor = id => `tritoncal:siteTheme:${id}`;
  const modeKeyFor = id => `tritoncal:siteThemeMode:${id}`;
  const validMode = value => ["global", "auto", "light", "dark"].includes(value);
  const choices = Object.fromEntries(ids.map(id => [id, true]));
  const revisions = Object.fromEntries(ids.map(id => [id, 0]));
  const modes = Object.fromEntries(ids.map(id => [id, "global"]));
  const modeRevisions = Object.fromEntries(ids.map(id => [id, 0]));
  const listeners = new Set();
  let media = null;
  try { media = globalThis.matchMedia?.("(prefers-color-scheme: dark)") ?? null; }
  catch { /* 无系统偏好 API 时，站点自动模式回退为浅色。 */ }
  media?.addEventListener?.("change", () => {
    if (ids.some(id => modes[id] === "auto")) listeners.forEach(listener => listener());
  });

  // 仅放行已确认的 TSS 认证接收页，不读取或处理断言、参数和表单。
  function isTssRelay(href) {
    try {
      const url = new URL(href);
      return url.origin === "https://tss.ucsd.edu" && /^\/sap\/saml2\/sp\/acs\/500\/?$/i.test(url.pathname);
    } catch { return false; }
  }

  // 除明确支持的接收页与 SSO 分组外，认证页面保持原样。
  function excludedRoute(href) {
    try {
      const url = new URL(href);
      if (isTssRelay(href)) return false;
      return /(?:^|[\/#])(?:login|logon|logout|logoff|signin|sign-in|saml2?|oauth2?|authorize)(?:\.[a-z\d]+)?(?:[\/#?=-]|$)/i.test(`${url.pathname}${url.hash}`)
        || /^\/sap\/bc\/sec(?:\/|$)/i.test(url.pathname);
    } catch { return true; }
  }

  // 只允许明确支持的 HTTPS 站点；不读取页面或账户数据。
  function forUrl(href) {
    try {
      const url = new URL(href);
      return ids.find(id => hosts[id].some(host => url.origin === `https://${host}`)) ?? null;
    } catch { return null; }
  }
  function apply(id, value) {
    const next = typeof value === "boolean" ? value : true;
    if (choices[id] === next) return;
    choices[id] = next;
    listeners.forEach(listener => listener());
  }
  function applyMode(id, value) {
    const next = validMode(value) ? value : "global";
    if (modes[id] === next) return;
    modes[id] = next;
    listeners.forEach(listener => listener());
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const id of ids) {
      if (Object.hasOwn(changes, keyFor(id))) { revisions[id]++; apply(id, changes[keyFor(id)].newValue); }
      if (Object.hasOwn(changes, modeKeyFor(id))) { modeRevisions[id]++; applyMode(id, changes[modeKeyFor(id)].newValue); }
    }
  });
  const ready = (async () => {
    const initialRevisions = { ...revisions };
    const initialModeRevisions = { ...modeRevisions };
    try {
      const saved = await chrome.storage.local.get([...ids.map(keyFor), ...ids.map(modeKeyFor)]);
      for (const id of ids) if (revisions[id] === initialRevisions[id]) apply(id, saved[keyFor(id)]);
      for (const id of ids) if (modeRevisions[id] === initialModeRevisions[id]) applyMode(id, saved[modeKeyFor(id)]);
    } catch { /* 存储不可用时默认启用，当前会话仍可切换。 */ }
  })();

  // 每站单独保存一个布尔值，跨标签页修改不同站点时不会互相覆盖。
  async function setEnabled(id, value) {
    if (!ids.includes(id) || typeof value !== "boolean") return;
    revisions[id]++;
    apply(id, value);
    try { await chrome.storage.local.set({ [keyFor(id)]: value }); }
    catch { /* 保留本次会话的选择。 */ }
  }
  function enabled(id) { return ids.includes(id) && choices[id]; }
  function themePreference(id) { return modes[id] ?? "global"; }
  // 跟随全局继承全局解析结果；自动模式直接跟随系统，互不覆盖已保存的选择。
  function resolvedTheme(id) {
    const mode = themePreference(id);
    if (mode === "global") return globalThis.TritonCalTheme?.resolved() ?? (media?.matches ? "dark" : "light");
    return mode === "auto" ? (media?.matches ? "dark" : "light") : mode;
  }
  async function setThemePreference(id, value) {
    if (!ids.includes(id) || !validMode(value)) return;
    modeRevisions[id]++;
    applyMode(id, value);
    try { await chrome.storage.local.set({ [modeKeyFor(id)]: value }); }
    catch { /* 保留本次会话的站点选择。 */ }
  }
  // 设置页只接收域名副本，不能通过修改显示列表扩大运行范围。
  function hostsFor(id) { return [...(hosts[id] ?? [])]; }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  globalThis.TritonCalSitePreferences = { ids, ready, forUrl, hostsFor, isTssRelay, excludedRoute, enabled, setEnabled, themePreference, resolvedTheme, setThemePreference, onChange };
})();
