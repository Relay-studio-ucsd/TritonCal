// 只由宿主应用在内存页面中执行。课程来自随包附带的虚构学期，不访问校方服务。
((events, site, chinese) => {
  const byId = id => document.getElementById(id);
  const local = (en, zh) => chinese ? zh : en;
  document.documentElement.lang = local("en", "zh-Hans");
  byId("site").textContent = site;
  if (site !== "TSS") {
    document.querySelector(".sapUshellEasyScanLayout").remove();
    document.querySelector("h1").textContent = site;
    document.querySelectorAll("header p").forEach(node => node.remove());
    byId("appearance").hidden = false;
    const reflect = () => {
      byId("mode").textContent = document.documentElement.dataset.tritoncalSiteTheme === "dark"
        ? local("Dark", "深色") : local("Original", "原始外观");
    };
    new MutationObserver(reflect).observe(document.documentElement, { attributes: true, attributeFilter: ["data-tritoncal-site-theme"] });
    reflect();
    return;
  }

  // 页面只展示少量课程，完整学期交给原扩展解析、筛选和导出。
  function label(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  }
  function row(id, event, showTime) {
    const line = label(byId(id), "div", "");
    line.className = "item";
    if (showTime) label(line, "time", event.start);
    const info = label(line, "div", "");
    label(info, "strong", event.code);
    label(info, "small", showTime ? [event.title, event.room].filter(Boolean).join(" · ") : event.title);
  }
  const courses = new Map();
  for (const event of events) {
    if (!event.isExam) courses.set(event.code, event);
    if (event.date === "2026-09-28") row("classes", event, true);
  }
  for (const event of courses.values()) row("courses", event, false);
  const finals = events.filter(event => event.isExam).length;
  for (const text of [local(courses.size + " courses", courses.size + " 门课"), local(finals + " exams", finals + " 场考试")]) {
    label(byId("totals"), "span", text).className = "tag";
  }
  label(byId("more"), "small", local("Tuesday, September 29", "9 月 29 日 · 星期二"));
  for (const event of events.filter(event => event.date === "2026-09-29")) row("more", event, true);
  const more = document.querySelector('[id$="--idMoreButton"]');
  more.textContent = local("More", "更多");
  more.addEventListener("click", () => {
    byId("more").hidden = !byId("more").hidden;
    more.setAttribute("aria-expanded", String(!byId("more").hidden));
    more.textContent = byId("more").hidden ? local("More", "更多") : local("Less", "收起");
  });

  // 使用扩展现有的同源课表消息。没有模块标识，因而不会触发学期元数据请求。
  const time = value => "PT" + value.replace(":", "H") + "M00S";
  const results = events.map((item, index) => ({
    EventId: "SAMPLE-" + index, ModuleId: "", EventName: item.name, CourseName: item.title,
    Room: item.room, EventIsExam: item.isExam, EventDate: "/Date(" + Date.parse(item.date + "T00:00:00Z") + ")/",
    StartTime: time(item.start), EndTime: time(item.end)
  }));
  window.postMessage({
    channel: "tritoncal:timetable:v1", kind: "direct", url: location.origin + "/EVENT_TIMETABLE_SRV/EventListSet",
    body: JSON.stringify({ d: { results } })
  }, location.origin);
})(sampleEvents, sampleSite, sampleChinese);
