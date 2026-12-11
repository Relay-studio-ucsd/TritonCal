// 使用合成站点控件验证五组主题；不访问真实站点或个人浏览器资料。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const tssOnly = process.argv.includes("--tss-only");
const { createFixtureServer, contrast, createThemeContext, settingsPanel } = require("./site-theme-fixtures.cjs");
const { server, htmlFor } = createFixtureServer({ tss: "tss.ucsd.edu", canvas: "canvas.ucsd.edu", podcast: "podcast.ucsd.edu", sso: "a5.ucsd.edu", campus: "students.ucsd.edu" });

(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({
      ...(process.env.TRITONCAL_CHROME ? { executablePath: process.env.TRITONCAL_CHROME } : {}), headless: true,
      // 弹窗与页面必须同时更新；后台标签节流会让真实存储广播的断言失去时序。
      args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
    });
    const { context, preferences, errors, foreignRequests } = await createThemeContext(browser, origin);
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    const output = path.join(root, "out/tss-theme");
    fs.mkdirSync(output, { recursive: true });
    await page.goto(`${origin}/fiori#overview`);
    await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    const darkSurface = await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor);
    assert.notEqual(darkSurface, "rgb(255, 255, 255)");
    const shellActions = ["sample-shell-back", "sample-shell-search", "sample-shell-notifications"];
    const newControlPaints = () => page.evaluate(() => {
      const arrow = getComputedStyle(document.getElementById("sample-popover-arrow"), "::after");
      const scroll = document.getElementById("sample-scroll-host");
      const gridCell = document.getElementById("sample-grid-selector"), gridBox = getComputedStyle(gridCell, "::after");
      return {
        solidHeader: getComputedStyle(document.getElementById("sample-solid-header")).backgroundColor,
        planningLegend: { header: getComputedStyle(document.getElementById("sample-planning-legend-title")).color, symbols: ["today", "selected"].map(id => { const node = document.getElementById(`sample-planning-${id}-key`), style = getComputedStyle(node), rect = node.getBoundingClientRect(); return { background: style.backgroundColor, border: style.borderColor, borderWidth: style.borderWidth, size: [rect.width, rect.height] }; }) },
        planningDetails: (() => { const row = getComputedStyle(document.getElementById("sample-planning-row")), line = getComputedStyle(document.getElementById("sample-now-line"), "::after"), now = document.getElementById("sample-month-now"), marker = getComputedStyle(now); return { row: { border: row.borderBottomColor, width: row.borderBottomWidth, style: row.borderBottomStyle }, time: ["sample-now-time", "sample-now-ampm"].map(id => getComputedStyle(document.getElementById(id)).color), line: { colour: line.borderTopColor, width: line.borderTopWidth, style: line.borderTopStyle, content: line.content, widthPx: line.width, height: line.height }, month: ["sample-month-day", "sample-month-weekend", "sample-month-week"].map(id => { const node = document.getElementById(id), style = getComputedStyle(node); return { background: style.backgroundColor, colour: style.color }; }), dayNumber: getComputedStyle(document.getElementById("sample-month-number")).color, today: { border: marker.borderColor, width: marker.borderWidth, style: marker.borderStyle, geometry: [now.getBoundingClientRect().width, now.getBoundingClientRect().height] } }; })(),
        planning: { layers: ["shell", "column", "calendar", "header", "blockers", "grid", "time", "weekend"].map(id => { const node = document.getElementById(`sample-planning-${id}`), style = getComputedStyle(node); return { background: style.backgroundColor, colour: style.color }; }), event: (() => { const style = getComputedStyle(document.getElementById("sample-planning-event")); return { background: style.backgroundColor, border: style.borderLeftColor, colour: style.color }; })() },
        homeDecorations: { legend: Array.from(document.querySelectorAll(".sapUiUnifiedLegendSquare")).map(node => ({ background: getComputedStyle(node).backgroundColor, border: getComputedStyle(node).borderColor })), navigationFilter: getComputedStyle(document.getElementById("sample-navigation-icon")).filter, ordinaryImageFilter: getComputedStyle(document.getElementById("brand-image")).filter },
        calendarPickers: { backgrounds: ["sample-month-picker", "sample-year-picker"].map(id => getComputedStyle(document.getElementById(id)).backgroundColor), weekdayBorder: getComputedStyle(document.getElementById("sample-weekday")).borderColor, sizes: ["sample-month-picker", "sample-year-picker"].map(id => { const rect = document.getElementById(id).getBoundingClientRect(); return [rect.width, rect.height]; }) },
        objectIcon: { background: getComputedStyle(document.getElementById("sample-object-icon")).backgroundColor, glyph: getComputedStyle(document.querySelector("#sample-object-icon .sapFAvatarTypeIcon")).color },
        scrollbar: getComputedStyle(scroll).scrollbarColor,
        dialogScrollbar: getComputedStyle(document.getElementById("sample-dialog-scroll")).scrollbarColor,
        virtualScrollbar: { container: getComputedStyle(document.getElementById("sample-grid-scroll-container")).backgroundColor, bar: getComputedStyle(document.getElementById("sample-grid-scrollbar")).backgroundColor, pseudo: getComputedStyle(document.getElementById("sample-grid-scrollbar"), "::-webkit-scrollbar").backgroundColor, containerWidth: document.getElementById("sample-grid-scroll-container").getBoundingClientRect().width, barWidth: document.getElementById("sample-grid-scrollbar").getBoundingClientRect().width },
        corner: getComputedStyle(scroll, "::-webkit-scrollbar-corner").backgroundColor,
        thumbBorder: getComputedStyle(scroll, "::-webkit-scrollbar-thumb").borderColor,
        arrow: { background: arrow.backgroundColor, border: arrow.borderColor, width: arrow.width, height: arrow.height, transform: arrow.transform, content: arrow.content },
        tree: ["open", "closed", "leaf"].map(id => { const style = getComputedStyle(document.getElementById(`sample-tree-${id}`), "::before"); return { content: style.content, color: style.color }; }),
        inputIcon: { parent: getComputedStyle(document.getElementById("sample-input-icon")).color, glyph: getComputedStyle(document.getElementById("sample-input-icon"), "::before").color },
        statuses: ["success", "warning", "error", "information"].map(id => { const style = getComputedStyle(document.getElementById(`sample-status-${id}`)); return { color: style.color, shadow: style.textShadow }; }),
        slider: { text: getComputedStyle(document.getElementById("sample-slider-label")).color, tick: getComputedStyle(document.getElementById("sample-slider-tick")).backgroundColor, value: document.getElementById("sample-slider").value },
        grid: { row: getComputedStyle(document.getElementById("sample-grid-row")).backgroundColor, dummy: getComputedStyle(document.getElementById("sample-grid-dummy")).backgroundColor, header: getComputedStyle(document.getElementById("sample-grid-scroll-header")).backgroundColor, checked: gridCell.getAttribute("aria-selected"), box: { background: gridBox.backgroundColor, colour: gridBox.color, border: gridBox.borderColor, content: gridBox.content, width: gridBox.width, height: gridBox.height } }
      };
    });
    const darkNewControls = await newControlPaints();
    assert.equal(darkNewControls.solidHeader, darkSurface);
    assert.deepEqual(darkNewControls.planningLegend, { header: "rgb(237, 242, 247)", symbols: [{ background: darkSurface, border: "rgb(230, 168, 255)", borderWidth: "2px", size: [16, 16] }, { background: "rgb(39, 54, 123)", border: "rgb(117, 140, 164)", borderWidth: "1px", size: [16, 16] }] }, "the Today key matches the readable marker, while the distinct Selected key retains its original colours and shape");
    assert.ok(await contrast(page.locator("#sample-planning-legend-title")) >= 4.5);
    assert.deepEqual(darkNewControls.planningDetails.row, { border: "rgb(54, 71, 89)", width: "1px", style: "solid" }, "hour grid lines keep their dimensions without white glare");
    assert.deepEqual(darkNewControls.planningDetails.time, Array(2).fill("rgb(230, 168, 255)"));
    assert.deepEqual(darkNewControls.planningDetails.line, { colour: "rgb(230, 168, 255)", width: "2px", style: "solid", content: '""', widthPx: "80px", height: "0px" });
    assert.deepEqual(darkNewControls.planningDetails.month.map(layer => layer.background), [darkSurface, "rgb(39, 52, 66)", "rgb(39, 52, 66)"], "month cells and week-number gutters require separate painting from the hour grid");
    assert.equal(darkNewControls.planningDetails.dayNumber, "rgb(237, 242, 247)");
    assert.equal(darkNewControls.planningDetails.today.border, "rgb(230, 168, 255)");
    for (const id of ["sample-now-time", "sample-now-ampm", "sample-month-number", "sample-month-week"]) assert.ok(await contrast(page.locator(`#${id}`)) >= 4.5, `${id}: calendar labels remain readable`);
    assert.deepEqual(darkNewControls.planning.layers.map(layer => layer.background), ["rgb(20, 27, 36)", "rgb(20, 27, 36)", darkSurface, "rgb(39, 52, 66)", "rgb(39, 52, 66)", darkSurface, "rgb(39, 52, 66)", "rgb(39, 52, 66)"], "SinglePlanningCalendar paints its own grid, all-day band, axis and weekend surfaces");
    assert.deepEqual(darkNewControls.planning.event, { background: "rgb(86, 59, 0)", border: "rgb(213, 130, 21)", colour: "rgb(255, 255, 255)" }, "calendar chrome must not recolour a coded event");
    for (const id of ["header", "blockers", "grid", "time", "weekend"]) assert.ok(await contrast(page.locator(`#sample-planning-${id}`)) >= 4.5, `planning ${id}: readable text over the actual inherited surface`);
    assert.deepEqual(darkNewControls.calendarPickers.backgrounds, [darkSurface, darkSurface], "picker padding must not expose a white rectangle between dark month/year cells");
    assert.equal(darkNewControls.calendarPickers.weekdayBorder, "rgb(54, 71, 89)");
    assert.deepEqual(darkNewControls.homeDecorations, { legend: Array(2).fill({ background: darkSurface, border: "rgb(54, 71, 89)" }), navigationFilter: "brightness(0) invert(0.9)", ordinaryImageFilter: "none" }, "legend framing and the exact navigation pictogram adapt without filtering ordinary artwork");
    assert.equal(await page.locator("#sample-navigation-icon").evaluate(node => node.complete && node.naturalWidth === 48), true, "the synthetic icon route supplies real image pixels");
    assert.deepEqual(darkNewControls.objectIcon, { background: "rgb(39, 52, 66)", glyph: "rgb(157, 204, 255)" }, "non-photo object icon uses a dark surface");
    assert.equal(darkNewControls.scrollbar, "rgb(82, 102, 123) rgb(20, 27, 36)", "explicit UI5 scrollbar track must not stay white");
    assert.equal(darkNewControls.dialogScrollbar, darkNewControls.scrollbar, "dialog and page scrollers inherit the same dark track");
    assert.deepEqual(darkNewControls.virtualScrollbar, { container: "rgb(20, 27, 36)", bar: "rgb(20, 27, 36)", pseudo: "rgb(20, 27, 36)", containerWidth: 17, barWidth: 16 }, "virtual table-scrollbar hosts need their own dark paint without changing width");
    assert.equal(darkNewControls.corner, "rgb(20, 27, 36)");
    assert.equal(darkNewControls.thumbBorder, "rgb(20, 27, 36)");
    assert.equal(darkNewControls.arrow.background, darkSurface, "the popup arrow is painted independently of the popup body");
    assert.equal(darkNewControls.arrow.border, "rgb(54, 71, 89)");
    assert.deepEqual(darkNewControls.tree.map(icon => icon.color), Array(3).fill("rgb(157, 204, 255)"));
    assert.deepEqual(darkNewControls.tree.map(icon => icon.content), ['"▾"', '"▸"', "none"], "open/closed glyphs and the empty leaf remain unchanged");
    assert.equal(darkNewControls.inputIcon.glyph, darkNewControls.inputIcon.parent, "input glyph inherits its readable icon colour");
    assert.deepEqual(darkNewControls.statuses.map(state => state.shadow), Array(4).fill("none"), "semantic statuses have no white halo");
    assert.equal(new Set(darkNewControls.statuses.map(state => state.color)).size, 4, "status colours retain their separate meanings");
    await page.locator("#sample-input-icon").hover();
    const hoveredInput = (await newControlPaints()).inputIcon;
    assert.equal(hoveredInput.glyph, hoveredInput.parent, "value-help caret remains readable on hover");
    await page.locator("h1").hover();
    assert.deepEqual(darkNewControls.slider, { text: "rgb(189, 202, 216)", tick: "rgb(85, 107, 129)", value: "4" }, "slider text is readable without recolouring ticks or changing the value");
    assert.ok(await contrast(page.locator("#sample-slider-label")) >= 4.5);
    assert.equal(darkNewControls.grid.row, darkSurface);
    assert.equal(darkNewControls.grid.dummy, darkSurface, "unpopulated table cells must not leave a large white filler");
    assert.equal(darkNewControls.grid.header, "rgb(39, 52, 66)");
    assert.deepEqual(darkNewControls.grid.box, { background: "rgb(23, 33, 44)", colour: "rgb(157, 204, 255)", border: "rgb(82, 102, 123)", content: '""', width: "16px", height: "16px" });
    await page.locator("#sample-grid-dummy").hover();
    assert.equal((await newControlPaints()).grid.dummy, "rgb(48, 67, 86)");
    await page.locator("#sample-grid-selector").click();
    const checkedGrid = (await newControlPaints()).grid;
    assert.equal(checkedGrid.checked, "true");
    assert.equal(checkedGrid.row, "rgb(37, 65, 95)"); assert.equal(checkedGrid.dummy, checkedGrid.row);
    assert.deepEqual(checkedGrid.box, { background: "rgb(37, 65, 95)", colour: "rgb(237, 242, 247)", border: "rgb(157, 204, 255)", content: '"✓"', width: "16px", height: "16px" }, "selection keeps the original glyph and dimensions");
    await page.locator("#sample-grid-selector").press("Enter"); await page.locator("h1").hover();
    assert.equal((await newControlPaints()).grid.checked, "false");
    assert.equal(await page.locator("#sample-grid-status").textContent(), "2 synthetic selections");
    const resetShellActions = async () => {
      await page.evaluate(() => { for (const node of document.querySelectorAll(".fixture-shell-actions [aria-expanded]")) node.setAttribute("aria-expanded", "false"); document.activeElement?.blur(); });
      await page.locator("h1").hover();
    };
    const shellInnerPaint = id => page.locator(`#${id} .sapUshellShellHeadItmCntnt`).evaluate(node => ({ background: getComputedStyle(node).backgroundColor, colour: getComputedStyle(node).color, border: getComputedStyle(node).borderColor }));
    for (const id of shellActions) {
      await resetShellActions();
      assert.equal((await shellInnerPaint(id)).background, "rgba(0, 0, 0, 0)");
      await page.locator(`#${id}`).hover();
      assert.equal((await shellInnerPaint(id)).background, "rgb(48, 67, 86)", `${id}: hover checks the inner icon surface, not only the outer action`);
      assert.ok(await contrast(page.locator(`#${id} .sapUshellShellHeadItmCntnt`)) >= 4.5);
      await resetShellActions(); await page.keyboard.press("Tab"); await page.locator(`#${id}`).focus();
      assert.equal(await page.locator(`#${id}`).evaluate(node => node.matches(":focus-visible")), true);
      assert.equal((await shellInnerPaint(id)).background, "rgb(48, 67, 86)", `${id}: keyboard focus stays dark`);
    }
    await resetShellActions(); await page.locator("#sample-shell-search").click();
    await page.locator("h1").hover();
    assert.equal(await page.locator("#sample-shell-search").getAttribute("aria-expanded"), "true");
    assert.equal((await shellInnerPaint("sample-shell-search")).background, "rgb(48, 67, 86)", "expanded action stays dark after the pointer leaves");
    await page.locator("#sample-shell-search").press("Enter");
    assert.equal(await page.locator("#sample-shell-search").getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator("#sample-shell-action-status").textContent(), "2 synthetic shell actions", "click and keyboard handlers remain active");
    await resetShellActions();
    const assertOriginalNewControls = async label => {
      await page.bringToFront(); await resetShellActions();
      const paints = await newControlPaints();
      assert.equal(paints.solidHeader, "rgb(255, 255, 255)", `${label}: original solid header`);
      assert.deepEqual(paints.planningLegend, { header: "rgb(19, 30, 41)", symbols: [{ background: "rgb(255, 255, 255)", border: "rgb(161, 0, 194)", borderWidth: "2px", size: [16, 16] }, darkNewControls.planningLegend.symbols[1]] }, `${label}: original legend title and Today key return`);
      assert.deepEqual(paints.planningDetails, { row: { border: "rgb(229, 229, 229)", width: "1px", style: "solid" }, time: Array(2).fill("rgb(161, 0, 194)"), line: { ...darkNewControls.planningDetails.line, colour: "rgb(161, 0, 194)" }, month: [{ background: "rgb(255, 255, 255)", colour: "rgb(19, 30, 41)" }, { background: "rgb(245, 246, 247)", colour: "rgb(19, 30, 41)" }, { background: "rgb(255, 255, 255)", colour: "rgb(19, 30, 41)" }], dayNumber: "rgb(19, 30, 41)", today: { ...darkNewControls.planningDetails.today, border: "rgb(161, 0, 194)" } }, `${label}: grid and current-time marker geometry remain intact with original colours`);
      assert.deepEqual(paints.planning.layers.map(layer => layer.background), ["rgb(245, 246, 247)", "rgb(255, 255, 255)", "rgb(255, 255, 255)", "rgb(255, 255, 255)", "rgb(245, 246, 247)", "rgb(255, 255, 255)", "rgb(245, 246, 247)", "rgb(245, 246, 247)"], `${label}: SinglePlanningCalendar's original neutral layers return`);
      assert.deepEqual(paints.planning.event, darkNewControls.planning.event, `${label}: coded event colours are preserved`);
      assert.deepEqual(paints.calendarPickers, { backgrounds: Array(2).fill("rgb(255, 255, 255)"), weekdayBorder: "rgb(255, 255, 255)", sizes: darkNewControls.calendarPickers.sizes }, `${label}: picker geometry stays unchanged and original colours return`);
      assert.deepEqual(paints.homeDecorations, { legend: Array(2).fill({ background: "rgb(255, 255, 255)", border: "rgb(189, 202, 216)" }), navigationFilter: "none", ordinaryImageFilter: "none" }, `${label}: original legend framing and pictogram are restored`);
      assert.deepEqual(paints.objectIcon, { background: "rgb(209, 239, 255)", glyph: "rgb(0, 59, 101)" });
      assert.equal(paints.scrollbar, "rgb(123, 145, 168) rgb(255, 255, 255)", `${label}: original scrollbar colours`);
      assert.equal(paints.dialogScrollbar, paints.scrollbar);
      assert.deepEqual(paints.virtualScrollbar, { container: "rgb(255, 255, 255)", bar: "rgb(255, 255, 255)", pseudo: "rgb(255, 255, 255)", containerWidth: 17, barWidth: 16 });
      assert.equal(paints.corner, "rgb(255, 255, 255)");
      assert.equal(paints.thumbBorder, "rgb(255, 255, 255)");
      assert.deepEqual(paints.arrow, { ...darkNewControls.arrow, background: "rgb(255, 255, 255)", border: "rgb(204, 204, 204)" }, `${label}: arrow shape remains intact`);
      assert.deepEqual(paints.tree.map(icon => icon.content), darkNewControls.tree.map(icon => icon.content));
      assert.deepEqual(paints.tree.map(icon => icon.color), Array(3).fill("rgb(19, 30, 41)"));
      assert.equal(paints.inputIcon.glyph, "rgb(39, 54, 123)", `${label}: original input glyph colour`);
      assert.ok(paints.statuses.every(state => state.shadow !== "none"), `${label}: original status shadows are restored`);
      assert.deepEqual(paints.slider, { text: "rgb(85, 107, 130)", tick: "rgb(85, 107, 129)", value: "4" });
      assert.equal(paints.grid.row, "rgb(255, 255, 255)"); assert.equal(paints.grid.dummy, "rgb(255, 255, 255)");
      assert.equal(paints.grid.header, "rgb(255, 255, 255)");
      assert.equal(paints.grid.box.background, "rgb(255, 255, 255)");
      assert.equal(paints.grid.box.content, '""');
      for (const id of shellActions) {
        await page.locator(`#${id}`).hover();
        assert.equal((await shellInnerPaint(id)).background, "rgb(255, 255, 255)", `${label}: original ${id} inner hover`);
      }
      await resetShellActions();
    };
    const panelHeaderColours = () => page.locator("#sample-panel-header").evaluate(node => {
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, text: style.color, border: style.borderBottomColor };
    });
    const originalPanelHeader = { background: "rgb(255, 255, 255)", text: "rgb(51, 51, 51)", border: "rgb(221, 221, 221)" };
    assert.deepEqual(await panelHeaderColours(), { background: darkSurface, text: "rgb(237, 242, 247)", border: "rgb(54, 71, 89)" }, "personal-details panel header must not retain a white background");
    assert.ok(await contrast(page.locator("#sample-panel-header")) >= 4.5, "personal-details panel header text remains readable");
    const academicSurfaces = () => page.evaluate(() => ({
      gradients: ["sample-anchor-left", "sample-anchor-right"].map(id => getComputedStyle(document.getElementById(id)).backgroundImage),
      rows: ["sample-responsive-subrow", "sample-responsive-subrow-muted"].map(id => {
        const style = getComputedStyle(document.getElementById(id));
        return { background: style.backgroundColor, border: `${style.borderLeftWidth} ${style.borderLeftStyle} ${style.borderLeftColor}` };
      })
    }));
    const originalAcademicSurfaces = {
      gradients: ["linear-gradient(to right, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 75%, rgba(0, 0, 0, 0) 100%)", "linear-gradient(to right, rgba(0, 0, 0, 0) 0%, rgb(255, 255, 255) 25%, rgb(255, 255, 255) 100%)"],
      rows: ["rgb(255, 255, 255)", "rgb(234, 236, 238)"].map(background => ({ background, border: "4px solid rgb(48, 145, 76)" }))
    };
    const darkAcademicSurfaces = {
      gradients: originalAcademicSurfaces.gradients.map(image => image.replaceAll("rgb(255, 255, 255)", darkSurface)),
      rows: originalAcademicSurfaces.rows.map(row => ({ ...row, background: darkSurface }))
    };
    assert.deepEqual(await academicSurfaces(), darkAcademicSurfaces, "academic-history overflow fades and responsive rows are dark while fade direction and semantic borders remain intact");
    for (const id of ["sample-responsive-subrow", "sample-responsive-subrow-muted"]) {
      await page.locator(`#${id}`).hover();
      for (const selector of [`#${id}`, `#${id} td`]) assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)", `${selector}: responsive-row hover stays dark`);
      assert.equal(await page.locator(`#${id}`).evaluate(node => getComputedStyle(node).borderLeftColor), "rgb(48, 145, 76)", "hover preserves the semantic status border");
    }
    await page.locator("h1").hover();
    assert.deepEqual(await academicSurfaces(), darkAcademicSurfaces, "responsive rows return to their dark surfaces after hover");
    const columnHeader = page.locator("#sample-active-column-header");
    const columnHeaderColours = () => columnHeader.evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color }));
    const originalColumnHeader = { background: "rgba(0, 0, 0, 0)", text: "rgb(51, 51, 51)" };
    const clearColumnHeaderState = async () => { await columnHeader.evaluate(node => node.blur()); await page.locator("h1").hover(); };
    const focusColumnHeader = async () => { await page.keyboard.press("Tab"); await columnHeader.focus(); assert.equal(await columnHeader.evaluate(node => node.matches(":focus-visible")), true); };
    const assertOriginalColumnHeader = async label => {
      await page.bringToFront();
      assert.deepEqual(await columnHeaderColours(), originalColumnHeader, `${label}: sortable header keeps its original transparent default`);
      await columnHeader.hover();
      assert.deepEqual(await columnHeaderColours(), { ...originalColumnHeader, background: "rgb(234, 236, 238)" }, `${label}: original sortable-header hover is restored`);
      await clearColumnHeaderState(); await focusColumnHeader();
      assert.deepEqual(await columnHeaderColours(), originalColumnHeader, `${label}: original keyboard-focus surface is restored`);
      await clearColumnHeaderState();
    };
    assert.deepEqual(await columnHeaderColours(), { ...originalColumnHeader, text: "rgb(237, 242, 247)" }, "sortable column default remains transparent on the dark table header");
    await columnHeader.hover();
    assert.deepEqual(await columnHeaderColours(), { background: "rgb(48, 67, 86)", text: "rgb(237, 242, 247)" }, "sortable column hover must not expose the original pale background");
    assert.ok(await contrast(columnHeader.locator(".sapMText")) >= 4.5);
    await clearColumnHeaderState(); await focusColumnHeader();
    assert.deepEqual(await columnHeaderColours(), { background: "rgb(48, 67, 86)", text: "rgb(237, 242, 247)" }, "keyboard focus uses the same readable dark surface");
    await columnHeader.click();
    assert.equal(await page.locator("#sample-active-column-th").getAttribute("aria-sort"), "ascending");
    assert.equal(await page.locator("#sample-sort-status").textContent(), "1 synthetic sorts", "the existing sort click remains active");
    await columnHeader.press("Enter");
    assert.equal(await page.locator("#sample-active-column-th").getAttribute("aria-sort"), "descending");
    assert.equal(await page.locator("#sample-sort-status").textContent(), "2 synthetic sorts", "keyboard sorting remains active");
    await clearColumnHeaderState();
    assert.equal((await columnHeaderColours()).background, originalColumnHeader.background, "leaving the sortable header restores its transparent default");
    const separator = page.locator("#sample-fcl-separator");
    const separatorSnapshot = () => separator.evaluate(node => ({
      background: getComputedStyle(node).backgroundColor,
      touchAction: getComputedStyle(node).touchAction,
      grip: { colour: getComputedStyle(document.getElementById("sample-fcl-grip")).color, text: document.getElementById("sample-fcl-grip").textContent },
      decorations: ["sample-fcl-decoration-before", "sample-fcl-decoration-after"].map(id => getComputedStyle(document.getElementById(id)).backgroundImage),
      ...window.__fixtureFclSnapshot()
    }));
    const clearSeparatorState = async () => { await separator.evaluate(node => node.blur()); await page.locator("h1").hover(); };
    const focusSeparator = async () => { await page.keyboard.press("Tab"); await separator.focus(); assert.equal(await separator.evaluate(node => node.matches(":focus-visible")), true); };
    const initialSeparator = await separatorSnapshot();
    assert.equal(initialSeparator.background, "rgb(39, 52, 66)", "the narrow column separator is dark even below a broad-surface width threshold");
    assert.equal(initialSeparator.width, 18); assert.ok(initialSeparator.height >= 220);
    assert.equal(initialSeparator.cursor, "col-resize"); assert.equal(initialSeparator.touchAction, "none");
    assert.deepEqual(initialSeparator.grip, { colour: "rgb(157, 204, 255)", text: "⋮" });
    for (const image of initialSeparator.decorations) { assert.match(image, /rgb\(39, 54, 123\)/); assert.doesNotMatch(image, /rgb\(255, 255, 255\)/); }
    await separator.hover();
    assert.equal((await separatorSnapshot()).background, "rgb(48, 67, 86)", "separator hover stays dark");
    await clearSeparatorState(); await focusSeparator();
    assert.equal((await separatorSnapshot()).background, "rgb(48, 67, 86)", "separator keyboard focus stays dark");
    await separator.click();
    assert.equal(await page.locator("#sample-fcl-action-status").textContent(), "1 synthetic divider actions");
    await clearSeparatorState();
    const stableSeparator = await separatorSnapshot();
    assert.equal(stableSeparator.value, "320"); assert.equal(stableSeparator.actions, 1);
    const originalSeparator = { ...stableSeparator, background: "rgb(239, 241, 242)" };
    const assertOriginalSeparator = async label => {
      await page.bringToFront();
      assert.deepEqual(await separatorSnapshot(), originalSeparator, `${label}: divider geometry, value, grip, decorations and action state remain original`);
      await separator.hover();
      assert.deepEqual(await separatorSnapshot(), { ...originalSeparator, background: "rgb(234, 236, 238)" }, `${label}: original separator hover is restored`);
      await clearSeparatorState(); await focusSeparator();
      assert.deepEqual(await separatorSnapshot(), originalSeparator, `${label}: original separator focus surface is restored`);
      await clearSeparatorState();
    };
    await page.setViewportSize({ width: 1100, height: 1050 });
    const resizedSeparator = await separatorSnapshot();
    assert.equal(resizedSeparator.width, 18); assert.ok(resizedSeparator.height >= 220);
    assert.notEqual(resizedSeparator.paneWidth, stableSeparator.paneWidth, "the surrounding columns still respond to viewport resizing");
    assert.equal(resizedSeparator.value, stableSeparator.value);
    await page.setViewportSize({ width: 1440, height: 1050 });
    assert.deepEqual(await separatorSnapshot(), stableSeparator, "restoring the viewport preserves the divider's layout and behaviour");
    assert.equal(await page.locator("#parameter-card").evaluate(node => getComputedStyle(node).color), "rgb(237, 242, 247)");
    for (const selector of ["h1", ".sapMPanel h2", "#course-search", "#invalid-input", "#quarter-select", "#fixture-action", "#success-state", "#error-state", "#custom-white", ".sapMMsgStripWarning .sapMText", "#course-table th", "#course-table td", ".sapUshellAppTitleText", "#sample-contact", ".sapUiUnifiedLegendDescription", ".sapMNLITitleText", ".sapMNLIDescription", ".sapMNLIFooterItem"]) {
      const value = await contrast(page.locator(selector).first());
      assert.ok(value >= 4.5, `${selector}: contrast ${value}`);
    }
    assert.notEqual(await page.locator("#success-state").evaluate(node => getComputedStyle(node).color), await page.locator("#error-state").evaluate(node => getComputedStyle(node).color));
    assert.equal(await page.locator("#invalid-wrapper").evaluate(node => getComputedStyle(node).borderColor), "rgb(255, 180, 180)");
    assert.equal(await page.locator("#brand-image").evaluate(node => getComputedStyle(node).filter), "none");
    assert.notEqual(await page.locator("#shell-header-icon").evaluate(node => getComputedStyle(node).filter), "none");
    await page.locator(".sapUshellAppTitle").hover();
    assert.equal(await page.locator(".sapUshellAppTitle").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.ok(await contrast(page.locator(".sapUshellAppTitleText")) >= 4.5);
    await page.locator("header .sapFAvatar").hover();
    assert.equal(await page.locator("header .sapFAvatar").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.ok(await contrast(page.locator(".sapFAvatarInitialsHolder")) >= 4.5);
    assert.ok(await contrast(page.locator(".sapUxAPObjectPageSectionTitle")) >= 4.5);
    for (const selector of [".sapUxAPObjectPageNavigation", ".sapUxAPBlockContainer"]) {
      assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    }
    assert.equal(await page.locator(".sapUxAPObjectPageWrapper").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(20, 27, 36)", "object-page scroll wrapper must not retain the original pale background");
    assert.equal(await page.locator(".sapMFlexBoxBGSolid").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface, "empty-state flexbox surface must be dark");
    assert.ok(await contrast(page.locator(".sapMIllustratedMessageDescription")) >= 4.5, "empty-state description remains readable on its flexbox surface");
    for (const selector of [".sapMObjStatusNone .sapMObjStatusText", ".sapMObjStatusTitle", ".sapTntInfoLabelInner", ".sapTntInfoLabelText", ".sapMSegBBtnInnerWrapper"]) assert.ok(await contrast(page.locator(selector)) >= 4.5, `TSS academic-history ${selector}`);
    for (const selector of [".sapMObjStatusNone .sapMObjStatusText", ".sapMObjStatusTitle", ".sapTntInfoLabelInner", ".sapTntInfoLabelText"]) assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).textShadow), "none", `TSS ${selector}: remove the original light text halo`);
    for (const selector of [".sapTntInfoLabelInner", ".sapTntInfoLabelText"]) assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).color), "rgb(237, 242, 247)", `${selector}: both label layers inherit the readable text colour`);
    assert.equal(await page.locator(".sapTntInfoLabel.backgroundColor6").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(37, 65, 95)");
    assert.equal(await page.locator(".sapMSegBBtnInnerWrapper").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(39, 52, 66)");
    const neutralStatusColour = await page.locator(".sapMObjStatusNone .sapMObjStatusText").evaluate(node => getComputedStyle(node).color);
    for (const selector of ["#success-state", "#error-state"]) assert.notEqual(await page.locator(selector).evaluate(node => getComputedStyle(node).color), neutralStatusColour, `${selector}: semantic status remains distinct from neutral values`);
    assert.equal(await page.locator("#sample-filter-bar").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface, "appointment filter bar must not retain a white surface");
    for (const selector of ["#sample-filter-label", "#sample-filter-label .sapMLabelTextWrapper"]) assert.ok(await contrast(page.locator(selector)) >= 4.5, `${selector}: appointment filter label remains readable`);
    const invertedStates = {
      error: { background: "rgb(67, 40, 45)", text: "rgb(255, 180, 180)", light: "rgb(245, 50, 50)" },
      success: { background: "rgb(33, 59, 45)", text: "rgb(162, 226, 181)", light: "rgb(48, 145, 76)" },
      warning: { background: "rgb(64, 52, 33)", text: "rgb(255, 207, 137)", light: "rgb(231, 101, 0)" },
      info: { background: "rgb(34, 60, 86)", text: "rgb(173, 212, 255)", light: "rgb(0, 112, 177)" }
    };
    for (const [state, colours] of Object.entries(invertedStates)) {
      const status = page.locator(`#sample-inverted-${state}`);
      assert.deepEqual(await status.evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color })), { background: colours.background, text: colours.text }, `${state}: inverted status keeps its semantic colours on a dark surface`);
      assert.ok(await contrast(status) >= 4.5, `${state}: inverted status contrast`);
      assert.equal(await status.evaluate(node => getComputedStyle(node).textShadow), "none", `${state}: no light text halo`);
    }
    const privacyState = () => page.locator("#sample-cb-unchecked, #sample-cb-checked, #sample-cb-disabled").evaluateAll(nodes => nodes.map(node => ({ checked: node.checked, disabled: node.disabled, value: node.value })));
    assert.deepEqual(await privacyState(), [{ checked: false, disabled: false, value: "FAKE-unchecked" }, { checked: true, disabled: false, value: "FAKE-checked" }, { checked: true, disabled: true, value: "FAKE-disabled" }]);
    for (const id of ["unchecked", "checked"]) assert.equal(await page.locator(`#sample-cb-${id}-bg`).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)", `${id}: custom checkbox field is dark`);
    assert.equal(await page.locator("#sample-cb-disabled-bg").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(39, 52, 66)");
    assert.equal(await page.locator("#sample-cb-disabled-root").evaluate(node => getComputedStyle(node).opacity), "0.5", "disabled checkbox opacity belongs to the application");
    const checkboxGlyph = await page.locator("#sample-cb-checked-bg").evaluate(node => getComputedStyle(node, "::before").content);
    assert.match(checkboxGlyph, /✓/, "the existing checkbox glyph remains present");
    assert.equal(await page.locator("#sample-cb-checked-bg").evaluate(node => getComputedStyle(node, "::before").color), "rgb(157, 204, 255)");
    assert.equal(await page.locator("#sample-cb-disabled-bg").evaluate(node => getComputedStyle(node, "::before").color), "rgb(189, 202, 216)");
    await page.locator("#sample-cb-unchecked-bg").hover();
    assert.equal(await page.locator("#sample-cb-unchecked-bg").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await page.locator('label[for="sample-cb-unchecked"]').click();
    await page.locator('label[for="sample-cb-checked"]').click();
    assert.equal(await page.locator('label[for="sample-cb-disabled"]').isEnabled(), false, "the disabled checkbox label remains non-interactive");
    const editedPrivacyState = await privacyState();
    assert.deepEqual(editedPrivacyState, [{ checked: true, disabled: false, value: "FAKE-unchecked" }, { checked: false, disabled: false, value: "FAKE-checked" }, { checked: true, disabled: true, value: "FAKE-disabled" }], "native labels toggle enabled inputs while disabled input is unchanged");
    assert.equal(await page.locator("#sample-cb-unchecked-root").getAttribute("aria-checked"), "true");
    assert.equal(await page.locator("#sample-cb-checked-root").getAttribute("aria-checked"), "false");
    const assertTssForm = async () => {
      assert.equal(await page.locator("#sample-active-column-th").getAttribute("aria-sort"), "descending", "theme changes preserve the current sort direction");
      assert.equal(await page.locator("#sample-sort-status").textContent(), "2 synthetic sorts");
      assert.deepEqual(await privacyState(), editedPrivacyState, "theme changes preserve native privacy checkboxes and values");
      assert.equal(await page.locator("#sample-cb-disabled-root").evaluate(node => getComputedStyle(node).opacity), "0.5");
      assert.equal(await page.locator("#sample-cb-unchecked-bg").evaluate(node => getComputedStyle(node, "::before").content), checkboxGlyph, "checked glyph content is not replaced by the theme");
      assert.equal(await page.locator("#sample-appointment-filter").inputValue(), "FAKE edited appointment year");
      assert.equal(await page.locator("#sample-appointment-status").textContent(), "1 synthetic filters");
    };
    const assertOriginalTssControls = async () => {
      await assertOriginalNewControls("disabled TSS theme");
      assert.deepEqual(await panelHeaderColours(), originalPanelHeader, "disabled TSS theme restores the original panel header");
      assert.deepEqual(await academicSurfaces(), originalAcademicSurfaces, "disabled TSS theme restores original overflow fades and responsive rows");
      await assertOriginalColumnHeader("disabled TSS theme");
      await assertOriginalSeparator("disabled TSS theme");
      assert.equal(await page.locator("#sample-filter-bar").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
      for (const [state, colours] of Object.entries(invertedStates)) assert.equal(await page.locator(`#sample-inverted-${state}`).evaluate(node => getComputedStyle(node).backgroundColor), colours.light);
      assert.equal(await page.locator("#sample-cb-unchecked-bg").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
      await assertTssForm();
    };
    await page.locator("#sample-cb-unchecked-root").focus();
    assert.equal(await page.locator("#sample-cb-unchecked-bg").evaluate(node => getComputedStyle(node).borderColor), "rgb(157, 204, 255)");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#sample-cb-checked-root").evaluate(node => document.activeElement === node), true);
    assert.equal(await page.locator("#sample-cb-checked-root").evaluate(node => getComputedStyle(node, "::before").borderColor), "rgb(157, 204, 255)", "keyboard focus indicator is visible without replacing the native input");
    await page.locator(".sapUiCalItemNow").hover();
    assert.equal(await page.locator(".sapUiCalItemNow .sapUiCalItemText").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.equal(await page.locator("#chart-series").evaluate(node => getComputedStyle(node).stroke), "rgb(224, 88, 88)");
    assert.equal(await page.locator("#chart-canvas").evaluate(node => getComputedStyle(node).fill), darkSurface);
    for (const selector of [".sapOvpBaseCard", ".sapOvpCardHeader", ".sapOvpCardContentContainer", ".sapMQuickViewCard", ".sapUiFormResGrid", ".sapUiUnifiedLegend"]) {
      assert.equal(await page.locator(selector).first().evaluate(node => getComputedStyle(node).backgroundColor), darkSurface, `${selector}: no white card layer`);
    }
    const swatches = () => page.locator("#class-swatch, #holiday-swatch").evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
    assert.deepEqual(await swatches(), ["rgb(213, 130, 21)", "rgb(17, 147, 162)"], "calendar legend meanings retain their original colours");
    assert.equal(await page.locator(".SearchFieldGroup > .sapMFlexBox").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)");
    const codedColour = await page.evaluate(() => {
      const sample = document.createElement("span");
      sample.style.cssText = "color: #3333ff; background-color: #fff5cc; position:absolute; left:-9999px";
      sample.textContent = "Synthetic coded colour";
      document.body.append(sample);
      const result = { color: getComputedStyle(sample).color, background: getComputedStyle(sample).backgroundColor };
      sample.remove();
      return result;
    });
    assert.deepEqual(codedColour, { color: "rgb(51, 51, 255)", background: "rgb(255, 245, 204)" });
    await page.screenshot({ path: path.join(output, "overview-dark.png"), fullPage: true });

    // 用户输入和已有动作不能因样式改变而被重建或清空。
    await page.locator("#course-search").fill("FAKE editable query");
    await page.locator("#sample-appointment-filter").fill("FAKE edited appointment year");
    await page.locator("#sample-appointment-action").click();
    assert.equal(await page.locator("#sample-appointment-status").textContent(), "1 synthetic filters");
    await page.locator("#fixture-action").click();
    assert.equal(await page.locator("#action-count").textContent(), "1 fixture actions");
    for (const name of ["courses", "schedule", "forms", "custom", "overview"]) {
      await page.locator(`nav a[href="#${name}"]`).click();
      assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), "dark");
      assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    }
    await page.locator("#open-dialog").click();
    assert.equal(await page.locator(".sapMDialog").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    assert.ok(await contrast(page.locator(".sapMDialog .sapMText")) >= 4.5);
    await page.screenshot({ path: path.join(output, "dialog-dark.png") });
    await page.locator(".sapMDialog button").click();
    await page.locator("#open-popover").click();
    assert.equal(await page.locator(".sapMPopover").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    await page.locator(".sapMPopover").evaluate(node => node.remove());
    await page.addStyleTag({ content: ".sapMPanel{background:#fff;color:#111}.sapMText{color:#000}.sapUiCompFilterBar{background:white!important}:root{--sapTextColor:#111;--sapGroup_ContentBackground:#fff}" });
    assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), darkSurface, "later legacy stylesheet must not reintroduce white panels");
    assert.equal(await page.locator("#sample-filter-bar").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface, "late filter-bar theme CSS cannot reintroduce a white bar");
    assert.equal(await page.locator("#parameter-card").evaluate(node => getComputedStyle(node).color), "rgb(237, 242, 247)");
    await page.evaluate(() => {
      const card = document.createElement("article");
      card.id = "late-card"; card.className = "sapMPanel"; card.textContent = "Synthetic late-rendered panel";
      document.querySelector("main").append(card);
    });
    assert.equal(await page.locator("#late-card").evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);

    // 同站子页面只加载主题模块，不加载捕获、解析或课表控制器。
    const loadedFrame = page.waitForEvent("framenavigated", frame => frame.url() === `${origin}/frame`);
    await page.evaluate(url => {
      const frame = document.createElement("iframe"); frame.src = url; frame.id = "synthetic-frame"; frame.title = "Same-origin synthetic app";
      frame.style.cssText = "width:100%;height:260px;border:1px solid #777;margin-top:20px";
      document.getElementById("frame-host").append(frame);
    }, `${origin}/frame`);
    const frame = await loadedFrame;
    await frame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    assert.equal(await frame.evaluate(() => typeof TritonCalWeekView), "undefined");
    assert.equal(await frame.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    const loadedBlank = page.waitForEvent("framenavigated", frame => frame.url() === "about:srcdoc");
    await page.evaluate(html => {
      const frame = document.createElement("iframe"); frame.srcdoc = html; frame.title = "Related synthetic blank frame";
      document.getElementById("frame-host").append(frame);
    }, htmlFor(true).replaceAll('"/extension/', `"${origin}/extension/`));
    const blankFrame = await loadedBlank;
    await blankFrame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    assert.equal(await blankFrame.evaluate(() => typeof TritonCalParser), "undefined");
    const popup = await context.newPage();
    await popup.goto(`${origin}/extension/popup/popup.html`);
    const settings = await context.newPage();
    await settings.goto(`${origin}/extension/options/options.html`);
    await settings.waitForFunction(() => document.documentElement.dataset.settingsReady === "true");
    await settings.locator("#theme-select").waitFor();
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("light");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    await frame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    await blankFrame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.deepEqual(await panelHeaderColours(), originalPanelHeader, "manual light restores the original panel header");
    await assertOriginalNewControls("manual light");
    assert.deepEqual(await academicSurfaces(), originalAcademicSurfaces, "manual light restores original overflow fades, responsive rows and semantic borders");
    await assertOriginalColumnHeader("manual light");
    await assertOriginalSeparator("manual light");
    assert.equal(await page.locator("#course-search").inputValue(), "FAKE editable query");
    for (const selector of [".sapOvpBaseCard", ".sapOvpCardContentContainer", ".sapMQuickViewCard", ".sapUiFormResGrid", ".sapUiUnifiedLegend"]) {
      assert.equal(await page.locator(selector).first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)", `${selector}: original light restored`);
    }
    assert.equal(await page.locator(".sapUshellAppTitleText").evaluate(node => getComputedStyle(node).color), "rgb(19, 30, 41)");
    assert.equal(await page.locator(".sapUxAPObjectPageWrapper").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(245, 246, 247)");
    assert.equal(await page.locator(".sapMFlexBoxBGSolid").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await page.locator(".sapMObjStatusNone .sapMObjStatusText").evaluate(node => getComputedStyle(node).color), "rgb(19, 30, 41)");
    assert.notEqual(await page.locator(".sapMObjStatusNone .sapMObjStatusText").evaluate(node => getComputedStyle(node).textShadow), "none");
    assert.equal(await page.locator(".sapTntInfoLabel.backgroundColor6").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(209, 239, 255)");
    assert.equal(await page.locator(".sapTntInfoLabelInner").evaluate(node => getComputedStyle(node).color), "rgb(0, 87, 210)");
    assert.equal(await page.locator(".sapMSegBBtnInnerWrapper").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await page.locator("#sample-filter-bar").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    for (const [state, colours] of Object.entries(invertedStates)) assert.equal(await page.locator(`#sample-inverted-${state}`).evaluate(node => getComputedStyle(node).backgroundColor), colours.light, `${state}: original inverted status restored`);
    for (const id of ["unchecked", "checked"]) assert.equal(await page.locator(`#sample-cb-${id}-bg`).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await page.locator("#sample-cb-disabled-bg").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(234, 236, 238)");
    assert.equal(await page.locator("#sample-cb-unchecked-bg").evaluate(node => getComputedStyle(node, "::before").color), "rgb(66, 124, 172)");
    await assertTssForm();
    assert.deepEqual(await swatches(), ["rgb(213, 130, 21)", "rgb(17, 147, 162)"]);
    await page.screenshot({ path: path.join(output, "original-light.png"), fullPage: true });
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("dark");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), "dark");
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("auto");
    await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    await frame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    await blankFrame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    if (tssOnly) {
      await settingsPanel(settings,"tss");
      await settings.locator("#site-tss").uncheck();
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-tritoncal-site-theme"));
      await assertOriginalTssControls();
      await settings.locator("#site-tss").check();
      await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    } else {
    // 五组站点及相关框架使用真实设置页复选框进行独立开关验证。
    const canvasPage = await context.newPage();
    const podcastPage = await context.newPage();
    const ssoPage = await context.newPage();
    const campusPage = await context.newPage();
    for (const extra of [canvasPage, podcastPage, ssoPage, campusPage]) extra.on("pageerror", error => errors.push(error.message));
    await canvasPage.goto(`${origin}/canvas/dashboard`);
    const podcastFrameLoaded = podcastPage.waitForEvent("framenavigated", frame => frame.url() === `${origin}/podcast/frame`);
    await podcastPage.goto(`${origin}/podcast/index`);
    const podcastFrame = await podcastFrameLoaded;
    await ssoPage.goto(`${origin}/sso/login`);
    await campusPage.goto(`${origin}/campus/tools`);
    const sitePages = { tss: page, canvas: canvasPage, podcast: podcastPage, sso: ssoPage, campus: campusPage };
    for (const current of Object.values(sitePages)) await current.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    await podcastFrame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    const relatedFrames = {};
    for (const id of ["sso", "campus"]) {
      const current = sitePages[id];
      const loaded = current.waitForEvent("framenavigated", frame => frame.url() === "about:srcdoc");
      await current.evaluate(({ html, id }) => {
        const frame = document.createElement("iframe");
        frame.srcdoc = html; frame.title = `Synthetic ${id} related frame`;
        frame.style.cssText = "width:100%;height:250px;border:0";
        document.body.append(frame);
      }, { html: htmlFor(true, id).replaceAll('"/extension/', `"${origin}/extension/`), id });
      relatedFrames[id] = await loaded;
      await relatedFrames[id].waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
      assert.equal(await relatedFrames[id].evaluate(() => typeof TritonCalParser), "undefined");
      assert.equal(await relatedFrames[id].evaluate(() => typeof TritonCalWeekView), "undefined");
    }
    assert.equal(await canvasPage.locator("#sample-course-colour").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(0, 120, 172)");
    assert.equal(await canvasPage.locator("#sample-course-image").evaluate(node => getComputedStyle(node).filter), "none");
    for (const selector of ["h1", ".menu-item__text", ".ic-DashboardCard__header-title span", ".ic-DashboardCard__header-subtitle", ".ToDoSidebarItem__Info span", ".ToDoSidebarItem__Info li", ".ig-row a", "#sample-search", "th", "td", "#sample-tray-subtitle", "#sample-inline-black", "#sample-course-nav", "#sample-editor-button", "#sample-instui-layout", "#sample-instui-search", "#sample-search-icon", "#sample-radio-label", "#sample-calendar-assignment .fc-title", ".module-sequence-footer-content", ".EmptyDays-styles__root"]) assert.ok(await contrast(canvasPage.locator(selector).first()) >= 4.5, `Canvas ${selector}`);
    for (const selector of ["#minical", "#calendar-list-holder", ".fc-body"]) assert.equal(await canvasPage.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)", `Canvas ${selector}: no white calendar scaffold`);
    assert.equal(await canvasPage.locator("#sample-instui-layout").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)");
    assert.equal(await canvasPage.locator("#sample-search-icon").evaluate(node => getComputedStyle(node).fill), "rgb(237, 242, 247)", "InstUI search icon remains visible");
    const assignmentBorder = () => canvasPage.locator("#sample-calendar-assignment").evaluate(node => getComputedStyle(node).borderLeftColor);
    assert.equal(await assignmentBorder(), "rgb(37, 66, 132)", "assignment retains its course-colour border");
    assert.equal(await canvasPage.locator("#sample-calendar-assignment").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)");
    const calendarEventColours = () => canvasPage.locator("#sample-calendar-event").evaluate(node => {
      const style = getComputedStyle(node);
      return { background: style.backgroundColor, text: style.color, border: style.borderLeftColor };
    });
    assert.deepEqual(await calendarEventColours(), { background: "rgb(230, 187, 85)", text: "rgb(22, 44, 59)", border: "rgb(203, 135, 0)" }, "calendar event keeps its course colours");
    const calendarEventContentColours = () => canvasPage.locator("#sample-calendar-event .fc-content").evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color }));
    assert.deepEqual(await calendarEventContentColours(), { background: "rgba(0, 0, 0, 0)", text: "rgb(22, 44, 59)" }, "non-assignment event content inherits its original event colour");
    assert.equal(await canvasPage.locator("#sample-content-colour").evaluate(node => getComputedStyle(node).color), "rgb(208, 79, 143)", "meaning-bearing author emphasis is retained");
    assert.deepEqual(await canvasPage.locator("#sample-content-highlight").evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color })), { background: "rgb(255, 244, 216)", text: "rgb(34, 34, 34)" }, "authored highlight pair remains intact");
    const prefixColours = await canvasPage.evaluate(() => {
      const sample = document.createElement("span");
      sample.setAttribute("style", "color: #3333ff; background-color: #fff5cc");
      sample.textContent = "Synthetic colour-prefix regression";
      document.querySelector(".user_content").append(sample);
      const colours = { background: getComputedStyle(sample).backgroundColor, text: getComputedStyle(sample).color };
      sample.remove();
      return colours;
    });
    assert.deepEqual(prefixColours, { background: "rgb(255, 245, 204)", text: "rgb(51, 51, 255)" }, "neutral declarations must not match coloured hex prefixes");
    assert.equal(await canvasPage.locator("#sample-editor-button svg").evaluate(node => getComputedStyle(node).fill), "rgb(237, 242, 247)", "editor icon follows its readable text colour");
    for (const selector of ["h1", ".styled h2", "#page_nav a", ".alert-info", ".tablist .current a", ".site-banner-content p", ".meta span", "#helpInstructions .action", "#helpInstructions .shortcut span", "span.feedURL", "#tabs a", ".highlightbig", ".LectureList .current-media", ".LectureList .other-media", ".LectureList .instructor-only", ".button.secondary"]) assert.ok(await contrast(podcastPage.locator(selector).first()) >= 4.5, `Podcasts ${selector}`);
    assert.equal(await podcastPage.locator(".site-banner").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(34, 60, 86)", "announcement background remains dark behind its text");
    assert.equal(await podcastPage.locator(".callout").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)", "watch-page help uses a dark callout surface");
    assert.equal(await podcastPage.locator(".button.secondary").evaluate(node => getComputedStyle(node).backgroundImage), "none", "legacy button gradient must not reintroduce a light surface");
    assert.equal(await podcastPage.locator("#sample-player-tooltip").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)", "Kaltura tooltip must not retain a white background");
    assert.ok(await contrast(podcastPage.locator("#sample-player-tooltip")) >= 4.5, "Kaltura tooltip text remains readable");
    assert.equal(await podcastFrame.locator("#courses_search_div").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)");
    for (const selector of ["h1", "#LiveSearchInputBox", "td", ".PodcastLink", ".vjs-control-bar"]) assert.ok(await contrast(podcastFrame.locator(selector).first()) >= 4.5, `Podcasts frame ${selector}`);
    assert.equal(await podcastFrame.evaluate(() => typeof TritonCalParser), "undefined");
    assert.equal(await canvasPage.evaluate(() => typeof TritonCalWeekView), "undefined");
    for (const selector of [".title-header-large", "h1", ".well p", ".alert-danger p", ".alert-danger a", ".alert-warning", ".alert-info", "#sample-user", "#sample-password", "#sample-method", "#sample-submit", ".help-block", ".dropdown-menu a", ".footer-links a"]) assert.ok(await contrast(ssoPage.locator(selector).first()) >= 4.5, `SSO ${selector}`);
    assert.notEqual(await ssoPage.locator(".alert-danger").evaluate(node => getComputedStyle(node).color), await ssoPage.locator(".alert-warning").evaluate(node => getComputedStyle(node).color), "SSO error and warning meanings remain distinct");
    assert.equal(await ssoPage.locator("#sample-password").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)", "fake password control uses a dark field without reading real credentials");
    assert.equal(await ssoPage.locator("#sample-footer-image").evaluate(node => getComputedStyle(node).filter), "none", "white footer logo is not inverted");
    await ssoPage.locator("#sample-user").fill("FAKE-edited-user");
    await ssoPage.locator("#sample-password").fill("FAKE-edited-password");
    await ssoPage.locator("#sample-remember").check();
    await ssoPage.locator("#sample-submit").click();
    assert.equal(await ssoPage.locator("#sample-submit-status").textContent(), "1 synthetic submissions", "existing synthetic submit handler remains functional");
    const assertSsoForm = async () => {
      assert.equal(await ssoPage.locator("#sample-user").inputValue(), "FAKE-edited-user");
      assert.equal(await ssoPage.locator("#sample-password").inputValue(), "FAKE-edited-password");
      assert.equal(await ssoPage.locator("#sample-remember").isChecked(), true);
      assert.equal(await ssoPage.locator("#sample-submit-status").textContent(), "1 synthetic submissions");
    };
    await campusPage.locator("#sample-drawer summary").click();
    assert.notEqual(await campusPage.locator("#sample-drawer").getAttribute("open"), null);
    for (const selector of ["h1", ".title-header-large", ".breadcrumb > .active", ".bsidebar a", ".drawer-title", ".drawer-content p", ".panel-title a", "#sample-drawer summary", "caption", "th", "td", "#sample-neutral-text", "#sample-neutral-bg", ".alert-warning p", ".alert-warning a", "#sample-search", "#sample-category", "#sample-search-submit", ".footer-links a"]) assert.ok(await contrast(campusPage.locator(selector).first()) >= 4.5, `Campus ${selector}`);
    const campusMeaningfulColours = () => campusPage.locator("#sample-highlight").evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color }));
    assert.deepEqual(await campusMeaningfulColours(), { background: "rgb(255, 245, 204)", text: "rgb(107, 70, 0)" }, "coloured author emphasis keeps its original colours");
    assert.equal(await campusPage.locator("#sample-accent-text").evaluate(node => getComputedStyle(node).color), "rgb(242, 183, 41)");
    assert.equal(await campusPage.locator("#sample-campus-image").evaluate(node => getComputedStyle(node).filter), "none");
    const campusWordmarks = ["#sample-catalog-logo", "#logo-container", "#sample-www-logo", "#sample-www-mobile-logo"];
    for (const selector of campusWordmarks) assert.notEqual(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).filter), "none", `${selector}: explicitly targeted wordmark adapts to the header`);
    assert.equal(await campusPage.locator("#sample-combined-logo-link").evaluate(node => getComputedStyle(node).filter), "none", "combined background wordmark is not filtered a second time on its empty link");
    assert.equal(await campusPage.locator("#sample-header-wrap").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 51, 77)", "new campus header wrapper has no pale outer strip");
    const campusSearchGlyph = campusPage.locator("#sample-campus-search > span.search-icon");
    const campusSearchArtwork = await campusSearchGlyph.evaluate(node => getComputedStyle(node).backgroundImage);
    assert.notEqual(campusSearchArtwork, "none", "the existing monochrome search glyph artwork remains present");
    assert.equal(await campusSearchGlyph.evaluate(node => getComputedStyle(node).filter), "brightness(0) invert(1)", "only the observed monochrome navbar glyph becomes light");
    assert.equal(await campusPage.locator("#sample-campus-search").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(39, 52, 66)", "search action has a dark button surface");
    const campusFlatModules = ["#sample-campus-inset", "#sample-campus-athletics", "#sample-campus-events-news", "#sample-campus-news-events"];
    for (const selector of campusFlatModules) {
      assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)", `${selector}: flat marketing module is a dark surface`);
      for (const child of ["h2", "p"]) assert.ok(await contrast(campusPage.locator(`${selector} > ${child}`)) >= 4.5, `${selector} ${child}: module text remains readable`);
    }
    for (const selector of ["#sample-update-date", "#sample-lastmodified", "#sample-article-updated-at"]) {
      assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).color), "rgb(189, 202, 216)");
      assert.ok(await contrast(campusPage.locator(selector)) >= 4.5);
    }
    assert.equal(await campusPage.locator("#sample-campus-event-card").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 63, 73)", "campus marketing event card keeps a dark teal surface");
    for (const child of ["h3", "p", "a"]) assert.ok(await contrast(campusPage.locator(`#sample-campus-event-card ${child}`)) >= 4.5, `event card ${child}: dark teal text contrast`);
    const outsideCampusEvent = () => campusPage.locator("#sample-outside-event").evaluate(node => ({ background: getComputedStyle(node).backgroundColor, text: getComputedStyle(node).color }));
    assert.deepEqual(await outsideCampusEvent(), { background: "rgb(153, 102, 204)", text: "rgb(255, 255, 255)" }, "event selectors must not recolour unrelated author content");
    assert.equal(await campusPage.locator("#sample-v5-info").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(34, 60, 86)");
    assert.equal(await campusPage.locator("#sample-v5-alert").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(66, 56, 36)");
    for (const selector of ["#sample-v5-alert", "#sample-v5-alert h2"]) {
      assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node, "::before").color), "rgb(242, 209, 139)", `${selector}: warning glyph inherits the readable semantic colour`);
      assert.match(await campusPage.locator(selector).evaluate(node => getComputedStyle(node, "::before").content), /!/);
    }
    for (const selector of ["#sample-v5-info", "#sample-v5-alert", "#sample-v5-styled", "#sample-v5-drawer"]) {
      for (const child of ["h2", "h3", "p"]) {
        const content = campusPage.locator(`${selector} ${child}`);
        if (await content.count()) assert.ok(await contrast(content.first()) >= 4.5, `${selector} ${child}: legacy message/drawer text remains readable`);
      }
    }
    for (const selector of ["#sample-v5-styled", "#sample-v5-drawer"]) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)");
    assert.equal(await campusPage.locator("#sample-v5-table tr.even td").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(39, 52, 66)");
    const campusArtwork = () => campusPage.locator("#sample-campus-hero, #sample-campus-texture").evaluateAll(nodes => nodes.map(node => ({ id: node.id, background: getComputedStyle(node).backgroundImage, filter: getComputedStyle(node).filter })));
    const originalCampusArtwork = await campusArtwork();
    for (const artwork of originalCampusArtwork) {
      assert.notEqual(artwork.background, "none", `${artwork.id}: authored background artwork remains present`);
      assert.equal(artwork.filter, "none", `${artwork.id}: backgrounds are not inverted`);
    }
    assert.equal(await campusPage.locator("#sample-campus-video").evaluate(node => getComputedStyle(node).filter), "none", "hero video pixels are not filtered");
    const assertCampusArtwork = async () => {
      assert.deepEqual(await campusArtwork(), originalCampusArtwork, "theme changes preserve hero and texture artwork");
      assert.equal(await campusSearchGlyph.evaluate(node => getComputedStyle(node).backgroundImage), campusSearchArtwork, "search glyph styling does not replace its original background image");
      for (const selector of ["#sample-campus-video", "#sample-campus-image"]) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).filter), "none");
      assert.equal(await campusPage.locator("#sample-campus-video").evaluate(node => node.paused), true, "theme changes do not start media playback");
      assert.deepEqual(await outsideCampusEvent(), { background: "rgb(153, 102, 204)", text: "rgb(255, 255, 255)" });
    };
    await campusPage.locator("#sample-search").fill("Synthetic edited campus query");
    await campusPage.locator("#sample-check").check();
    await campusPage.locator("#sample-search-submit").click();
    assert.equal(await campusPage.locator("#sample-search-status").textContent(), "1 synthetic searches");
    const assertCampusForm = async () => {
      assert.equal(await campusPage.locator("#sample-search").inputValue(), "Synthetic edited campus query");
      assert.equal(await campusPage.locator("#sample-check").isChecked(), true);
      assert.notEqual(await campusPage.locator("#sample-drawer").getAttribute("open"), null);
      assert.equal(await campusPage.locator("#sample-search-status").textContent(), "1 synthetic searches");
    };
    await canvasPage.locator("#sample-search").fill("Synthetic edited query");
    await canvasPage.locator("#sample-instui-search").fill("Synthetic edited assignment query");
    assert.equal(await canvasPage.locator("#sample-instui-layout").evaluate(node => getComputedStyle(node).borderColor), "rgb(157, 204, 255)", "InstUI focus-within remains visible");
    await podcastFrame.locator("#LiveSearchInputBox").fill("Synthetic edited filter");
    await canvasPage.locator("#sample-dialog-open").click();
    assert.ok(await contrast(canvasPage.locator(".ui-dialog p")) >= 4.5);
    await canvasPage.locator("#sample-dialog-close").click();
    await canvasPage.locator(".ig-row").hover();
    assert.equal(await canvasPage.locator(".ig-row").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await canvasPage.locator(".button-sidebar-wide").hover();
    assert.equal(await canvasPage.locator(".button-sidebar-wide").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.ok(await contrast(canvasPage.locator(".button-sidebar-wide")) >= 4.5);
    await canvasPage.locator("#sample-course-nav").hover();
    assert.equal(await canvasPage.locator("#sample-course-nav").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.ok(await contrast(canvasPage.locator("#sample-course-nav")) >= 4.5);
    await canvasPage.locator("#sample-editor-button").hover();
    assert.equal(await canvasPage.locator("#sample-editor-button").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await canvasPage.locator("#sample-calendar-event").hover();
    assert.deepEqual(await calendarEventColours(), { background: "rgb(230, 187, 85)", text: "rgb(22, 44, 59)", border: "rgb(203, 135, 0)" }, "hover must not recolour a calendar event");
    assert.deepEqual(await calendarEventContentColours(), { background: "rgba(0, 0, 0, 0)", text: "rgb(22, 44, 59)" });
    await canvasPage.locator("#sample-calendar-assignment").hover();
    assert.equal(await canvasPage.locator("#sample-calendar-assignment").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    assert.equal(await assignmentBorder(), "rgb(37, 66, 132)");
    assert.ok(await contrast(canvasPage.locator("#sample-calendar-assignment .fc-title")) >= 4.5);
    await podcastPage.locator(".LectureList .other-media").hover();
    assert.ok(await podcastPage.locator(".LectureList .other-media").evaluate(node => getComputedStyle(node).backgroundColor.match(/[\d.]+/g).slice(0, 3).every(value => Number(value) < 100)), "alternate recording hover must stay dark");
    assert.ok(await contrast(podcastPage.locator(".LectureList .other-media")) >= 4.5);
    await podcastPage.locator(".button.secondary").hover();
    assert.equal(await podcastPage.locator(".button.secondary").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await podcastFrame.locator("tr").first().hover();
    assert.equal(await podcastFrame.locator("td").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await ssoPage.locator(".dropdown-menu a").first().hover();
    assert.equal(await ssoPage.locator(".dropdown-menu a").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await campusPage.locator("#sample-drawer summary").hover();
    assert.equal(await campusPage.locator("#sample-drawer summary").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await campusPage.locator("tbody tr").first().hover();
    assert.equal(await campusPage.locator("tbody td").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await campusPage.locator("#sample-campus-search").hover();
    assert.equal(await campusPage.locator("#sample-campus-search").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(48, 67, 86)");
    await campusPage.locator("#sample-campus-event-card").hover();
    assert.equal(await campusPage.locator("#sample-campus-event-card").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(33, 81, 93)");
    for (const child of ["h3", "p", "a"]) assert.ok(await contrast(campusPage.locator(`#sample-campus-event-card ${child}`)) >= 4.5, `event card ${child}: hover text contrast`);
    for (const id of Object.keys(sitePages)) {
      await settingsPanel(settings,id);
      await settings.locator(`#site-${id}`).uncheck();
      await sitePages[id].waitForFunction(() => !document.documentElement.hasAttribute("data-tritoncal-site-theme"));
      if (id === "podcast") await podcastFrame.waitForFunction(() => !document.documentElement.hasAttribute("data-tritoncal-site-theme"));
      if (relatedFrames[id]) await relatedFrames[id].waitForFunction(() => !document.documentElement.hasAttribute("data-tritoncal-site-theme"));
      if (id === "tss") {
        await assertOriginalTssControls();
      }
      if (id === "podcast") {
        assert.equal(await podcastPage.locator(".site-banner").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(217, 237, 247)");
        assert.equal(await podcastPage.locator(".callout").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
        assert.notEqual(await podcastPage.locator(".button.secondary").evaluate(node => getComputedStyle(node).backgroundImage), "none");
        assert.equal(await podcastPage.locator("#sample-player-tooltip").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
        assert.equal(await podcastPage.locator("#sample-player-tooltip").evaluate(node => getComputedStyle(node).color), "rgb(0, 0, 0)");
      }
      if (id === "sso") {
        assert.equal(await ssoPage.locator("#sample-password").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
        await assertSsoForm();
      }
      if (id === "campus") {
        assert.equal(await campusPage.locator("#sample-neutral-bg").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
        assert.equal(await campusPage.locator("#sample-neutral-text").evaluate(node => getComputedStyle(node).color), "rgb(0, 0, 0)");
        assert.equal(await campusPage.locator("#sample-header-wrap").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(238, 238, 238)");
        for (const selector of ["#sample-campus-inset", "#sample-campus-athletics"]) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
        for (const selector of ["#sample-campus-events-news", "#sample-campus-news-events"]) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).backgroundColor), "rgb(245, 240, 230)");
        for (const selector of campusWordmarks) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).filter), "none", `${selector}: original wordmark restored when the group is off`);
        assert.equal(await campusSearchGlyph.evaluate(node => getComputedStyle(node).filter), "none");
        assert.equal(await campusPage.locator("#sample-campus-search").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(211, 211, 211)");
        assert.equal(await campusPage.locator("#sample-campus-event-card").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(0, 198, 215)");
        assert.equal(await campusPage.locator("#sample-article-updated-at").evaluate(node => getComputedStyle(node).color), "rgb(99, 99, 99)");
        for (const selector of ["#sample-v5-alert", "#sample-v5-alert h2"]) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node, "::before").color), "rgb(0, 0, 0)");
        await assertCampusArtwork();
        await assertCampusForm();
      }
      for (const [other, current] of Object.entries(sitePages)) if (other !== id) assert.equal(await current.locator("html").getAttribute("data-tritoncal-site-theme"), "dark", `${id} switch must not affect ${other}`);
      for (const [other, related] of Object.entries(relatedFrames)) if (other !== id) assert.equal(await related.locator("html").getAttribute("data-tritoncal-site-theme"), "dark", `${id} switch must not affect ${other}'s related frame`);
      await settings.locator(`#site-${id}`).check();
      await sitePages[id].waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
      if (relatedFrames[id]) await relatedFrames[id].waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    }
    assert.equal(await canvasPage.locator("#sample-search").inputValue(), "Synthetic edited query");
    assert.equal(await canvasPage.locator("#sample-instui-search").inputValue(), "Synthetic edited assignment query");
    assert.equal(await canvasPage.locator("#sample-type-radio").isChecked(), true);
    assert.equal(await podcastFrame.locator("#LiveSearchInputBox").inputValue(), "Synthetic edited filter");
    await assertTssForm();
    await assertSsoForm(); await assertCampusForm();
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("light");
    for (const current of Object.values(sitePages)) await current.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    assert.equal(await canvasPage.locator(".ic-DashboardCard").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await canvasPage.locator("#sample-instui-layout").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await canvasPage.locator("#sample-calendar-assignment").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await podcastPage.locator("#sample-player-tooltip").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await podcastPage.locator("#sample-player-tooltip").evaluate(node => getComputedStyle(node).color), "rgb(0, 0, 0)");
    assert.equal(await assignmentBorder(), "rgb(37, 66, 132)");
    await podcastFrame.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    assert.equal(await podcastFrame.locator("body").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    for (const related of Object.values(relatedFrames)) await related.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
    assert.equal(await ssoPage.locator(".panel").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(245, 245, 245)");
    assert.equal(await campusPage.locator(".panel").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await ssoPage.locator("#sample-password").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.equal(await campusPage.locator("#sample-header-wrap").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(238, 238, 238)");
    for (const selector of campusWordmarks) assert.equal(await campusPage.locator(selector).evaluate(node => getComputedStyle(node).filter), "none");
    assert.equal(await campusSearchGlyph.evaluate(node => getComputedStyle(node).filter), "none");
    assert.equal(await campusPage.locator("#sample-campus-event-card").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(0, 198, 215)");
    await assertCampusArtwork();
    await assertSsoForm(); await assertCampusForm();
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("dark");
    for (const current of Object.values(sitePages)) {
      await current.emulateMedia({ colorScheme: "light" });
      await current.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    }
    for (const related of Object.values(relatedFrames)) await related.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    assert.equal(await ssoPage.locator("#sample-password").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(23, 33, 44)");
    assert.equal(await campusPage.locator(".panel").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(30, 40, 52)");
    await settingsPanel(settings,"global");
    await settings.locator("#theme-select").selectOption("auto");
    for (const current of Object.values(sitePages)) {
      await current.emulateMedia({ colorScheme: "light" });
      await current.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "light");
      await current.emulateMedia({ colorScheme: "dark" });
      await current.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    }
    for (const related of Object.values(relatedFrames)) await related.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
    await assertSsoForm(); await assertCampusForm();
    await assertTssForm();
    await assertCampusArtwork();
    assert.deepEqual(await campusMeaningfulColours(), { background: "rgb(255, 245, 204)", text: "rgb(107, 70, 0)" });
    await canvasPage.screenshot({ path: path.join(output, "canvas-dark.png"), fullPage: true });
    await podcastPage.screenshot({ path: path.join(output, "podcast-dark.png"), fullPage: true });
    await podcastPage.locator(".watch-fixture").screenshot({ path: path.join(output, "podcast-details-dark.png") });
    await ssoPage.screenshot({ path: path.join(output, "sso-dark.png"), fullPage: true });
    await campusPage.screenshot({ path: path.join(output, "campus-dark.png"), fullPage: true });
    await settings.screenshot({ path: path.join(output, "site-settings-dark.png"), fullPage: true });
    await popup.locator("body").screenshot({ path: path.join(output, "popup-dark.png") });
    for (const id of ["sso", "campus"]) {
      const current = sitePages[id];
      await current.emulateMedia({ media: "print" });
      assert.equal(await current.locator("body").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)", `${id}: original print surface`);
      assert.equal(await current.locator("a.title-logo").first().evaluate(node => getComputedStyle(node).filter), "none", `${id}: wordmark filter is screen-only`);
      if (id === "campus") for (const selector of campusWordmarks) assert.equal(await current.locator(selector).evaluate(node => getComputedStyle(node).filter), "none", `${selector}: all wordmark variants use original print styling`);
      if (id === "campus") assert.equal(await campusSearchGlyph.evaluate(node => getComputedStyle(node).filter), "none", "monochrome navbar glyph filter is screen-only");
      await current.emulateMedia({ media: "screen", forcedColors: "active" });
      assert.equal(await current.locator("html").evaluate(node => getComputedStyle(node).getPropertyValue("--tc-site-surface").trim()), "", `${id}: forced colours use browser handling`);
      assert.equal(await relatedFrames[id].locator("html").evaluate(node => getComputedStyle(node).getPropertyValue("--tc-site-surface").trim()), "");
      await current.emulateMedia({ forcedColors: "none" });
    }
    await assertSsoForm(); await assertCampusForm();
    await ssoPage.locator("#sample-submit").click();
    assert.equal(await ssoPage.locator("#sample-submit-status").textContent(), "2 synthetic submissions");
    await campusPage.locator("#sample-search-submit").click();
    assert.equal(await campusPage.locator("#sample-search-status").textContent(), "2 synthetic searches");
    await campusPage.goto(`${origin}/campus/login`);
    assert.equal(await campusPage.locator("html").getAttribute("data-tritoncal-site-theme"), null, "campus login routes remain excluded");
    assert.equal(await campusPage.locator("body").evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    for (const current of [canvasPage, podcastPage, ssoPage, campusPage]) await current.close();
    }
    await popup.close();
    await settings.close();

    // 打印和操作系统强制色模式沿用原站点/用户代理处理。
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.deepEqual(await panelHeaderColours(), originalPanelHeader, "print preserves the original panel header");
    await assertOriginalNewControls("print");
    assert.deepEqual(await academicSurfaces(), originalAcademicSurfaces, "print preserves original overflow fades, responsive rows and semantic borders");
    await assertOriginalColumnHeader("print");
    await assertOriginalSeparator("print");
    await page.emulateMedia({ media: "screen", forcedColors: "active" });
    assert.equal(await page.locator("html").evaluate(node => getComputedStyle(node).getPropertyValue("--tritoncal-tss-surface").trim()), "");
    const forcedPanelHeader = await panelHeaderColours();
    const forcedAcademicSurfaces = await academicSurfaces();
    const forcedColumnHeader = await columnHeaderColours();
    const forcedSeparator = await separatorSnapshot();
    const forcedNewControls = await newControlPaints();
    await page.locator('link[href="/extension/sites/tss/site-theme.css"]').evaluate(node => { node.sheet.disabled = true; });
    assert.deepEqual(forcedPanelHeader, await panelHeaderColours(), "forced colours preserve the site's and user agent's panel-header paints");
    assert.deepEqual(forcedAcademicSurfaces, await academicSurfaces(), "forced colours preserve the site's and user agent's overflow fades and responsive rows");
    assert.deepEqual(forcedColumnHeader, await columnHeaderColours(), "forced colours preserve the site's and user agent's sortable-header paints");
    assert.deepEqual(forcedSeparator, await separatorSnapshot(), "forced colours preserve the site's and user agent's narrow-divider appearance and behaviour");
    assert.deepEqual(forcedNewControls, await newControlPaints(), "forced colours preserve original scrollbar, glyph, header and arrow paints");
    await page.locator('link[href="/extension/sites/tss/site-theme.css"]').evaluate(node => { node.sheet.disabled = false; });
    await page.emulateMedia({ forcedColors: "none" });
    for (const pathname of ["/", "/deep/application/index.html", "/fiori#schedule"]) {
      await page.goto(origin + pathname);
      await page.waitForFunction(() => document.documentElement.getAttribute("data-tritoncal-site-theme") === "dark");
      assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), darkSurface);
    }
    await page.goto(`${origin}/login`);
    assert.equal(await page.locator("html").getAttribute("data-tritoncal-site-theme"), null);
    assert.equal(await page.locator(".sapMPanel").first().evaluate(node => getComputedStyle(node).backgroundColor), "rgb(255, 255, 255)");
    assert.deepEqual(foreignRequests, []);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(tssOnly ? "TSS theme fixture checks passed: controls, empty states, academic-history, hover/focus, sorting, original light/site-off, system/manual sync, related frames, contrast, printing and forced colours. No real site requests were made." : "Five-group theme fixture checks passed: TSS controls/empty states/academic-history/hover, Canvas cards/modules/drawers/InstUI/editor/calendar assignments and course colours, Podcasts announcement/details/help/list frame, a5 SSO fake forms, campus drawers/forms/author colours, five independent settings switches, related frames, original light, system/manual sync, contrast, printing and forced colours. No real site requests were made.");
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
