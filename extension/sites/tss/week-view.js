(() => {
  const i18n = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  const t = (...args) => i18n.t(...args);
  const { planTypicalWeek, planFinal } = globalThis.TritonCalPlan;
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
      timeZone: "UTC", weekday: "short", ...(mode === "final" ? { month: "numeric", day: "numeric" } : {})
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

  function downloadCalendar(events) {
    downloadFile(ics.generateCalendar(events), "text/calendar;charset=utf-8", "tritoncal-courses.ics");
  }

  function downloadOffline(events) {
    downloadFile(offline.generateOfflineHtml(events), "text/html;charset=utf-8", "tritoncal-offline.html");
  }

  function create() {
    const host = element("div");
    host.id = "tritoncal-week-root";
    host.lang = i18n.locale();
    host.dataset.theme = theme.resolved();
    host.style.display = "none";
    const shadow = host.attachShadow({ mode: "closed" });
    const style = element("style", theme.styles(true) + `
      :host { all: initial; color-scheme: var(--tc-scheme); position: fixed; inset: 0; z-index: 2147483647; color: var(--tc-text); font: 14px/1.5 system-ui, sans-serif; }
      * { box-sizing: border-box; } button, select, input { font: inherit; } button, select { cursor: pointer; }
      :is(button, select, input):focus-visible { outline: 2px solid var(--tc-focus); outline-offset: 3px; }
      button:disabled { opacity: .45; cursor: default; }
      .backdrop { position: absolute; inset: 0; background: var(--tc-backdrop); backdrop-filter: blur(3px); }
      .shell { position: absolute; inset: 28px; display: flex; flex-direction: column; background: var(--tc-surface); border: 1px solid var(--tc-border); border-radius: 20px; overflow: hidden; box-shadow: 0 24px 100px var(--tc-shadow); }
      header { padding: 16px 24px; border-bottom: 1px solid var(--tc-divider); background: var(--tc-surface); }
      .heading, .heading-actions, .brand, .language-field { display: flex; align-items: center; gap: 12px; }
      .heading { justify-content: space-between; }
      .brand { font-size: 19px; font-weight: 700; letter-spacing: -.5px; }
      .brand-mark { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--tc-accent-soft); color: var(--tc-accent-text); font: 700 23px/1 Georgia, serif; }
      .language-field { gap: 8px; color: var(--tc-muted); font-size: 12px; }
      .language-select, .theme-select { max-width: 200px; border: 1px solid var(--tc-border); border-radius: 8px; color: var(--tc-text); background: var(--tc-surface); padding: 7px 10px; font-size: 12px; }
      .close { border: 0; background: var(--tc-soft); color: var(--tc-muted); border-radius: 9px; width: 32px; height: 32px; font-size: 22px; line-height: 1; }
      .close:hover { background: var(--tc-hover); }
      .workspace { display: flex; flex: 1; min-height: 0; }
      .controls { width: 240px; flex-shrink: 0; padding: 24px 18px; border-right: 1px solid var(--tc-divider); background: var(--tc-canvas); overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 26px; }
      .setting-group h2 { font-size: 12px; font-weight: 600; color: var(--tc-muted); margin: 0 0 10px; }
      .segmented { display: flex; padding: 4px; gap: 3px; border-radius: 10px; background: var(--tc-segment); }
      .segmented button { flex: 1; border: 0; border-radius: 7px; background: transparent; color: var(--tc-muted); padding: 8px 4px; font-size: 12px; line-height: 1.3; }
      .segmented button.selected { background: var(--tc-surface); color: var(--tc-accent-text); font-weight: 650; box-shadow: 0 2px 5px var(--tc-shadow); }
      .segmented button:hover { color: var(--tc-accent-text); }
      .export-group { margin-top: auto; }
      .export-note { font-size: 11px; color: var(--tc-subtle); margin: -2px 0 12px; }
      .export-button { display: block; width: 100%; padding: 11px 10px; border: 1px solid var(--tc-border); border-radius: 9px; color: var(--tc-muted); background: var(--tc-surface); font-size: 12px; font-weight: 550; text-align: center; }
      .export-button + .export-button { margin-top: 8px; }
      .export-button:hover { background: var(--tc-hover); }
      .export-button.primary { background: var(--tc-accent); color: var(--tc-on-accent); border-color: var(--tc-accent); }
      .export-button.primary:hover { background: var(--tc-accent-hover); }
      .local-note { font-size: 10px; text-align: center; color: var(--tc-subtle); margin: 12px 0 0; }
      .main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .view-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 24px 26px 12px; }
      h1 { font-size: 25px; line-height: 1.3; letter-spacing: -.7px; margin: 0; }
      .range { color: var(--tc-muted); margin: 6px 0 0; font-size: 12px; }
      .timezone { flex-shrink: 0; border: 1px solid var(--tc-divider); border-radius: 6px; color: var(--tc-subtle); font-size: 10px; padding: 4px 8px; }
      .note { color: var(--tc-note-text); background: var(--tc-note); border-radius: 8px; font-size: 11px; margin: 0 26px 18px; padding: 10px 12px; }
      .scroll { overflow: auto; overscroll-behavior: contain; flex: 1; min-height: 0; background: var(--tc-surface); border: 1px solid var(--tc-border); border-radius: 12px; margin: 0 26px 24px; scrollbar-width: thin; }
      .grid { display: grid; }
      .corner, .day-title { position: sticky; top: 0; z-index: 3; background: var(--tc-grid-head); border-bottom: 1px solid var(--tc-divider); height: 48px; }
      .corner { left: 0; z-index: 4; }
      .day-title { padding: 14px 10px; text-align: center; font-size: 12px; font-weight: 600; color: var(--tc-muted); border-left: 1px solid var(--tc-divider); }
      .hours, .day { position: relative; }
      .hours { position: sticky; left: 0; z-index: 2; background: var(--tc-surface); } .hour-label { position: absolute; right: 10px; transform: translateY(-8px); color: var(--tc-axis); font-size: 10px; font-variant-numeric: tabular-nums; }
      .day { border-left: 1px solid var(--tc-divider); }
      .rule { position: absolute; left: 0; right: 0; border-top: 1px solid var(--tc-grid-line); }
      .event { position: absolute; overflow: hidden; padding: 9px 10px; border-left: 3px solid; border-radius: 8px; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; color: var(--tc-event-text); }
      .event strong, .event span { display: block; white-space: normal; }
      .event strong { font-size: 12px; font-weight: 650; } .event span { margin-top: 3px; }
      .palette { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding: 14px 2px 0; }
      .controls .swatch { padding: 0; width: 20px; height: 20px; border: 3px solid var(--tc-surface); border-radius: 50%; background: var(--swatch); box-shadow: 0 0 0 1px var(--tc-border); }
      .controls .swatch[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--tc-focus); }
      .custom-color { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--tc-subtle); margin-top: 5px; }
      input[type="color"] { width: 30px; height: 26px; padding: 2px; border: 1px solid var(--tc-border); border-radius: 6px; background: var(--tc-surface); cursor: pointer; }
      .empty { padding: 36px; color: var(--tc-subtle); text-align: center; }
      @media (max-width: 850px) {
        .shell { inset: 12px; border-radius: 14px; } header { padding: 12px 16px; }
        .workspace { flex-direction: column; } .controls { width: 100%; flex-direction: row; flex-wrap: wrap; gap: 14px; padding: 14px 16px; border-right: 0; border-bottom: 1px solid var(--tc-divider); max-height: 38%; }
        .setting-group { flex: 1; min-width: 165px; } .setting-group h2 { margin-bottom: 6px; }
        .export-group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; width: 100%; }
        .export-group h2, .export-note, .local-note { display: none; } .export-button { width: auto; flex: 1; } .export-button + .export-button { margin: 0; }
        .view-heading { padding: 16px 16px 10px; } h1 { font-size: 21px; } .timezone { display: none; }
        .note { margin: 0 16px 12px; } .scroll { margin: 0 16px 16px; }
      }
      @media (max-width: 500px) {
        .shell { inset: 0; border-radius: 0; } .language-field > span { display: none; }
        .heading, .heading-actions { gap: 8px; } .brand { font-size: 16px; gap: 7px; } .brand-mark { width: 28px; height: 28px; font-size: 20px; }
        .language-select { max-width: 145px; padding: 6px; font-size: 11px; } .close { width: 28px; height: 28px; }
      }
      .theme-field { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--tc-muted); margin-bottom: 16px; }
      .theme-select { max-width: 150px; }
      .color-label { font-size: 11px; font-weight: 500; color: var(--tc-muted); margin: 0 0 8px; }
    `);
    shadow.append(style);
    document.body.append(host);
    let events = [];
    let viewMode = "typical";
    let colorMode = "course";
    let returnFocus = null;
    let monoColor = "#7893a9";
    const colorKey = "tritoncal:mono-color";
    try {
      const saved = localStorage.getItem(colorKey);
      if (/^#[0-9a-f]{6}$/i.test(saved)) monoColor = saved.toLowerCase();
    } catch { /* 禁用存储时仍可正常选色。 */ }

    function setMonoColor(color) {
      monoColor = color;
      try { localStorage.setItem(colorKey, color); } catch { /* 存储不可用时仅保留本次选择。 */ }
      shadow.querySelectorAll(".swatch").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.color === color)));
      if (colorMode === "mono") {
        shadow.querySelectorAll(".event").forEach(card => {
          card.style.borderColor = color;
          card.style.background = `color-mix(in srgb, ${color}18, var(--tc-surface) var(--tc-event-surface))`;
        });
      }
    }

    function close() { host.style.display = "none"; shadow.replaceChildren(style); returnFocus?.focus(); }
    function render(focusLabel = null, pixelsPerMinute = 1.7) {
      host.lang = i18n.locale();
      const plan = viewMode === "typical" ? planTypicalWeek(events) : planFinal(events);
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
      const range = viewMode === "typical"
        ? t("typicalRange", plan.count, plan.weeks)
        : plan.count ? t("finalRange", i18n.date(plan.firstDate), i18n.date(plan.lastDate), plan.count) : t("noFinalLoaded");
      title.append(element("h1", t(viewMode === "typical" ? "typical" : "final")), element("p", range, "range"));
      const closeButton = element("button", "×", "close");
      closeButton.type = "button";
      closeButton.setAttribute("aria-label", t("closeWeek"));
      closeButton.dataset.focus = "close";
      closeButton.addEventListener("click", close);
      const languageField = element("label", null, "language-field");
      languageField.append(element("span", t("interfaceLanguage")));
      const languageSelect = element("select", null, "language-select");
      languageSelect.dataset.focus = "language";
      languageSelect.setAttribute("aria-label", t("interfaceLanguage"));
      for (const [value, key] of [["auto", "followBrowser"], ["en", "languageEnglish"], ["zh_CN", "languageChinese"]]) {
        const option = element("option", t(key));
        option.value = value;
        languageSelect.append(option);
      }
      languageSelect.value = i18n.languagePreference();
      languageSelect.addEventListener("change", () => i18n.setLanguage(languageSelect.value));
      languageField.append(languageSelect);
      const headingActions = element("div", null, "heading-actions");
      headingActions.append(languageField, closeButton);
      const brand = element("div", null, "brand");
      const mark = element("span", "T", "brand-mark");
      mark.setAttribute("aria-hidden", "true");
      brand.append(mark, element("span", "TritonCal"));
      heading.append(brand, headingActions);
      header.append(heading);
      shell.append(header);
      const workspace = element("div", null, "workspace");
      const controls = element("aside", null, "controls");
      controls.setAttribute("aria-label", t("scheduleSettings"));
      const viewGroup = element("section", null, "setting-group");
      viewGroup.append(element("h2", t("viewGroup")));
      const views = element("div", null, "segmented");
      views.setAttribute("role", "group");
      views.setAttribute("aria-label", t("viewGroup"));
      for (const [label, mode] of [[t("typical"), "typical"], [t("final"), "final"]]) {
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
      controls.append(viewGroup);
      const appearance = element("section", null, "setting-group");
      appearance.append(element("h2", t("appearance")));
      const themeField = element("label", null, "theme-field");
      themeField.append(element("span", t("themeLabel")));
      const themeSelect = element("select", null, "theme-select");
      themeSelect.dataset.focus = "theme";
      for (const [value, key] of [["auto", "followSystem"], ["light", "themeLight"], ["dark", "themeDark"]]) {
        const option = element("option", t(key));
        option.value = value;
        themeSelect.append(option);
      }
      themeSelect.value = theme.preference();
      themeSelect.addEventListener("change", () => theme.setPreference(themeSelect.value));
      themeField.append(themeSelect);
      appearance.append(themeField, element("h3", t("colorSettings"), "color-label"));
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
      exports.append(element("h2", t("exportGroup")), element("p", t("exportNote", events.length), "export-note"));
      const exportButton = element("button", t("exportIcs", events.length), "export-button primary");
      exportButton.type = "button";
      exportButton.dataset.focus = "ics";
      exportButton.disabled = events.length === 0;
      exportButton.addEventListener("click", () => downloadCalendar(events));
      exports.append(exportButton);
      const offlineButton = element("button", t("exportOffline"), "export-button");
      offlineButton.type = "button";
      offlineButton.dataset.focus = "offline";
      offlineButton.disabled = events.length === 0;
      offlineButton.addEventListener("click", () => downloadOffline(events));
      exports.append(offlineButton, element("p", t("localOnly"), "local-note"));
      controls.append(exports);
      const main = element("section", null, "main");
      const viewHeading = element("div", null, "view-heading");
      viewHeading.append(title, element("span", t("pacificTime"), "timezone"));
      main.append(viewHeading, element("p", viewMode === "typical"
        ? t("typicalNote", plan.threshold || 1)
        : [t("finalNote"), plan.unmarkedCount ? t("unmarkedNote", plan.unmarkedCount) : "", plan.unknownTermCount ? t("unknownTermNote") : ""].filter(Boolean).join(" "), "note"));
      workspace.append(controls, main);
      shell.append(workspace);

      const scroll = element("div", null, "scroll");
      if (!plan.count) scroll.append(element("p", t(viewMode === "typical" ? "typicalEmpty" : "finalEmpty"), "empty"));
      const grid = element("div", null, "grid");
      grid.style.gridTemplateColumns = `58px repeat(${plan.days.length}, minmax(150px, 1fr))`;
      grid.style.minWidth = `${58 + plan.days.length * 150}px`;
      grid.append(element("div", null, "corner"));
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
      grid.append(hours);
      const cards = [];
      for (const day of plan.days) {
        const column = element("div", null, "day");
        column.style.height = `${height + timeInset * 2}px`;
        for (let hour = plan.startHour; hour <= plan.endHour; hour++) {
          const rule = element("div", null, "rule");
          rule.style.top = `${timeInset + (hour - plan.startHour) * 60 * pixelsPerMinute}px`;
          column.append(rule);
        }
        for (const item of day.events) {
          const card = element("div", null, "event");
          const [background, border] = colorMode === "mono"
            ? [`${monoColor}18`, monoColor]
            : item.event.isExam ? ["#fff0df", "#b97831"] : courseColor(item.event);
          card.style.background = `color-mix(in srgb, ${background}, var(--tc-surface) var(--tc-event-surface))`;
          card.style.borderColor = border;
          card.style.top = `${timeInset + (item.start - plan.startHour * 60) * pixelsPerMinute + 2}px`;
          card.style.height = `${(item.end - item.start) * pixelsPerMinute - 4}px`;
          card.style.left = `calc(${item.column * 100 / item.columns}% + 2px)`;
          card.style.width = `calc(${100 / item.columns}% - 4px)`;
          card.title = `${item.event.name || t("unnamedCourse")} · ${item.event.title || t("titleUnknown")} · ${item.event.start}–${item.event.end} · ${item.event.room || t("roomUnknown")}`;
          const kind = item.event.isExam === true ? t("exam") : viewMode === "final" ? t("finalEvent") : item.event.type;
          card.append(element("strong", `${item.event.code || item.event.name || t("unnamedCourse")}${kind ? ` · ${kind}` : ""}`));
          card.append(element("span", item.event.title || t("titleUnknown")));
          card.append(element("span", `${item.event.start}–${item.event.end}`));
          card.append(element("span", item.event.room || t("roomUnknown")));
          column.append(card);
          cards.push(card);
        }
        grid.append(column);
      }
      if (plan.days.length) scroll.append(grid);
      main.append(scroll);
      // 按实际折行高度拉开时间轴，保证代码、课名、时间、教室都完整可见。
      const overflow = Math.max(1, ...cards.map(card => card.scrollHeight / Math.max(1, card.clientHeight)));
      if (overflow > 1.02 && pixelsPerMinute < 8) {
        render(focusLabel, Math.min(8, pixelsPerMinute * overflow + 0.1));
        return;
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
    theme.onChange(() => {
      host.dataset.theme = theme.resolved();
      const select = shadow.querySelector(".theme-select");
      if (select) select.value = theme.preference();
    });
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
      open(nextEvents) {
        if (host.style.display === "none") returnFocus = document.activeElement;
        events = nextEvents;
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
