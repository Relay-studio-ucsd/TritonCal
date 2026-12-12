// 在临时 Chrome 中加载真实候选 ZIP，验证嵌套扩展页面的图标路径和 API 解码。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json'))).version;

// 仅提取本项目生成的无压缩 ZIP；拒绝越界路径及其他压缩格式。
function extractCandidate(destination) {
  const bytes = fs.readFileSync(path.join(root, `out/tritoncal-store-candidate-${version}.zip`));
  let cursor = 0, count = 0;
  while (bytes.readUInt32LE(cursor) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(cursor + 8), 0);
    const size = bytes.readUInt32LE(cursor + 18), nameSize = bytes.readUInt16LE(cursor + 26), extraSize = bytes.readUInt16LE(cursor + 28);
    const name = bytes.subarray(cursor + 30, cursor + 30 + nameSize).toString();
    assert.ok(!path.isAbsolute(name) && !name.split(/[\\/]/).includes('..'));
    const start = cursor + 30 + nameSize + extraSize;
    const file = path.join(destination, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes.subarray(start, start + size));
    cursor = start + size; count++;
  }
  assert.equal(count, 40);
  assert.equal(JSON.parse(fs.readFileSync(path.join(destination, 'manifest.json'))).version, version);
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tritoncal-action-icons-'));
  let context;
  try {
    const extension = path.join(temp, 'extension');
    extractCandidate(extension);
    context = await chromium.launchPersistentContext(path.join(temp, 'profile'), {
      headless: true, ignoreDefaultArgs: ['--disable-extensions'],
      ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}),
      args: ['--enable-unsafe-extension-debugging']
    });
    await context.route('**/*', route => route.request().url().startsWith('chrome-extension:') ? route.continue() : route.abort());
    const client = await context.browser().newBrowserCDPSession();
    const { id } = await client.send('Extensions.loadUnpacked', { path: extension });
    const errors = [];
    await context.addInitScript(() => {
      if (!globalThis.chrome?.action?.setIcon) return;
      window.__actionIconCalls = [];
      const setIcon = chrome.action.setIcon.bind(chrome.action);
      chrome.action.setIcon = details => {
        const call = { paths: details.path, done: false };
        window.__actionIconCalls.push(call);
        return setIcon(details).then(() => { call.done = true; }, error => { call.error = error.message; throw error; });
      };
    });
    for (const file of ['popup/popup.html', 'options/options.html']) {
      const page = await context.newPage();
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('pageerror', error => errors.push(error.message));
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.goto(`chrome-extension://${id}/${file}`);
      for (const scheme of ['dark', 'light', 'dark']) {
        await page.emulateMedia({ colorScheme: scheme });
        const prefix = scheme === 'dark' ? 'icon-dark' : 'icon';
        await page.waitForFunction(prefix => {
          const call = window.__actionIconCalls?.at(-1);
          return call?.done && call.paths[16].endsWith(`/icons/${prefix}-16.png`);
        }, prefix);
        const calls = await page.evaluate(() => window.__actionIconCalls);
        for (const call of calls) {
          assert.equal(call.error, undefined);
          for (const size of [16, 32]) {
            const url = new URL(call.paths[size]);
            assert.equal(url.protocol, 'chrome-extension:');
            assert.equal(url.hostname, id);
            assert.match(url.pathname, new RegExp(`^/icons/icon-(dark-)?${size}\\.png$`));
          }
        }
      }
      await page.close();
      console.log(`${file}: installed-package light/dark icons decoded by the real action API; no popup/options-relative paths.`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
