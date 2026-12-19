(() => {
  const { t, locale, ready, onChange, setLanguage, languages, languagePreference } = globalThis.TritonCalI18n;
  const theme = globalThis.TritonCalTheme;
  document.querySelector(".brand-mark").innerHTML = theme.brandMark;
  const sites = globalThis.TritonCalSitePreferences;
  const features = globalThis.TritonCalFeatures;
  features.bindSwitches(document.querySelector("#feature-settings"));
  // 即使总开关关闭也可预选卡片。弹窗不渲染逐卡设置。
  const headerCardList = document.querySelector("#header-card-list");
  for (const code of features.cardIds) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "tc-switch";
    input.id = "header-card-" + code;
    input.setAttribute("role", "switch");
    input.addEventListener("change", () => features.setInHeader(code, input.checked));
    const sync = () => { input.checked = features.inHeader(code); };
    features.onChange(sync);
    sync();
    label.append(document.createElement("span"), input);
    headerCardList.append(label);
  }
  const themeStyle = document.createElement("style");
  themeStyle.textContent = theme.styles();
  document.head.append(themeStyle);
  const languageSelect = document.querySelector("#language-select");
  for (const [id, [tag, name]] of Object.entries(languages)) {
    const option = new Option(name, id);
    option.lang = tag;
    languageSelect.add(option);
  }
  const themeSelect = document.querySelector("#theme-select");
  let settingsReady = false;
  let activeSection = "global", readingFrame = null, smoothNavigation = false;
  const primarySites = ["tss", "canvas", "podcast"];
  const names = { tss:"TSS", canvas:"Canvas", podcast:"UCSD Podcasts", prairielearn:"PrairieLearn", hdh:"UCSD HDH" };
  const nameKeys = { sso:"siteThemeSso", campus:"siteThemeCampus", parking:"siteThemeParking" };
  const siteName = id => names[id] || t(nameKeys[id]);
  const aliases = {
    "#appearance-settings": { panel:"global", control:"language-select" },
    "#feature-settings": { panel:"tss", control:"schedule-export" },
    "#site-theme-settings": { panel:"tss", control:"site-tss" }
  };
  function destination() {
    if (aliases[location.hash]) return aliases[location.hash];
    const panel = location.hash.slice(1);
    return ["global", "about", "other", ...sites.ids].includes(panel) ? { panel } : null;
  }
  // 高亮只跟随阅读位置，不隐藏章节、不改写滚动时的 URL 或抢走控件焦点。
  function renderNavigation() {
    for (const link of document.querySelectorAll(".nav-link")) {
      if (link.hash === `#${activeSection}`) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    document.querySelector("#section-select").value = activeSection;
  }
  function syncReadingPosition() {
    readingFrame = null;
    if (!settingsReady) return;
    const line = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--settings-scroll-offset")) + 8;
    let current = "global";
    for (const section of document.querySelectorAll("[data-nav-section]")) {
      if (section.getBoundingClientRect().top <= line) current = section.dataset.navSection;
    }
    activeSection = current;
    renderNavigation();
  }
  function scheduleReading() { if (readingFrame === null) readingFrame = requestAnimationFrame(syncReadingPosition); }
  // 新导航滚动到章节标题；旧链接仍定位其原始控件，减少动态效果时立即定位。
  function focusHashSection(smooth = false) {
    if (!settingsReady) return;
    const target = destination();
    if (!target) return;
    activeSection = ["global", "about", "other", ...primarySites].includes(target.panel) ? target.panel : "other";
    renderNavigation();
    const heading = target.panel === "global" ? "global-title" : target.panel === "about" ? "about-title" : target.panel === "other" ? "other-title" : primarySites.includes(target.panel) ? `section-${target.panel}-title` : `site-${target.panel}-appearance-title`;
    const control = document.getElementById(target.control || heading);
    if (control && !control.disabled) control.focus({ preventScroll:true });
    const section = target.control ? control.closest(".settings-card") : document.getElementById(`panel-${target.panel}`);
    section.scrollIntoView({ block:"start", behavior:smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  }
  window.addEventListener("hashchange", () => { const smooth = smoothNavigation; smoothNavigation = false; focusHashSection(smooth); });
  window.addEventListener("scroll", scheduleReading, { passive:true });
  window.addEventListener("resize", scheduleReading);
  document.querySelector("#section-select").addEventListener("change", event => {
    if (location.hash === `#${event.target.value}`) focusHashSection(true);
    else { smoothNavigation = true; location.hash = event.target.value; }
  });
  enhanceSiteRows();
  const podcastFeatures = document.createElement("div");
  podcastFeatures.id = "podcast-features";
  podcastFeatures.className = "settings-card";
  podcastFeatures.innerHTML = '<div class="section-heading"><h3 id="podcast-features-title"></h3></div>';
  features.bindSwitches(podcastFeatures, "podcast");
  const podcastFixes = document.createElement("fieldset");
  podcastFixes.id = "podcast-fixes";
  podcastFixes.setAttribute("aria-labelledby", "podcast-player-label");
  features.bindSwitches(podcastFixes, "podcastFixes");
  podcastFeatures.append(podcastFixes);
  document.querySelector("#panel-podcast").append(podcastFeatures);
  for (const link of document.querySelectorAll(".nav-link")) link.addEventListener("click", event => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (link.hash === location.hash) { event.preventDefault(); focusHashSection(true); }
    else smoothNavigation = true;
  });
  if (globalThis.ResizeObserver) new ResizeObserver(scheduleReading).observe(document.querySelector("#settings-main"));
  // 主题切换只更新颜色变量和选择器，不重建界面或改变焦点。
  function applyTheme() {
    document.documentElement.dataset.theme = theme.resolved();
    themeSelect.value = theme.preference();
  }
  theme.onChange(() => { applyTheme(); applySitePreferences(); });
  themeSelect.addEventListener("change", () => theme.setPreference(themeSelect.value));
  function applySitePreferences() {
    for (const id of sites.ids) {
      document.querySelector(`#site-${id}`).checked = sites.enabled(id);
      document.querySelector(`#site-theme-${id}`).value = sites.themePreference(id);
      document.querySelector(`#site-${id}-theme-status`).textContent = sites.enabled(id)
        ? t("siteResolvedTheme", t(sites.resolvedTheme(id) === "dark" ? "themeDark" : "themeLight"))
        : t("siteOriginalAppearance");
    }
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

  // 主站独立成节，其余五组集中到“其他网站”，仍保留各自偏好与覆盖范围。
  function enhanceSiteRows() {
    const other = document.createElement("section");
    other.id = "panel-other"; other.dataset.panel = "other"; other.dataset.navSection = "other"; other.className = "settings-section";
    other.setAttribute("aria-labelledby", "other-title");
    other.innerHTML = '<header class="detail-section-heading"><h2 id="other-title" tabindex="-1"></h2></header>';
    const otherCard = document.createElement("div"); otherCard.className = "settings-card other-sites-card"; other.append(otherCard);
    for (const id of [...primarySites, "other"]) {
      const link = document.createElement("a"); link.className = "nav-link"; link.id = `nav-${id}`; link.href = `#${id}`;
      document.querySelector("#site-navigation").append(link);
      const mobile = document.createElement("option"); mobile.value = id; document.querySelector("#mobile-sites").append(mobile);
    }
    for (const id of sites.ids) {
      const primary = primarySites.includes(id);
      let panel = document.querySelector(`#panel-${id}`);
      if (!panel) { panel = document.createElement("section"); panel.id = `panel-${id}`; panel.dataset.panel = id; }
      panel.className = primary ? "settings-section" : "site-subsection";
      panel.setAttribute("aria-labelledby", primary ? `section-${id}-title` : `site-${id}-appearance-title`);
      if (primary) { panel.dataset.navSection = id; if (!panel.isConnected) document.querySelector("#site-panels").append(panel); }
      else otherCard.append(panel);
      const card = primary ? document.createElement("div") : panel;
      if (primary) card.className = "settings-card";
      card.innerHTML = primary ? `<div class="section-heading"><h3 id="site-${id}-appearance-title"></h3></div>
        <label class="preference-row toggle-row"><input id="site-${id}" type="checkbox" role="switch" class="tc-switch" checked aria-labelledby="site-${id}-label" aria-describedby="site-${id}-enabled-hint"><span class="site-copy"><span class="site-name" id="site-${id}-label"></span><span class="site-description" id="site-${id}-enabled-hint"></span></span></label>
        <div class="preference-row"><div class="preference-copy"><label for="site-theme-${id}" id="site-${id}-theme-label"></label><p class="hint" id="site-${id}-theme-status"></p></div><select id="site-theme-${id}" aria-describedby="site-${id}-theme-status"><option value="global"></option><option value="auto"></option><option value="light"></option><option value="dark"></option></select></div>
        <details><summary id="site-${id}-domains-label"></summary><ul class="site-domains" id="site-${id}-domains"></ul></details>`
        : `<div class="site-copy"><h3 id="site-${id}-appearance-title" tabindex="-1"></h3><p class="hint" id="site-${id}-theme-status"></p></div>
        <label class="visually-hidden" for="site-theme-${id}" id="site-${id}-theme-label"></label>
        <select id="site-theme-${id}" aria-labelledby="site-${id}-appearance-title site-${id}-theme-label" aria-describedby="site-${id}-theme-status"><option value="global"></option><option value="auto"></option><option value="light"></option><option value="dark"></option></select>
        <input id="site-${id}" type="checkbox" role="switch" class="tc-switch" checked aria-labelledby="site-${id}-appearance-title site-${id}-label" aria-describedby="site-${id}-enabled-hint">
        <span class="visually-hidden" id="site-${id}-label"></span><span class="visually-hidden" id="site-${id}-enabled-hint"></span>
        <details><summary id="site-${id}-domains-label"></summary><p class="hint" id="section-${id}-description"></p><ul class="site-domains" id="site-${id}-domains"></ul></details>`;
      for (const host of sites.hostsFor(id)) { const row = document.createElement("li"); row.textContent = host; card.querySelector(".site-domains").append(row); }
      if (primary) panel.prepend(card);
      if (primary) {
        const heading = document.createElement("header"); heading.className = "detail-section-heading";
        heading.innerHTML = `<h2 id="section-${id}-title" tabindex="-1"></h2><p class="hint" id="section-${id}-description"></p>`;
        panel.prepend(heading);
      }
      card.querySelector("select").addEventListener("change", event => sites.setThemePreference(id, event.target.value));
    }
    document.querySelector("#site-panels").append(other);
  }
  function render() {
    document.documentElement.lang = locale();
    document.title = t("settingsPageTitle");
    document.querySelector("#header-card-legend").textContent = t("headerCardSelection");
    for (const code of features.cardIds) {
      document.getElementById("header-card-" + code).previousElementSibling.textContent = t("headerCard" + code);
    }
    for (const [id, key] of [
      ["features-title", "featureSettings"], ["features-legend", "featureSettings"], ["podcast-features-title", "featureSettings"],
      ["settings-label", "settingsTitle"], ["options-title", "settingsTitle"], ["options-intro", "settingsIntro"], ["global-title", "globalSettings"], ["other-title", "otherWebsites"], ["nav-global-heading", "globalSettings"], ["nav-global", "settingsGeneral"],
      ["nav-about", "settingsAbout"], ["site-section-title", "siteSettings"], ["site-theme-legend", "siteSettings"],
      ["appearance-legend", "globalSettings"], ["language-label", "interfaceLanguage"], ["language-hint", "settingsLanguageHint"],
      ["theme-label", "globalTheme"], ["theme-hint", "globalThemeHint"], ["section-select-label", "settingsNavigation"],
      ["about-title", "settingsAbout"], ["about-description", "settingsAboutDescription"], ["project-link", "projectLink"], ["privacy-link", "privacyLink"]
    ]) document.getElementById(id).textContent = t(key);
    document.querySelector("#settings-navigation").setAttribute("aria-label", t("settingsNavigation"));
    document.querySelector("#mobile-global").label = t("globalSettings");
    document.querySelector("#mobile-sites").label = t("siteSettings");
    document.querySelector('#section-select option[value="global"]').textContent = t("settingsGeneral");
    document.querySelector('#section-select option[value="about"]').textContent = t("settingsAbout");
    for (const id of [...primarySites, "other"]) {
      const name = id === "other" ? t("otherWebsites") : siteName(id);
      document.querySelector(`#nav-${id}`).textContent = name;
      document.querySelector(`#section-select option[value="${id}"]`).textContent = name;
    }
    for (const id of sites.ids) {
      if (primarySites.includes(id)) document.querySelector(`#section-${id}-title`).textContent = siteName(id);
      document.querySelector(`#section-${id}-description`).textContent = t(descriptionKeys[id]);
      document.querySelector(`#site-${id}-appearance-title`).textContent = primarySites.includes(id) ? t("appearance") : siteName(id);
      for (const [part,key] of [["label","siteAppearanceEnabled"],["enabled-hint","siteAppearanceEnabledHint"],["theme-label","themeLabel"],["domains-label","coveredWebsites"]]) document.querySelector(`#site-${id}-${part}`).textContent = t(key);
      for (const [value,key] of [["global","followGlobal"],["auto","followSystem"],["light","themeLight"],["dark","themeDark"]]) document.querySelector(`#site-theme-${id} option[value="${value}"]`).textContent = t(key);
    }
    languageSelect.querySelector('option[value="auto"]').textContent = t("followBrowser");
    languageSelect.value = languagePreference();
    for (const [value, key] of [["auto", "followSystem"], ["light", "themeLight"], ["dark", "themeDark"]]) {
      themeSelect.querySelector(`option[value="${value}"]`).textContent = t(key);
    }
    const versionLabel = document.querySelector("#extension-version");
    versionLabel.hidden = !version;
    versionLabel.textContent = version ? t("settingsVersion", version) : "";
    applyTheme();
    applySitePreferences();
    renderNavigation();
    scheduleReading();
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
    scheduleReading();
    document.documentElement.dataset.settingsReady = "true";
  });
})();
