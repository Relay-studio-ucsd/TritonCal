(() => {
  const { t, locale, ready, onChange, languagePreference } = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const themeStyle = document.createElement("style");
  themeStyle.textContent = theme.styles();
  document.head.append(themeStyle);
  const openButton = document.querySelector("#open-week");
  const optionsButton = document.querySelector("#open-options");
  let tabId = null;
  let site = null;
  let hostname = "";
  let pageState = "loading";
  let siteState = "loading";
  let sitePreference = "auto";
  let excluded = false;
  let scheduleEligible = false;
  let scheduleState = "hidden";
  let pageCheckingRetry = false;
  let scheduleCheckingRetry = false;
  let checkingPage = false;
  let opening = false;
  let optionsError = false;
  let pageRevision = 0;
  let siteRevision = 0;
  let scheduleRevision = 0;
  const names = { tss: "TSS", canvas: "Canvas", podcast: "UCSD Podcasts", prairielearn: "PrairieLearn", hdh: "UCSD HDH" };
  const nameKeys = { sso: "siteThemeSso", campus: "siteThemeCampus", parking: "siteThemeParking" };

  // 弹窗展示当前页状态与设置摘要；详细控件仍留在独立设置页。
  function renderSummary() {
    const language = t(locale().startsWith("zh") ? "languageChinese" : "languageEnglish");
    const languageSummary = languagePreference() === "auto" ? t("browserLanguageSummary", language) : language;
    const currentTheme = t(theme.resolved() === "dark" ? "themeDark" : "themeLight");
    const themeSummary = theme.preference() === "auto" ? t("systemThemeSummary", currentTheme) : currentTheme;
    document.querySelector("#interface-summary").textContent = t("appearanceSummary", languageSummary, themeSummary);
    document.querySelector("#website-summary").textContent = t("siteThemeCount", sites.ids.filter(id => sites.enabled(id)).length, sites.ids.length);
  }
  function siteName() { return names[site] || (nameKeys[site] ? t(nameKeys[site]) : t("popupCurrentPage")); }
  // 异步操作结束后恢复被隐藏或禁用的按钮焦点，不抢走用户已移开的焦点。
  function restoreFocus(previous, next, requested) {
    if (requested && (document.activeElement === previous || document.activeElement === document.body)) next.focus();
  }
  // 只显示已观察到的主题状态，不用全局开关数量推断页面是否完成适配。
  function appearanceKey() {
    if (pageState === "loading") return "loadingTab";
    if (pageState === "unavailable") return "popupTabUnavailable";
    if (!site) return hostname ? "popupSiteUnsupported" : "popupBrowserPage";
    if (excluded || siteState === "excluded") return "popupSiteExcluded";
    if (siteState === "dark") return sitePreference === "auto" ? "popupSiteDarkAuto" : "popupSiteDark";
    if (siteState === "original") return sitePreference === "auto" ? "popupSiteOriginalAuto" : "popupSiteOriginal";
    return { disabled: "popupSiteDisabled", loading: "popupSiteLoading", unavailable: "popupSiteUnavailable" }[siteState];
  }
  function render() {
    document.documentElement.lang = locale();
    document.documentElement.dataset.theme = theme.resolved();
    document.querySelector("#current-site").textContent = site ? siteName() : t("popupCurrentPage");
    document.querySelector("#page-title").textContent = siteName();
    document.querySelector("#page-host").textContent = hostname;
    document.querySelector("#page-host").hidden = !hostname;
    document.querySelector("#site-status").textContent = t(appearanceKey());
    const appearanceState = pageState === "known" ? (!site ? (hostname ? "unsupported" : "browser") : excluded ? "excluded" : siteState) : pageState;
    document.querySelector("#page-card").dataset.state = appearanceState;
    document.querySelector("#site-status").dataset.state = appearanceState;
    const scheduleExplainsRecovery = scheduleEligible && ["waiting", "unavailable", "error"].includes(scheduleState);
    const hint = site && !excluded && siteState === "unavailable" && !scheduleExplainsRecovery ? "popupSiteUnavailableHint" : site && !excluded && siteState === "loading" ? "popupSiteLoadingHint" : null;
    document.querySelector("#page-hint").textContent = hint ? t(hint) : "";
    document.querySelector("#page-hint").hidden = !hint;
    const checkPage = document.querySelector("#check-page");
    checkPage.textContent = t("popupCheckAgain");
    checkPage.hidden = !(pageState === "loading" && pageCheckingRetry) && pageState !== "unavailable" && (!site || excluded || !["unavailable", "loading"].includes(siteState));
    checkPage.disabled = checkingPage;
    const showSchedule = scheduleEligible && siteState !== "excluded";
    document.querySelector("#schedule-card").hidden = !showSchedule;
    document.querySelector("#schedule-card").dataset.state = scheduleState;
    const scheduleKey = { checking: "popupScheduleChecking", ready: "popupScheduleReady", waiting: "waitingRetry", unavailable: "popupScheduleUnavailable", error: "popupScheduleOpenError" }[scheduleState];
    document.querySelector("#status").textContent = scheduleKey ? t(scheduleKey) : "";
    document.querySelector("#status").dataset.state = scheduleState;
    openButton.textContent = t("openWeek");
    openButton.hidden = scheduleState !== "ready";
    openButton.disabled = opening;
    const checkSchedule = document.querySelector("#check-schedule");
    checkSchedule.textContent = t("popupCheckAgain");
    checkSchedule.hidden = !["waiting", "unavailable", "error"].includes(scheduleState) && !(scheduleState === "checking" && scheduleCheckingRetry);
    checkSchedule.disabled = scheduleState === "checking";
    document.querySelector("#schedule-title").textContent = t("yourSchedule");
    document.querySelector("#settings-title").textContent = t("settingsTitle");
    document.querySelector("#interface-appearance-label").textContent = t("interfaceAppearance");
    document.querySelector("#website-appearance-label").textContent = t("siteThemeLegend");
    document.querySelector("#open-options-label").textContent = t("detailedSettings");
    document.querySelector("#options-error").hidden = !optionsError;
    document.querySelector("#options-error").textContent = optionsError ? t("openSettingsError") : "";
    renderSummary();
  }
  onChange(render);
  theme.onChange(() => { render(); refreshAppearance(); });
  sites.onChange(() => { render(); refreshAppearance(); });
  optionsButton.addEventListener("click", async () => {
    optionsError = false;
    document.querySelector("#options-error").hidden = true;
    try { await chrome.runtime.openOptionsPage(); }
    catch { optionsError = true; render(); }
  });

  // 状态消息只读根标记，固定发送到顶层页面，避免嵌入框架抢先回复。
  async function refreshAppearance() {
    if (tabId === null || !site || excluded) return;
    const revision = ++siteRevision;
    siteState = "loading";
    render();
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: "tritoncal:get-site-status" }, { frameId: 0 });
      if (revision !== siteRevision) return;
      if (response?.site !== site || !["dark", "original", "disabled", "excluded", "loading"].includes(response.state)
        || !["auto", "light", "dark"].includes(response.preference)) throw new Error("Invalid site status");
      siteState = response.state;
      sitePreference = response.preference;
    } catch { if (revision === siteRevision) siteState = "unavailable"; }
    if (revision === siteRevision) render();
  }
  // 只确认课表是否就绪，不把课程或原始响应复制到弹窗。
  async function refreshSchedule() {
    if (tabId === null || !scheduleEligible || opening) return;
    const retry = document.querySelector("#check-schedule");
    const focusRequested = document.activeElement === retry;
    scheduleCheckingRetry = ["waiting", "unavailable", "error"].includes(scheduleState);
    const revision = ++scheduleRevision;
    scheduleState = "checking";
    render();
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: "tritoncal:get-schedule-status" }, { frameId: 0 });
      if (revision !== scheduleRevision) return;
      if (typeof response?.ready !== "boolean") throw new Error("Invalid schedule status");
      scheduleState = response.ready ? "ready" : "waiting";
    } catch { if (revision === scheduleRevision) scheduleState = "unavailable"; }
    if (revision === scheduleRevision) {
      render();
      restoreFocus(retry, scheduleState === "ready" ? openButton : retry, focusRequested);
    }
  }
  // 当前页只保留域名用于显示；不读取页面内容、URL 参数或表单。
  async function load() {
    const retry = document.querySelector("#check-page");
    const focusRequested = document.activeElement === retry;
    pageCheckingRetry = !retry.hidden;
    checkingPage = true;
    const revision = ++pageRevision;
    siteRevision++;
    scheduleRevision++;
    tabId = null;
    site = null;
    hostname = "";
    excluded = false;
    scheduleEligible = false;
    pageState = "loading";
    siteState = "loading";
    scheduleState = "hidden";
    document.documentElement.dataset.popupReady = "false";
    render();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (revision !== pageRevision) return;
      if (!tab?.url || !Number.isInteger(tab.id)) throw new Error("Tab unavailable");
      const url = new URL(tab.url);
      hostname = ["https:", "http:"].includes(url.protocol) ? url.hostname : "";
      site = sites.forUrl(tab.url);
      tabId = tab.id;
      excluded = Boolean(site && site !== "sso" && sites.excludedRoute(tab.url));
      scheduleEligible = site === "tss" && !excluded && !sites.isTssRelay(tab.url);
      pageState = "known";
      siteState = excluded ? "excluded" : "loading";
      render();
      await Promise.all([refreshAppearance(), refreshSchedule()]);
    } catch { if (revision === pageRevision) { pageState = "unavailable"; render(); } }
    finally {
      if (revision === pageRevision) {
        checkingPage = false;
        document.documentElement.dataset.popupReady = "true";
        render();
        restoreFocus(retry, !retry.hidden ? retry : document.querySelector("#page-title"), focusRequested);
      }
    }
  }
  document.querySelector("#check-page").addEventListener("click", load);
  document.querySelector("#check-schedule").addEventListener("click", refreshSchedule);

  openButton.addEventListener("click", async () => {
    if (opening || scheduleState !== "ready") return;
    const focusRequested = document.activeElement === openButton;
    opening = true;
    scheduleRevision++;
    render();
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: "tritoncal:open-week-view" }, { frameId: 0 });
      if (response?.opened === true) window.close();
      else scheduleState = response?.waiting === true ? "waiting" : "error";
    } catch { scheduleState = "unavailable"; }
    finally {
      opening = false;
      render();
      if (scheduleState !== "ready") restoreFocus(openButton, document.querySelector("#check-schedule"), focusRequested);
    }
  });

  render();
  Promise.all([ready, theme.ready, sites.ready]).then(() => { render(); load(); });
})();
