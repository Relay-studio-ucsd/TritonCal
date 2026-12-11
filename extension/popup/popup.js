(() => {
  const { t, locale, ready, onChange, languagePreference } = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const themeStyle = document.createElement("style");
  themeStyle.textContent = theme.styles();
  document.head.append(themeStyle);
  const status = document.querySelector("#status");
  const openButton = document.querySelector("#open-week");
  const optionsButton = document.querySelector("#open-options");
  let tabId = null;
  let statusKey = "loadingTab";
  let optionsError = false;

  // 弹窗只展示偏好摘要；详细控件在独立设置页中保留并同步。
  function renderSummary() {
    const language = t(locale().startsWith("zh") ? "languageChinese" : "languageEnglish");
    const languageSummary = languagePreference() === "auto" ? t("browserLanguageSummary", language) : language;
    const currentTheme = t(theme.resolved() === "dark" ? "themeDark" : "themeLight");
    const themeSummary = theme.preference() === "auto" ? t("systemThemeSummary", currentTheme) : currentTheme;
    document.querySelector("#interface-summary").textContent = t("appearanceSummary", languageSummary, themeSummary);
    document.querySelector("#website-summary").textContent = t("siteThemeCount", sites.ids.filter(id => sites.enabled(id)).length, sites.ids.length);
  }
  function applyTheme() {
    document.documentElement.dataset.theme = theme.resolved();
    renderSummary();
  }
  theme.onChange(applyTheme);
  sites.onChange(renderSummary);
  function render() {
    document.documentElement.lang = locale();
    status.textContent = t(statusKey);
    openButton.textContent = t("openWeek");
    document.querySelector("#schedule-title").textContent = t("yourSchedule");
    document.querySelector("#settings-title").textContent = t("settingsTitle");
    document.querySelector("#interface-appearance-label").textContent = t("interfaceAppearance");
    document.querySelector("#website-appearance-label").textContent = t("siteThemeLegend");
    document.querySelector("#open-options-label").textContent = t("detailedSettings");
    document.querySelector("#local-note").textContent = t("localOnly");
    document.querySelector("#options-error").hidden = !optionsError;
    document.querySelector("#options-error").textContent = optionsError ? t("openSettingsError") : "";
    applyTheme();
  }
  function setStatus(key) { statusKey = key; render(); }
  onChange(render);
  optionsButton.addEventListener("click", async () => {
    optionsError = false;
    document.querySelector("#options-error").hidden = true;
    try { await chrome.runtime.openOptionsPage(); }
    catch { optionsError = true; render(); }
  });

  // 工具栏只负责打开当前 TSS 标签页内的课表，避免重复显示课程列表。
  async function load() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url || new URL(tab.url).origin !== "https://tss.ucsd.edu") {
        setStatus("openTss");
        return;
      }
      tabId = tab.id;
      setStatus("popupHint");
      openButton.hidden = false;
    } catch {
      setStatus("tabError");
    }
  }

  openButton.addEventListener("click", async () => {
    openButton.disabled = true;
    try {
      const response = await chrome.tabs.sendMessage(tabId, { type: "tritoncal:open-week-view" });
      if (response?.opened) window.close();
      else setStatus("waitingRetry");
    } catch {
      setStatus("openError");
    } finally {
      openButton.disabled = false;
    }
  });

  render();
  Promise.all([ready, theme.ready, sites.ready]).then(() => { render(); load(); });
})();
