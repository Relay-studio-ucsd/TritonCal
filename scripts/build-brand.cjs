// SVG 是标识唯一源文件；内联副本不需要页面资源权限或网络请求。
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const icon = fs.readFileSync(path.join(root, 'extension/icons/icon.svg'), 'utf8').trim();
const themePath = path.join(root, 'extension/shared/theme.js');
const theme = fs.readFileSync(themePath, 'utf8');
const marker = /  \/\/ BEGIN GENERATED BRAND\n[\s\S]*?  \/\/ END GENERATED BRAND/;
if (!marker.test(theme)) throw Error('Missing generated brand marker');
fs.writeFileSync(themePath, theme.replace(marker, () => `  // BEGIN GENERATED BRAND\n  const brandMark = ${JSON.stringify(icon.replace(/>\s+</g, '><'))};\n  // END GENERATED BRAND`));

// PNG 只在更改标识时用外部浏览器重建；普通打包不依赖 Playwright。
async function renderPngs() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true, ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}) });
  try {
    for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage({ deviceScaleFactor: 1, colorScheme: scheme });
      await page.addScriptTag({ content: 'globalThis.chrome={storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}};' + fs.readFileSync(themePath, 'utf8') });
      const css = await page.evaluate(() => TritonCalTheme.styles());
      for (const size of scheme === 'light' ? [16, 32, 48, 128] : [16, 32]) {
        await page.setViewportSize({ width: size, height: size });
        await page.setContent(`<style>${css}html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
        await page.screenshot({ path: path.join(root, `extension/icons/icon-${scheme === 'dark' ? 'dark-' : ''}${size}.png`), omitBackground: true });
      }
      await page.close();
    }
  } finally { await browser.close(); }
}
if (process.argv.includes('--png')) renderPngs().catch(error => { console.error(error); process.exitCode = 1; });
