(() => {
  const i18n = globalThis.TritonCalI18n;
  const features = globalThis.TritonCalFeatures;
  const sites = globalThis.TritonCalSitePreferences;
  const moreId = "application-YStudent-Overview-component---card12Original--idMoreButton";

  // 仅在已确认的 Upcoming Classes 按钮行添加入口，不复制或触发原站按钮。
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
      const more = document.getElementById(moreId);
      const item = more?.parentElement;
      const row = item?.parentElement;
      if (!row?.classList.contains("sapMHBox")) { wrapper?.remove(); return; }
      if (!wrapper) {
        wrapper = document.createElement("div");
        wrapper.id = "tritoncal-export-entry";
        wrapper.className = "sapMFlexItemAlignAuto sapMFlexBoxBGTransparent sapMFlexItem";
        wrapper.style.marginInlineEnd = "0.5rem";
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
        button.addEventListener("click", () => { if (eligible() && isReady()) open(); });
      }
      if (wrapper.parentElement !== row || wrapper.nextElementSibling !== item) row.insertBefore(wrapper, item);
      paint();
    }
    // 合并 SAP 重绘通知，只查找固定按钮 ID，不读取表单或课程节点。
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
