(() => {
  if (globalThis.TritonCalTheme) return;
  const storageKey = "tritoncal:theme";
  const listeners = new Set();
  const valid = value => value === "auto" || value === "light" || value === "dark";
  let media = null;
  try { media = globalThis.matchMedia?.("(prefers-color-scheme: dark)") ?? null; }
  catch { /* 颜色偏好 API 不可用时默认浅色。 */ }
  let choice = "auto";
  let theme = media?.matches ? "dark" : "light";
  let revision = 0;

  // 自动模式只读取系统颜色偏好；手动选择始终优先。
  function apply(value) {
    const next = valid(value) ? value : "auto";
    const resolved = next === "auto" ? (media?.matches ? "dark" : "light") : next;
    if (next === choice && resolved === theme) return;
    choice = next;
    theme = resolved;
    listeners.forEach(listener => listener());
  }
  media?.addEventListener?.("change", () => {
    if (choice === "auto") apply("auto");
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[storageKey]) return;
    revision++;
    apply(changes[storageKey].newValue);
  });
  const ready = (async () => {
    const initialRevision = revision;
    try {
      const saved = await chrome.storage.local.get(storageKey);
      if (revision === initialRevision) apply(saved[storageKey]);
    } catch { /* 存储不可用时仍跟随系统，手动选择在本次会话生效。 */ }
  })();
  async function setPreference(value) {
    if (!valid(value)) return;
    revision++;
    apply(value);
    try { await chrome.storage.local.set({ [storageKey]: value }); }
    catch { /* 不阻止本次选择。 */ }
  }
  function preference() { return choice; }
  function resolved() { return theme; }
  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }

  const light = {
    scheme: "light", canvas: "#faf9fc", surface: "#ffffff", text: "#292637",
    muted: "#71677d", subtle: "#82758e", border: "#e5dfea", divider: "#eee9f1",
    soft: "#f5f2f7", hover: "#eee5f0", segment: "#ede9f1",
    accent: "#d93d7c", "accent-hover": "#c22b68", "accent-text": "#b9316b",
    "accent-soft": "#fce8f1", "on-accent": "#ffffff", focus: "#b74781",
    note: "#fdf5f9", "note-text": "#745b73", "grid-head": "#fcfbfd",
    "grid-line": "#f2eef5", axis: "#897a95", "event-text": "#3f3c50",
    "event-surface": "0%", backdrop: "#24202f66", shadow: "#24102f30", success: "#73947a"
  };
  const dark = {
    scheme: "dark", canvas: "#19161f", surface: "#241f2c", text: "#f0eaf5",
    muted: "#c2b6ce", subtle: "#b6a7c4", border: "#4e425b", divider: "#392f44",
    soft: "#322939", hover: "#413345", segment: "#392e42",
    accent: "#c32f70", "accent-hover": "#b22663", "accent-text": "#f4a5cb",
    "accent-soft": "#46273b", "on-accent": "#ffffff", focus: "#ed9bc2",
    note: "#342331", "note-text": "#e4bcd7", "grid-head": "#2b2434",
    "grid-line": "#3b3246", axis: "#b3a3c3", "event-text": "#f1eaf7",
    "event-surface": "82%", backdrop: "#07050aaa", shadow: "#00000080", success: "#92be9b"
  };

  // 三处界面共用颜色变量；离线文件保留媒体查询，自动模式跟随打开文件的设备。
  function styles(shadow = false) {
    const root = shadow ? ":host" : ":root";
    const forcedDark = shadow ? ':host([data-theme="dark"])' : ':root[data-theme="dark"]';
    const automatic = shadow ? ':host(:not([data-theme="light"]):not([data-theme="dark"]))' : ':root:not([data-theme="light"]):not([data-theme="dark"])';
    const declarations = tokens => Object.entries(tokens).map(([key, value]) => `--tc-${key}:${value};`).join("") + "color-scheme:var(--tc-scheme);";
    return `${root}{${declarations(light)}}\n${forcedDark}{${declarations(dark)}}\n@media(prefers-color-scheme:dark){${automatic}{${declarations(dark)}}}\n`;
  }

  globalThis.TritonCalTheme = { ready, preference, resolved, setPreference, onChange, styles };
})();
