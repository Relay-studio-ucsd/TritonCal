(() => {
  const features = globalThis.TritonCalFeatures;
  const ready = Promise.all([globalThis.TritonCalI18n.ready, globalThis.TritonCalTheme.ready, features.ready]);
  const channel = "tritoncal:timetable:v1";
  let latest = null;
  let weekView = null, entry = null;
  let courses = [], courseRequest = null, coursesLoaded = false;
  let captureRevision = 0;
  // 通讯地址随 SAP 节点一起折叠，不等待课表或偏好读取完成。
  globalThis.TritonCalPersonalDetails.start();

  // 用户打开 Export 时最多进行一次并发只读查询，取得卡片裁切前的完整学期关联。
  function loadQuarters() {
    if (courseRequest) return courseRequest;
    if (!latest?.events.some(event => event.moduleId)) return Promise.resolve();
    weekView?.setCourses?.(courses, "loading");
    const controller = new AbortController();
    const requestRevision = captureRevision;
    const deadline = setTimeout(() => controller.abort(), 10000);
    courseRequest = (async () => {
      try {
        const response = await fetch(`${location.origin}/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?$format=json&$select=SmObjid,AcademicYear,AcademicSession,AcademicYearText,AcademicSessionText`, {
          credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal
        });
        if (!response.ok) throw new Error("Quarter information unavailable");
        courses = globalThis.TritonCalParser.parseBookedModules(await response.text());
        coursesLoaded = requestRevision === captureRevision;
        weekView?.setCourses?.(courses);
      } catch {
        coursesLoaded = false;
        weekView?.setCourses?.(courses, "error");
      } finally { clearTimeout(deadline); }
    })().finally(() => { courseRequest = null; });
    return courseRequest;
  }
  function openWeekView() {
    weekView.open(latest.events);
    if (!coursesLoaded) loadQuarters();
  }
  // 入口嵌入 Upcoming Classes 标题行，无课日也可导出。
  function mountWeekView() {
    if (!document.body || weekView) return;
    globalThis.TritonCalHeaderCards.start();
    globalThis.TritonCalDashboard.start();
    weekView = globalThis.TritonCalWeekView.create();
    weekView.setQuarterLoader?.(loadQuarters);
    entry = globalThis.TritonCalExportEntry.create({
      isReady: () => Boolean(latest && features.scheduleExport()),
      open: openWeekView
    });
  }

  features.onChange(() => {
    entry?.sync();
    if (!features.scheduleExport()) weekView?.close();
  });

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
      captureRevision++;
      coursesLoaded = false;
      weekView?.update(latest.events);
      entry?.update();
    } catch {
      // 忽略不符合课表结构的响应，不影响 TSS 页面。
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "tritoncal:get-schedule-status") {
      sendResponse({ ready: Boolean(features.scheduleExport() && latest && weekView) });
      return;
    }
    if (message?.type === "tritoncal:open-week-view") {
      if (!features.scheduleExport() || !latest || !weekView) {
        sendResponse({ waiting: true });
        return;
      }
      openWeekView();
      sendResponse({ opened: true });
      return;
    }
    if (message?.type !== "tritoncal:get-timetable") return;
    sendResponse(latest ?? { waiting: true });
  });
})();
