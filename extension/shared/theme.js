(() => {
  if (globalThis.TritonCalTheme) return;
  // BEGIN GENERATED BRAND
  const brandMark = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"128\" height=\"128\" viewBox=\"0 0 128 128\"><rect x=\"16\" y=\"26\" width=\"96\" height=\"86\" rx=\"13\" fill=\"var(--tc-brand-paper,#f5f0e6)\" stroke=\"var(--tc-brand-border,#bac5d3)\" stroke-width=\"1\"/><path d=\"M29 26H99A13 13 0 0 1 112 39V52H16V39A13 13 0 0 1 29 26Z\" fill=\"var(--tc-brand-header,#182b49)\"/><circle cx=\"39\" cy=\"38\" r=\"7\" fill=\"var(--tc-brand-paper,#f5f0e6)\"/><circle cx=\"89\" cy=\"38\" r=\"7\" fill=\"var(--tc-brand-paper,#f5f0e6)\"/><path d=\"M39 20V37M89 20V37\" stroke=\"#ffcd00\" stroke-width=\"7\" stroke-linecap=\"round\"/><path d=\"M340 10L365 375L284 335L213 455L286 515L577 214L522 152L890 10L747 378L687 323L383 614L443 687L566 615L523 537L890 560L400 856L286 706L95 890L10 804L192 613L44 500Z\" transform=\"translate(38 55) scale(.058)\" fill=\"var(--tc-brand-trident,#142b4d)\" stroke=\"#ffcd00\" stroke-width=\"26\" stroke-linejoin=\"round\"/></svg>";
  // END GENERATED BRAND
  const storageKey = "tritoncal:theme";
  const listeners = new Set();
  const valid = value => value === "auto" || value === "light" || value === "dark";
  let media = null;
  try { media = globalThis.matchMedia?.("(prefers-color-scheme: dark)") ?? null; }
  catch { /* 颜色偏好 API 不可用时默认浅色。 */ }
  let choice = "auto";
  let theme = media?.matches ? "dark" : "light";
  let revision = 0;

  // 工具栏按系统配色，在现有扩展页面打开及系统变化时同步；内容脚本没有 action API。
  function syncToolbarIcon() {
    if (!globalThis.chrome?.action?.setIcon || !chrome.runtime?.getURL) return;
    const prefix = media?.matches ? "icons/icon-dark" : "icons/icon";
    try {
      Promise.resolve(chrome.action.setIcon({ path: { 16: chrome.runtime.getURL(`${prefix}-16.png`), 32: chrome.runtime.getURL(`${prefix}-32.png`) } })).catch(() => {});
    } catch { /* API 不可用时保留清单中的通用图标，不影响界面主题。 */ }
  }
  syncToolbarIcon();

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
    syncToolbarIcon();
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
    scheme: "light", canvas: "#e9e7ed", surface: "#e9e7ed", text: "#292637",
    muted: "#655b70", subtle: "#71637e", border: "#b7adbf", divider: "#d1cbd9",
    soft: "#e2dfe8", hover: "#ded8e4", segment: "#e2dfe8",
    accent: "#c73572", "accent-hover": "#ad245e", "accent-text": "#b9316b",
    "accent-soft": "#fce8f1", "on-accent": "#ffffff", focus: "#b74781",
    note: "#fdf5f9", "note-text": "#745b73", "grid-head": "#fcfbfd",
    "grid-line": "#f2eef5", axis: "#897a95", "event-text": "#3f3c50",
    "event-surface": "0%", backdrop: "#24202f66", shadow: "#24102f30", success: "#73947a"
  };
  const dark = {
    scheme: "dark", canvas: "#282530", surface: "#282530", text: "#f0eaf5",
    muted: "#c2b6ce", subtle: "#b6a7c4", border: "#4e425b", divider: "#392f44",
    soft: "#322939", hover: "#413345", segment: "#392e42",
    accent: "#c32f70", "accent-hover": "#b22663", "accent-text": "#f4a5cb",
    "accent-soft": "#46273b", "on-accent": "#ffffff", focus: "#ed9bc2",
    note: "#342331", "note-text": "#e4bcd7", "grid-head": "#2b2434",
    "grid-line": "#3b3246", axis: "#b3a3c3", "event-text": "#f1eaf7",
    "event-surface": "82%", backdrop: "#07050aaa", shadow: "#00000080", success: "#92be9b"
  };

  // 独立界面用同色材质和内凹阴影；页内组件使用宿主的 Fiori 视觉语言。
  const material = {
    light: {
      raised: "5px 5px 12px #c8c3d0, -5px -5px 12px #ffffff",
      inset: "inset 5px 5px 12px #c8c3d0, inset -5px -5px 12px #ffffff",
      "inset-small": "inset 2px 2px 5px #c4becd, inset -2px -2px 5px #ffffff",
      "inset-pressed": "inset 3px 3px 7px #bdb5c8, inset -3px -3px 7px #ffffff",
      "inset-accent": "inset 2px 2px 5px #650f3c66, inset -2px -2px 5px #ffffff30"
    },
    dark: {
      raised: "5px 5px 12px #17141e, -5px -5px 12px #393541",
      inset: "inset 5px 5px 12px #17141e, inset -5px -5px 12px #393541",
      "inset-small": "inset 2px 2px 5px #15121b, inset -2px -2px 5px #403b49",
      "inset-pressed": "inset 3px 3px 7px #100e17, inset -3px -3px 7px #484151",
      "inset-accent": "inset 2px 2px 5px #490b2a99, inset -2px -2px 5px #ffb6d326"
    }
  };
  const tssLight = {
    ...light, canvas: "#f5f6f7", surface: "#ffffff", text: "#32363a", muted: "#515c66", subtle: "#596773",
    border: "#8996a2", divider: "#d9dfe4", soft: "#edf2f5", hover: "#e4eef5", segment: "#edf2f5",
    accent: "#0070b1", "accent-hover": "#005d94", "accent-text": "#0065a0", "accent-soft": "#e5f2fa", focus: "#005d94",
    note: "#edf4f8", "note-text": "#405d70", "grid-head": "#f5f6f7", "grid-line": "#e5e9ed", axis: "#596773", "event-text": "#32363a"
  };
  const tssDark = {
    ...dark, canvas: "var(--tritoncal-tss-canvas,#141b24)", surface: "var(--tritoncal-tss-surface,#1e2834)",
    text: "var(--tritoncal-tss-text,#edf2f7)", muted: "var(--tritoncal-tss-muted,#bdcad8)", subtle: "#b5c5d5",
    border: "var(--tritoncal-tss-border,#52667b)", divider: "var(--tritoncal-tss-divider,#364759)",
    soft: "#273442", hover: "var(--tritoncal-tss-hover,#304356)", segment: "#17212c",
    accent: "#0b67a3", "accent-hover": "#085787", "accent-text": "#9dccff", "accent-soft": "#25415f", focus: "#9dccff",
    note: "#203448", "note-text": "#c1d8ec", "grid-head": "#273442", "grid-line": "#364759", axis: "#b5c5d5", "event-text": "#edf2f7"
  };

  // 编辑器虽在影子根中，仍可使用自身材质；课表风格可单独作用于画布。
  function styles(shadow = false, profile = shadow ? "host" : "standalone", selector = null) {
    const root = selector || (shadow ? ":host" : ":root");
    const forcedDark = selector ? `${selector}[data-theme="dark"]` : shadow ? ':host([data-theme="dark"])' : ':root[data-theme="dark"]';
    const automatic = selector ? `${selector}:not([data-theme="light"]):not([data-theme="dark"])` : shadow ? ':host(:not([data-theme="light"]):not([data-theme="dark"]))' : ':root:not([data-theme="light"]):not([data-theme="dark"])';
    const brandDark = { "brand-paper": "#25364c", "brand-header": "#14243a", "brand-border": "#60758e", "brand-trident": "#ffcd00" };
    const declarations = tokens => Object.entries({ ...tokens, ...Object.fromEntries(Object.entries(brandDark).map(([key, value]) => [key, tokens.scheme === "dark" ? value : "initial"])) }).map(([key, value]) => `--tc-${key}:${value};`).join("") + "color-scheme:var(--tc-scheme);";
    const lightTokens = profile === "host" ? tssLight : { ...light, ...material.light };
    const darkTokens = profile === "host" ? tssDark : { ...dark, ...material.dark };
    const switches = selector || profile !== "standalone" ? "" : `
      input.tc-switch { appearance:none; flex:0 0 34px; width:34px; height:20px; margin:0; border:1px solid var(--tc-border); border-radius:12px; background:var(--tc-surface); box-shadow:var(--tc-inset-small); cursor:pointer; }
      input.tc-switch::before { content:""; display:block; width:12px; height:12px; margin:3px; border-radius:50%; background:var(--tc-muted); }
      input.tc-switch:checked { background:var(--tc-accent); border-color:var(--tc-accent); box-shadow:var(--tc-inset-accent); }
      input.tc-switch:checked::before { background:var(--tc-on-accent); transform:translateX(14px); }
      input.tc-switch:disabled { opacity:.5; cursor:default; }
      @media(forced-colors:active) { input.tc-switch { box-shadow:none; border-color:ButtonText; } input.tc-switch:checked { background:Highlight; } input.tc-switch::before { background:ButtonText; } input.tc-switch:checked::before { background:HighlightText; } }
    `;
    return `${root}{${declarations(lightTokens)}}\n${forcedDark}{${declarations(darkTokens)}}\n@media(prefers-color-scheme:dark){${automatic}{${declarations(darkTokens)}}}\n${switches}`;
  }

  globalThis.TritonCalTheme = { ready, preference, resolved, setPreference, onChange, styles, brandMark };
})();
