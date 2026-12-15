// 从当前源码和虚构课程生成商店材料；使用外部 Playwright，不增加项目依赖。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixtureServer, createThemeContext } = require('./site-theme-fixtures.cjs');
const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'extension/manifest.json')));
const listing = JSON.parse(fs.readFileSync(path.join(root, 'store/listing.json')));
const output = path.join(root, 'out/store', manifest.version);
const { server } = createFixtureServer({ tss: 'tss.ucsd.edu' }, { tss: 'fixtures/tss-export.html' });
const courses = [
  ['CSE-101', 'Design and Analysis of Algorithms', 'CENTR 115', [0, 2, 4], 9, 50],
  ['MATH-183', 'Statistical Methods', 'HSS 4025', [1, 3], 10, 80],
  ['LIGN-101', 'Introduction to Linguistics', 'CENTR 109', [0, 2, 4], 13, 50],
  ['CSE-21', 'Mathematics for Algorithms', 'SOLIS 104', [1, 3], 14, 80]
];
const rows = courses.flatMap(([code, title, room, days, hour, minutes], module) => Array.from({ length: 10 }, (_, week) => days.map(day => ({
  EventId: `INVENTED-${module}-${day}`, ModuleId: String(module + 1),
  EventDate: `/Date(${Date.parse('2026-09-28') + (week * 7 + day) * 86400000})/`,
  StartTime: `PT${hour}H00M00S`, EndTime: `PT${hour + Math.floor(minutes / 60)}H${minutes % 60}M00S`,
  EventName: `${code}-LE (001-000)`, CourseName: title, Room: room, EventIsExam: false
})))).flat(2);

// 校验清单与权限说明，防止静态上架文案落后于安装包。
function writeCopy() {
  fs.mkdirSync(output, { recursive: true });
  assert.ok(listing.reviewerNotes.length <= 500, 'reviewer instructions must fit the dashboard field');
  assert.deepEqual([...manifest.permissions].sort(), Object.keys(listing.permissions).filter(key => key !== 'contentScriptMatches').sort());
  const hosts = [...new Set(manifest.content_scripts.flatMap(entry => entry.matches).map(pattern => new URL(pattern).hostname))].sort();
  assert.equal(hosts.length, 16);
  const metadata = { version: manifest.version, ...listing, hosts };
  metadata.privacy = metadata.privacy.replace('{version}', manifest.version);
  for (const [locale, copy] of Object.entries(listing.locales)) {
    const messages = JSON.parse(fs.readFileSync(path.join(root, `extension/_locales/${locale}/messages.json`)));
    assert.ok(messages.description.message.length <= 132);
    metadata.locales[locale] = { name: messages.name.message, shortDescription: messages.description.message, ...copy };
    fs.writeFileSync(path.join(output, `listing-${locale}.txt`), `${messages.name.message}\n\n${messages.description.message}\n\n${copy.description}\n`);
  }
  fs.writeFileSync(path.join(output, 'submission.json'), JSON.stringify(metadata, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'reviewer-notes.txt'), listing.reviewerNotes + '\n');
  fs.copyFileSync(path.join(root, 'extension/icons/icon-128.png'), path.join(output, 'icon-128.png'));
}

(async () => {
  writeCopy();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}) });
    for (const locale of ['en', 'zh_CN']) for (const scheme of ['light', 'dark']) {
      const directory = path.join(output, locale); fs.mkdirSync(directory, { recursive: true });
      const { context, errors, foreignRequests } = await createThemeContext(browser, origin, {
        locale: locale === 'en' ? 'en-US' : 'zh-CN', timezoneId: 'America/Los_Angeles', colorScheme: scheme,
        viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1
      });
      await context.addInitScript(() => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); };
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await context.route('**/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?*', route => route.fulfill({ contentType: 'application/json', body: '{"d":{"results":[]}}' }));
      await page.goto(`${origin}/tss/overview`);
      await page.waitForFunction(() => window.TritonCalParser);
      await page.evaluate(rows => {
        TritonCalParser.todayInTimezone = () => '2026-10-12';
        window.postMessage({ channel: 'tritoncal:timetable:v1', url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: rows } }) }, location.origin);
      }, rows);
      await page.locator('#tritoncal-export-button:not([disabled])').click();
      const view = page.locator('#tritoncal-week-root');
      const brand = await view.locator('.brand-mark svg').evaluate(svg => {
        const luminance = node => getComputedStyle(node).fill.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
          const n = value / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
        }).reduce((sum, n, index) => sum + n * [.2126, .7152, .0722][index], 0);
        return { paper: luminance(svg.querySelector('rect')), trident: luminance(svg.querySelector('path:last-child')) };
      });
      assert.ok(scheme === 'dark' ? brand.paper < .12 : brand.paper > .6, 'brand paper follows the resolved interface scheme');
      assert.ok((Math.max(brand.paper, brand.trident) + .05) / (Math.min(brand.paper, brand.trident) + .05) >= 3, 'trident remains distinct from the calendar paper');
      for (const style of scheme === 'light' ? ['classic'] : ['fiori', 'neumorphism']) {
        await view.locator('[data-focus="style"]').selectOption(style);
        await view.locator('.event').first().waitFor();
        // 避免焦点框截断。新拟态截图展示导出按钮，另外两张展示学期与画面范围。
        await view.locator('.picture-title').click();
        await view.locator('.controls').evaluate((panel, downloads) => {
          panel.scrollTop = downloads ? panel.scrollHeight : 0;
        }, style === 'neumorphism');
        await page.screenshot({ path: path.join(directory, `timetable-${style}-${scheme}.png`), animations: 'disabled' });
      }
      const settings = await context.newPage();
      settings.on('pageerror', error => errors.push(error.message));
      await settings.goto(`${origin}/extension/options/options.html`);
      await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === 'true');
      await settings.screenshot({ path: path.join(directory, `settings-${scheme}.png`), animations: 'disabled' });
      assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
      await context.close();
    }
    console.log(`Prepared ${output}: English/Chinese copy, privacy/permission fields, reviewer notes, icon and five 1280×800 screenshots per locale.`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
