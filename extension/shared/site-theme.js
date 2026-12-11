(() => {
  if (globalThis.TritonCalSiteTheme) return;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const attribute = "data-tritoncal-site-theme";
  const excludedRoute = sites.excludedRoute;
  let started = false;
  let preferencesReady = false;
  let canvasMeta = null, canvasRoot = null, canvasObserver = null, canvasWanted = false;
  let canvasMedia = null;
  try { canvasMedia = globalThis.matchMedia?.("screen and (forced-colors: none)") ?? null; }
  catch { /* 无法确认屏幕模式时不添加早期配色声明。 */ }

  // 仅管理本扩展的 Proxy 配色声明，不读取或改动页面已有元信息和认证内容。
  function syncProxyCanvas() {
    const root = document.documentElement;
    if (!canvasWanted || !canvasMedia?.matches || !root || typeof document.createElement !== "function") {
      canvasMeta?.remove(); canvasMeta = null;
      canvasObserver?.disconnect(); canvasObserver = null; canvasRoot = null;
      return;
    }
    if (canvasRoot !== root) {
      canvasObserver?.disconnect();
      canvasRoot = root;
      if (typeof MutationObserver === "function") {
        canvasObserver = new MutationObserver(syncProxyCanvas);
        canvasObserver.observe(root, { childList: true });
      }
    }
    const head = document.head;
    if (!head || canvasMeta?.parentNode === head) return;
    canvasMeta?.remove();
    canvasMeta = document.createElement("meta");
    canvasMeta.name = "color-scheme";
    canvasMeta.content = "dark";
    canvasMeta.setAttribute("data-tritoncal-proxy-canvas", "");
    head.prepend(canvasMeta);
  }

  // 关联空白框架沿用父页面策略，不读取框架内容。
  function currentSite() {
    let href = location.href;
    if (/^about:(?:blank|srcdoc)(?:[?#]|$)/i.test(href)) {
      try { href = window.parent.location.href; }
      catch { return { site: null, excluded: true }; }
    }
    const site = sites.forUrl(href);
    return { site, excluded: !site || (site !== "sso" && excludedRoute(href)), earlyCanvas: site === "sso" && new URL(href).origin === "https://tssproxy.ucsd.edu" };
  }

  // 弹窗只获取偏好与本扩展根标记，不扫描页面或返回内容。
  function status() {
    const { site, excluded } = currentSite();
    const root = document.documentElement;
    const result = { site, state: "loading", preference: sites.themePreference(site) };
    if (!preferencesReady || !root) return result;
    if (excluded) result.state = "excluded";
    else if (!sites.enabled(site)) result.state = "disabled";
    else {
      const marker = root.getAttribute(attribute);
      if (marker === "dark") result.state = "dark";
      else if (marker === "light") result.state = "original";
    }
    return result;
  }

  // 主题只管理根标记与自有配色声明；CSS 覆盖后续渲染的界面。
  function start() {
    if (started) return;
    started = true;
    const apply = () => {
      const root = document.documentElement;
      if (!root) return;
      const { site, excluded, earlyCanvas } = currentSite();
      if (excluded || !sites.enabled(site)) root.removeAttribute(attribute);
      else root.setAttribute(attribute, sites.resolvedTheme(site));
      canvasWanted = Boolean(earlyCanvas && !excluded && sites.enabled(site) && sites.resolvedTheme(site) === "dark");
      syncProxyCanvas();
    };
    theme.onChange(apply);
    sites.onChange(apply);
    canvasMedia?.addEventListener?.("change", apply);
    apply();
    Promise.all([theme.ready, sites.ready]).then(() => { preferencesReady = true; apply(); });
    globalThis.chrome?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
      if (message?.type !== "tritoncal:get-site-status") return;
      sendResponse(status());
    });
    window.addEventListener("hashchange", apply);
    window.addEventListener("popstate", apply);
    // 仅观察文档根节点的出现/替换，不扫描页面内容或监听表单。
    if (typeof MutationObserver === "function") {
      new MutationObserver(apply).observe(document, { childList: true });
    } else document.addEventListener("DOMContentLoaded", apply, { once: true });
  }

  globalThis.TritonCalSiteTheme = { start, excludedRoute };
  start();
})();
