(() => {
  const { t, locale, ready, onChange, setLanguage, languagePreference } = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const features = globalThis.TritonCalFeatures;
  const exportToggle = document.querySelector("#schedule-export");
  exportToggle.addEventListener("change", () => features.setScheduleExport(exportToggle.checked));
  const layoutToggle = document.querySelector("#smart-layout");
  layoutToggle.addEventListener("change", () => features.setSmartLayout(layoutToggle.checked));
  features.onChange(() => { exportToggle.checked = features.scheduleExport(); layoutToggle.checked = features.smartLayout(); });
  const themeStyle = document.createElement("style");
  themeStyle.textContent = theme.styles();
  document.head.append(themeStyle);
  const languageSelect = document.querySelector("#language-select");
  const themeSelect = document.querySelector("#theme-select");
  let settingsReady = false;

  // 分类链接仅定位已知区域；等偏好加载完才聚焦，不修改任何设置。
  function focusHashSection() {
    if (!settingsReady) return;
    const destinations = {
      "#feature-settings": ["feature-settings", "schedule-export"],
      "#appearance-settings": ["appearance-settings", "language-select"],
      "#site-theme-settings": ["site-theme-settings", "site-tss"]
    };
    const destination = destinations[location.hash];
    if (!destination) return;
    const section = document.getElementById(destination[0]);
    const control = document.getElementById(destination[1]);
    if (section.disabled || control.disabled) return;
    section.closest(".settings-card").scrollIntoView({ block: "start" });
    control.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", focusHashSection);
  enhanceSiteRows();
  // 主题切换只更新颜色变量和选择器，不重建界面或改变焦点。
  function applyTheme() {
    document.documentElement.dataset.theme = theme.resolved();
    themeSelect.value = theme.preference();
  }
  theme.onChange(applyTheme);
  themeSelect.addEventListener("change", () => theme.setPreference(themeSelect.value));
  function applySitePreferences() {
    for (const id of sites.ids) document.querySelector(`#site-${id}`).checked = sites.enabled(id);
    document.querySelector("#site-theme-count").textContent = t("siteThemeCount", sites.ids.filter(id => sites.enabled(id)).length, sites.ids.length);
  }
  sites.onChange(applySitePreferences);
  for (const id of sites.ids) {
    const input = document.querySelector(`#site-${id}`);
    input.addEventListener("change", () => sites.setEnabled(id, input.checked));
  }
  const descriptionKeys = {
    tss: "siteDescriptionTss", canvas: "siteDescriptionCanvas", podcast: "siteDescriptionPodcast",
    sso: "siteDescriptionSso", campus: "siteDescriptionCampus", parking: "siteDescriptionParking",
    prairielearn: "siteDescriptionPrairielearn", hdh: "siteDescriptionHdh"
  };
  let version = "";
  try { version = chrome.runtime.getManifest().version || ""; } catch { /* 预览环境可不提供版本元数据。 */ }

  // 沿用原有复选框和标签；域名只从共享注册表读取，不复制匹配规则。
  function enhanceSiteRows() {
    for (const id of sites.ids) {
      const input = document.querySelector(`#site-${id}`);
      const label = input.closest("label");
      const name = label.querySelector("span");
      name.id = `site-${id}-label`;
      name.classList.add("site-name");
      const copy = document.createElement("span");
      copy.className = "site-copy";
      const description = document.createElement("span");
      description.className = "site-description";
      description.id = `site-${id}-description`;
      const domains = document.createElement("span");
      domains.className = "site-domains";
      domains.id = `site-${id}-domains`;
      domains.textContent = sites.hostsFor(id).join(" · ");
      copy.append(name, description, domains);
      label.append(copy);
      input.setAttribute("aria-labelledby", name.id);
      input.setAttribute("aria-describedby", `${description.id} ${domains.id}`);
    }
  }
  function render() {
    document.documentElement.lang = locale();
    document.title = t("settingsPageTitle");
    for (const [id, key] of [
      ["smart-layout-label", "smartLayoutFeature"], ["smart-layout-hint", "smartLayoutFeatureHint"],
      ["features-title", "featureSettings"], ["features-legend", "featureSettings"],
      ["schedule-export-label", "scheduleExportFeature"], ["schedule-export-hint", "scheduleExportFeatureHint"],
      ["options-title", "settingsTitle"], ["options-intro", "settingsIntro"],
      ["appearance-title", "interfaceAppearance"], ["appearance-legend", "interfaceAppearance"],
      ["appearance-hint", "settingsAppearanceHint"], ["language-label", "interfaceLanguage"],
      ["language-hint", "settingsLanguageHint"], ["theme-label", "themeLabel"],
      ["theme-hint", "settingsThemeHint"], ["site-section-title", "siteThemeLegend"],
      ["site-theme-legend", "siteThemeLegend"], ["site-theme-hint", "siteThemeHint"],
      ["site-sso-label", "siteThemeSso"], ["site-campus-label", "siteThemeCampus"],
      ["site-parking-label", "siteThemeParking"], ["about-title", "settingsAbout"],
      ["about-description", "settingsAboutDescription"], ["local-note", "settingsLocalNote"]
    ]) document.getElementById(id).textContent = t(key);
    for (const id of sites.ids) document.querySelector(`#site-${id}-description`).textContent = t(descriptionKeys[id]);
    for (const [value, key] of [["auto", "followBrowser"], ["en", "languageEnglish"], ["zh_CN", "languageChinese"]]) {
      languageSelect.querySelector(`option[value="${value}"]`).textContent = t(key);
    }
    languageSelect.value = languagePreference();
    for (const [value, key] of [["auto", "followSystem"], ["light", "themeLight"], ["dark", "themeDark"]]) {
      themeSelect.querySelector(`option[value="${value}"]`).textContent = t(key);
    }
    const versionLabel = document.querySelector("#extension-version");
    versionLabel.hidden = !version;
    versionLabel.textContent = version ? t("settingsVersion", version) : "";
    exportToggle.checked = features.scheduleExport();
    layoutToggle.checked = features.smartLayout();
    applyTheme();
    applySitePreferences();
  }
  languageSelect.addEventListener("change", () => setLanguage(languageSelect.value));
  onChange(render);
  render();
  // 原生片段导航会在解析结束后重新定位焦点；初次定位必须等页面加载完成。
  const documentLoaded = new Promise(resolve => {
    if (document.readyState === "complete") resolve();
    else window.addEventListener("load", resolve, { once: true });
  });
  Promise.all([ready, theme.ready, sites.ready, features.ready, documentLoaded]).then(() => {
    render();
    document.querySelector("#feature-settings").disabled = false;
    document.querySelector("#appearance-settings").disabled = false;
    document.querySelector("#site-theme-settings").disabled = false;
    settingsReady = true;
    focusHashSection();
    document.documentElement.dataset.settingsReady = "true";
  });
})();
