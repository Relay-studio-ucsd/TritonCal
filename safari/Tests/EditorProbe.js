// 仅由 SafariTests 加入临时扩展副本，不进入应用和正式扩展。
(() => {
  // 无窗口的 macOS 测试进程会暂停动画帧，仅在测试副本中用定时器驱动原有布局回调。
  if (document.hidden) {
    globalThis.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 16);
    globalThis.cancelAnimationFrame = id => clearTimeout(id);
  }

  const attach = Element.prototype.attachShadow;
  let root, lookups = 0;
  Element.prototype.attachShadow = function (options) {
    const result = attach.call(this, options);
    if (this.id === "tritoncal-week-root") {
      root = result;
      new MutationObserver(() => {
        if (control("quarter-retry")) document.documentElement.dataset.quarter = "retry";
        if (control("quarter")?.value === JSON.stringify(["2026", "002"])) document.documentElement.dataset.quarter = "ready";
      }).observe(root, { subtree: true, childList: true });
    }
    return result;
  };

  // 首次读取模拟失败，重试只返回虚构的学期信息；其余请求一概拒绝。
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith(location.origin + "/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?") ||
        options.credentials !== "same-origin" || (options.method || "GET") !== "GET") throw Error("Unexpected request");
    document.documentElement.dataset.lookups = String(++lookups);
    if (lookups === 1) return new Response("", { status: 503 });
    return new Response(JSON.stringify({ d: { results: [{
      SmObjid: "TEST-MODULE", AcademicYear: "2026", AcademicSession: "002",
      AcademicYearText: "2026/2027", AcademicSessionText: "Fall Quarter"
    }] } }));
  };

  // 保留 closed Shadow DOM，用测试专用事件在隔离世界中触发页面原有的控件。
  const control = name => root.querySelector('[data-focus="' + name + '"]');
  const assert = (value, message) => { if (!value) throw Error(message); };
  const click = name => {
    const button = control(name);
    assert(button && !button.disabled, "Unavailable button " + name);
    button.click();
  };
  const choose = (name, value, type = "change") => {
    const input = control(name);
    assert(input, "Missing " + name);
    input.value = value;
    assert(input.value === value, "Invalid choice " + value);
    input.dispatchEvent(new Event(type, { bubbles: true }));
  };

  // 检查用户看到的边界和点击区域。WebKit 的透明时区选择框可能有额外的内部滚动宽度。
  function checkLayout() {
    const shell = root.querySelector(".shell").getBoundingClientRect();
    for (const node of root.querySelectorAll(".controls, .controls [data-focus], .close, .timezone, .timezone select, .note, .scroll")) {
      const box = node.getBoundingClientRect();
      assert(box.width && box.height && box.left >= shell.left - 1 && box.right <= shell.right + 1,
        "Control outside shell: " + (node.dataset.focus || node.className));
    }
    const canvas = root.querySelector(".picture-canvas").getBoundingClientRect();
    const days = root.querySelectorAll(".day-title");
    assert(days.length === 5, "Monday to Friday");
    const events = root.querySelectorAll(".event");
    assert(events.length === 13, "Typical week events");
    for (const node of [...days, ...events]) {
      const box = node.getBoundingClientRect();
      assert(box.width && box.height && box.left >= canvas.left - 1 && box.right <= canvas.right + 1 &&
        box.top >= canvas.top - 1 && box.bottom <= canvas.bottom + 1, "Clipped " + node.className);
    }
  }

  // 确保控制区能滚动到每个导出按钮，并且整张课表的首尾都可见。
  function checkScrolling() {
    const workspace = root.querySelector(".workspace").getBoundingClientRect();
    const controls = root.querySelector(".controls");
    for (const button of root.querySelectorAll(".export-button")) {
      button.scrollIntoView({ block: "nearest" });
      const area = controls.getBoundingClientRect(), box = button.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      assert(y >= Math.max(area.top, workspace.top) && y <= Math.min(area.bottom, workspace.bottom) &&
        button.contains(root.elementFromPoint(x, y)), "Cannot reach " + button.dataset.focus);
    }
    const cards = [...root.querySelectorAll(".event")];
    cards.sort((a, b) => a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom);
    for (const node of [root.querySelector(".day-title"), cards.at(-1)]) {
      node.scrollIntoView({ block: "nearest" });
      const box = node.getBoundingClientRect();
      assert(box.top >= workspace.top - 1 && box.bottom <= workspace.bottom + 1, "Unreachable " + node.className);
    }
  }

  function exercise() {
    assert(lookups === 2 && control("quarter").value === JSON.stringify(["2026", "002"]), "Quarter lookup");
    const quarter = control("quarter").value;
    assert(control("ics").textContent.includes("128"), "Full quarter");
    assert(root.querySelector(".scroll").dataset.style === "classic", "Classic");
    checkLayout();
    const site = document.documentElement.dataset.tritoncalSiteTheme;
    choose("theme", site === "dark" ? "light" : "dark");
    assert(root.host.dataset.theme !== site && document.documentElement.dataset.tritoncalSiteTheme === site, "Independent theme");
    choose("style", "fiori");
    assert(root.querySelector(".scroll").dataset.layout === "timeline", "Fiori");
    checkLayout();
    choose("time-mode", "full");
    choose("time-mode", "custom");
    choose("hour-start", "8");
    choose("hour-end", "21");
    choose("weekdays", "full");
    assert(root.querySelectorAll(".day-title").length === 7, "Full week");
    choose("weekdays", "custom");
    choose("weekday-end", "4");
    assert(root.querySelectorAll(".day-title").length === 4, "Custom week");
    choose("weekdays", "default");
    choose("time-mode", "compact");
    choose("style", "neumorphism");
    assert(root.querySelector(".scroll").dataset.style === "neumorphism", "Neumorphism");
    click("color:mono");
    assert(root.querySelectorAll(".swatch").length === 7, "Palette");
    root.querySelector(".swatch").click();
    choose("custom-color", "#43b38e", "input");
    click("color:course");
    choose("timezone", "utc:480");
    assert(root.querySelector(".timezone-value").textContent.includes("8"), "Timezone");
    choose("timezone", "system");
    click("view:week");
    choose("week-number", "2", "input");
    click("week-apply");
    assert(control("week-number").value === "2" && !control("ics").textContent.includes("128"), "Week scope");
    click("nextWeek");
    assert(control("week-number").value === "3", "Next week");
    click("previousWeek");
    assert(control("week-number").value === "2", "Previous week");
    click("view:final");
    assert(root.querySelectorAll(".event").length > 0 && control("ics").textContent.includes("128"), "Finals");
    click("view:typical");
    choose("quarter", "custom");
    choose("date-start", "2026-10-05", "input");
    choose("date-end", "2026-09-24", "input");
    click("date-apply");
    assert(root.querySelector(".date-range [role=alert]"), "Reverse range");
    choose("date-end", "2026-10-11", "input");
    click("date-apply");
    assert(!control("ics").disabled && !control("ics").textContent.includes("128"), "Custom range");
    choose("quarter", quarter);
    assert(control("ics").textContent.includes("128") && root.querySelector(".event"), "Restore quarter");
    checkLayout();
  }

  window.addEventListener("resize", () => {
    document.documentElement.dataset.viewport = String(innerWidth);
  });

  document.addEventListener("tritoncal-test", () => {
    const state = document.documentElement.dataset;
    try {
      const command = state.command;
      if (command === "retry") click("quarter-retry");
      else if (command === "exercise") exercise();
      else if (command === "store-week") {
        choose("theme", "dark");
        choose("style", "fiori");
        click("view:week");
        choose("week-number", "2", "input");
        click("week-apply");
        assert(control("week-number").value === "2" && root.querySelector(".event"), "Sample week");
      } else if (command === "store-exports") {
        click("view:typical");
        choose("theme", "light");
        choose("style", "neumorphism");
        checkLayout();
        control("offline").scrollIntoView({ block: "end" });
        assert(root.querySelectorAll(".export-button").length === 4, "Four export formats");
      } else if (command.startsWith("resize-")) {
        checkLayout();
        checkScrolling();
      } else click(command);
      state.completed = command;
    } catch (error) { state.probeError = error.message; }
  });
})();
