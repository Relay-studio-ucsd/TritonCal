(() => {
  const i18n = globalThis.TritonCalI18n;
  const sites = globalThis.TritonCalSitePreferences;
  const features = globalThis.TritonCalFeatures;
  const cardId = "application-YStudent-Overview-component---card08Original--quickViewCard";
  // 限定在个人信息卡的照片层，不读取图片地址，也不模糊按钮的焦点轮廓。
  const privacyCss = `
    #${cardId} .sapMQuickViewThumbnail > .sapFAvatarImageHolder {
      filter: blur(10px) !important;
      clip-path: inset(0 round 25%) !important;
      transition: none !important;
    }
    /* 仅在支持悬停的设备上临时显示，避免触屏轻触后照片一直清晰。 */
    @media (hover: hover) {
      #${cardId} .sapMQuickViewThumbnail:hover > .sapFAvatarImageHolder {
        filter: none !important;
      }
    }
    #${cardId} .sapUiFormElementLbl:has(> #tritoncal-address-toggle[aria-expanded="false"]) + div {
      display: none !important;
    }
  `;
  const css = `
    #${cardId} :is(.sapUiFormElementLbl, .sapUiVltCell):has(> .tritoncal-detail-action) {
      display: flex !important; align-items: center; flex-wrap: wrap; column-gap: 4px;
    }
    #${cardId} .sapUiFormElementLbl:has(> #tritoncal-address-toggle) > .sapMLabel,
    #${cardId} .sapUiVltCell:has(> #tritoncal-copy-id) > .sapMText {
      width: auto !important; flex: 0 1 auto; min-width: 0;
    }
    #${cardId} .sapUiVltCell:has(> #tritoncal-copy-id) > .sapMText {
      user-select: text !important; cursor: text;
    }
    #${cardId} .tritoncal-detail-action {
      display: inline-flex; align-items: center; justify-content: center; flex: none;
      box-sizing: border-box; min-width: 24px; height: 24px; padding: 0 5px; margin: 0;
      border: 0; border-radius: 4px; background: transparent !important; cursor: pointer;
      color: var(--tritoncal-tss-accent, var(--sapLinkColor, #0064d9)) !important;
      font: 14px/1 var(--sapFontFamily, "72", Arial, sans-serif); white-space: nowrap;
    }
    #${cardId} .tritoncal-detail-action:hover {
      background: var(--tritoncal-tss-hover, var(--sapButton_Lite_Hover_Background, #eaf2fc)) !important;
    }
    #${cardId} .tritoncal-detail-action:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
    /* SAP 给竖排单元格中的 span 设了全宽，空反馈也会把图标压到一半。 */
    #${cardId} .tritoncal-detail-action > svg { flex: none; }
    #${cardId} .tritoncal-detail-action > span { flex: none; width: auto !important; color: inherit !important; }
    #${cardId} .tritoncal-detail-action span:not(:empty) { margin-inline-start: 4px; }
    @media print { .tritoncal-detail-action { display: none !important; } }
  `;
  const paths = {
    show: "M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0",
    hide: "M3 3l18 18M9 5q7-2 13 7l-3 4M6 6l-4 6q6 9 14 7M10 10a3 3 0 0 0 4 4",
    copy: "M8 8h12v13H8z M15 5V3H3v13h2",
    done: "M4 12l5 5L20 6",
    error: "M12 4v10m0 5v1"
  };

  // 原生按钮支持键盘激活，阻止 SAP 把操作当成卡片导航。
  function action(id) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = id;
    button.className = "tritoncal-detail-action";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const path = document.createElementNS(svg.namespaceURI, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    const text = document.createElement("span");
    button.append(svg, text);
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click"]) {
      button.addEventListener(type, event => event.stopPropagation());
    }
    for (const type of ["keydown", "keyup"]) button.addEventListener(type, event => {
      if (event.key === "Enter" || event.key === " ") event.stopPropagation();
    });
    function paint(icon, label, caption = "") {
      path.setAttribute("d", paths[icon]);
      button.title = label;
      button.setAttribute("aria-label", label);
      text.textContent = caption;
    }
    return { button, text, paint };
  }

  function observeOverview() {
    const style = document.createElement("style");
    let privacyEnabled;
    const toggle = action("tritoncal-address-toggle");
    const copy = action("tritoncal-copy-id");
    copy.text.setAttribute("role", "status");
    let address, studentId, expanded = false, timer;

    function showAddress(show) {
      expanded = show;
      toggle.button.setAttribute("aria-expanded", String(show));
      toggle.paint(show ? "hide" : "show", i18n.t(show ? "hideAddress" : "showAddress"),
        i18n.t(show ? "addressHideShort" : "addressShowShort"));
    }
    function resetCopy() {
      clearTimeout(timer);
      copy.paint("copy", i18n.t("copyStudentId"));
    }
    toggle.button.addEventListener("click", event => {
      if (event.isTrusted) showAddress(!expanded);
    });
    // 只在用户点击时读取原始文本，保留前导零，不读取剪贴板。
    copy.button.addEventListener("click", async event => {
      const source = studentId;
      if (!event.isTrusted || !source?.isConnected) return;
      const value = source.textContent.trim();
      let success = false;
      try {
        if (value) {
          await navigator.clipboard.writeText(value);
          success = true;
        }
      } catch { /* 被浏览器拒绝时仍可手动选择编号。 */ }
      if (source !== studentId) return;
      const message = i18n.t(success ? "studentIdCopied" : "studentIdCopyFailed");
      copy.paint(success ? "done" : "error", message, message);
      clearTimeout(timer);
      timer = setTimeout(resetCopy, 1800);
    });

    // SAP 可能重排 __text 编号或克隆整张卡片，复用自己的按钮和事件监听器。
    function mount(control, parent) {
      const button = control.button;
      const clone = parent?.querySelector(`:scope > #${button.id}`);
      if (clone && clone !== button) clone.remove();
      if (!parent) button.remove();
      else if (button.parentElement !== parent) parent.append(button);
    }
    function reconcile() {
      const card = document.getElementById(cardId);
      if (!card && !address && !studentId) return;
      // 地址行延迟出现或缺失时，头像也应从卡片首次绘制起保持模糊。
      if (privacyEnabled !== features.profilePrivacy()) {
        privacyEnabled = features.profilePrivacy();
        style.textContent = css + (privacyEnabled ? privacyCss : "");
      }
      const copyId = features.copyStudentId();
      // 课表等其他卡片频繁更新时，不重复扫描个人资料。
      const addressReady = privacyEnabled ? address?.isConnected &&
        toggle.button.parentElement?.nextElementSibling === address.parentElement : !address;
      const copyReady = copyId ? studentId?.isConnected && copy.button.parentElement === studentId.parentElement : !studentId;
      if (style.isConnected && addressReady && copyReady) return;
      if (card && !style.isConnected) document.head.append(style);
      const label = card && privacyEnabled ? [...card.querySelectorAll(".sapUiFormResGridCont > .sapUiFormElementLbl > .sapMLabel")]
        .find(node => /correspondence\s+address/i.test(node.textContent)) : null;
      const row = label?.parentElement;
      const nextAddress = row?.nextElementSibling?.querySelector(":scope > .sapMText");
      if (address !== nextAddress || (nextAddress && toggle.button.parentElement !== row)) {
        address = nextAddress;
        showAddress(false);
        if (address) toggle.button.setAttribute("aria-controls", address.parentElement.id);
      }
      mount(toggle, address && row);
      const nextId = copyId ? card?.querySelector(".sapUiHLayout .sapUiVltCell:has(> .sapMLnk) + .sapUiVltCell > .sapMText") : null;
      if (studentId !== nextId) {
        studentId = nextId;
        resetCopy();
      }
      mount(copy, studentId?.parentElement);
    }
    const observer = new MutationObserver(reconcile);
    observer.observe(document, { childList: true, subtree: true });
    const unsubscribe = i18n.onChange(() => { showAddress(expanded); resetCopy(); });
    const collapse = () => showAddress(false);
    window.addEventListener("pagehide", collapse);
    reconcile();
    function stop() {
      observer.disconnect();
      unsubscribe();
      window.removeEventListener("pagehide", collapse);
      clearTimeout(timer);
      toggle.button.remove();
      copy.button.remove();
      address = studentId = null;
      style.remove();
    }
    return { reconcile, stop };
  }

  // 离开概览时释放卡片引用，返回缓存页面时重新折叠。
  function start() {
    let overview;
    function sync() {
      const enabled = (features.profilePrivacy() || features.copyStudentId()) &&
        /^#YStudent-Overview(?:$|[?&/])/i.test(location.hash) &&
        !sites.excludedRoute(location.href) && !sites.isTssRelay(location.href);
      if (!enabled) {
        overview?.stop();
        overview = null;
      } else if (overview) overview.reconcile();
      else overview = observeOverview();
    }
    // 切换复制功能时保留地址的展开状态；两项都关闭时停止监听。
    features.onChange(sync);
    window.addEventListener("hashchange", sync);
    sync();
  }
  globalThis.TritonCalPersonalDetails = { start };
})();
