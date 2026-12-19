(() => {
  const features = globalThis.TritonCalFeatures;
  const i18n = globalThis.TritonCalI18n;
  const sites = globalThis.TritonCalSitePreferences;
  const layoutId = "application-YStudent-Overview-component---mainView--ovpLayout";
  const marker = "data-tritoncal-header-card";
  const barId = "tritoncal-header-cards";
  const panel = `#${layoutId} .sapOvpDashboardLayoutItem[${marker}]`;
  // 原卡片留在 SAP 的 DOM 层级，借浏览器顶层展示，保留事件委托、焦点和表单状态。
  const css = `
    #${barId} { display:flex; align-items:center; flex:none; margin-inline:4px; color:inherit; }
    #shell-header:has(> #${barId}) > #shell-header-hdr-begin { min-width:0; }
    #shell-header:has(> #${barId}) > #shell-header-hdr-end { order:1; }
    #${barId} button {
      font:600 14px/1.3 var(--sapFontFamily,"72",Arial,sans-serif); color:inherit!important;
      border:0; background:transparent!important; padding:0 10px; height:38px; border-radius:7px;
      display:inline-flex; align-items:center; justify-content:center; gap:8px; cursor:pointer;
      white-space:nowrap; box-sizing:border-box;
    }
    #${barId} button:hover, #${barId} button[aria-expanded=true] {
      background:color-mix(in srgb, currentColor 13%, transparent)!important;
    }
    #${barId} button:focus-visible { outline:2px solid currentColor; outline-offset:-3px; }
    #${barId} .tc-card-trigger::after {
      content:""; width:6px; height:6px; border:solid currentColor; border-width:0 1.5px 1.5px 0;
      transform:translateY(-2px) rotate(45deg);
    }
    #${barId} .tc-card-trigger[aria-expanded=true]::after { transform:translateY(2px) rotate(225deg); }
    #${barId} button[hidden], #${barId} [popover]:not(:popover-open), ${panel}:not(:popover-open) { display:none!important; }
    #${barId} .tc-card-tray:not([popover]) { display:flex; align-items:center; gap:2px; }
    #${barId} .tc-card-tray:popover-open, ${panel}:popover-open {
      display:block!important; position:fixed!important; inset:auto!important;
      top:var(--tc-panel-top)!important; left:var(--tc-panel-left)!important;
      width:var(--tc-panel-width)!important; max-width:calc(100vw - 16px)!important;
      max-height:calc(100dvh - var(--tc-panel-top) - 8px)!important;
      height:auto!important; min-height:0!important; min-width:0!important;
      margin:0!important; padding:0!important; border:0!important; box-sizing:border-box!important;
      border-radius:12px; background:var(--tritoncal-tss-surface, var(--sapGroup_ContentBackground, white));
      color:var(--tritoncal-tss-text, var(--sapTextColor, #1d2d3e)); box-shadow:0 4px 22px #0003, 0 0 0 1px #0002;
      transform:none!important; overflow:auto!important; overscroll-behavior:contain;
    }
    #${barId} .tc-card-tray:popover-open { padding:6px!important; }
    #${barId} .tc-card-tray:popover-open button { display:flex; width:100%; justify-content:space-between; }
    #${barId} .tc-card-tray:popover-open button::after { transform:rotate(-45deg); }
    ${panel}:popover-open :is(.sapUiComponentContainer,.sapOvpBaseCardWrapper,.sapOvpBaseCard,.sapOvpCardContentContainer) {
      height:auto!important; min-height:0!important;
    }
    ${panel}:popover-open .sapMListUl { grid-template-columns:minmax(0,1fr)!important; }
    ${panel}:popover-open:is([${marker}="02"],[${marker}="00"],[${marker}="01"],[${marker}="03"]) .sapMLIB {
      height:auto!important; min-height:40px!important;
    }
    @media print { #${barId} { display:none; } }
  `;

  // 依据顶栏实际位置对齐。在窗口较矮时只滚动展开层，不改变首页滚动位置。
  function position(node, anchor, width) {
    const rect = anchor.getBoundingClientRect();
    const size = Math.min(width, innerWidth - 16);
    const left = Math.max(8, Math.min(innerWidth - size - 8, rect.right - size));
    node.style.setProperty("--tc-panel-left", Math.round(left) + "px");
    node.style.setProperty("--tc-panel-top", Math.round(rect.bottom + 6) + "px");
    node.style.setProperty("--tc-panel-width", size + "px");
  }
  function dismiss(node) {
    if (node.matches(":popover-open")) node.hidePopover();
  }
  function restoreCard(node) {
    if (!node.hasAttribute(marker)) return;
    dismiss(node);
    node.removeAttribute("popover");
    node.removeAttribute(marker);
    for (const key of ["left", "top", "width"]) node.style.removeProperty("--tc-panel-" + key);
  }

  function mount(header, end, entries) {
    const style = document.createElement("style");
    style.textContent = css;
    const bar = document.createElement("div");
    bar.id = barId;
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", i18n.t("headerCardsFeature"));
    const more = document.createElement("button");
    more.type = "button";
    more.hidden = true;
    more.title = i18n.t("headerCardsMenu");
    more.setAttribute("aria-label", more.title);
    more.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="6" height="6" rx="1"/><rect x="12" y="2" width="6" height="6" rx="1"/><rect x="2" y="12" width="6" height="6" rx="1"/><rect x="12" y="12" width="6" height="6" rx="1"/></svg>';
    const tray = document.createElement("div");
    tray.className = "tc-card-tray";
    tray.id = "tritoncal-header-card-list";
    more.popoverTargetElement = tray;
    bar.append(more, tray);
    // SAP 按子节点位置复用右侧菜单。只在末尾追加，视觉顺序由 flex 控制。
    header.append(bar);
    document.head.append(style);
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let compact = false;
    tray.addEventListener("beforetoggle", event => {
      if (event.newState === "open") position(tray, more, 238);
    });
    for (const type of ["click", "pointerdown", "pointerup", "mousedown", "mouseup", "keydown", "keyup"]) {
      bar.addEventListener(type, event => event.stopPropagation(), { signal });
    }
    for (const { code, node } of entries) {
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "tc-card-trigger";
      trigger.title = i18n.t("headerCard" + code);
      trigger.textContent = i18n.t("headerCardShort" + code) || trigger.title;
      trigger.setAttribute("aria-label", trigger.title);
      trigger.setAttribute("aria-controls", node.id);
      trigger.setAttribute("aria-expanded", "false");
      trigger.popoverTargetElement = node;
      tray.append(trigger);
      node.setAttribute(marker, code);
      node.popover = "auto";
      node.addEventListener("beforetoggle", event => {
        const open = event.newState === "open";
        trigger.setAttribute("aria-expanded", String(open));
        if (open) position(node, compact ? more : trigger, code === "12" ? 624 : 384);
      }, { signal });
      // 窄屏先关闭卡片列表，再打开原卡片，避免两个浮层叠在一起。
      trigger.addEventListener("click", event => {
        if (!compact) return;
        event.preventDefault();
        dismiss(tray);
        more.focus({ preventScroll:true });
        node.showPopover({ source:more });
      });
      node.addEventListener("click", event => {
        if (event.target.closest("#tritoncal-export-button")) dismiss(node);
      }, { capture:true, signal });
    }
    let naturalWidth = tray.scrollWidth;
    const begin = header.querySelector("#shell-header-hdr-begin");
    // 较窄的顶栏只保留一个入口，给 TSS 搜索、通知及用户菜单留出空间。
    function fit() {
      if (!header.clientWidth) return;
      if (!compact) naturalWidth = tray.scrollWidth;
      const s = getComputedStyle(header);
      const available = header.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
        - (begin?.scrollWidth || 0) - end.offsetWidth - 12;
      const fold = naturalWidth > available;
      if (fold !== compact) {
        dismiss(tray);
        compact = fold;
        more.hidden = !fold;
        if (fold) tray.popover = "auto";
        else tray.removeAttribute("popover");
      }
      if (tray.matches(":popover-open")) position(tray, more, 238);
      for (const { code, node } of entries) if (node.matches(":popover-open")) {
        const button = tray.querySelector(`[aria-controls="${node.id}"]`);
        position(node, compact ? more : button, code === "12" ? 624 : 384);
      }
    }
    fit();
    const sizes = new ResizeObserver(fit);
    for (const node of [header, begin, end]) if (node) sizes.observe(node);
    window.addEventListener("resize", fit, { signal });
    return {
      header, end, entries, bar, style, tray,
      stop() {
        lifetime.abort();
        sizes.disconnect();
        dismiss(tray);
        for (const { node } of entries) restoreCard(node);
        // 若 SAP 已把该节点复用为原生控件，不能再按旧引用移除它。
        if (bar.id === barId) bar.remove();
        style.remove();
      }
    };
  }

  // SAP 会缓存、克隆和重建卡片及 shell。缺少可用入口时始终还原原卡片。
  function start() {
    if (!HTMLElement.prototype.showPopover) return;
    let current, observer;
    function reset() { current?.stop(); current = null; }
    function reconcile() {
      const header = document.getElementById("shell-header");
      const end = header?.querySelector(":scope > #shell-header-hdr-end");
      const layout = document.getElementById(layoutId);
      const entries = [];
      if (end && layout) {
        for (const code of features.cardIds) {
          if (!features.inHeader(code)) continue;
          const node = document.getElementById(layoutId + "--card" + code);
          if (node?.classList.contains("sapOvpDashboardLayoutItem") && layout.contains(node) &&
              (!node.hasAttribute("popover") || node.hasAttribute(marker))) entries.push({ code, node });
        }
      }
      if (current && current.header === header && current.end === end && current.bar.id === barId && current.bar.parentElement === header &&
          current.style.isConnected && current.tray.parentElement === current.bar &&
          current.tray.childElementCount === entries.length && current.entries.length === entries.length &&
          entries.every(({ node }, i) => node === current.entries[i].node && node.hasAttribute(marker) && node.popover === "auto")) return;
      reset();
      header?.querySelector("#" + barId)?.remove();
      layout?.querySelectorAll(`[${marker}]`).forEach(restoreCard);
      if (entries.length && header.isConnected && end.parentElement === header) current = mount(header, end, entries);
    }
    function sync() {
      if (!features.headerCards() || !/^#YStudent-Overview(?:$|[?&/])/i.test(location.hash) ||
          sites.excludedRoute(location.href) || sites.isTssRelay(location.href)) {
        observer?.disconnect();
        observer = null;
        reset();
        return;
      }
      if (!observer) {
        observer = new MutationObserver(reconcile);
        observer.observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:[marker, "popover"] });
        observer.observe(document.head, { childList:true });
      }
      reconcile();
    }
    features.onChange(sync);
    i18n.onChange(() => { reset(); sync(); });
    window.addEventListener("hashchange", sync);
    sync();
  }
  globalThis.TritonCalHeaderCards = { start };
})();
