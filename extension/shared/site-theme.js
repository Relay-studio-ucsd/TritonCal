(() => {
  if (globalThis.TritonCalSiteTheme) return;
  const theme = globalThis.TritonCalTheme;
  const sites = globalThis.TritonCalSitePreferences;
  const attribute = "data-tritoncal-site-theme";
  let started = false;

  // 非 a5 站点的登录和认证跳转不做适配；只检查 URL，不读取表单或凭据。
  function excludedRoute(href) {
    try {
      const url = new URL(href);
      return /(?:^|[\/#])(?:login|logon|logout|logoff|signin|sign-in|saml2?|oauth2?|authorize)(?:\.[a-z\d]+)?(?:[\/#?=-]|$)/i.test(`${url.pathname}${url.hash}`)
        || /^\/sap\/bc\/sec(?:\/|$)/i.test(url.pathname);
    } catch { return true; }
  }

  // 只写根节点主题标记；CSS 自动覆盖后续渲染的页面、控件与弹层。
  function start() {
    if (started) return;
    started = true;
    const apply = () => {
      const root = document.documentElement;
      if (!root) return;
      let href = location.href;
      if (/^about:(?:blank|srcdoc)(?:[?#]|$)/i.test(href)) {
        try { href = window.parent.location.href; }
        catch { root.removeAttribute(attribute); return; }
      }
      const site = sites.forUrl(href);
      if (!site || !sites.enabled(site) || (site !== "sso" && excludedRoute(href))) root.removeAttribute(attribute);
      else root.setAttribute(attribute, theme.resolved());
    };
    theme.onChange(apply);
    sites.onChange(apply);
    apply();
    Promise.all([theme.ready, sites.ready]).then(apply);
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
