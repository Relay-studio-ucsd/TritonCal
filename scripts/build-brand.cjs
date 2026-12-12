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
async function renderPngs(safari) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true, ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}) });
  try {
    for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage({ deviceScaleFactor: 1, colorScheme: scheme });
      await page.addScriptTag({ content: 'globalThis.chrome={storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}};' + fs.readFileSync(themePath, 'utf8') });
      const css = await page.evaluate(() => TritonCalTheme.styles());
      if (safari) {
        await renderAppIcons(page, css, scheme);
        await page.close();
        continue;
      }
      for (const size of scheme === 'light' ? [16, 32, 48, 128] : [16, 32]) {
        await page.setViewportSize({ width: size, height: size });
        await page.setContent(`<style>${css}html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
        await page.screenshot({ path: path.join(root, `extension/icons/icon-${scheme === 'dark' ? 'dark-' : ''}${size}.png`), omitBackground: true });
      }
      await page.close();
    }
  } finally { await browser.close(); }
}

// 仅生成原生容器图标；扩展自己的图标及工具栏配色与 Chrome 共用。
async function renderAppIcons(page, css, scheme) {
  const assets = path.join(root, 'safari/App/Assets.xcassets');
  await page.setViewportSize({ width: 1024, height: 1024 });
  await page.setContent(`<style>${css}body{margin:0;background:var(--tc-canvas)}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
  // App Store 的 iOS 主图标不能包含透明通道。
  await page.screenshot({ path: path.join(assets, 'AppIcon.appiconset', 'ios-' + scheme + '.png') });
  const pngs = await page.evaluate(async scheme => {
    const svg = document.querySelector('svg');
    for (const node of svg.querySelectorAll('[fill], [stroke]')) {
      for (const key of ['fill', 'stroke']) {
        if (node.hasAttribute(key)) node.setAttribute(key, getComputedStyle(node)[key]);
      }
    }
    svg.setAttribute('width', '1024');
    svg.setAttribute('height', '1024');
    const image = new Image();
    image.src = 'data:image/svg+xml,' + encodeURIComponent(svg.outerHTML);
    await image.decode();
    const result = {};
    // 直接光栅化，避免切换小视口时浏览器截屏带入上一帧。
    function raster(name, size, surface) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const context = canvas.getContext('2d');
      const margin = surface === 'mac' ? size * .09 : 0;
      const side = size - 2 * margin;
      if (surface) {
        context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--tc-canvas').trim();
        context.roundRect(margin, margin, side, side, margin ? side * .22 : 0);
        context.fill();
      }
      context.drawImage(image, margin, margin, side, side);
      result[name] = canvas.toDataURL().split(',')[1];
    }
    raster('Brand.imageset/' + scheme, 192);
    if (scheme === 'light') {
      for (const size of [16, 32, 64, 128, 256, 512, 1024]) raster('AppIcon.appiconset/mac-' + size, size, 'mac');
    }
    return result;
  }, scheme);
  for (const [name, data] of Object.entries(pngs)) fs.writeFileSync(path.join(assets, name + '.png'), Buffer.from(data, 'base64'));
}
if (process.argv.includes('--png') || process.argv.includes('--safari')) {
  renderPngs(process.argv.includes('--safari')).catch(error => { console.error(error); process.exitCode = 1; });
}
