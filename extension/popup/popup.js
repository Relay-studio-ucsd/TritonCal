(() => {
  const { t, locale, ready, onChange, setLanguage, languagePreference } = globalThis.TritonCalI18n;
  const status = document.querySelector("#status");
  const openButton = document.querySelector("#open-week");
  let tabId = null;
  let statusKey = "loadingTab";
  const languageSelect = document.querySelector("#language-select");
  function render() {
    document.documentElement.lang = locale();
    status.textContent = t(statusKey);
    openButton.textContent = t("openWeek");
    document.querySelector("#schedule-title").textContent = t("yourSchedule");
    document.querySelector("#language-label").textContent = t("interfaceLanguage");
    document.querySelector("#local-note").textContent = t("localOnly");
    for (const [value, key] of [["auto", "followBrowser"], ["en", "languageEnglish"], ["zh_CN", "languageChinese"]]) {
      languageSelect.querySelector(`option[value="${value}"]`).textContent = t(key);
    }
    languageSelect.value = languagePreference();
  }
  function setStatus(key) { statusKey = key; render(); }
  languageSelect.addEventListener("change", () => setLanguage(languageSelect.value));
  onChange(render);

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

  ready.then(() => { render(); load(); });
})();
