(() => {
  if (globalThis.TritonCalDashboard) return;
  const features = globalThis.TritonCalFeatures;
  const layoutId = "application-YStudent-Overview-component---mainView--ovpLayout";
  const priorities = ["12", "05", "01", "03", "08", "02", "00"];
  const scope = `[id="${layoutId}"][data-tritoncal-layout]`;
  const navigation = ':is([id$="card00Original"],[id$="card01Original"],[id$="card02Original"],[id$="card03Original"])';
  const booked = '[id="application-YStudent-Overview-component---card05Original--ovpCardControl"]';
  const cardColumns = "data-tritoncal-card-columns";
  const headerCard = "data-tritoncal-header-card";
  const css = `@media screen {
    ${scope} { height:auto!important; width:calc(100% - 32px)!important; max-width:1560px!important; margin:0 auto!important; transform:none!important; overflow:clip!important; overflow-clip-margin:8px; }
    ${scope}>.sapUshellEasyScanLayoutInner { display:grid!important; grid-template-columns:repeat(var(--tc-layout-columns,1),minmax(0,1fr)); grid-auto-rows:4px; column-gap:16px; row-gap:0; align-items:start; height:auto!important; }
    ${scope} .sapOvpDashboardLayoutItem:where(:not([${headerCard}])) { position:relative!important; inset:auto!important; transform:none!important; width:auto!important; height:auto!important; padding:0 0 16px!important; margin:0!important; transition:none!important; min-width:0; overflow:visible!important; box-sizing:border-box; }
    ${scope} .sapUiComponentContainer, ${scope} .sapOvpBaseCard, ${scope} .sapOvpBaseCardWrapper { height:auto!important; min-height:0!important; min-width:0!important; }
    ${scope} [id$="--card12"] { grid-column:span var(--tc-layout-wide,1); width:100%!important; max-width:624px!important; justify-self:start; container:tritoncal-upcoming / inline-size; }
    ${scope} .sapOvpDashboardLayoutItem:is([data-tritoncal-card-columns="2"],[data-tritoncal-card-columns="measure"]) { grid-column:span 2; }
    ${scope} .sapOvpDashboardLayoutItem[data-tritoncal-card-columns="measure"] { width:calc((100% - 16px) / 2)!important; }
    ${scope} .sapOvpDashboardLayoutItem[data-tritoncal-card-columns="2"] .sapMListUl { display:grid!important; grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:12px; align-items:stretch; }
    ${scope} [id$="card12Original"] .columns { width:100%!important; flex-wrap:wrap!important; align-items:flex-start!important; }
    ${scope} [id$="card12Original"] .columns>.sapMVBox { flex:1 1 240px!important; min-width:0!important; width:auto!important; max-width:100%; box-sizing:border-box; }
    ${scope} [id$="card12Original"] .columns>.sapMVBox:first-child { flex:0 1 304px!important; overflow:visible!important; }
    ${scope} [id$="card12Original"] :is(.sapUiVlt,.sapUiVltCell) { width:100%!important; min-width:0!important; display:block!important; }
    ${scope} [id$="card12Original"] .sapOvpCardContentContainer { height:auto!important; min-height:0!important; overflow:visible!important; }
    ${scope} [id$="card12Original"] :is(.sapMList,.custWrap) { width:100%!important; max-width:100%!important; min-width:0!important; box-sizing:border-box; }
    ${scope} [id$="card12Original"] .sapUiCal { max-width:calc(100% - 16px)!important; min-width:0!important; box-sizing:border-box; }
    ${scope} [id$="card12Original"] .columns>.sapMVBox:last-child>.sapMHBox { justify-content:flex-start!important; gap:8px; padding:4px 8px!important; height:auto!important; min-height:0!important; }
    ${scope} [id$="card12Original"] .columns>.sapMVBox:last-child>.sapMHBox>.sapMFlexItem { padding:0!important; flex:0 0 auto!important; }
    ${scope} ${navigation} .sapMListUl { display:grid!important; grid-template-columns:minmax(0,1fr); max-height:none!important; overflow:visible!important; }
    ${scope} ${navigation} .sapMLIB { height:auto!important; min-height:48px!important; min-width:0!important; max-width:100%; box-sizing:border-box; }
    ${scope} ${navigation} :is(.sapMSLIDiv,.sapMSLITitleOnly) { min-width:0!important; }
    ${scope} ${navigation} .sapMSLITitleOnly { white-space:normal!important; overflow-wrap:anywhere; line-height:1.35!important; }
    ${scope} .sapMListUl { max-height:none!important; overflow:visible!important; }
    ${scope} ${booked} .sapMListUl { height:auto!important; }
    ${scope} ${booked} :is(.sapMList,.sapOvpCardContentContainer) { height:auto!important; min-height:0!important; overflow:visible!important; margin:0!important; max-height:none!important; width:100%!important; }
    ${scope} ${booked} .sapMListHdrTBar { height:36px!important; min-height:36px!important; padding:0 12px!important; }
    ${scope} ${booked} .sapMObjLItem { height:auto!important; min-height:0!important; padding:10px 12px!important; }
    ${scope} ${booked} .sapMLIBContent { overflow:visible!important; }
    ${scope} ${booked} .sapMObjLTopRow { display:flex!important; align-items:flex-start; gap:12px; }
    ${scope} ${booked} .sapMObjLNumberDiv { order:2; flex:0 0 auto; float:none!important; padding:0!important; }
    ${scope} ${booked} .sapMObjLTopRow>div:has(.sapMObjLTitle) { order:1; flex:1 1 auto; min-width:0; display:block!important; overflow:visible!important; }
    ${scope} ${booked} .sapMObjLTopRow>div:empty { display:none!important; }
    ${scope} ${booked} :is(.sapMObjLTitle,.sapMObjLTitle .sapMTextMaxLine) { font-size:14px!important; line-height:1.4!important; white-space:normal!important; overflow:visible!important; overflow-wrap:anywhere; -webkit-line-clamp:unset!important; display:block!important; max-height:none!important; }
    ${scope} ${booked} :is(.sapMObjectNumber,.sapMObjectNumberInner,.sapMObjectNumberText,.sapMObjectNumberUnit) { min-height:0!important; line-height:1.4!important; }
    ${scope} ${booked} .sapMObjectNumberInner { display:inline-flex!important; align-items:baseline; gap:4px; }
    ${scope} ${booked} .sapMObjectNumberText { font-size:14px!important; }
    ${scope} ${booked} .sapMObjectNumberUnit { display:inline!important; font-size:12px!important; }
    ${scope} ${booked} .sapMObjLBottomRow { display:flex!important; flex-wrap:wrap; gap:2px 12px; margin:4px 0 0!important; }
    ${scope} ${booked} .sapMObjLAttrRow { padding:0!important; min-width:0; }
    ${scope} ${booked} .sapMObjLAttrDiv { display:block!important; width:auto!important; }
    ${scope} ${booked} :is(.sapMObjectAttributeDiv,.sapMObjectAttributeDiv .sapMText) { font-size:12px!important; line-height:1.4!important; white-space:normal!important; overflow:visible!important; overflow-wrap:anywhere; display:block!important; }
    ${scope} .sapMLIBContent { min-width:0; }
    @container tritoncal-upcoming (min-width:576px) {
      ${scope} [id$="card12Original"] .columns:has(.sapUiUnifiedLegend) { display:grid!important; grid-template-columns:304px minmax(0,1fr); grid-template-rows:auto auto; align-items:start!important; }
      ${scope} [id$="card12Original"] .columns:has(.sapUiUnifiedLegend)>.sapMVBox:first-child { display:contents!important; }
      ${scope} [id$="card12Original"] .columns>.sapMVBox:first-child>.sapMFlexItem:has(.sapUiCal) { grid-column:1; grid-row:1 / span 2; min-width:0!important; }
      ${scope} [id$="card12Original"] .columns>.sapMVBox:first-child>.sapMFlexItem:has(.sapUiUnifiedLegend) { grid-column:2; grid-row:2; min-width:0!important; padding:0 8px 8px!important; }
      ${scope} [id$="card12Original"] .columns:has(.sapUiUnifiedLegend)>.sapMVBox:last-child { grid-column:2; grid-row:1; }
    }
  }`;
  let started = false;
  // 按容器宽度选择列数，给每列保留至少 288px 的可读宽度。
  function columnsFor(width) { return Math.max(1, Math.min(5, Math.floor((Math.max(0, width) + 16) / 304))); }
  function rowsFor(height) { return Math.max(1, Math.ceil(Math.max(0, height) / 4)); }

  // 用单栏总高度决定是否分栏，避免分栏后换行减少导致来回切换。
  function contentColumnsFor(height, availableWidth, viewportHeight) {
    const target = Math.max(400, Math.min(640, viewportHeight * 0.65));
    return availableWidth >= 592 && height > target ? 2 : 1;
  }

  function start() {
    if (started) return;
    started = true;
    let layout = null, inner = null, style = null, resize = null, mutations = null, integrity = null, frame = null;
    let original = [], rowValues = new Map(), desiredRows = new Map(), desiredColumns = new Map(), expectedColumns = 0;
    let positions = new Map();
    const moving = new Map(), motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    const eligible = () => features.smartLayout() && /^#YStudent-Overview(?:$|[?&/])/i.test(location.hash);
    function cards() { return inner ? [...inner.children].filter(node => node.classList.contains("sapOvpDashboardLayoutItem")) : []; }
    function stopMoves() { for (const animation of moving.values()) animation.cancel(); moving.clear(); }
    // 记录上一目标位置加当前动画偏移，连续重排时从屏幕上的实际位置继续。
    function visualPositions() {
      return new Map([...positions].map(([node, point]) => {
        const offset = moving.has(node) && node.firstElementChild
          ? getComputedStyle(node.firstElementChild).translate.split(/\s+/).map(parseFloat) : [];
        return [node, { x:point.x + (offset[0] || 0), y:point.y + (offset[1] || 0) }];
      }));
    }
    // 只平移原组件，不缩放文字、不克隆卡片，也不改动 SAP 自己的 transform。
    function animateMoves(nodes, from) {
      const origin = layout.getBoundingClientRect(), next = new Map(nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return [node, { x:rect.x - origin.x, y:rect.y - origin.y }];
      }));
      const enabled = !motion?.matches && document.visibilityState !== "hidden";
      if (!enabled) stopMoves();
      for (const [node, point] of next) {
        const previous = positions.get(node), visual = from.get(node), component = node.firstElementChild;
        if (!previous || !visual || !enabled || !component?.animate) continue;
        if (Math.abs(previous.x - point.x) < 0.5 && Math.abs(previous.y - point.y) < 0.5) continue;
        moving.get(node)?.cancel(); moving.delete(node);
        const dx = visual.x - point.x, dy = visual.y - point.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        const animation = component.animate([{ translate:`${dx}px ${dy}px` }, { translate:"0px 0px" }], {
          duration:280, easing:"cubic-bezier(.22,1,.36,1)"
        });
        animation.id = "tritoncal-card-move";
        moving.set(node, animation);
        animation.finished.then(() => { if (moving.get(node) === animation) moving.delete(node); }, () => {});
      }
      for (const [node, animation] of moving) if (!next.has(node)) { animation.cancel(); moving.delete(node); }
      positions = next;
    }
    // 优先使用原子 DOM 移动；回退路径恢复焦点，不读取控件内容。
    function place(nodes) {
      const focused = document.activeElement;
      const retain = nodes.some(node => node.contains(focused));
      for (const node of nodes) if (node.parentElement === inner) {
        if (typeof inner.moveBefore === "function") inner.moveBefore(node, null);
        else inner.append(node);
      }
      if (retain && focused.isConnected && document.activeElement !== focused) focused.focus({ preventScroll:true });
    }
    // 移到顶栏时立即交还原尺寸，返回网格时重新测量。
    function releaseCard(node, saved) {
      if (saved.component) resize?.unobserve(saved.component);
      if (saved.value) node.style.setProperty("grid-row-end", saved.value, saved.priority);
      else node.style.removeProperty("grid-row-end");
      node.removeAttribute(cardColumns);
      desiredRows.delete(node);
      desiredColumns.delete(node);
      rowValues.delete(node);
    }
    // 关闭时只移除自己写入的属性，保留 SAP 的尺寸、定位与事件处理器。
    function restore() {
      stopMoves(); positions.clear();
      resize?.disconnect(); resize = null;
      integrity?.disconnect(); integrity = null;
      for (const [node, saved] of rowValues) releaseCard(node, saved);
      if (inner?.isConnected) place(original);
      if (layout) {
        layout.removeAttribute("data-tritoncal-layout");
        layout.removeAttribute("data-tritoncal-columns");
        layout.style.removeProperty("--tc-layout-columns");
        layout.style.removeProperty("--tc-layout-wide");
      }
      style?.remove(); style = null;
      layout = inner = null; original = []; rowValues = new Map(); desiredRows = new Map(); desiredColumns = new Map(); expectedColumns = 0;
    }
    function arrange() {
      frame = null;
      if (!eligible()) { restore(); return; }
      const next = document.getElementById(layoutId);
      const nextInner = next?.querySelector(":scope > .sapUshellEasyScanLayoutInner");
      if (!nextInner) { if (layout) restore(); return; }
      if (layout !== next || inner !== nextInner) {
        restore(); layout = next; inner = nextInner;
        style = document.createElement("style"); style.textContent = css;
        // SAP 重绘会清除同一容器上的未知属性；只监测布局状态，不读取卡片内容。
        integrity = new MutationObserver(records => {
          const brokenRoot = layout.getAttribute("data-tritoncal-layout") !== "smart"
            || layout.getAttribute("data-tritoncal-columns") !== String(expectedColumns)
            || layout.style.getPropertyValue("--tc-layout-columns") !== String(expectedColumns)
            || layout.style.getPropertyValue("--tc-layout-wide") !== (expectedColumns > 1 ? "2" : "1")
            || !style.isConnected;
          const brokenRows = records.some(record => desiredRows.has(record.target)
            && record.target.style.gridRowEnd !== desiredRows.get(record.target));
          const brokenColumns = records.some(record => desiredColumns.has(record.target)
            && record.target.getAttribute(cardColumns) !== desiredColumns.get(record.target));
          if (brokenRoot || brokenRows || brokenColumns) schedule();
        });
        integrity.observe(layout, { attributes:true, attributeFilter:["data-tritoncal-layout", "data-tritoncal-columns", "style"] });
        integrity.observe(document.head, { childList:true });
        if (globalThis.ResizeObserver) {
          resize = new ResizeObserver(schedule);
          resize.observe(layout);
        }
      }
      const from = visualPositions();
      // 复用的节点也可能被 SAP 重绘；每次测量前恢复样式，而非只在首次挂载时写入。
      if (!style.isConnected) document.head.append(style);
      if (layout.getAttribute("data-tritoncal-layout") !== "smart") layout.setAttribute("data-tritoncal-layout", "smart");
      const items = cards();
      for (const node of items) {
        const saved = rowValues.get(node);
        if (saved) {
          if (node.hasAttribute(headerCard)) releaseCard(node, saved);
          continue;
        }
        const previous = original.findIndex(item => item.id === node.id);
        if (previous < 0) original.push(node); else original[previous] = node;
        if (node.hasAttribute(headerCard)) continue;
        rowValues.set(node, { component:node.firstElementChild, value:node.style.getPropertyValue("grid-row-end"), priority:node.style.getPropertyPriority("grid-row-end") });
        integrity.observe(node, { attributes:true, attributeFilter:["style", cardColumns] });
        if (node.firstElementChild) resize?.observe(node.firstElementChild);
      }
      const rank = node => { const index = priorities.indexOf(node.id.match(/--card(\d+)$/)?.[1]); return index < 0 ? 1000 + original.indexOf(node) : index; };
      // 顶栏面板打开期间，网格重排不能搬动面板节点。
      const grid = items.filter(node => !node.hasAttribute(headerCard));
      const ordered = [...grid].sort((a,b) => rank(a)-rank(b));
      if (ordered.some((node,index) => node !== grid[index])) place(ordered);
      const columns = columnsFor(layout.getBoundingClientRect().width);
      expectedColumns = columns;
      if (layout.getAttribute("data-tritoncal-columns") !== String(columns)) layout.setAttribute("data-tritoncal-columns", String(columns));
      if (layout.style.getPropertyValue("--tc-layout-columns") !== String(columns)) layout.style.setProperty("--tc-layout-columns", String(columns));
      const wide = columns > 1 ? "2" : "1";
      if (layout.style.getPropertyValue("--tc-layout-wide") !== wide) layout.style.setProperty("--tc-layout-wide", wide);
      const columnWidth = (layout.getBoundingClientRect().width - (columns - 1) * 16) / columns;
      const wideWidth = columns > 1 ? columnWidth * 2 + 16 : columnWidth;
      const candidates = ordered.filter(node => /--card(?:05|02)$/.test(node.id));
      // 测量单栏内容时保留双栏占位，否则网格短暂变矮会使浏览器截断滚动位置。
      for (const node of candidates) {
        const previous = node.getAttribute(cardColumns);
        if (previous !== "1") node.setAttribute(cardColumns, columns > 1 && previous === "2" ? "measure" : "1");
      }
      const variants = candidates.map(node => {
        const list = node.querySelector(".sapMListUl");
        const rows = list ? [...list.children].filter(row => row.classList.contains("sapMLIB")) : [];
        const listHeight = list?.getBoundingClientRect().height ?? 0;
        const surrounding = (node.firstElementChild?.getBoundingClientRect().height ?? 0) - listHeight;
        const natural = surrounding + rows.reduce((sum, row) => sum + row.getBoundingClientRect().height, 0);
        return [node, String(contentColumnsFor(natural, wideWidth, innerHeight))];
      });
      for (const [node, value] of variants) {
        desiredColumns.set(node, value);
        if (node.getAttribute(cardColumns) !== value) node.setAttribute(cardColumns, value);
      }
      // 先统一读取实际内容高度，再批量设置行跨度，避免反复交错读写布局。
      const spans = ordered.map(node => [node, rowsFor(node.getBoundingClientRect().height)]);
      for (const [node, rows] of spans) {
        const value = `span ${rows}`;
        desiredRows.set(node, value);
        if (node.style.gridRowEnd !== value) node.style.gridRowEnd = value;
      }
      animateMoves(ordered, from);
    }
    function schedule() { if (frame === null) frame = requestAnimationFrame(arrange); }
    function sync() {
      if (!eligible()) { mutations?.disconnect(); mutations = null; if (frame !== null) cancelAnimationFrame(frame); frame = null; restore(); return; }
      if (!mutations && document.body) {
        mutations = new MutationObserver(schedule);
        mutations.observe(document.body, { childList:true, subtree:true, attributes:true, attributeFilter:[headerCard] });
      }
      schedule();
    }
    features.onChange(sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("resize", schedule);
    motion?.addEventListener?.("change", () => { stopMoves(); schedule(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopMoves(); else schedule(); });
    sync();
  }
  globalThis.TritonCalDashboard = { start, columnsFor, rowsFor, contentColumnsFor };
})();
