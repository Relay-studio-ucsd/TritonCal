(() => {
  const ready = Promise.all([globalThis.TritonCalI18n.ready, globalThis.TritonCalTheme.ready]);
  const channel = "tritoncal:timetable:v1";
  let latest = null;
  let weekView = null;
  // 页面不显示浮动入口；只准备由浏览器工具栏打开的课表。
  function mountWeekView() {
    if (!document.body || weekView) return;
    weekView = globalThis.TritonCalWeekView.create();
  }

  ready.then(() => {
    if (document.body) mountWeekView();
    else document.addEventListener("DOMContentLoaded", mountWeekView, { once: true });
  });

  // 接收 MAIN world 被动复制的响应，只在内存中保留显示字段。
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== channel) return;
    try {
      const url = new URL(event.data.url);
      const direct = /\/EVENT_TIMETABLE_SRV\/EventListSet$/i.test(url.pathname);
      const batch = /\/sap\/opu\/odata\/[^/]+\/[^/]+\/\$batch$/i.test(url.pathname);
      if (url.origin !== location.origin || !(direct || (batch && event.data.kind === "batch"))) return;
      latest = { ...globalThis.TritonCalParser.parseTimetable(event.data.body), capturedAt: Date.now() };
      weekView?.update(latest.events);
    } catch {
      // 忽略不符合课表结构的响应，不影响 TSS 页面。
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "tritoncal:get-schedule-status") {
      sendResponse({ ready: Boolean(latest && weekView) });
      return;
    }
    if (message?.type === "tritoncal:open-week-view") {
      if (!latest || !weekView) {
        sendResponse({ waiting: true });
        return;
      }
      weekView.open(latest.events);
      sendResponse({ opened: true });
      return;
    }
    if (message?.type !== "tritoncal:get-timetable") return;
    sendResponse(latest ?? { waiting: true });
  });
})();
