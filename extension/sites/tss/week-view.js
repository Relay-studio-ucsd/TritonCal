(() => {
  const i18n = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const t = (...args) => i18n.t(...args);
  const { planTypicalWeek, planTypicalRange, planFinal, groupQuarters, defaultQuarter, validDateRange, eventsInRange, displayWeekdays, displayHours, planSpecificWeek, eventsInTimezone, rangeInTimezone, todayInDisplayZone, utcOffsetZone } = globalThis.TritonCalPlan;
  const ics = globalThis.TritonCalIcs;
  const offline = globalThis.TritonCalOffline;
  const colors = [
    ["#e4eff8", "#4a83ad"], ["#e8edf9", "#6a7fb1"], ["#e5f2ee", "#5a998b"],
    ["#f5ecdf", "#ae8a5c"], ["#f3e8ee", "#a57995"], ["#e9f0df", "#879d65"]
  ];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function courseColor(event) {
    const name = event.code || event.name;
    let hash = 0;
    for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    return colors[hash % colors.length];
  }

  function dayLabel(date, mode) {
    return new Intl.DateTimeFormat(i18n.locale(), {
      timeZone: "UTC", weekday: "short", ...(mode === "typical" ? {} : { month: "numeric", day: "numeric" })
    }).format(new Date(`${date}T12:00:00Z`));
  }

  function downloadFile(body, type, name) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const anchor = element("a");
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 文件名只用学期、日期和用户选择的画面参数，不包含课程或身份标识。
  function exportName(parts, extension) {
    const slug = parts.filter(Boolean).join("-").normalize("NFKC").toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
    return `tritoncal-${slug}.${extension}`;
  }

  function create() {
    const host = element("div");
    host.id = "tritoncal-week-root";
    host.lang = i18n.locale();
    host.dataset.theme = sites.resolvedTheme("tss");
    host.style.display = "none";
    const shadow = host.attachShadow({ mode: "closed" });
    const style = element("style", theme.styles(true, "standalone") + theme.styles(true, "standalone", ".picture-canvas") + theme.styles(true, "host", '.picture-canvas[data-style="fiori"]') + `
      :host { all: initial; color-scheme: var(--tc-scheme); position: fixed; inset: 0; z-index: 2147483647; color: var(--tc-text); font: 14px/1.5 "72", "72full", Arial, sans-serif; }
      * { box-sizing: border-box; } button, select, input { font: inherit; } button, select { cursor: pointer; }
      :is(button, select, input):focus-visible { outline: 2px solid var(--tc-focus); outline-offset: 3px; }
      button:disabled { opacity: .45; cursor: default; }
      .backdrop { position: absolute; inset: 0; background: var(--tc-backdrop); }
      .shell { position: absolute; inset: 28px; display: flex; flex-direction: column; background: var(--tc-surface); border: 1px solid var(--tc-border); border-radius: 8px; overflow: hidden; box-shadow: 0 24px 100px var(--tc-shadow); }
      header { padding: 16px 24px; border-bottom: 1px solid var(--tc-divider); background: var(--tc-surface); }
      .heading, .heading-actions, .brand { display: flex; align-items: center; gap: 12px; }
      .heading { justify-content: space-between; }
      .brand-mark svg { display: block; width: 100%; height: 100%; }
      .brand { font-size: 19px; font-weight: 700; letter-spacing: -.5px; }
      .brand-mark { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 4px; background: var(--tc-accent-soft); color: var(--tc-accent-text); font: 700 23px/1 Georgia, serif; }
      .theme-select { max-width: 200px; border: 1px solid var(--tc-border); border-radius: 4px; color: var(--tc-text); background: var(--tc-surface); padding: 7px 10px; font-size: 12px; }
      .close { border: 0; background: var(--tc-soft); color: var(--tc-muted); border-radius: 4px; width: 32px; height: 32px; font-size: 22px; line-height: 1; }
      .close:hover { background: var(--tc-hover); }
      .workspace { display: flex; flex: 1; min-height: 0; }
      .controls { width: 240px; flex-shrink: 0; padding: 24px 18px; border-right: 1px solid var(--tc-divider); background: var(--tc-canvas); overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 26px; }
      .setting-group h2 { font-size: 12px; font-weight: 600; color: var(--tc-muted); margin: 0 0 10px; }
      .quarter-label { display: block; color: var(--tc-muted); font-size: 12px; font-weight: 600; }
      .quarter-select, .setting-select { display: block; width: 100%; margin-top: 8px; border: 1px solid var(--tc-border); border-radius: 4px; color: var(--tc-text); background: var(--tc-surface); padding: 8px; font-size: 12px; font-weight: 400; }
      .quarter-hint { margin: 7px 0 0; font-size: 11px; color: var(--tc-muted); }
      .quarter-retry { border: 0; padding: 4px 0; background: transparent; color: var(--tc-accent-text); font-size: 11px; }
      .date-range { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
      .date-range label { color: var(--tc-muted); font-size: 11px; }
      .date-range input { display: block; width: 100%; min-width: 0; margin-top: 4px; padding: 6px; border: 1px solid var(--tc-border); border-radius: 4px; background: var(--tc-surface); color: var(--tc-text); font-size: 12px; }
      .date-range button { padding: 7px; border: 1px solid var(--tc-border); border-radius: 4px; background: var(--tc-surface); color: var(--tc-accent-text); font-size: 12px; }
      .date-range button:hover { background: var(--tc-hover); }
      .date-error { color: var(--tc-note-text); font-size: 11px; margin: 0; }
      .segmented { display: flex; padding: 4px; gap: 3px; border-radius: 4px; background: var(--tc-segment); }
      :host(:lang(ko)) .segmented button { word-break: keep-all; }
      .segmented button { text-wrap: balance; flex: 1; border: 0; border-radius: 3px; background: transparent; color: var(--tc-muted); padding: 8px 4px; font-size: 12px; line-height: 1.3; }
      .segmented button.selected { background: var(--tc-surface); color: var(--tc-accent-text); font-weight: 650; box-shadow: inset 0 0 0 1px var(--tc-accent-text); }
      .segmented button:hover { color: var(--tc-accent-text); }
      .export-group { margin-top: auto; }
      .export-button { display: block; width: 100%; padding: 11px 10px; border: 1px solid var(--tc-border); border-radius: 4px; color: var(--tc-muted); background: var(--tc-surface); font-size: 12px; font-weight: 550; text-align: center; }
      .export-button + .export-button { margin-top: 8px; }
      .export-button:hover { background: var(--tc-hover); }
      .export-button.primary { background: var(--tc-accent); color: var(--tc-on-accent); border-color: var(--tc-accent); }
      .export-button.primary:hover { background: var(--tc-accent-hover); }
      .main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .view-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 24px 26px 12px; }
      h1 { font-size: 25px; line-height: 1.3; letter-spacing: -.7px; margin: 0; }
      .range { color: var(--tc-muted); margin: 6px 0 0; font-size: 12px; }
      .timezone { position: relative; flex-shrink: 0; max-width: 220px; border: 1px solid var(--tc-divider); border-radius: 6px; color: var(--tc-subtle); font-size: 10px; padding: 4px 8px; }
      .timezone-value { display: block; max-width: min(190px, 40vw); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 12px; }
      .timezone::after { content: "▾"; position: absolute; right: 6px; top: 4px; }
      .timezone:focus-within { outline: 2px solid var(--tc-focus); outline-offset: 3px; }
      .timezone select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
      .note { color: var(--tc-note-text); background: var(--tc-note); border-radius: 4px; font-size: 11px; margin: 0 26px 18px; padding: 10px 12px; }
      .final-disclaimer { color: var(--tc-muted); font-size: 11px; margin: -8px 26px 14px; }
      .scroll { display: flex; align-items: center; justify-content: center; overflow: clip; flex: 1; min-height: 0; margin: 0 26px 24px; }
      .picture-frame { --rim: 12px; position: relative; flex: none; width: 100%; height: 100%; background: var(--tc-surface); border-radius: calc(var(--rim) + 8px); box-shadow: var(--tc-inset); }
      .picture-viewport { position: absolute; inset: var(--rim); overflow: clip; border-radius: 8px; box-shadow: 0 1px 4px var(--tc-shadow), 0 0 0 1px var(--tc-divider); }
      .grid { position: absolute; display: grid; width: 100%; transform-origin: top left; font-family: Arial, sans-serif; }
      .picture-canvas { position: absolute; inset: 0; transform-origin: top left; background: var(--tc-surface); color: var(--tc-text); overflow: clip; font-family: Arial, sans-serif; }
      .picture-heading { position: absolute; left: 24px; right: 24px; top: 20px; color: var(--tc-text); }
      .picture-title { font: 600 24px/1.25 Arial, sans-serif; margin: 0; overflow-wrap: anywhere; }
      .picture-caption { font: 13px/1.5 Arial, sans-serif; margin: 6px 0 0; overflow-wrap: anywhere; }
      .grid[data-fitted] .event { height: var(--event-height); }
      .grid[data-fitted] .event strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .grid[data-fitted] .event[data-density="medium"] { padding: 4px 6px; font-size: 10px; line-height: 1.25; }
      .grid[data-fitted] .event[data-density="medium"] strong { font-size: 11px; }
      .grid[data-fitted] .event[data-density="medium"] .event-title { display: none; }
      .grid[data-fitted] .event[data-density="medium"] .event-time { padding: 1px 4px; margin-top: 2px; }
      .grid[data-fitted] .event[data-density="short"] { padding: 2px 4px; font-size: 10px; line-height: 1.15; }
      .grid[data-fitted] .event[data-density="short"] strong { font-size: 10px; }
      .grid[data-fitted] .event[data-density="short"] :is(.event-title, .event-room) { display: none; }
      .grid[data-fitted] .event[data-density="short"] .event-time { display: block; padding: 0; margin-top: 1px; box-shadow: none; background: none; }
      .grid[data-fitted] .event[data-density="mini"] { padding: 1px 3px; font-size: 9px; line-height: 10px; }
      .grid[data-fitted] .event[data-density="mini"] strong { font-size: 9px; line-height: 10px; }
      .grid[data-fitted] .event[data-density="mini"] > :not(strong) { display: none; }

      .corner, .day-title { position: sticky; top: 0; z-index: 3; background: var(--tc-grid-head); border-bottom: 1px solid var(--tc-divider); height: 48px; }
      .corner { left: 0; z-index: 4; }
      .day-title { padding: 14px 10px; text-align: center; font-size: 12px; font-weight: 600; color: var(--tc-muted); border-left: 1px solid var(--tc-divider); }
      .hours, .day { position: relative; }
      .hours { position: sticky; left: 0; z-index: 2; background: var(--tc-surface); } .hour-label { position: absolute; right: 10px; transform: translateY(-8px); color: var(--tc-axis); font-size: 10px; font-variant-numeric: tabular-nums; }
      .day { border-left: 1px solid var(--tc-divider); }
      .rule { position: absolute; left: 0; right: 0; border-top: 1px solid var(--tc-grid-line); }
      .event { position: absolute; overflow: hidden; padding: 9px 10px; border-left: 3px solid; border-radius: 4px; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; color: var(--tc-event-text); }
      .event strong, .event span { display: block; white-space: normal; }
      .event strong { font-size: 12px; font-weight: 650; } .event span { margin-top: 3px; }
      .palette { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding: 14px 2px 0; }
      .controls .swatch { padding: 0; width: 20px; height: 20px; border: 3px solid var(--tc-surface); border-radius: 50%; background: var(--swatch); box-shadow: 0 0 0 1px var(--tc-border); }
      .controls .swatch[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--tc-focus); }
      .custom-color { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--tc-subtle); margin-top: 5px; }
      input[type="color"] { width: 30px; height: 26px; padding: 2px; border: 1px solid var(--tc-border); border-radius: 6px; background: var(--tc-surface); cursor: pointer; }
      .empty { padding: 36px; color: var(--tc-subtle); text-align: center; }
      @media (max-width: 850px) {
        .shell { inset: 12px; border-radius: 8px; } header { padding: 12px 16px; }
        .workspace { flex-direction: column; } .controls { width: 100%; flex-direction: row; flex-wrap: wrap; gap: 14px; padding: 14px 16px; border-right: 0; border-bottom: 1px solid var(--tc-divider); max-height: 38%; }
        .setting-group { flex: 1; min-width: 165px; } .setting-group h2 { margin-bottom: 6px; }
        .export-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; width: 100%; }
        .export-group h2 { display: none; } .export-button { width: auto; flex: 1; } .export-button + .export-button { margin: 0; }
        .view-heading { padding: 16px 16px 10px; } h1 { font-size: 21px; } .view-heading { flex-wrap: wrap; }
        .note { margin: 0 16px 12px; } .scroll { margin: 0 16px 16px; }
        .picture-frame { --rim: 8px; }
        .final-disclaimer { margin: -4px 16px 12px; }
      }
      @media (max-width: 500px) {
        .shell { inset: 0; border-radius: 0; }
        .close { width: 28px; height: 28px; }
        .heading, .heading-actions { gap: 8px; } .brand { font-size: 16px; gap: 7px; } .brand-mark { width: 28px; height: 28px; font-size: 20px; }
      }
      .theme-field, .caption-field { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--tc-muted); }
      .theme-field { margin-bottom: 16px; }
      .caption-field { cursor: pointer; }
      .theme-select { max-width: 150px; }
      .color-label { font-size: 11px; font-weight: 500; color: var(--tc-muted); margin: 0 0 8px; }
      .composition-field { margin-bottom: 12px; }
      .ratio-field { display: grid; grid-template-columns: 100%; row-gap: 8px; }
      .ratio-field select { grid-area: 2 / 1; margin-top: 0; padding-inline-start: 34px; }
      .ratio-field::after {
        content: ""; grid-area: 2 / 1; place-self: center start; pointer-events: none;
        box-sizing: border-box; width: min(16px, 16px * var(--ratio)); aspect-ratio: var(--ratio);
        margin-inline-start: 20px; transform: translateX(-50%); border: 1px solid var(--tc-accent-text);
        border-radius: 3px; background: var(--tc-soft);
      }
      .ratio-field.fit-window::after { border-style: dashed; }
      .week-navigation { display: flex; gap: 8px; margin-top: 10px; }
      .week-picker { display: flex; align-items: end; gap: 8px; margin-top: 12px; }
      .week-picker label { flex: 1; min-width: 0; margin: 0; }
      .week-picker button { padding: 7px; border: 1px solid var(--tc-border); border-radius: 4px; background: var(--tc-surface); color: var(--tc-text); font-size: 12px; }
      .week-navigation button { flex: 1; padding: 3px; border: 1px solid var(--tc-border); border-radius: 4px; color: var(--tc-text); background: var(--tc-surface); font-size: 20px; }
      .week-navigation button:hover:not(:disabled) { background: var(--tc-hover); }
      .composition-field input[type="number"] { display: block; width: 100%; min-width: 0; margin-top: 8px; padding: 7px; color: var(--tc-text); background: var(--tc-surface); border: 1px solid var(--tc-border); border-radius: 4px; }
      .display-hint { margin: -4px 26px 12px; color: var(--tc-muted); font-size: 11px; }
      .picture-canvas[data-layout="compact"] .grid { align-items: stretch; }
      .picture-canvas[data-layout="compact"] .day { padding: 4px; display: flex; flex-direction: column; gap: 6px; }
      .picture-canvas[data-layout="compact"] .event { position: relative; flex-shrink: 0; min-height: 90px; }
      .picture-canvas[data-style="classic"] { background: #e6f5fd; --tc-grid-head: #e6f5fd; --tc-muted: #317b8e; --tc-text: #133651; --tc-divider: transparent; --tc-grid-line: #cbdfea; }
      .picture-canvas[data-theme="dark"][data-style="classic"] { background: #142b3b; --tc-grid-head: #142b3b; --tc-muted: #9bd3de; --tc-text: #e2f0fa; --tc-grid-line: #2c485b; }
      .picture-canvas[data-style="classic"] .event { border: 0; border-radius: 0; padding: 8px; font: 14px/1.35 Arial, sans-serif; }
      .picture-canvas[data-style="classic"] .event strong { font-size: inherit; font-weight: 400; }
      .picture-canvas[data-style="classic"] .event span { margin: 0; }
      .picture-canvas[data-style="classic"] .classic-room { text-decoration: underline; }
      .picture-canvas[data-style="classic"] .day-title { text-align: left; font-size: 17px; font-weight: 400; }
      .picture-canvas[data-style="classic"][data-layout="compact"] .day { gap: 5px; padding: 0 3px 3px; }
      .picture-canvas[data-style="classic"][data-layout="compact"] .event { min-height: 0; }
      .picture-canvas[data-style="neumorphism"] { background: #e9e7ed; --tc-grid-head: #e9e7ed; --tc-event-surface: 70%; --tc-surface: #e9e7ed; --tc-event-text: #292637; --tc-divider: #d1cbd9; --tc-grid-line: #d8d3df; --tc-shadow-dark: #c8c3d0; --tc-shadow-light: #ffffff; --tc-inset: inset 4px 4px 9px var(--tc-shadow-dark), inset -4px -4px 9px var(--tc-shadow-light); }
      .picture-canvas[data-theme="dark"][data-style="neumorphism"] { background: #282530; --tc-grid-head: #282530; --tc-event-surface: 82%; --tc-surface: #282530; --tc-event-text: #f0eaf5; --tc-divider: #392f44; --tc-grid-line: #3b3246; --tc-shadow-dark: #17141e; --tc-shadow-light: #393541; }
      /* 新拟态留白与信息密度无关。极短的时间块至少留出一行 10px 的课程代码。 */
      .picture-canvas[data-style="neumorphism"] .grid .event {
        border: 0; border-radius: 12px; box-shadow: var(--tc-inset);
        padding: min(11px, (var(--event-height, 32px) - 10px) / 2) 12px;
      }
      .picture-canvas[data-style="neumorphism"] .grid .event .event-time { padding: 0; margin-top: 3px; }
      .picture-canvas[data-style="neumorphism"] .day-title { box-shadow: var(--tc-inset); border: 0; border-radius: 8px; }
      .picture-canvas[data-style="neumorphism"][data-layout="compact"] .day { padding: 10px; gap: 12px; }
      .shell { border-color: var(--tc-divider); border-radius: 20px; }
      .brand { letter-spacing: -.3px; line-height: 1.3; }
      .brand-mark { flex: 0 0 34px; border-radius: 10px; background: var(--tc-surface); box-shadow: var(--tc-raised); }
      .close { background: var(--tc-surface); border: 1px solid var(--tc-divider); border-radius: 9px; box-shadow: var(--tc-inset-small); }
      .controls { border: 0; border-radius: 14px; margin: 16px 0 16px 16px; background: var(--tc-surface); box-shadow: var(--tc-inset); }
      .quarter-select, .setting-select, .theme-select, .date-range input, .composition-field input[type="number"], input[type="color"] { border-color: var(--tc-divider); border-radius: 9px; background: var(--tc-surface); box-shadow: var(--tc-inset-small); }
      .segmented { border-radius: 11px; background: var(--tc-surface); box-shadow: var(--tc-inset-small); }
      .segmented button { border: 1px solid transparent; border-radius: 8px; }
      .segmented button.selected { background: var(--tc-soft); border-color: var(--tc-accent-text); box-shadow: var(--tc-inset-pressed); }
      .export-button, .date-range button, .week-picker button, .week-navigation button { border-color: var(--tc-divider); border-radius: 9px; box-shadow: var(--tc-inset-small); }
      .export-button.primary { border-color: var(--tc-accent); box-shadow: var(--tc-inset-accent); }
      .note, .timezone { background: var(--tc-surface); border: 1px solid var(--tc-divider); border-radius: 9px; box-shadow: var(--tc-inset-small); }
      .close:active, .controls button:active:not(:disabled) { box-shadow: var(--tc-inset-pressed); }
      @media (max-width: 850px) { .controls { width: auto; margin: 12px; } .shell { border-radius: 14px; } }
      @media (max-width: 500px) { .shell { border-radius: 0; } .brand-mark { flex-basis: 28px; } .brand { font-size: 16px; } }
      @media (forced-colors: active) {
        * { box-shadow: none !important; }
        .picture-viewport { outline: 1px solid CanvasText; }
        .shell, .controls, .note, .timezone, .export-button, .quarter-select, .setting-select, .theme-select { border: 1px solid CanvasText; }
        .segmented button.selected { border-color: Highlight; }
      }



    `);
    shadow.append(style);
    document.body.append(host);
    let events = [];
    let courses = [], selectedQuarter = null, quarterAnchor = null, quarterState = "idle", quarterLoader = null;
    let appliedRange = null, dateDraft = { start: "", end: "" }, dateError = false;
    let viewMode = "typical", selectedWeekStart = null, timezoneChoice = "system";
    let pictureRatio = "16:9", pictureTheme = null, scheduleStyle = "classic", timeMode = null;
    let showPictureCaption = false;
    let weekdayMode = "default", weekdayStart = 0, weekdayEnd = 5, hourStart = 8, hourEnd = 22;
    let colorMode = "course";
    let returnFocus = null;
    const cardEvents = new WeakMap();
    let monoColor = "#7893a9";
    const colorKey = "tritoncal:mono-color";
    try {
      const saved = localStorage.getItem(colorKey);
      if (/^#[0-9a-f]{6}$/i.test(saved)) monoColor = saved.toLowerCase();
    } catch { /* 禁用存储时仍可正常选色。 */ }

    // 同一套课程配色供首次渲染和原生取色器实时更新，避免重建取色控件。
    function paintCard(card, event) {
      const [background, border] = colorMode === "mono"
        ? [`${monoColor}18`, monoColor]
        : event.isExam ? ["#fff0df", "#b97831"] : courseColor(event);
      card.style.background = `color-mix(in srgb, ${background}, var(--tc-surface) var(--tc-event-surface))`;
      card.style.borderColor = border;
      if (scheduleStyle === "neumorphism" && pictureTheme === "dark") {
        card.style.background = `color-mix(in srgb, ${border} 18%, var(--tc-surface))`;
      }
      if (scheduleStyle === "classic") {
        const palette = ["#2d5a83", "#e6bb24", "#081a32", "#976825", "#0b8196"];
        let hash = 0;
        for (const character of event.code || event.name || "") hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
        card.style.background = colorMode === "mono" ? monoColor : palette[hash % palette.length];
        // 浅色课程块改用深色文字，保留参考图的色块而维持可读性。
        const rgb = card.style.background.match(/\d+/g)?.slice(0, 3).map(Number) || [0, 0, 0];
        const luminance = rgb.map(value => { const n = value / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; })
          .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
        card.style.color = luminance > .179 ? "#000000" : "#ffffff";
      }
    }

    function setMonoColor(color) {
      monoColor = color;
      try { localStorage.setItem(colorKey, color); } catch { /* 存储不可用时仅保留本次选择。 */ }
      shadow.querySelectorAll(".swatch").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.color === color)));
      if (colorMode === "mono") shadow.querySelectorAll(".event").forEach(card => paintCard(card, cardEvents.get(card)));
    }

    function close() { if (host.style.display === "none") return; host.style.display = "none"; shadow.replaceChildren(style); returnFocus?.focus(); }
    function render(focusLabel = null) {
      const pixelsPerMinute = 1.7;
      host.lang = i18n.locale();
      const quarters = groupQuarters(events, courses);
      const eventKey = event => JSON.stringify([event.id, event.date, event.start, event.moduleId]);
      const custom = selectedQuarter === "custom";
      const quarter = custom ? null : (selectedQuarter && quarters.find(group => group.id === selectedQuarter))
        || (quarterAnchor && quarters.find(group => group.events.some(event => eventKey(event) === quarterAnchor)))
        || quarters.find(group => group.id === defaultQuarter(quarters));
      if (!custom && selectedQuarter) {
        selectedQuarter = quarter?.id || null;
        quarterAnchor = quarter?.events[0] ? eventKey(quarter.events[0]) : null;
      }
      const sourceEvents = custom ? events : quarter?.events || [];
      const systemZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      let displayZone = timezoneChoice === "system" ? systemZone : utcOffsetZone(timezoneChoice === "utc" ? 0 : Number(timezoneChoice.slice(4))), timezoneError = false, projectedEvents;
      try { projectedEvents = eventsInTimezone(sourceEvents, displayZone); }
      catch { displayZone = "America/Los_Angeles"; timezoneError = true; projectedEvents = sourceEvents.map(event => ({ ...event, sourceEvent: event })); }
      const selectedEvents = custom ? eventsInRange(projectedEvents, appliedRange?.start, appliedRange?.end) : projectedEvents;
      const sourceScope = planSpecificWeek(sourceEvents);
      const weekBounds = custom ? appliedRange : rangeInTimezone(sourceScope.scopeStart, sourceScope.scopeEnd, displayZone);
      const specificWeek = viewMode === "week" ? planSpecificWeek(selectedEvents, { range: weekBounds, weekStart: selectedWeekStart, today: todayInDisplayZone(displayZone) }) : null;
      if (specificWeek) selectedWeekStart = specificWeek.weekStart;
      const downloadEvents = [...new Set((specificWeek ? eventsInRange(selectedEvents, specificWeek.rangeStart, specificWeek.rangeEnd) : selectedEvents).map(event => event.sourceEvent || event))];
      const sourcePlan = specificWeek || (viewMode === "typical" ? (custom ? planTypicalRange(selectedEvents, courses) : planTypicalWeek(selectedEvents)) : planFinal(selectedEvents));
      const effectiveTimeMode = timeMode || (scheduleStyle === "classic" ? "compact" : "auto");
      const compact = effectiveTimeMode === "compact";
      const plan = displayHours(displayWeekdays(sourcePlan, weekdayMode, weekdayStart, weekdayEnd), effectiveTimeMode, hourStart, hourEnd);
      host.dataset.theme = sites.resolvedTheme("tss");
      shadow.replaceChildren(style);
      const backdrop = element("div", null, "backdrop");
      backdrop.addEventListener("click", close);
      shadow.append(backdrop);
      const shell = element("div", null, "shell");
      shell.setAttribute("role", "dialog");
      shell.setAttribute("aria-modal", "true");
      shell.setAttribute("aria-label", t("dialogTitle"));
      shadow.append(shell);
      const header = element("header");
      const heading = element("div", null, "heading");
      const title = element("div");
      const viewKey = viewMode === "week" ? "specificWeek" : viewMode === "typical" ? "typical" : "final";
      const range = specificWeek ? t("specificWeekRange", specificWeek.weekNumber, i18n.date(specificWeek.rangeStart), i18n.date(specificWeek.rangeEnd), downloadEvents.length) : viewMode === "typical"
        ? custom && plan.quarterCount > 1 ? t("typicalMultiQuarterRange", plan.count, plan.quarterCount) : t("typicalRange", plan.count, plan.weeks)
        : plan.count ? t("finalRange", i18n.date(plan.firstDate), i18n.date(plan.lastDate), plan.count) : t("noFinalLoaded");
      title.append(element("h1", t(viewKey)), element("p", range, "range"));
      const closeButton = element("button", "×", "close");
      closeButton.type = "button";
      closeButton.setAttribute("aria-label", t("closeWeek"));
      closeButton.dataset.focus = "close";
      closeButton.addEventListener("click", close);
      const headingActions = element("div", null, "heading-actions");
      headingActions.append(closeButton);
      const brand = element("div", null, "brand");
      const mark = element("span", null, "brand-mark");
      mark.innerHTML = theme.brandMark;
      mark.setAttribute("aria-hidden", "true");
      brand.append(mark, element("span", t("dialogTitle")));
      heading.append(brand, headingActions);
      header.append(heading);
      shell.append(header);
      const workspace = element("div", null, "workspace");
      const controls = element("aside", null, "controls");
      controls.setAttribute("aria-label", t("scheduleSettings"));
      {
        const quarterGroup = element("section", null, "setting-group");
        const quarterLabel = element("label", t("quarterLabel"), "quarter-label");
        const quarterSelect = element("select", null, "quarter-select");
        quarterSelect.dataset.focus = "quarter";
        for (const group of quarters) {
          const option = element("option", group.name || t("quarterUnknown"));
          option.value = group.id; quarterSelect.append(option);
        }
        if (!quarters.length) { const empty = element("option", t("quarterUnknown")); empty.value = ""; quarterSelect.append(empty); }
        const customOption = element("option", t("customDateRange")); customOption.value = "custom"; quarterSelect.append(customOption);
        quarterSelect.value = custom ? "custom" : quarter?.id || "";
        quarterSelect.addEventListener("change", () => {
          if (quarterSelect.value === "custom" && !appliedRange) {
            const dates = (quarter?.events || events).map(event => event.date).sort();
            const today = globalThis.TritonCalParser.todayInTimezone();
            appliedRange = { start: dates[0] || today, end: dates.at(-1) || today };
            dateDraft = { ...appliedRange };
          }
          selectedQuarter = quarterSelect.value; selectedWeekStart = null; render("quarter");
        });
        quarterLabel.append(quarterSelect); quarterGroup.append(quarterLabel);
        if (custom) {
          const form = element("form", null, "date-range");
          for (const [key, labelKey] of [["start", "dateRangeStart"], ["end", "dateRangeEnd"]]) {
            const label = element("label", t(labelKey));
            const input = element("input"); input.type = "date"; input.required = true; input.value = dateDraft[key]; input.dataset.focus = `date-${key}`;
            input.setAttribute("aria-invalid", String(dateError));
            input.addEventListener("input", () => { dateDraft[key] = input.value; });
            label.append(input); form.append(label);
          }
          const apply = element("button", t("applyDateRange")); apply.type = "submit"; apply.dataset.focus = "date-apply"; form.append(apply);
          form.addEventListener("submit", event => {
            event.preventDefault(); dateError = !validDateRange(dateDraft.start, dateDraft.end);
            if (!dateError) { appliedRange = { ...dateDraft }; selectedWeekStart = null; }
            render("date-apply");
          });
          if (dateError) { const error = element("p", t("invalidDateRange"), "date-error"); error.setAttribute("role", "alert"); form.append(error); }
          form.append(element("p", t("appliedDateRange", i18n.date(appliedRange.start), i18n.date(appliedRange.end)), "quarter-hint"));
          quarterGroup.append(form);
        }
        const hint = quarterState === "loading" ? "quarterLoading" : quarterState === "error" ? "quarterLoadError"
          : quarter?.source === "calendar" ? "quarterCalendarHint" : quarter?.source === "unassigned" ? "quarterUnassignedHint" : null;
        if (hint) quarterGroup.append(element("p", t(hint), "quarter-hint"));
        if (quarterState === "error" && quarterLoader) {
          const retry = element("button", t("quarterRetry"), "quarter-retry"); retry.type = "button"; retry.dataset.focus = "quarter-retry";
          retry.addEventListener("click", () => quarterLoader()); quarterGroup.append(retry);
        }
        controls.append(quarterGroup);
      }
      const viewGroup = element("section", null, "setting-group");
      viewGroup.append(element("h2", t("viewGroup")));
      const views = element("div", null, "segmented");
      views.setAttribute("role", "group");
      views.setAttribute("aria-label", t("viewGroup"));
      for (const [label, mode] of [[t("typical"), "typical"], [t("specificWeek"), "week"], [t("final"), "final"]]) {
        const button = element("button", label, viewMode === mode ? "selected" : "");
        button.type = "button";
        button.setAttribute("aria-pressed", String(viewMode === mode));
        button.dataset.focus = `view:${mode}`;
        button.addEventListener("click", () => {
          viewMode = mode;
          render(`view:${mode}`);
        });
        views.append(button);
      }
      viewGroup.append(views);
      if (specificWeek) {
        const label = element("label", t("weekNumber"), "quarter-label composition-field");
        const navigation = element("div", null, "week-navigation");
        const input = element("input"); input.type = "number"; input.min = "1"; input.max = String(specificWeek.weekCount); input.step = "1"; input.value = String(specificWeek.weekNumber); input.dataset.focus = "week-number";
        function chooseWeek(number, focus) {
          if (!Number.isInteger(number) || number < 1 || number > specificWeek.weekCount) { input.value = String(specificWeek.weekNumber); return; }
          selectedWeekStart = globalThis.TritonCalParser.addDays(specificWeek.anchor, (number - 1) * 7); render(focus);
        }
        const picker = element("form", null, "week-picker");
        const apply = element("button", t("goToWeek")); apply.type = "submit"; apply.dataset.focus = "week-apply";
        picker.addEventListener("submit", event => { event.preventDefault(); chooseWeek(Number(input.value), "week-number"); });
        label.append(input); picker.append(label, apply);
        for (const [delta, key, symbol] of [[-1, "previousWeek", "‹"], [1, "nextWeek", "›"]]) {
          const button = element("button", symbol); button.type = "button"; button.dataset.focus = key; button.setAttribute("aria-label", t(key));
          button.disabled = specificWeek.weekNumber + delta < 1 || specificWeek.weekNumber + delta > specificWeek.weekCount;
          button.addEventListener("click", () => chooseWeek(specificWeek.weekNumber + delta, key)); navigation.append(button);
        }
        viewGroup.append(picker, element("p", t("weekCount", specificWeek.weekCount, i18n.date(specificWeek.anchor)), "quarter-hint"), navigation);
      }
      controls.append(viewGroup);
      const composition = element("section", null, "setting-group");
      composition.append(element("h2", t("composition")));
      function selectField(key, focus, choices, value, changed) {
        const label = element("label", t(key), "quarter-label composition-field");
        const select = element("select", null, "setting-select"); select.dataset.focus = focus;
        for (const [value, text] of choices) { const option = element("option", text); option.value = value; select.append(option); }
        select.value = String(value);
        select.addEventListener("change", () => { changed(select.value); render(focus); });
        label.append(select); composition.append(label);
        return label;
      }
      const weekdays = Array.from({ length: 7 }, (_, day) => dayLabel(globalThis.TritonCalParser.addDays("2026-01-05", day), "typical"));
      selectField("weekdayRange", "weekdays", [["default", t("defaultWeekdays")], ["weekdays", t("weekdaysOnly")], ["full", t("wholeWeek")], ["auto", t("fitClasses")], ["custom", t("manualRange")]], weekdayMode, value => { weekdayMode = value; });
      if (weekdayMode === "custom") {
        selectField("rangeFrom", "weekday-start", weekdays.map((name, day) => [day, name]), weekdayStart, value => { weekdayStart = Number(value); if (weekdayEnd <= weekdayStart) weekdayEnd = weekdayStart + 1; });
        selectField("rangeThrough", "weekday-end", weekdays.slice(weekdayStart).map((name, index) => [weekdayStart + index + 1, name]), weekdayEnd, value => { weekdayEnd = Number(value); });
      }
      selectField("timeArrangement", "time-mode", [["auto", t("fitTime")], ["full", t("allHours")], ["custom", t("manualTime")], ["compact", t("compactTime")]], effectiveTimeMode, value => { timeMode = value; });
      if (effectiveTimeMode === "custom") {
        const hours = Array.from({ length: 25 }, (_, hour) => [hour, `${String(hour).padStart(2, "0")}:00`]);
        selectField("rangeFrom", "hour-start", hours.slice(0, 24), hourStart, value => { hourStart = Number(value); if (hourEnd <= hourStart) hourEnd = hourStart + 1; });
        selectField("rangeUntil", "hour-end", hours.slice(hourStart + 1), hourEnd, value => { hourEnd = Number(value); });
      }
      const ratios = ["16:9", "4:3", "1:1", "3:4", "9:16"];
      const ratioField = selectField("pictureRatio", "ratio", [...ratios.map(ratio => [ratio, ratio]), ["window", t("ratioWindow")]], pictureRatio, value => { pictureRatio = value; });
      const fitWindow = pictureRatio === "window";
      const [ratioWidth, ratioHeight] = fitWindow ? [4, 3] : pictureRatio.split(":").map(Number);
      ratioField.classList.toggle("fit-window", fitWindow);
      ratioField.classList.add("ratio-field");
      ratioField.style.setProperty("--ratio", String(ratioWidth / ratioHeight));
      const captionField = element("label", t("showPictureCaption"), "caption-field");
      const captionToggle = element("input", null, "tc-switch");
      captionToggle.type = "checkbox";
      captionToggle.setAttribute("role", "switch");
      captionToggle.dataset.focus = "picture-caption";
      captionToggle.checked = showPictureCaption;
      captionToggle.addEventListener("change", () => { showPictureCaption = captionToggle.checked; render("picture-caption"); });
      captionField.append(captionToggle);
      composition.append(captionField);
      controls.append(composition);
      const appearance = element("section", null, "setting-group");
      appearance.append(element("h2", t("appearance")));
      const themeField = element("label", null, "theme-field");
      themeField.append(element("span", t("pictureColorScheme")));
      const themeSelect = element("select", null, "theme-select");
      themeSelect.dataset.focus = "theme";
      for (const [value, key] of [["light", "themeLight"], ["dark", "themeDark"]]) {
        const option = element("option", t(key));
        option.value = value;
        themeSelect.append(option);
      }
      themeSelect.value = pictureTheme;
      themeSelect.addEventListener("change", () => { pictureTheme = themeSelect.value; render("theme"); });
      themeField.append(themeSelect);
      const styleField = element("label", t("scheduleStyle"), "quarter-label composition-field");
      const styleSelect = element("select", null, "setting-select"); styleSelect.dataset.focus = "style";
      for (const [value, key] of [["fiori", "styleFiori"], ["neumorphism", "styleNeumorphism"], ["classic", "styleClassic"]]) {
        const option = element("option", t(key)); option.value = value; styleSelect.append(option);
      }
      styleSelect.value = scheduleStyle;
      styleSelect.addEventListener("change", () => { scheduleStyle = styleSelect.value; render("style"); });
      styleField.append(styleSelect);
      appearance.append(themeField, styleField, element("h3", t("colorSettings"), "color-label"));
      const colorControls = element("div", null, "segmented");
      colorControls.setAttribute("role", "group");
      colorControls.setAttribute("aria-label", t("colorSettings"));
      const palette = element("div", null, "palette");
      palette.setAttribute("role", "group");
      palette.setAttribute("aria-label", t("palette"));
      for (const [key, color] of [["mist", "#7893a9"], ["ocean", "#4a83ad"], ["lavender", "#8c80ac"], ["sage", "#679889"], ["olive", "#879d65"], ["sand", "#ae8a5c"], ["rose", "#a57995"]]) {
        const name = t(key);
        const swatch = element("button", null, "swatch");
        swatch.type = "button";
        swatch.dataset.color = color;
        swatch.dataset.focus = `swatch:${color}`;
        swatch.style.setProperty("--swatch", color);
        swatch.title = name;
        swatch.setAttribute("aria-label", t("swatchLabel", name));
        swatch.setAttribute("aria-pressed", String(monoColor === color));
        swatch.addEventListener("click", () => { setMonoColor(color); customInput.value = color; });
        palette.append(swatch);
      }
      const customLabel = element("label", t("custom"), "custom-color");
      const customInput = element("input");
      customInput.type = "color";
      customInput.dataset.focus = "custom-color";
      customInput.value = monoColor;
      customInput.setAttribute("aria-label", t("customColor"));
      customInput.addEventListener("input", () => setMonoColor(customInput.value));
      customLabel.append(customInput);
      palette.append(customLabel);
      for (const [label, mode] of [[t("courseColors"), "course"], [t("mono"), "mono"]]) {
        const button = element("button", label, colorMode === mode ? "selected" : "");
        button.type = "button";
        button.setAttribute("aria-pressed", String(colorMode === mode));
        button.dataset.focus = `color:${mode}`;
        button.addEventListener("click", () => { colorMode = mode; render(`color:${mode}`); });
        colorControls.append(button);
      }
      appearance.append(colorControls);
      if (colorMode === "mono") appearance.append(palette);
      controls.append(appearance);
      const exports = element("section", null, "setting-group export-group");
      exports.append(element("h2", t("exportGroup")));
      const scopeName = custom ? `${appliedRange.start}-to-${appliedRange.end}` : quarter?.name || `${sourceScope.scopeStart}-to-${sourceScope.scopeEnd}`;
      const weekName = specificWeek && `week-${specificWeek.weekNumber}-${specificWeek.rangeStart}`;
      const dataName = [scopeName, weekName || "schedule"];
      const pictureName = [scopeName, weekName || (viewMode === "final" ? "finals" : "typical-week"), scheduleStyle, pictureTheme, pictureRatio.replace(":", "x")];
      const exportButton = element("button", t("exportIcs", downloadEvents.length), "export-button");
      exportButton.type = "button";
      exportButton.dataset.focus = "ics";
      exportButton.disabled = downloadEvents.length === 0;
      exportButton.addEventListener("click", () => downloadFile(ics.generateCalendar(downloadEvents), "text/calendar;charset=utf-8", exportName(dataName, "ics")));
      exports.append(exportButton);
      const offlineButton = element("button", t("exportOffline"), "export-button");
      offlineButton.type = "button";
      offlineButton.dataset.focus = "offline";
      offlineButton.disabled = downloadEvents.length === 0;
      offlineButton.addEventListener("click", () => downloadFile(offline.generateOfflineHtml(downloadEvents), "text/html;charset=utf-8", exportName(dataName, "html")));
      exports.append(offlineButton);
      const imageError = element("p", "", "date-error"); imageError.setAttribute("role", "alert"); imageError.hidden = true;
      for (const format of ["png", "svg"]) {
        const button = element("button", t(format === "png" ? "exportPng" : "exportSvg"), `export-button${format === "png" ? " primary" : ""}`);
        button.type = "button"; button.dataset.focus = format; button.disabled = !plan.count;
        button.addEventListener("click", async () => {
          button.disabled = true; imageError.hidden = true;
          try {
            await document.fonts.ready;
            if (!grid.isConnected || host.style.display === "none") return;
            const image = globalThis.TritonCalTimetableImage;
            const scene = image.capture(picture);
            const vector = image.svg(scene);
            if (format === "svg") downloadFile(vector, "image/svg+xml;charset=utf-8", exportName(pictureName, format));
            else downloadFile(await image.png(vector, scene.width, scene.height), "image/png", exportName(pictureName, format));
          } catch { imageError.textContent = t("imageExportError"); imageError.hidden = false; }
          finally { button.disabled = !plan.count; }
        });
        exports.insertBefore(button, exportButton);
      }
      exports.append(imageError);
      controls.append(exports);
      const main = element("section", null, "main");
      const viewHeading = element("div", null, "view-heading");
      const timezone = element("span", null, "timezone");
      timezone.append(element("span", displayZone, "timezone-value"));
      const zoneSelect = element("select"); zoneSelect.dataset.focus = "timezone"; zoneSelect.setAttribute("aria-label", t("displayTimezone"));
      const systemOption = element("option", t("systemTimezone", systemZone)); systemOption.value = "system"; zoneSelect.append(systemOption);
      for (let hour = -12; hour <= 14; hour++) {
        const option = element("option", utcOffsetZone(hour * 60)); option.value = hour ? `utc:${hour * 60}` : "utc"; zoneSelect.append(option);
      }
      zoneSelect.value = timezoneChoice;
      zoneSelect.addEventListener("change", () => { timezoneChoice = zoneSelect.value; render("timezone"); });
      timezone.append(zoneSelect); timezone.title = timezoneError ? t("timezoneError") : t("displayTimezone");
      viewHeading.append(title, timezone);
      main.append(viewHeading, element("p", specificWeek ? t("specificWeekNote") : viewMode === "typical"
        ? custom && plan.quarterCount > 1 ? t("typicalMultiQuarterNote") : t("typicalNote", plan.threshold || 1)
        : [t("finalNote"), plan.unmarkedCount ? t("unmarkedNote", plan.unmarkedCount) : "", plan.unknownTermCount ? t("unknownTermNote") : ""].filter(Boolean).join(" "), "note"));
      if (viewMode === "final") main.append(element("p", t("finalReliabilityNote"), "final-disclaimer"));
      workspace.append(controls, main);
      shell.append(workspace);

      if (plan.hiddenCount || plan.clippedCount) main.append(element("p", t("displayRangeHint", plan.hiddenCount, plan.clippedCount), "display-hint"));
      const scroll = element("div", null, "scroll");
      const frame = element("div", null, "picture-frame");
      const viewport = element("div", null, "picture-viewport");
      const picture = element("div", null, "picture-canvas");
      picture.dataset.style = scheduleStyle;
      picture.dataset.theme = pictureTheme;
      picture.dataset.layout = compact ? "compact" : "timeline";
      const pictureHeading = element("div", null, "picture-heading");
      const scope = custom ? `${appliedRange.start} – ${appliedRange.end}` : quarter?.name || t("quarterUnknown");
      pictureHeading.append(element("h2", scope, "picture-title"));
      if (showPictureCaption) {
        const viewLabel = specificWeek ? t("specificWeekCaption", specificWeek.weekNumber, i18n.date(specificWeek.rangeStart), i18n.date(specificWeek.rangeEnd)) : t(viewKey);
        pictureHeading.append(element("p", `${viewLabel} · ${displayZone}`, "picture-caption"));
      }
      picture.append(pictureHeading);
      if (!sourcePlan.count || !plan.count) scroll.append(element("p", t(custom && !selectedEvents.length ? "dateRangeEmpty" : viewMode === "week" ? "specificWeekEmpty" : viewMode === "typical" ? "typicalEmpty" : "finalEmpty"), "empty"));
      const grid = element("div", null, "grid");
      grid.style.gridTemplateColumns = `${compact ? "" : "58px "}repeat(${plan.days.length}, minmax(${compact ? 190 : 150}px, 1fr))`;
      grid.style.minWidth = `${(compact ? 0 : 58) + plan.days.length * (compact ? 190 : 150)}px`;
      if (!compact) grid.append(element("div", null, "corner"));
      for (const day of plan.days) grid.append(element("div", dayLabel(day.date, viewMode), "day-title"));
      const height = (plan.endHour - plan.startHour) * 60 * pixelsPerMinute;
      const timeInset = 12;
      const hours = element("div", null, "hours");
      hours.style.height = `${height + timeInset * 2}px`;
      for (let hour = plan.startHour; hour <= plan.endHour; hour++) {
        const label = element("span", `${String(hour).padStart(2, "0")}:00`, "hour-label");
        label.style.top = `${timeInset + (hour - plan.startHour) * 60 * pixelsPerMinute}px`;
        hours.append(label);
      }
      if (!compact) grid.append(hours);
      const cards = [];
      for (const day of plan.days) {
        const column = element("div", null, "day");
        if (!compact) column.style.height = `${height + timeInset * 2}px`;
        for (let hour = plan.startHour; !compact && hour <= plan.endHour; hour++) {
          const rule = element("div", null, "rule");
          rule.style.top = `${timeInset + (hour - plan.startHour) * 60 * pixelsPerMinute}px`;
          column.append(rule);
        }
        for (const item of day.events) {
          const card = element("div", null, "event");
          cardEvents.set(card, item.event);
          paintCard(card, item.event);
          if (!compact) {
            card.style.left = `calc(${item.column * 100 / item.columns}% + 2px)`;
            card.style.width = `calc(${100 / item.columns}% - 4px)`;
          }
          card.title = `${item.event.name || "—"} · ${item.event.title || "—"} · ${item.event.start}–${item.event.end} · ${item.event.room || "—"}`;
          // 课程字段保留读取时的文字，不用界面翻译替换考试或课程类型。
          const kind = item.event.type;
          const course = `${item.event.code || item.event.name || "—"}${kind ? ` · ${kind}` : ""}`;
          if (scheduleStyle === "classic") {
            card.append(element("span", `${item.event.start}–${item.event.end}`, "event-time"), element("strong", course), element("span", item.event.room || "—", "classic-room event-room"));
          } else {
            card.append(element("strong", course), element("span", item.event.title || "—", "event-title"), element("span", `${item.event.start}–${item.event.end}`, "event-time"), element("span", item.event.room || "—", "event-room"));
          }
          column.append(card);
          cards.push(card);
        }
        grid.append(column);
      }
      if (plan.count && plan.days.length) {
        picture.append(grid);
        viewport.append(picture);
        frame.append(viewport);
        scroll.append(frame);
      }
      main.append(scroll);
      // 预览和导出只使用这一张画布；尺寸适配与字段密度都在这里统一计算。
      if (plan.count && grid.offsetWidth && grid.offsetHeight) {
        if (fitWindow) {
          ratioField.style.setProperty("--ratio", String(picture.clientWidth / Math.max(1, picture.clientHeight)));
        } else {
          const width = 1296, height = width * ratioHeight / ratioWidth;
          // 只缩放画布，内凹边框保持等宽，窗外的装饰不参与图片导出。
          const rim = parseFloat(getComputedStyle(viewport).left);
          const bounds = viewport.getBoundingClientRect();
          const scale = Math.min(bounds.width / width, bounds.height / height);
          frame.style.width = `${width * scale + 2 * rim}px`;
          frame.style.height = `${height * scale + 2 * rim}px`;
          Object.assign(picture.style, { width: `${width}px`, height: `${height}px`, scale: String(scale) });
        }
        const areaWidth = Math.max(1, picture.clientWidth - 48);
        const areaTop = 20 + pictureHeading.offsetHeight + 16;
        const areaHeight = Math.max(1, picture.clientHeight - areaTop - 24);
        grid.style.width = `${areaWidth}px`;
        if (compact) {
          const scale = Math.min(1, areaWidth / grid.offsetWidth, areaHeight / grid.offsetHeight);
          grid.style.transform = `scale(${scale})`;
          grid.style.left = `${24 + Math.max(0, (areaWidth - grid.offsetWidth * scale) / 2)}px`;
          grid.style.top = `${areaTop + Math.max(0, (areaHeight - grid.offsetHeight * scale) / 2)}px`;
        } else {
          grid.dataset.fitted = "true";
          grid.style.minWidth = "0";
          grid.style.left = "24px"; grid.style.top = `${areaTop}px`;
          grid.style.gridTemplateColumns = `58px repeat(${plan.days.length}, minmax(0, 1fr))`;
          grid.querySelectorAll(".day-title").forEach(label => {
            label.style.fontSize = `${Math.max(8, Math.min(12, (areaWidth - 58) / plan.days.length / 7))}px`;
            label.style.padding = "12px 2px";
          });
          const bodyHeight = Math.max(1, areaHeight - 48);
          const ppm = Math.max(0, (bodyHeight - timeInset * 2) / ((plan.endHour - plan.startHour) * 60));
          hours.style.height = `${bodyHeight}px`;
          const labelStep = Math.max(1, Math.ceil(14 / Math.max(1, ppm * 60)));
          hours.querySelectorAll(".hour-label").forEach((label, index) => {
            label.style.top = `${timeInset + index * 60 * ppm}px`;
            if (index % labelStep && index !== plan.endHour - plan.startHour) label.style.display = "none";
          });
          grid.querySelectorAll(".day").forEach(column => {
            column.style.height = `${bodyHeight}px`;
            column.querySelectorAll(".rule").forEach((rule, index) => { rule.style.top = `${timeInset + index * 60 * ppm}px`; });
          });
          const ordered = plan.days.flatMap(day => day.events);
          cards.forEach((card, index) => {
            const item = ordered[index];
            const height = Math.max(12, (item.end - item.start) * ppm - 2);
            const top = Math.min(bodyHeight - height, timeInset + (item.start - plan.startHour * 60) * ppm + 1);
            card.style.top = `${Math.max(0, top)}px`;
            card.style.setProperty("--event-height", `${height}px`);
            const levels = ["full", "medium", "short", "mini"];
            let density = height < 32 ? 3 : height < 64 ? 2 : height < 110 ? 1 : 0;
            card.dataset.density = levels[density];
            while (card.scrollHeight > card.clientHeight + 1 && density < 3) card.dataset.density = levels[++density];
          });
        }
        scroll.scrollTo(0, 0);
      }
      const focusedControl = Array.from(shadow.querySelectorAll("[data-focus]")).find(control => control.dataset.focus === focusLabel);
      (focusedControl || closeButton).focus();
    }

    // 重绘时保留滚动位置与键盘焦点，语言切换不打断正在查看的课表。
    function refresh() {
      host.lang = i18n.locale();
      if (host.style.display === "none") return;
      const focus = shadow.activeElement?.dataset.focus;
      const scroll = shadow.querySelector(".scroll");
      const position = { top: scroll.scrollTop, left: scroll.scrollLeft };
      render(focus);
      shadow.querySelector(".scroll").scrollTo(position);
    }
    i18n.onChange(refresh);
    function applyTheme() {
      host.dataset.theme = sites.resolvedTheme("tss");
    }
    theme.onChange(applyTheme);
    sites.onChange(applyTheme);
    window.addEventListener("resize", refresh);
    window.addEventListener("keydown", event => {
      if (host.style.display === "none") return;
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "Tab") {
        const controls = [...shadow.querySelectorAll("button:not(:disabled), select, input")].filter(node => node.getClientRects().length);
        const first = controls[0], last = controls.at(-1);
        if (!shadow.activeElement) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
        else if (event.shiftKey && shadow.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && shadow.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    return {
      close,
      setQuarterLoader(loader) { quarterLoader = loader; },
      setCourses(nextCourses, state = "ready") { courses = nextCourses; quarterState = state; refresh(); },
      open(nextEvents) {
        if (host.style.display === "none") returnFocus = document.activeElement;
        events = nextEvents;
        if (!pictureTheme) pictureTheme = sites.resolvedTheme("tss");
        host.style.display = "block";
        render();
      },
      update(nextEvents) {
        events = nextEvents;
        if (host.style.display !== "none") render();
      }
    };
  }

  globalThis.TritonCalWeekView = { create };
})();
