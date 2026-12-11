const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { chromeFor } = require("./helpers/i18n.cjs");

const root = path.join(__dirname, "../extension");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

// 列出 extension/ 下全部脚本，供跨模块引用检查。
function scriptFiles(folder = root) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return scriptFiles(full);
    return entry.name.endsWith(".js") ? [path.relative(root, full)] : [];
  });
}

function createContext(href = "https://tss.ucsd.edu/fiori#YStudent-Overview") {
  const attributes = new Map();
  return vm.createContext({
    chrome: { ...chromeFor(), runtime: { onMessage: { addListener() {} } } },
    Intl, Date, Math, String, Number, Set, Map, JSON, URL, TextEncoder,
    window: { addEventListener() {} },
    location: { href },
    document: { body: null, documentElement: { setAttribute: (name, value) => attributes.set(name, value), removeAttribute: name => attributes.delete(name), getAttribute: name => attributes.get(name) }, addEventListener() {} }
  });
}

test("隔离环境脚本按清单顺序加载，所有 globalThis.TritonCal* 引用都存在", () => {
  const scripts = manifest.content_scripts.filter(script => script.world !== "MAIN").flatMap(script => script.js);
  const context = createContext();
  for (const file of scripts) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });

  for (const file of scriptFiles()) {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    for (const [, module, member] of source.matchAll(/globalThis\.(TritonCal\w+)\.(\w+)/g)) {
      assert.notEqual(context[module]?.[member], undefined, `${file}: ${module}.${member}`);
    }
    for (const [, names, module] of source.matchAll(/const \{([^}]+)\} = globalThis\.(TritonCal\w+)/g)) {
      for (const name of names.split(",").map(part => part.trim())) {
        assert.notEqual(context[module]?.[name], undefined, `${file}: ${module}.${name}`);
      }
    }
  }
});

test("each isolated-world entry loads independently, including the standalone frame theme", () => {
  for (const entry of manifest.content_scripts.filter(script => script.world !== "MAIN")) {
    for (const match of entry.matches) {
      const context = createContext(match.replace(/\*$/, "any/nested/application"));
      for (const file of entry.js) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
      assert.ok(context.TritonCalTheme);
      if (entry.all_frames) {
        assert.ok(context.TritonCalSiteTheme);
        assert.ok(context.TritonCalSitePreferences);
        assert.equal(context.TritonCalParser, undefined);
        assert.equal(context.TritonCalWeekView, undefined);
        assert.equal(context.document.documentElement.getAttribute("data-tritoncal-site-theme"), context.TritonCalTheme.resolved(), match);
      }
    }
  }
});
