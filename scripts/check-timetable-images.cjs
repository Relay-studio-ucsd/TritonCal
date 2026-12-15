// 课表范围、风格及真实 PNG/SVG 下载回归；仅使用虚构记录。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixtureServer, createThemeContext } = require('./site-theme-fixtures.cjs');
const { server } = createFixtureServer({ tss: 'tss.ucsd.edu' }, { tss: 'fixtures/tss-export.html' });
const output = path.join(__dirname, '../out/timetable-images'); fs.mkdirSync(output, { recursive: true });
const addDays = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const rows = Array.from({ length: 10 }, (_, week) => Array.from({ length: 7 }, (_, day) => ({
  EventId: `INVENTED-${day}`, ModuleId: '0001', EventDate: `/Date(${Date.parse(addDays('2026-09-28', week * 7 + day))})/`,
  StartTime: day % 2 ? 'PT17H00M00S' : 'PT09H30M00S', EndTime: day % 2 ? 'PT18H15M00S' : 'PT10H20M00S',
  EventName: `TEST-${day}-LE (001-000)`, CourseName: `Invented course ${day} · 中文 & <source>`, Room: `EXAMPLE ${day}`, EventIsExam: false
}))).flat();
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}) });
  try {
    for (const locale of ['en-US', 'zh-CN'].filter(value => !process.env.TRITONCAL_IMAGE_LOCALE || value === process.env.TRITONCAL_IMAGE_LOCALE)) for (const scheme of ['light', 'dark'].filter(value => !process.env.TRITONCAL_IMAGE_SCHEME || value === process.env.TRITONCAL_IMAGE_SCHEME)) {
      const { context, errors, foreignRequests } = await createThemeContext(browser, origin, { locale, timezoneId: "America/Los_Angeles", colorScheme: scheme, viewport: { width: 1366, height: 900 } });
      await context.addInitScript(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); }; });
      await context.route('**/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?*', route => route.fulfill({ contentType: 'application/json', body: '{"d":{"results":[]}}' }));
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (/Canvas2D:.*(?:readback|willReadFrequently)/.test(message.text())) errors.push(message.text());
      });
      await page.goto(`${origin}/tss/overview`); await page.waitForFunction(() => window.TritonCalParser);
      async function capture(source = rows) {
        await page.evaluate(rows => {
          TritonCalParser.todayInTimezone = () => '2026-12-11';
          window.postMessage({ channel: 'tritoncal:timetable:v1', url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: rows } }) }, location.origin);
        }, source);
      }
      await capture(); await page.waitForFunction(() => !document.getElementById('tritoncal-export-button').disabled);
      await page.locator('#tritoncal-export-button').click();
      const view = page.locator('#tritoncal-week-root');
      async function checkFrame() {
        const edges = await view.locator('.picture-frame').evaluate(frame => {
          const viewport = frame.querySelector('.picture-viewport');
          const box = frame.getBoundingClientRect(), canvas = frame.querySelector('.picture-canvas').getBoundingClientRect();
          const stage = frame.parentElement.getBoundingClientRect();
          return {
            inset: getComputedStyle(frame).boxShadow.includes('inset'),
            rounded: parseFloat(getComputedStyle(viewport).borderRadius) > 0 && getComputedStyle(viewport).overflow === 'clip',
            rim: [canvas.left - box.left, canvas.top - box.top, box.right - canvas.right, box.bottom - canvas.bottom],
            space: [box.left - stage.left, box.top - stage.top, stage.right - box.right, stage.bottom - box.bottom]
          };
        });
        assert.ok(edges.inset && edges.rounded, 'inset frame with rounded preview corners');
        assert.ok(Math.min(...edges.rim) >= 7 && Math.max(...edges.rim) - Math.min(...edges.rim) < 1, 'uniform rim on all sides');
        const icon = await view.locator('.ratio-field').evaluate(field => {
          const style = getComputedStyle(field, '::after');
          return parseFloat(style.width) / parseFloat(style.height);
        });
        const canvas = await view.locator('.picture-canvas').boundingBox();
        assert.ok(Math.abs(canvas.width / canvas.height - icon) < .01, 'aspect icon matches the visible canvas');
        const [left, top, right, bottom] = edges.space;
        assert.ok(Math.min(...edges.space) >= -1 && Math.abs(left - right) < 1 && Math.abs(top - bottom) < 1, 'frame centred and fully visible');
      }
      await checkFrame();
      await page.evaluate(() => {
        window.__imageErrors = []; window.__downloadClicks = 0;
        document.addEventListener('click', event => { if (event.target.tagName === 'A' && event.target.download) window.__downloadClicks++; }, true);
        const original = TritonCalTimetableImage.capture;
        TritonCalTimetableImage.capture = (...args) => { try { return original(...args); } catch (error) { window.__imageErrors.push(error.stack); throw error; } };
      });
      assert.equal(await view.locator('.picture-canvas').getAttribute('data-theme'), scheme, 'initial picture scheme resolves current appearance');
      assert.deepEqual(await view.locator('.theme-select option').evaluateAll(nodes => nodes.map(node => node.value)), ['light', 'dark']);
      assert.equal(await view.locator('.day-title').count(), 7); assert.equal(await view.locator('.event').count(), 7);
      assert.equal(await view.locator('[data-focus="weekdays"]').inputValue(), 'default');
      await view.locator('[data-focus="weekdays"]').selectOption('weekdays');
      assert.equal(await view.locator('.day-title').count(), 5, 'explicit Mon–Fri is respected despite weekend courses');
      await view.locator('[data-focus="weekdays"]').selectOption('default');
      assert.equal(await view.locator('[data-focus="style"]').inputValue(), 'classic');
      assert.equal(await view.locator('[data-focus="time-mode"]').inputValue(), 'compact');
      assert.ok(await view.locator('.controls').evaluate(node => getComputedStyle(node).boxShadow.includes('inset')), 'owned editor uses inset material');
      await view.locator('[data-focus="style"]').selectOption('classic');
      assert.equal(await view.locator('[data-focus="time-mode"]').inputValue(), 'compact', 'Classic initially uses compact lists');
      await view.locator('[data-focus="style"]').selectOption('fiori');
      assert.equal(await view.locator('[data-focus="time-mode"]').inputValue(), 'auto');
      assert.deepEqual(await view.locator('.hour-label').allTextContents(), Array.from({ length: 11 }, (_, i) => `${String(i + 9).padStart(2, '0')}:00`));
      await page.emulateMedia({ colorScheme: scheme === 'dark' ? 'light' : 'dark' });
      assert.equal(await view.locator('.picture-canvas').getAttribute('data-theme'), scheme, 'artifact choice is stable after initialization');
      const sitePreference = await page.evaluate(() => TritonCalSitePreferences.themePreference('tss'));
      await view.locator('.theme-select').selectOption(scheme === 'dark' ? 'light' : 'dark');
      assert.equal(await page.evaluate(() => TritonCalSitePreferences.themePreference('tss')), sitePreference, 'picture appearance cannot change TSS preference');
      const controlsColor = await view.locator('.controls').evaluate(node => getComputedStyle(node).backgroundColor);
      await view.locator('.theme-select').selectOption(scheme);
      assert.equal(await view.locator('.controls').evaluate(node => getComputedStyle(node).backgroundColor), controlsColor);
      assert.equal(await view.locator('[data-focus="ratio"]').inputValue(), '16:9');
      await view.locator('[data-focus="ratio"]').selectOption('window');
      await checkFrame();
      await view.locator('[data-focus="weekdays"]').selectOption('auto'); assert.equal(await view.locator('.day-title').count(), 7);
      await capture(rows.filter(row => /INVENTED-[13]/.test(row.EventId)));
      await page.waitForFunction(() => document.getElementById('tritoncal-week-root').shadowRoot.querySelectorAll('.event').length === 2);
      assert.equal(await view.locator('.day-title').count(), 3, 'auto trims both ends to Tue–Thu, keeping Wednesday');
      await view.locator('[data-focus="weekdays"]').selectOption('custom');
      await view.locator('[data-focus="weekday-start"]').selectOption('0'); await view.locator('[data-focus="weekday-end"]').selectOption('5');
      await capture(); await page.waitForFunction(() => document.getElementById('tritoncal-week-root').shadowRoot.querySelectorAll('.event').length === 5);
      assert.equal(await view.locator('.day-title').count(), 5, 'new data cannot override a manual range');
      await view.locator('[data-focus="weekdays"]').selectOption('full');
      await view.locator('[data-focus="time-mode"]').selectOption('full'); assert.equal(await view.locator('.hour-label').count(), 25);
      await view.locator('[data-focus="time-mode"]').selectOption('custom');
      await view.locator('[data-focus="hour-start"]').selectOption('10'); await view.locator('[data-focus="hour-end"]').selectOption('17');
      assert.equal(await view.locator('.event').count(), 4); assert.equal(await view.locator('.display-hint').count(), 1);
      assert.equal(await view.locator('.hour-label').first().textContent(), '10:00');
      assert.equal(await view.locator('.hour-label').last().textContent(), '17:00');
      if (locale === 'en-US' && scheme === 'light') {
        const pending = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
        const calendar = fs.readFileSync(await (await pending).path(), 'utf8');
        assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, rows.length, 'picture bounds cannot remove source occurrences from ICS');
      }
      await view.locator('[data-focus="hour-start"]').selectOption('23');
      assert.equal(await view.locator('.event').count(), 0);
      assert.equal(await view.locator('[data-focus="png"]').isDisabled(), true);
      assert.equal(await view.locator('[data-focus="ics"]').isEnabled(), true);
      await view.locator('[data-focus="time-mode"]').selectOption('auto');
      // 同一时间轴覆盖四档课程高度，核对新拟态卡片的文字起点和极短课程的可见性。
      await view.locator('[data-focus="style"]').selectOption('neumorphism');
      await view.locator('[data-focus="ratio"]').selectOption('16:9');
      const slots = [['15H00', '17H50'], ['17H00', '18H20'], ['18H00', '18H50'], ['11H00', '11H10']];
      await capture(rows.flatMap((row, i) => {
        const slot = slots[i % 7];
        return slot ? [{ ...row, StartTime: 'PT' + slot[0] + 'M00S', EndTime: 'PT' + slot[1] + 'M00S' }] : [];
      }));
      await view.locator('.event').nth(4).waitFor({ state: 'detached' });
      const spacing = await view.locator('.event').evaluateAll(cards => cards.map(card => {
        const title = card.querySelector('strong'), time = card.querySelector('.event-time');
        return {
          density: card.dataset.density, left: title.offsetLeft, top: title.offsetTop,
          timeLeft: time.offsetWidth ? time.offsetLeft : null,
          fits: card.scrollHeight <= card.clientHeight + 1 && title.offsetTop + title.offsetHeight <= card.clientHeight + 1
        };
      }));
      assert.deepEqual(spacing.map(card => card.density), ['full', 'medium', 'short', 'mini']);
      assert.ok(spacing.every(card => card.left === 12 && card.fits), 'all course codes share the horizontal inset and fit');
      assert.ok(spacing.slice(0, 3).every(card => card.top === 11 && card.timeLeft === card.left), 'regular cards keep full insets and aligned times');
      await view.locator('.picture-canvas').screenshot({ path: path.join(output, `${locale}-${scheme}-insets.png`) });
      await capture();
      await view.locator('.event').nth(6).waitFor();
      await view.locator('[data-focus="ratio"]').selectOption('window');
      for (const style of ['fiori', 'neumorphism', 'classic']) for (const layout of ['auto', 'compact']) {
        const previousLayout = await view.locator('[data-focus="time-mode"]').inputValue();
        await view.locator('[data-focus="style"]').selectOption(style);
        assert.equal(await view.locator('[data-focus="time-mode"]').inputValue(), previousLayout, 'style changes preserve explicit arrangements');
        await view.locator('[data-focus="time-mode"]').selectOption(layout);
        assert.equal(await view.locator('.event').count(), 7);
        assert.equal(await view.locator('.hour-label').count() > 0, layout !== 'compact');
        assert.ok(await view.locator('.event').evaluateAll(nodes => nodes.every(node => node.scrollHeight <= node.clientHeight + 1)), 'all source fields fit');
        const name = `${locale}-${scheme}-${style}-${layout}`; console.log(`Checking ${name}`);
        await view.locator('.picture-canvas').evaluate(canvas => TritonCalTimetableImage.svg(TritonCalTimetableImage.capture(canvas)));
        assert.ok(await view.locator('.grid').evaluate(node => {
          const grid = node.getBoundingClientRect(), frame = node.parentElement.getBoundingClientRect();
          return grid.left >= frame.left - 1 && grid.top >= frame.top - 1 && grid.right <= frame.right + 1 && grid.bottom <= frame.bottom + 1;
        }), 'the whole picture fits its preview without a scrollbar');
        await page.screenshot({ path: path.join(output, `${name}.png`) });
        await view.locator('.picture-canvas').screenshot({ path: path.join(output, `${name}-canvas.png`) });
        // 在网格滚动到底部后下载，仍应包含全部星期和课程，且恢复原滚动位置。
        await view.locator('.scroll').evaluate(node => { node.scrollTop = node.scrollHeight; node.scrollLeft = node.scrollWidth; });
        const oldPosition = await view.locator('.scroll').evaluate(node => [node.scrollTop, node.scrollLeft]);
        // 合成压力测试限制点击速率，避免 Chrome 每秒下载限流吞掉第十一次导航。
        await page.waitForTimeout(150);
        const preview = await view.locator('.picture-canvas').evaluate(canvas => {
          const box = canvas.getBoundingClientRect();
          return { width: box.width, height: box.height, cards: [...canvas.querySelectorAll('.event')].map(node => {
            const rect = node.getBoundingClientRect(); return [rect.left - box.left, rect.top - box.top, rect.width, rect.height];
          }) };
        });
        const pending = page.waitForEvent('download', { timeout: 5000 }); await view.locator('[data-focus="svg"]').click(); const download = await pending.catch(async error => {
          throw new Error(`${name}: ${error.message}; ${JSON.stringify(await page.evaluate(() => ({ errors: window.__imageErrors, clicks: window.__downloadClicks, alerts: [...document.getElementById('tritoncal-week-root').shadowRoot.querySelectorAll('[role=alert]')].map(node => [node.hidden, node.textContent]) })))}`);
        });
        const vector = fs.readFileSync(await download.path(), 'utf8');
        assert.equal(download.suggestedFilename(), `tritoncal-fall-2026-typical-week-${style}-${scheme}-window.svg`);
        assert.doesNotMatch(vector, /foreignObject|<image|<script|href=|INVENTED|ModuleId|EventId/);
        assert.doesNotMatch(vector, /<filter|<fe[A-Z]/, 'vector output has no rasterizing filter');
        if (style === 'neumorphism') { assert.match(vector, /<linearGradient/); assert.match(vector, /clip-path="url\(#inner-/); }
        assert.match(vector, /TEST-0/); assert.match(vector, /TEST-6/); assert.match(vector, /EXAMPLE 6/);
        const vectorText = await page.evaluate(vector => new DOMParser().parseFromString(vector, 'image/svg+xml').documentElement.textContent, vector);
        if (style !== 'classic') assert.ok(vectorText.includes('中文 & <source>'), 'source text survives wrapping and XML escaping');
        assert.deepEqual(await view.locator('.scroll').evaluate(node => [node.scrollTop, node.scrollLeft]), oldPosition);
        fs.writeFileSync(path.join(output, `${name}.svg`), vector);
        const parsed = await page.evaluate(vector => {
          const doc = new DOMParser().parseFromString(vector, 'image/svg+xml');
          return { errors: doc.querySelectorAll('parsererror').length, width: Number(doc.documentElement.getAttribute('width')), height: Number(doc.documentElement.getAttribute('height')),
            cards: [...doc.querySelectorAll('rect[data-kind="event"]')].map(node => ['x', 'y', 'width', 'height'].map(key => Number(node.getAttribute(key)))) };
        }, vector);
        assert.equal(parsed.errors, 0);
        assert.equal(parsed.width, Math.round(preview.width)); assert.equal(parsed.height, Math.round(preview.height));
        assert.equal(parsed.cards.length, preview.cards.length);
        parsed.cards.forEach((rect, index) => rect.forEach((value, axis) => assert.ok(Math.abs(value - preview.cards[index][axis]) < .02, 'export uses the preview course position and dimensions')));
        assert.doesNotMatch(vectorText, /A slot must occur|Exports include|同一时段至少出现|导出包含所选/);
        assert.doesNotMatch(vectorText, /America\/Los_Angeles|Typical week|典型周/, 'the image caption is off by default');
        assert.match(vectorText, /Fall 2026/);
        let zoomClip = null;
        if (locale === 'en-US' && style === 'neumorphism' && layout === 'compact') {
          const zoom = await context.newPage(); await zoom.setViewportSize({ width: 1200, height: 1000 });
          await zoom.setContent(`<style>body{margin:0}svg{display:block}</style>${vector}`);
          const sample = zoom.locator('svg text').filter({ hasText: 'TEST-0' }).first(); const normal = await sample.boundingBox(); const normalScale = await sample.evaluate(node => node.getScreenCTM().a);
          await zoom.locator('svg').evaluate(node => { node.setAttribute('width', Number(node.getAttribute('width')) * 4); node.setAttribute('height', Number(node.getAttribute('height')) * 4); });
          const enlarged = await sample.boundingBox(); const enlargedScale = await sample.evaluate(node => node.getScreenCTM().a);
          assert.equal(enlargedScale / normalScale, 4, 'native SVG text uses a 400% vector transform');
          assert.ok(enlarged.height > normal.height * 3.5, 'glyph outlines enlarge independently of font hinting roundoff');
          zoomClip = { x: Math.max(0, Math.floor(enlarged.x - 12)), y: Math.max(0, Math.floor(enlarged.y - 12)), width: 850, height: 240 };
          await zoom.setViewportSize({ width: Math.max(1200, Math.ceil(zoomClip.x + zoomClip.width)), height: Math.max(1000, Math.ceil(zoomClip.y + zoomClip.height)) });
          await zoom.screenshot({ path: path.join(output, `${locale}-${scheme}-svg-native-4x.png`), clip: zoomClip }); await zoom.close();
        }
        await page.waitForTimeout(150);
        const pendingPng = page.waitForEvent('download'); await view.locator('[data-focus="png"]').click(); const pngDownload = await pendingPng;
        const bytes = fs.readFileSync(await pngDownload.path()); assert.deepEqual([...bytes.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
        assert.equal(bytes.readUInt32BE(16), parsed.width * 4); assert.equal(bytes.readUInt32BE(20), parsed.height * 4);
        await pngDownload.saveAs(path.join(output, `${name}-export.png`));
        if (zoomClip) {
          const zoom = await context.newPage(); await zoom.setViewportSize({ width: 1200, height: 1000 });
          await zoom.setContent(`<style>body{margin:0}img{display:block}</style><img src="data:image/png;base64,${bytes.toString('base64')}">`);
          await zoom.locator('img').evaluate(node => node.decode());
          await zoom.setViewportSize({ width: Math.max(1200, Math.ceil(zoomClip.x + zoomClip.width)), height: Math.max(1000, Math.ceil(zoomClip.y + zoomClip.height)) });
          await zoom.screenshot({ path: path.join(output, `${locale}-${scheme}-png-native-4x.png`), clip: zoomClip }); await zoom.close();
        }
      }
      if (locale === 'en-US' && scheme === 'light') {
        await page.evaluate(() => { window.__originalPng = TritonCalTimetableImage.png; TritonCalTimetableImage.png = () => Promise.reject(new Error('invented encoding failure')); });
        await view.locator('[data-focus="png"]').click();
        await view.locator('.date-error[role="alert"]:visible').waitFor();
        assert.equal(await view.locator('[data-focus="png"]').isEnabled(), true, 'failed encoding offers a retry');
        await page.evaluate(() => { TritonCalTimetableImage.png = window.__originalPng; });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(await view.locator('.shell').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await page.waitForFunction(() => { const node = document.getElementById('tritoncal-week-root').shadowRoot.querySelector('.grid'); const a = node.getBoundingClientRect(), b = node.parentElement.getBoundingClientRect(); return a.right <= b.right + 1 && a.bottom <= b.bottom + 1; });
      await page.screenshot({ path: path.join(output, `${locale}-${scheme}-narrow.png`) });
      await view.locator('[data-focus="ratio"]').selectOption('16:9');
      await checkFrame();
      const narrow = await view.locator('.picture-canvas').boundingBox();
      assert.ok(narrow.width <= 390 && Math.abs(narrow.width / narrow.height - 16 / 9) < .001);
      const narrowDownload = page.waitForEvent('download'); await view.locator('[data-focus="svg"]').click();
      const narrowVector = fs.readFileSync(await (await narrowDownload).path(), 'utf8');
      const narrowSize = await page.evaluate(vector => { const svg = new DOMParser().parseFromString(vector, 'image/svg+xml').documentElement; return [Number(svg.getAttribute('width')), Number(svg.getAttribute('height'))]; }, narrowVector);
      assert.deepEqual(narrowSize, [1296, 729], 'a phone previews the full landscape composition at a smaller scale');
      if (locale === 'en-US' && scheme === 'light') {
        const ratio = view.locator('[data-focus="ratio"]');
        for (const preset of ['1:1', '3:4', '9:16', '4:3']) {
          await ratio.selectOption(preset);
          await checkFrame();
          if (preset === '9:16') await page.screenshot({ path: path.join(output, 'portrait-narrow.png') });
          const preview = await view.locator('.picture-canvas').boundingBox();
          const [w, h] = preset.split(':').map(Number);
          assert.ok(Math.abs(preview.width / preview.height - w / h) < .001);
        }
        const png = page.waitForEvent('download');
        await view.locator('[data-focus="png"]').click();
        const download = await png;
        assert.match(download.suggestedFilename(), /-4x3\.png$/);
        const bytes = fs.readFileSync(await download.path());
        assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [5184, 3888]);
      }
      assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
      await context.close(); console.log(`${locale}/${scheme}: range, styles, both layouts and 12 real image downloads passed`);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
