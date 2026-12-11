const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const root = path.join(__dirname, "..");

// 共享本地合成站点服务器；仅发行文件和虚构fixture可以被读取。
function createFixtureServer(siteHosts, fixturePaths = {}) {
  const extension = path.join(root, "extension");
  const manifest = JSON.parse(fs.readFileSync(path.join(extension, "manifest.json"), "utf8"));
  const entries = manifest.content_scripts.filter(entry => entry.world !== "MAIN");
  const files = new Set(entries.flatMap(entry => [...entry.js, ...(entry.css || [])]).concat(["popup/popup.html", "popup/popup.js", "options/options.html", "options/options.js"]));
  const fixtures = Object.fromEntries(Object.keys(siteHosts).map(id => [id, fs.readFileSync(path.join(root, fixturePaths[id] ?? `fixtures/${id}-ui.html`), "utf8")]));

  // 保留重复的 theme.js，按真实清单顺序验证幂等加载。
  function htmlFor(frame = false, site = Object.keys(siteHosts)[0]) {
    const siteEntries = entries.filter(entry => entry.matches.includes(`https://${siteHosts[site]}/*`));
    const selected = frame ? siteEntries.filter(entry => entry.all_frames) : siteEntries;
    const styles = selected.flatMap(entry => entry.css || []).map(file => `<link rel="stylesheet" href="/extension/${file}">`).join("");
    // Only the URL resolver is stubbed for localhost; production origin matching has unit coverage.
    const scripts = selected.flatMap(entry => entry.js).map(file => `<script src="/extension/${file}"></script>${file === "shared/site-preferences.js" ? `<script>TritonCalSitePreferences.forUrl = () => ${JSON.stringify(site)};</script>` : ""}`).join("");
    let fixture = fixtures[site];
    if (frame && site === "podcast") {
      const content = fixture.match(/<template id="podcast-frame-fixture">([\s\S]*?)<\/template>/)[1];
      fixture = fixture.replace(/<body>[\s\S]*<\/body>/, `<body>${content}</body>`);
    }
    return fixture.replace(/<head>/, `<head>${styles}${scripts}`);
  }
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (pathname.startsWith("/extension/")) {
      const file = pathname.slice("/extension/".length);
      if (!files.has(file)) { res.writeHead(404); res.end(); return; }
      res.setHeader("Content-Type", file.endsWith(".css") ? "text/css" : file.endsWith(".js") ? "text/javascript" : "text/html");
      res.end(fs.readFileSync(path.join(extension, file)));
    } else if (pathname === "/sap/public/bc/ui2/logon/img/disability_services.png") {
      // Same public asset selector, but invented pixels; no real site asset is copied.
      res.setHeader("Content-Type", "image/svg+xml");
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><path fill="#17334d" d="M8 8h14v28H8zM22 28h18v8H22z"/><circle fill="#e6bb55" cx="34" cy="12" r="6"/></svg>');
    } else {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      const site = Object.keys(siteHosts).find(id => pathname.startsWith(`/${id}/`)) ?? Object.keys(siteHosts)[0];
      res.end(htmlFor(pathname.endsWith("/frame"), site));
    }
  });
  return { server, htmlFor };
}

// 浏览器计算真实继承后的前景/背景对比度，覆盖旧版硬编码颜色的控件。
async function contrast(locator) {
  return locator.evaluate(element => {
    const rgb = value => value.match(/[\d.]+/g).map(Number);
    let node = element;
    while (node && rgb(getComputedStyle(node).backgroundColor)[3] === 0) node = node.parentElement;
    const luminance = values => values.slice(0, 3).map(value => {
      const n = value / 255;
      return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
    }).reduce((total, n, i) => total + n * [.2126, .7152, .0722][i], 0);
    const text = luminance(rgb(getComputedStyle(element).color));
    const background = luminance(rgb(getComputedStyle(node || document.body).backgroundColor));
    return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
  });
}

// 弹窗只模拟固定形状的顶层状态回复，不复制课程内容或驱动网站。
function installFixtureChrome({ version, locale = "en-US", openShadow = false, popupMock = {} }) {
  if (openShadow) {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: "open" }); };
  }
  window.__listeners = [];
  window.__storageListeners = [];
  window.__storagePending = [];
  window.__messages = [];
  window.__popupCalls = [];
  window.__popupQueries = [];
  window.__popupPending = { site: [], schedule: [], open: [] };
  window.__forbiddenTabActions = [];
  window.__popupMock = popupMock;
  const reply = (name, fallback) => Object.hasOwn(window.__popupMock, name) ? window.__popupMock[name] : fallback;
  const activeTab = () => Object.hasOwn(window.__popupMock, "tab") ? window.__popupMock.tab : { id: 1, url: new URLSearchParams(location.search).get("tab") || "https://tss.ucsd.edu/fiori" };
  window.chrome = {
    i18n: { getUILanguage: () => locale },
    storage: { local: { get: async () => {
      if (window.__popupMock.deferPreferences) await new Promise(resolve => window.__storagePending.push(resolve));
      return window.__getPreferences();
    }, set: values => window.__setPreferences(values) },
      onChanged: { addListener: listener => window.__storageListeners.push(listener) } },
    runtime: {
      onMessage: { addListener: listener => window.__listeners.push(listener) },
      getManifest: () => ({ version }),
      getURL: file => new URL(`/extension/${file}`, location.origin).href,
      openOptionsPage: async () => {
        if (window.__popupMock.optionsError) throw Error("Synthetic options error");
        window.__optionsOpenCount = (window.__optionsOpenCount ?? 0) + 1;
      }
    },
    tabs: {
      query: async options => {
        window.__popupQueries.push(options);
        if (window.__popupMock.queryError) throw Error("Synthetic tab query error");
        const tab = activeTab();
        return tab === null ? [] : [tab];
      },
      sendMessage: async (tabId, message, options) => {
        window.__messages.push(message);
        window.__popupCalls.push({ tabId, message, options });
        const mock = window.__popupMock;
        const pending = { "tritoncal:get-site-status": "site", "tritoncal:get-schedule-status": "schedule", "tritoncal:open-week-view": "open" }[message.type];
        if (pending && mock[`defer${pending[0].toUpperCase()}${pending.slice(1)}`]) await new Promise(resolve => window.__popupPending[pending].push(resolve));
        if (message.type === "tritoncal:get-site-status") {
          if (mock.siteError) throw Error("Synthetic missing appearance receiver");
          const site = globalThis.TritonCalSitePreferences?.forUrl(activeTab()?.url);
          const preference = globalThis.TritonCalSitePreferences?.themePreference(site) ?? "global";
          const state = !globalThis.TritonCalSitePreferences?.enabled(site) ? "disabled" : globalThis.TritonCalSitePreferences?.resolvedTheme(site) === "dark" ? "dark" : "original";
          return reply("siteReply", { site, state, preference });
        }
        if (message.type === "tritoncal:get-schedule-status") {
          if (mock.scheduleError) throw Error("Synthetic missing schedule receiver");
          return reply("scheduleReply", { ready: true });
        }
        if (message.type === "tritoncal:open-week-view") {
          if (mock.openError) throw Error("Synthetic open error");
          return reply("openReply", window.__popupResponse ?? { opened: true });
        }
        throw Error("Unexpected synthetic popup message");
      }
    }
  };
  for (const method of ["reload", "update", "create", "executeScript"]) chrome.tabs[method] = async (...args) => {
    window.__forbiddenTabActions.push({ method, args });
    throw Error("Popup must not drive or refresh a page");
  };
  window.close = () => { window.__closed = true; };
}

// 模拟扩展本地偏好广播；网络仅允许本地fixture源，绝不连接用户浏览器。
async function createThemeContext(browser, origin, options = { colorScheme: "dark", viewport: { width: 1440, height: 1050 } }, popupMock = {}) {
  const context = await browser.newContext(options);
  const preferences = {};
  const errors = [], foreignRequests = [];
  await context.route("**/*", route => {
    if (route.request().url().startsWith(origin + "/")) route.continue();
    else { foreignRequests.push(route.request().url()); route.abort(); }
  });
  await context.exposeBinding("__getPreferences", () => ({ ...preferences }));
  await context.exposeBinding("__setPreferences", async (_, values) => {
    const changes = {};
    for (const [key, value] of Object.entries(values)) {
      changes[key] = { oldValue: preferences[key], newValue: value };
      preferences[key] = value;
    }
    await Promise.all(context.pages().flatMap(page => page.frames().map(frame => frame.evaluate(changes => {
      window.__storageListeners?.forEach(listener => listener(changes, "local"));
    }, changes))));
  });
  await context.addInitScript(installFixtureChrome, {
    version: JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"), "utf8")).version,
    locale: options.locale ?? "en-US", popupMock
  });
  return { context, preferences, errors, foreignRequests };
}

// 本地回归定位到连续设置章节，等待 hash 处理完成再编辑控件。
async function settingsPanel(page, panel) {
  if (new URL(page.url()).hash === `#${panel}`) {
    await page.locator(`#panel-${panel}`).scrollIntoViewIfNeeded();
    return;
  }
  await page.evaluate(panel => { location.hash = panel; }, panel);
  const heading = panel === "global" ? "global-title" : panel === "about" ? "about-title" : panel === "other" ? "other-title" : ["tss","canvas","podcast"].includes(panel) ? `section-${panel}-title` : `site-${panel}-appearance-title`;
  await page.waitForFunction(heading => document.activeElement.id === heading, heading);
}
module.exports = { createFixtureServer, contrast, createThemeContext, installFixtureChrome, settingsPanel };
