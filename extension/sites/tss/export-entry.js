(() => {
  const i18n = globalThis.TritonCalI18n;
  const features = globalThis.TritonCalFeatures;
  const sites = globalThis.TritonCalSitePreferences;
  const titleId = "application-YStudent-Overview-component---card12Original--myUpcomingEventsCardOriginal--ovpHeaderTitle";

  // 通过稳定标题定位 Upcoming Classes 的横排表头（实测为 __box2，数字会随 SAP 重绘改变）。
  function create({ open, isReady }) {
    let wrapper = null, button = null, label = null, observer = null, scheduled = false;
    function eligible() { return features.scheduleExport() && !sites.excludedRoute(location.href) && !sites.isTssRelay(location.href); }
    function paint() {
      if (!button) return;
      const text = i18n.t("exportEntry");
      if (label.textContent !== text) label.textContent = text;
      button.disabled = !isReady();
      button.classList.toggle("sapMBtnDisabled", button.disabled);
      button.title = i18n.t(button.disabled ? "exportEntryWaiting" : "exportEntryHint");
      button.setAttribute("aria-label", i18n.t("exportEntryHint"));
    }
    function reconcile() {
      scheduled = false;
      if (!eligible()) { wrapper?.remove(); return; }
      const header = document.getElementById(titleId)?.closest(".ovpHeaderContainer.sapMHBox");
      if (!header) { wrapper?.remove(); return; }
      if (!wrapper) {
        wrapper = document.createElement("div");
        wrapper.id = "tritoncal-export-entry";
        wrapper.className = "sapMFlexItemAlignAuto sapMFlexBoxBGTransparent sapMFlexItem";
        Object.assign(wrapper.style, {
          marginInlineStart: "auto", paddingInlineEnd: "0.875rem", flex: "0 0 auto", alignSelf: "center"
        });
        button = document.createElement("button");
        button.id = "tritoncal-export-button";
        button.type = "button";
        button.className = "sapMBtnBase sapMBtn";
        button.setAttribute("aria-haspopup", "dialog");
        const inner = document.createElement("span");
        inner.className = "sapMBtnInner sapMBtnHoverable sapMFocusable sapMBtnText sapMBtnDefault";
        label = document.createElement("span");
        label.className = "sapMBtnContent";
        inner.append(label); button.append(inner); wrapper.append(button);
        // 表头本身是可点击的 SAP 列表项，导出按钮独立处理指针和键盘激活。
        for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"]) {
          wrapper.addEventListener(type, event => event.stopPropagation());
        }
        for (const type of ["keydown", "keyup"]) {
          button.addEventListener(type, event => {
            if (event.key === "Enter" || event.key === " ") event.stopPropagation();
          });
        }
        button.addEventListener("click", () => { if (eligible() && isReady()) open(); });
      }
      // SAP 若连同子节点复制表头，恢复带有事件监听器的原按钮。
      const copy = header.querySelector(":scope > #tritoncal-export-entry");
      if (copy && copy !== wrapper) copy.remove();
      if (header.lastElementChild !== wrapper) header.append(wrapper);
      paint();
    }
    // 合并 SAP 重绘通知，日期选择和课程列表变化不影响入口。
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(reconcile);
    }
    function sync() {
      if (eligible() && document.body) {
        if (!observer) {
          observer = new MutationObserver(schedule);
          observer.observe(document.body, { childList: true, subtree: true });
        }
        reconcile();
      } else { observer?.disconnect(); observer = null; wrapper?.remove(); }
    }
    window.addEventListener("hashchange", sync);
    i18n.onChange(paint);
    sync();
    return { sync, update: paint };
  }
  globalThis.TritonCalExportEntry = { create };
})();
