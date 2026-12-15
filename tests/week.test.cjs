const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ Date, Intl, Math, String, Number, Set });
for (const file of ["sites/tss/parser.js", "sites/tss/plan.js", "sites/tss/week-view.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../extension", file), "utf8"), context);
}
const { planWeek, planTypicalWeek, planFinal } = context.TritonCalPlan;
const { groupQuarters, defaultQuarter } = context.TritonCalPlan;
const { validDateRange, eventsInRange, planTypicalRange } = context.TritonCalPlan;

function event(date, start, end, name = "TEST-001-LE (001-000)") {
  return { date, start, end, name, code: "TEST-001" };
}

test("跨 Fall/Winter 的输入先分学期，寒假不抬高每学期的典型周门槛", () => {
  const fall = Array.from({ length: 10 }, (_, week) => ({ ...event(context.TritonCalParser.addDays("2026-09-28", week * 7), "09:00", "10:00"), moduleId: "0001" }));
  const winter = Array.from({ length: 10 }, (_, week) => ({ ...event(context.TritonCalParser.addDays("2027-01-04", week * 7), "14:00", "15:00"), moduleId: "0002" }));
  const courses = [{ moduleId: "1", academicYear: "2026", academicSession: "002", yearText: "2026/2027", sessionText: "Fall Quarter" },
    { moduleId: "2", academicYear: "2026", academicSession: "003", yearText: "2026/2027", sessionText: "Winter Quarter" }];
  const groups = groupQuarters([...fall, ...winter], courses);
  assert.equal(groups.length, 2);
  for (const group of groups) {
    const plan = planTypicalWeek(group.events);
    assert.equal(plan.weeks, 10); assert.equal(plan.threshold, 5); assert.equal(plan.count, 1);
  }
  assert.equal(defaultQuarter(groups, "2026-12-11"), groups[0].id);
  assert.equal(defaultQuarter(groups, "2026-12-12"), groups[0].id);
  assert.equal(defaultQuarter(groups, "2026-12-13"), groups[1].id);
  assert.equal(defaultQuarter(groups.slice(0, 1), "2026-12-15"), groups[0].id);
  assert.equal(defaultQuarter(groups, "2027-01-05"), groups[1].id);
  assert.equal(groups[1].name, "2026/2027 · Winter Quarter");
  const fallback = groupQuarters([...fall, ...winter]);
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].source, "calendar");
  assert.equal(planTypicalWeek(fallback[0].events).count, 1);
});

test("来源学期覆盖未内置的年份，无法确定的事件保留且不合并进已知学期", () => {
  const events = [{ ...event("2028-10-02", "09:00", "10:00"), moduleId: "1" }, { ...event("2029-01-08", "09:00", "10:00"), moduleId: "2" }, { ...event("2029-06-01", "09:00", "10:00"), moduleId: "3" }];
  const courses = [{ moduleId: "1", academicYear: "2028", academicSession: "fall-source", yearText: "2028/2029", sessionText: "Source Fall" }, { moduleId: "2", academicYear: "2028", academicSession: "winter-source", yearText: "2028/2029", sessionText: "Source Winter" }];
  const groups = groupQuarters(events, courses);
  assert.equal(groups.length, 3); assert.equal(groups[2].source, "unassigned");
  assert.equal(groups.flatMap(group => group.events).length, events.length);
  assert.equal(defaultQuarter(groups, "2029-01-09"), groups[1].id);
  assert.equal(defaultQuarter([], "2029-01-09"), null);
});

test("自定义日期按包含首尾的区间筛选，拒绝倒置、无效日期和空值", () => {
  const rows = [event("2026-10-01", "09:00", "10:00"), event("2026-10-02", "09:00", "10:00"), event("2026-10-03", "09:00", "10:00")];
  assert.equal(eventsInRange(rows, "2026-10-01", "2026-10-02").length, 2);
  assert.equal(eventsInRange(rows, "2026-10-02", "2026-10-02")[0], rows[1]);
  for (const [start, end] of [["2026-10-03", "2026-10-01"], ["2026-02-30", "2026-03-01"], ["", "2026-10-02"], ["2026-10-01", undefined]]) {
    assert.equal(validDateRange(start, end), false); assert.equal(eventsInRange(rows, start, end).length, 0);
  }
  assert.equal(validDateRange("2028-02-29", "2028-03-01"), true);
});

test("自定义范围跨两个学期时分别计算频次并保留两学期时段，不改变原始日期", () => {
  const rows = ['2026-09-28', '2027-01-04'].flatMap((start, index) => Array.from({ length: 10 }, (_, week) => event(context.TritonCalParser.addDays(start, week * 7), index ? '14:00' : '09:00', index ? '15:00' : '10:00')));
  const plan = planTypicalRange(rows);
  assert.equal(plan.quarterCount, 2); assert.equal(plan.count, 2);
  assert.equal(rows[0].date, '2026-09-28'); assert.equal(rows[10].date, '2027-01-04');
  assert.equal(planTypicalRange([]).count, 0);
});

test("自然周只展示范围内课程，周末无课时保持五列", () => {
  const plan = planWeek([
    event("2026-10-18", "09:00", "10:00"),
    event("2026-10-19", "10:00", "11:00"),
    event("2026-10-23", "15:00", "16:00"),
    event("2026-10-26", "09:00", "10:00")
  ], "2026-10-19");
  assert.equal(plan.count, 2);
  assert.equal(plan.days.length, 5);
  assert.equal(plan.startHour, 9);
  assert.equal(plan.endHour, 17);
});

test("有周末课程时显示七列，重叠课程并排", () => {
  const plan = planWeek([
    event("2026-10-19", "10:00", "11:00", "A"),
    event("2026-10-19", "10:30", "11:30", "B"),
    event("2026-10-19", "12:00", "13:00", "C"),
    event("2026-10-24", "14:00", "15:00", "D")
  ], "2026-10-19");
  assert.equal(plan.days.length, 7);
  const monday = plan.days[0].events;
  assert.equal(monday[0].columns, 2);
  assert.equal(monday[1].columns, 2);
  assert.notEqual(monday[0].column, monday[1].column);
  assert.equal(monday[2].columns, 1);
});

test("空课表可显示空周，不混入另一学期的课程", () => {
  const empty = planWeek([], "2026-10-19");
  assert.equal(empty.count, 0);
  assert.equal(empty.days.length, 5);
  assert.equal(empty.startHour, 8);
  assert.equal(empty.endHour, 18);
  const otherTerm = planWeek([event("2027-03-15", "08:00", "10:59")], "2026-10-19");
  assert.equal(otherTerm.count, 0);
});

function regular(date, overrides = {}) {
  return { ...event(date, "09:00", "09:50"), type: "LE", section: "001-000", room: "Example Hall 101", isExam: false, ...overrides };
}

test("典型周跨假期合并固定时段，恰好半数学期周数也保留", () => {
  const events = ["2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]
    .map(date => regular(date));
  // 六周中的三次周三课，缺少 Veterans Day 不应留下一个日历缺口。
  events.push(...["2026-10-28", "2026-11-04", "2026-11-18"].map(date => regular(date)));
  events.push(regular("2026-11-20", { start: "18:00", end: "20:59", isExam: true }));
  const plan = planTypicalWeek(events);
  assert.equal(plan.weeks, 6);
  assert.equal(plan.threshold, 3);
  assert.equal(plan.count, 2);
  assert.equal(plan.days[0].events.length, 1);
  assert.equal(plan.days[2].events.length, 1);
  assert.ok(plan.days.flatMap(day => day.events).every(item => !item.event.isExam));
});

test("频次按不同日期计数，一次性的长事件不会误归并成常规课", () => {
  const dates = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"];
  const events = dates.map(date => regular(date));
  const oneOff = regular("2026-10-10", { start: "08:00", end: "10:59" });
  events.push(...Array(10).fill(oneOff));
  const plan = planTypicalWeek(events);
  assert.equal(plan.threshold, 3);
  assert.equal(plan.count, 1);
  assert.equal(plan.days.length, 5);
});

test("典型周的完整归并键保留不同类型、section、时间和教室", () => {
  const variants = [{}, { type: "DI" }, { section: "001-001" }, { start: "09:10" }, { end: "10:00" }, { room: "Example Hall 102" }, { code: "TEST-002" }];
  const events = variants.flatMap(variant => ["2026-10-05", "2026-10-12", "2026-10-19"].map(date => regular(date, variant)));
  const plan = planTypicalWeek(events);
  assert.equal(plan.count, variants.length);
  assert.equal(plan.days[0].events.length, variants.length);
});

test("典型周保留重复出现的周末课程，空数据有稳定的五列", () => {
  const plan = planTypicalWeek([regular("2026-10-10"), regular("2026-10-17")]);
  assert.equal(plan.days.length, 7);
  assert.equal(plan.days[5].events.length, 1);
  assert.equal(planTypicalWeek([]).count, 0);
  assert.equal(planTypicalWeek([]).days.length, 5);
});

test("Final 在官方期末周补回未标记安排，保留真实日期与原始标记", () => {
  const unmarked = regular("2026-12-08", { end: "11:59" });
  const plan = planFinal([
    regular("2026-12-05", { isExam: true }),
    regular("2026-12-10", { isExam: true }),
    unmarked,
    regular("2026-11-20", { isExam: true })
  ]);
  assert.equal(plan.count, 3);
  assert.equal(plan.unmarkedCount, 1);
  assert.equal(plan.firstDate, "2026-12-05");
  assert.equal(plan.lastDate, "2026-12-10");
  assert.equal(plan.days.length, 6);
  assert.equal(plan.days[3].events[0].event, unmarked);
  assert.equal(unmarked.isExam, false);
  assert.equal(planFinal([]).days.length, 0);
  assert.equal(planFinal([regular("2026-12-05")]).count, 1);
});

test("Final 使用官方日期边界，不按时长猜测，不混入期中或学期外普通课", () => {
  for (const [before, first, last, after] of [
    ["2026-12-04", "2026-12-05", "2026-12-12", "2026-12-13"],
    ["2027-03-12", "2027-03-13", "2027-03-20", "2027-03-21"],
    ["2027-06-04", "2027-06-05", "2027-06-11", "2027-06-12"]
  ]) {
    const plan = planFinal([
      regular(before, { isExam: true, end: "12:00" }),
      regular(first, { end: "09:20" }), regular(last), regular(after),
      regular(first, { start: "10:00", end: "10:00" })
    ]);
    assert.equal(plan.count, 2);
    assert.equal(plan.firstDate, first);
    assert.equal(plan.lastDate, last);
    assert.equal(plan.unmarkedCount, 2);
  }
});

test("未覆盖学期不套用往年考试周，只有布尔考试标记可作为降级来源", () => {
  const plan = planFinal([
    regular("2027-12-05", { end: "11:59" }),
    regular("2027-12-06", { isExam: "true" }),
    regular("2027-12-07", { isExam: true })
  ]);
  assert.equal(plan.count, 1);
  assert.equal(plan.unknownTermCount, 1);
  assert.equal(plan.firstDate, "2027-12-07");
});

test("只加载到期末周时，未标记考试也不会被归并进典型周", () => {
  const events = [regular("2026-12-07"), regular("2026-12-08")];
  assert.equal(planTypicalWeek(events).count, 0);
  assert.equal(planFinal(events).count, 2);
});

test("样例学期的常规课逐个保留，Final 与典型周互不混入", () => {
  const events = JSON.parse(fs.readFileSync(path.join(__dirname, "../fixtures/term-events.json"), "utf8"));
  const plan = planTypicalWeek(events);
  assert.equal(plan.count, 13);
  assert.equal(planFinal(events).count, 2);
  for (const day of plan.days) {
    const keys = day.events.map(({ event: e }) => JSON.stringify([e.code, e.type, e.section, e.start, e.end, e.room]));
    assert.equal(new Set(keys).size, keys.length);
  }
});

test("默认星期范围至少 Mon–Fri，有周末课扩展 Mon–Sun，手动选择仍优先", () => {
  const { displayWeekdays } = context.TritonCalPlan;
  const plan = planTypicalWeek([event("2026-09-29", "09:00", "10:00"), event("2026-10-01", "12:00", "13:00"), event("2026-10-04", "15:00", "16:00")]);
  const weekdays = displayWeekdays(plan);
  assert.equal(weekdays.days.length, 7); assert.equal(weekdays.count, 3); assert.equal(weekdays.hiddenCount, 0);
  const manual = displayWeekdays(plan, "weekdays"); assert.equal(manual.days.length, 5); assert.equal(manual.hiddenCount, 1);
  const short = planTypicalWeek([event("2026-09-29", "09:00", "10:00"), event("2026-10-01", "12:00", "13:00")]);
  assert.equal(displayWeekdays(short).days.length, 5, "a short week keeps the Mon–Fri minimum");
  const auto = displayWeekdays(plan, "auto");
  assert.equal(auto.days.length, 6); assert.equal(auto.weekdayStart, 1); assert.equal(auto.weekdayEnd, 7);
  assert.equal(auto.days[1].events.length, 0, "Wednesday remains between occupied weekdays");
  assert.equal(displayWeekdays(plan, "custom", 0, 4).days.length, 4);
  assert.equal(displayWeekdays(plan, "full").count, 3);
  const empty = displayWeekdays(planTypicalWeek([]), "auto"); assert.equal(empty.days.length, 5);
  assert.equal(displayWeekdays(plan, "custom", 5, 2).days.length, 7, "invalid bounds use the default");
  assert.equal(plan.count, 3, "presentation never mutates the source plan");
});

test("自适应时间轴贴近课程整点，固定 0–24 与手动裁剪不改变课程原始时间", () => {
  const { displayHours } = context.TritonCalPlan;
  const plan = planTypicalWeek([event("2026-09-28", "09:30", "10:20"), event("2026-09-29", "17:00", "18:15")]);
  const auto = displayHours(plan); assert.equal(auto.startHour, 9); assert.equal(auto.endHour, 19);
  const full = displayHours(plan, "full"); assert.equal(full.startHour, 0); assert.equal(full.endHour, 24);
  const custom = displayHours(plan, "custom", 10, 17);
  assert.equal(custom.count, 1); assert.equal(custom.hiddenCount, 1); assert.equal(custom.clippedCount, 1);
  assert.equal(custom.days[0].events[0].start, 600);
  assert.equal(custom.days[0].events[0].event.start, "09:30");
  assert.equal(plan.days[0].events[0].start, 570);
  assert.equal(displayHours(plan, "custom", 24, 0).startHour, 9);
  assert.equal(displayHours(planTypicalWeek([])).endHour, 17);
});

test("具体周完全绕过一半规则并保留单次课、考试与无课周，边界由明确日期确定", () => {
  const { planSpecificWeek } = context.TritonCalPlan;
  const rows = [{ ...event("2026-09-29", "09:00", "10:00"), id: "once" }, { ...event("2026-12-08", "14:00", "15:00"), id: "final", isExam: true }];
  assert.equal(planTypicalWeek(rows).count, 0, "this sample cannot satisfy the recurrence threshold");
  const week = planSpecificWeek(rows, { weekStart: "2026-09-28", today: "2026-12-11" });
  assert.equal(week.mode, "week"); assert.equal(week.count, 1); assert.equal(week.weekNumber, 2); assert.equal(week.weekCount, 12);
  assert.equal(week.anchor, "2026-09-21"); assert.equal(week.rangeEnd, "2026-10-04");
  const exam = planSpecificWeek(rows, { weekStart: "2026-12-07" }); assert.equal(exam.count, 1); assert.equal(exam.weekNumber, 12);
  assert.equal(planSpecificWeek(rows, { weekStart: "2026-10-12" }).count, 0, "empty weeks remain selectable");
  const custom = planSpecificWeek(rows, { range: { start: "2026-09-29", end: "2026-10-01" }, weekStart: "2026-09-21" });
  assert.equal(custom.weekNumber, 1); assert.equal(custom.rangeStart, "2026-09-29"); assert.equal(custom.rangeEnd, "2026-10-01"); assert.equal(custom.count, 1);
  assert.equal(planSpecificWeek(rows, { weekStart: "2030-01-07" }).weekNumber, 12, "out-of-scope anchors clamp to the scope");
});

test("未知季度周次从首个已读取周开始，新增较早记录后仍保留用户所选的真实周", () => {
  const { planSpecificWeek } = context.TritonCalPlan;
  const rows = [event("2028-10-03", "09:00", "10:00"), event("2028-10-17", "09:00", "10:00")];
  const current = planSpecificWeek(rows, { weekStart: "2028-10-16" }); assert.equal(current.weekNumber, 3); assert.equal(current.weekCount, 3);
  const updated = planSpecificWeek([event("2028-09-26", "09:00", "10:00"), ...rows], { weekStart: current.weekStart });
  assert.equal(updated.weekStart, current.weekStart); assert.equal(updated.weekNumber, 4); assert.equal(updated.count, 1);
});

test("显示时区按来源日期处理美西夏令时，正确换日、拆分午夜片段，不改源数据", () => {
  const { eventsInTimezone, rangeInTimezone } = context.TritonCalPlan;
  const rows = [event("2026-10-30", "10:00", "11:00"), event("2026-11-02", "10:00", "11:00")];
  const utc = eventsInTimezone(rows, "UTC"); assert.equal(utc[0].start, "17:00"); assert.equal(utc[1].start, "18:00");
  assert.equal(utc[0].sourceEvent, rows[0]); assert.equal(rows[0].start, "10:00");
  const overnight = eventsInTimezone([event("2026-09-28", "16:30", "17:30")], "UTC");
  assert.equal(overnight.length, 2); assert.equal(overnight[0].date, "2026-09-28"); assert.equal(overnight[0].start, "23:30"); assert.equal(overnight[0].end, "24:00");
  assert.equal(overnight[1].date, "2026-09-29"); assert.equal(overnight[1].start, "00:00"); assert.equal(overnight[1].end, "00:30");
  assert.equal(overnight[0].sourceEvent, overnight[1].sourceEvent);
  const tokyo = eventsInTimezone([event("2026-09-28", "10:00", "11:00")], "Asia/Tokyo"); assert.equal(tokyo[0].date, "2026-09-29"); assert.equal(tokyo[0].start, "02:00");
  assert.equal(rangeInTimezone("2026-09-21", "2026-12-12", "UTC").end, "2026-12-13");
  const final = eventsInTimezone([{ ...event("2026-12-12", "22:00", "23:00"), isExam: false }], "UTC");
  assert.equal(final[0].date, "2026-12-13"); assert.equal(planFinal(final).count, 1, "finals membership uses source dates despite display date shifts");
});


test("具体周的今天按显示时区确定，美西周日和 UTC 周一不混用", () => {
  const { todayInDisplayZone } = context.TritonCalPlan;
  const instant = new Date("2026-10-05T02:00:00Z");
  assert.equal(todayInDisplayZone("UTC", instant), "2026-10-05");
  assert.equal(todayInDisplayZone("America/Los_Angeles", instant), "2026-10-04");
});


test("UTC 固定偏移支持正负八小时，不把 UTC-8 与美西夏令时混同", () => {
  const { utcOffsetZone, eventsInTimezone, todayInDisplayZone } = context.TritonCalPlan;
  assert.equal(utcOffsetZone(-480), "UTC-08:00"); assert.equal(utcOffsetZone(480), "UTC+08:00"); assert.equal(utcOffsetZone(0), "UTC");
  assert.throws(() => utcOffsetZone(841), /Invalid UTC offset/);
  const row = event("2026-10-12", "09:00", "10:00");
  assert.equal(eventsInTimezone([row], utcOffsetZone(-480))[0].start, "08:00");
  const east = eventsInTimezone([row], utcOffsetZone(480))[0]; assert.equal(east.date, "2026-10-13"); assert.equal(east.start, "00:00");
  assert.equal(todayInDisplayZone(utcOffsetZone(-480), new Date("2026-10-13T02:00:00Z")), "2026-10-12");
});
