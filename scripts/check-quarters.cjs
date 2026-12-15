// 虚构跨学期数据回归：无真实账号、网络或课程记录。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createFixtureServer, createThemeContext } = require('./site-theme-fixtures.cjs');
const { catalogFor, getMessage } = require('../tests/helpers/i18n.cjs');
const { server } = createFixtureServer({ tss: 'tss.ucsd.edu' }, { tss: 'fixtures/tss-export.html' });
const output = path.join(__dirname, '../out/quarters'); fs.mkdirSync(output, { recursive: true });
const courses = [
  { SmObjid: '0001', AcademicYear: '2026', AcademicSession: '002', AcademicYearText: '2026/2027', AcademicSessionText: 'Fall Quarter' },
  { SmObjid: '0002', AcademicYear: '2026', AcademicSession: '003', AcademicYearText: '2026/2027', AcademicSessionText: 'Winter Quarter' }
];
const addDays = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const rows = courses.flatMap((course, index) => {
  const row = (date, serial) => ({ EventId: `INVENTED-${index}-${serial}`, ModuleId: course.SmObjid,
    EventDate: `/Date(${Date.parse(date)})/`, StartTime: index ? 'PT14H00M00S' : 'PT09H00M00S', EndTime: index ? 'PT15H00M00S' : 'PT10H00M00S',
    EventName: `TEST-${index ? 'WINTER' : 'FALL'}-LE (001-000)`, CourseName: `Invented ${index ? 'winter' : 'fall'} course`, Room: 'Example room', EventIsExam: false });
  return [...Array.from({ length: 10 }, (_, week) => row(addDays(index ? '2027-01-04' : '2026-09-28', week * 7), week)), row(index ? '2027-03-17' : '2026-12-08', 'last')];
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}) });
  try {
    for (const locale of ['en-US', 'zh-CN']) for (const colorScheme of ['light', 'dark']) {
      const { context, errors, foreignRequests } = await createThemeContext(browser, origin, { locale, colorScheme, viewport: { width: 1366, height: 900 } });
      const t = (key, ...args) => getMessage(catalogFor(locale), key, args);
      await context.addInitScript(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); }; });
      let fail = true, reads = 0;
      await context.route('**/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?*', route => {
        reads++; return route.fulfill({ status: fail ? 503 : 200, contentType: 'application/json', body: JSON.stringify({ d: { results: courses } }) });
      });
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/tss/overview`);
      await page.waitForFunction(() => window.TritonCalParser);
      await page.evaluate(rows => {
        TritonCalParser.todayInTimezone = () => '2026-12-11';
        window.postMessage({ channel: 'tritoncal:timetable:v1', url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: rows } }) }, location.origin);
      }, rows);
      const entry = page.locator('#tritoncal-export-button'); await page.waitForFunction(() => !document.getElementById('tritoncal-export-button').disabled);
      assert.equal(reads, 0, 'capture/status do not query quarter metadata');
      await entry.click();
      const view = page.locator('#tritoncal-week-root');
      await view.getByText(t('quarterLoadError'), { exact: true }).waitFor();
      assert.equal(reads, 1); assert.equal(await view.locator('.quarter-select option').count(), 3);
      assert.equal(await view.locator('.event').count(), 1, 'Fall stays visible with failed metadata');
      assert.match(await view.locator('.event').textContent(), /TEST-FALL/);
      assert.equal(await view.locator('.range').textContent(), t('typicalRange', 1, 11), 'does not use the combined 26-week span');
      const captionSwitch = view.getByRole('switch', { name: t('showPictureCaption'), exact: true });
      const caption = view.locator('.picture-caption');
      assert.equal(await captionSwitch.isChecked(), false);
      assert.equal(await caption.count(), 0);
      const titleOnly = await view.locator('.picture-heading').boundingBox();
      await captionSwitch.click();
      assert.equal(await caption.textContent(), `${t('typical')} · ${await view.locator('.timezone-value').textContent()}`);
      assert.ok((await view.locator('.picture-heading').boundingBox()).height > titleOnly.height);
      await captionSwitch.press('Space');
      assert.equal(await caption.count(), 0);
      assert.equal((await view.locator('.picture-heading').boundingBox()).height, titleOnly.height, 'the hidden caption reserves no space');
      await page.evaluate(() => { TritonCalParser.todayInTimezone = () => '2026-12-15'; });
      await view.locator('[data-focus="ratio"]').selectOption('4:3');
      assert.match(await view.locator('.event').textContent(), /TEST-WINTER/, 'automatic quarter advances after finals');
      await page.evaluate(() => { TritonCalParser.todayInTimezone = () => '2026-12-11'; });
      const winterFallback = await view.locator('.quarter-select option').nth(1).getAttribute('value');
      await view.locator('.quarter-select').selectOption(winterFallback);
      assert.match(await view.locator('.event').textContent(), /TEST-WINTER/);
      fail = false; await view.getByRole('button', { name: t('quarterRetry'), exact: true }).click();
      await page.waitForFunction(() => document.getElementById('tritoncal-week-root').shadowRoot.querySelector('.quarter-select').selectedOptions[0].textContent.includes('Winter Quarter'));
      assert.equal(reads, 2); assert.equal(await view.locator('.quarter-select').inputValue(), JSON.stringify(['2026', '003']));
      assert.equal(await view.locator('.event').count(), 1, 'late metadata preserves selected quarter');
      await view.getByRole('button', { name: t('final'), exact: true }).click();
      assert.equal(await view.locator('.event').count(), 1); assert.match(await view.locator('.event').textContent(), /TEST-WINTER/);
      await view.locator('.quarter-select').selectOption(JSON.stringify(['2026', '002']));
      assert.equal(await view.locator('.event').count(), 1); assert.match(await view.locator('.event').textContent(), /TEST-FALL/);
      const download = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
      assert.equal((await download).suggestedFilename(), 'tritoncal-2026-2027-fall-quarter-schedule.ics');
      const calendar = fs.readFileSync(await (await download).path(), 'utf8');
      assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, 11, 'quarter selection scopes exports but finals view does not discard regular meetings');
      assert.doesNotMatch(calendar, /TEST-WINTER/);
      await view.getByRole('button', { name: t('typical'), exact: true }).click();
      await page.screenshot({ path: path.join(output, `${locale}-${colorScheme}.png`) });
      await view.locator('.quarter-select').selectOption('custom');
      await view.locator('[data-focus="date-start"]').fill('2026-09-01'); await view.locator('[data-focus="date-end"]').fill('2027-04-01');
      await view.locator('[data-focus="date-apply"]').click();
      assert.equal(await view.locator('.event').count(), 2, 'a user-selected range across quarters cannot recreate the empty 26-week filter');
      const bothDownload = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
      assert.equal((fs.readFileSync(await (await bothDownload).path(), 'utf8').match(/BEGIN:VEVENT/g) || []).length, rows.length);
      await view.locator('[data-focus="date-start"]').fill('2027-05-01'); await view.locator('[data-focus="date-apply"]').click();
      assert.equal(await view.locator('[role="alert"]:visible').textContent(), t('invalidDateRange'));
      assert.equal(await view.locator('.event').count(), 2, 'invalid edits keep the last explicitly applied range');
      await view.locator('[data-focus="date-start"]').fill('2026-09-28'); await view.locator('[data-focus="date-end"]').fill('2026-10-05');
      await view.locator('[data-focus="date-apply"]').click();
      const scopedDownload = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
      assert.equal((fs.readFileSync(await (await scopedDownload).path(), 'utf8').match(/BEGIN:VEVENT/g) || []).length, 2, 'custom endpoints are inclusive for export');
      const htmlDownload = page.waitForEvent('download'); await view.locator('[data-focus="offline"]').click();
      assert.equal((await htmlDownload).suggestedFilename(), 'tritoncal-2026-09-28-to-2026-10-05-schedule.html');
      const html = fs.readFileSync(await (await htmlDownload).path(), 'utf8'); assert.doesNotMatch(html, /TEST-WINTER/);
      await page.screenshot({ path: path.join(output, `${locale}-${colorScheme}-dates.png`) });
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(await view.locator('.quarter-select').isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(output, `${locale}-${colorScheme}-narrow.png`) });
      await page.keyboard.press('Escape'); await entry.click(); assert.equal(reads, 2, 'successful metadata is cached for this document');
      await page.setViewportSize({ width: 1366, height: 900 });
      const extra = [
        { ...rows[0], EventId: 'INVENTED-RARE', EventDate: `/Date(${Date.parse('2026-10-15')})/`, StartTime: 'PT11H00M00S', EndTime: 'PT12H00M00S', EventName: 'TEST-RARE-LE (001-000)', CourseName: 'Invented one-off course' },
        { ...rows[0], EventId: 'INVENTED-LATE', EventDate: `/Date(${Date.parse('2026-10-16')})/`, StartTime: 'PT16H30M00S', EndTime: 'PT17H30M00S', EventName: 'TEST-LATE-LE (001-000)', CourseName: 'Invented cross-midnight course' }
      ];
      await page.evaluate(rows => window.postMessage({ channel: 'tritoncal:timetable:v1', url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: rows } }) }, location.origin), [...rows, ...extra]);
      await view.locator('.quarter-select').selectOption(JSON.stringify(['2026', '002']));
      await view.getByRole('button', { name: t('exportIcs', 13), exact: true }).waitFor();
      assert.equal(await view.locator('.event').count(), 1, 'one-off courses do not satisfy half-of-weeks');
      await view.locator('[data-focus="view:week"]').click();
      async function selectWeek(number) { await view.locator('[data-focus="week-number"]').fill(String(number)); await view.locator('[data-focus="week-number"]').press('Enter'); }
      await selectWeek(4);
      assert.equal(await captionSwitch.isChecked(), false);
      await captionSwitch.click();
      assert.equal(await view.locator('.event').count(), 3, 'actual week includes both one-off courses without recurrence filtering');
      assert.equal(await view.locator('.day-title').count(), 5);
      assert.ok((await view.locator('.range').textContent()).includes('10'));
      await view.locator('[data-focus="timezone"]').selectOption('utc');
      assert.equal(await view.locator('.timezone-value').textContent(), 'UTC');
      assert.match(await caption.textContent(), /4 .* · UTC$/);
      assert.equal(await view.locator('.day-title').count(), 7, 'cross-midnight UTC fragment expands the default to weekends');
      assert.equal(await view.locator('.event').count(), 4);
      assert.equal(await view.locator('.event').filter({ hasText: 'TEST-LATE' }).count(), 2);
      const weekDownload = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
      assert.match((await weekDownload).suggestedFilename(), /-week-\d+-2026-10-12\.ics$/);
      const weekCalendar = fs.readFileSync(await (await weekDownload).path(), 'utf8');
      assert.equal((weekCalendar.match(/BEGIN:VEVENT/g) || []).length, 3, 'split display fragments export one original occurrence');
      assert.match(weekCalendar, /DTSTART;TZID=America\/Los_Angeles:20261016T163000/);
      assert.match(weekCalendar, /TEST-RARE/); assert.doesNotMatch(weekCalendar, /TEST-WINTER/);
      const weekHtmlDownload = page.waitForEvent('download'); await view.locator('[data-focus="offline"]').click();
      const weekHtml = fs.readFileSync(await (await weekHtmlDownload).path(), 'utf8'); assert.match(weekHtml, /TEST-RARE/); assert.doesNotMatch(weekHtml, /TEST-WINTER|2026-10-05/);
      const weekSvgDownload = page.waitForEvent('download'); await view.locator('[data-focus="svg"]').click();
      const weekSvg = fs.readFileSync(await (await weekSvgDownload).path(), 'utf8'); assert.match(weekSvg, /UTC/); assert.match(weekSvg, /TEST-RARE/);
      await page.screenshot({ path: path.join(output, `${locale}-${colorScheme}-actual-week-utc.png`) });
      assert.equal(await view.locator('.controls [data-focus="timezone"]').count(), 0, 'time zone is selected from the existing heading badge');
      await view.locator('[data-focus="timezone"]').selectOption('utc:-480');
      assert.equal(await view.locator('.timezone-value').textContent(), 'UTC-08:00');
      assert.match(await caption.textContent(), / · UTC-08:00$/);
      await captionSwitch.click();
      assert.equal(await caption.count(), 0);
      assert.equal(await view.locator('.timezone-value').textContent(), 'UTC-08:00');
      assert.ok((await view.locator('.event-time').allTextContents()).includes('08:00–09:00'), 'fixed UTC-8 does not apply PDT');
      await view.locator('[data-focus="timezone"]').selectOption('utc:480');
      assert.equal(await view.locator('.timezone-value').textContent(), 'UTC+08:00');
      assert.ok((await view.locator('.event-time').allTextContents()).includes('00:00–01:00'));
      await view.locator('[data-focus="timezone"]').selectOption('utc');
      await selectWeek(7);
      assert.deepEqual(await view.locator('.event-time').allTextContents(), ['17:00–18:00'], 'UTC conversion uses PST after the DST transition');
      await view.locator('.quarter-select').selectOption('custom');
      await view.locator('[data-focus="date-start"]').fill('2026-10-17'); await view.locator('[data-focus="date-end"]').fill('2026-10-17'); await view.locator('[data-focus="date-apply"]').click();
      assert.equal(await view.locator('.event').count(), 1, 'custom dates use the displayed zone, including an after-midnight fragment');
      assert.match(await view.locator('.event').textContent(), /TEST-LATE/);
      const midnightDownload = page.waitForEvent('download'); await view.locator('[data-focus="ics"]').click();
      assert.equal((fs.readFileSync(await (await midnightDownload).path(), 'utf8').match(/BEGIN:VEVENT/g) || []).length, 1);
      await view.locator('[data-focus="timezone"]').selectOption('system');
      await view.locator('.quarter-select').selectOption(JSON.stringify(['2026', '002'])); await selectWeek(1);
      assert.equal(await view.locator('.event').count(), 0); assert.equal(await view.locator('[data-focus="ics"]').isDisabled(), true);
      assert.equal(await view.locator('[data-focus="png"]').isDisabled(), true);
      await view.locator('[data-focus="nextWeek"]').click(); assert.equal(await view.locator('[data-focus="week-number"]').inputValue(), '2'); assert.equal(await view.locator('.event').count(), 1);
      await view.locator('.quarter-select').selectOption(JSON.stringify(['2026', '003']));
      assert.equal(await view.locator('[data-focus="week-number"]').inputValue(), '1', 'changing quarters resets the selected week within its own bounds');
      assert.match(await view.locator('.event').textContent(), /TEST-WINTER/);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForFunction(() => { const host = document.getElementById('tritoncal-week-root'), grid = host.shadowRoot.querySelector('.grid'); const a = grid.getBoundingClientRect(), b = grid.parentElement.getBoundingClientRect(); return a.right <= b.right + 1 && a.bottom <= b.bottom + 1; });
      assert.ok(await view.locator('.shell').evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'week controls fit a narrow window');
      await page.screenshot({ path: path.join(output, `${locale}-${colorScheme}-week-narrow.png`) });
      assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []);
      await context.close();
    }
    {
      const { context, errors, foreignRequests } = await createThemeContext(browser, origin, { locale: 'en-US', timezoneId: 'Asia/Tokyo', colorScheme: 'dark', viewport: { width: 1280, height: 800 } });
      await context.addInitScript(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function (options) { return attach.call(this, { ...options, mode: 'open' }); }; });
      await context.route('**/sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet?*', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ d: { results: courses } }) }));
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message)); await page.goto(`${origin}/tss/overview`); await page.waitForFunction(() => window.TritonCalParser);
      await page.evaluate(rows => { TritonCalParser.todayInTimezone = () => '2026-12-11'; window.postMessage({ channel: 'tritoncal:timetable:v1', url: `${location.origin}/sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet`, body: JSON.stringify({ d: { results: rows } }) }, location.origin); }, rows);
      await page.waitForFunction(() => !document.getElementById('tritoncal-export-button').disabled); await page.locator('#tritoncal-export-button').click();
      const view = page.locator('#tritoncal-week-root');
      assert.equal(await view.locator('.timezone-value').textContent(), 'Asia/Tokyo');
      assert.equal(await view.locator('[data-focus="timezone"]').inputValue(), 'system');
      await view.locator('[data-focus="view:week"]').click(); await view.locator('[data-focus="week-number"]').fill('2'); await view.locator('[data-focus="week-number"]').press('Enter');
      assert.deepEqual(await view.locator('.event-time').allTextContents(), ['01:00–02:00']);
      assert.match(await view.locator('.day-title').nth(1).textContent(), /29/);
      await view.locator('[data-focus="timezone"]').selectOption('utc'); assert.deepEqual(await view.locator('.event-time').allTextContents(), ['16:00–17:00']);
      await page.screenshot({ path: path.join(output, 'system-tokyo-to-utc.png') });
      assert.deepEqual(errors, []); assert.deepEqual(foreignRequests, []); await context.close();
    }
    console.log('Quarter/week/timezone UI passed: actual week bypasses recurrence, one-off/empty weeks, source-preserving downloads, midnight splits, PST/PDT, system Tokyo/UTC, Fall/Winter isolation, failed-read fallback, explicit retry, selection preservation, source labels, finals scope, custom date validation, quarter/date-scoped ICS and offline exports, cached reads and 390px layouts in both languages and themes.');
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
