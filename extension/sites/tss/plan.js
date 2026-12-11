(() => {
  const parser = globalThis.TritonCalParser;
  // UCSD 官方校历，2026-10-20 核对；仅用于划定日期，不修改 TSS 的考试标记。
  // https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html
  const terms = [
    { name: "Fall 2026", start: "2026-09-21", finalsStart: "2026-12-05", end: "2026-12-12" },
    { name: "Winter 2027", start: "2027-01-04", finalsStart: "2027-03-13", end: "2027-03-20" },
    { name: "Spring 2027", start: "2027-03-24", finalsStart: "2027-06-05", end: "2027-06-11" }
  ];

  const zoneFormats = new Map();
  function zonedParts(instant, zone) {
    const fixed = /^UTC([+-])(\d{2}):(\d{2})$/.exec(zone);
    if (fixed) {
      const offset = (Number(fixed[2]) * 60 + Number(fixed[3])) * (fixed[1] === "+" ? 1 : -1);
      const stamp = new Date(instant + offset * 60000).toISOString();
      return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
    }
    if (!zoneFormats.has(zone)) zoneFormats.set(zone, new Intl.DateTimeFormat("en-CA", { timeZone: zone,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
    const parts = zoneFormats.get(zone).formatToParts(new Date(instant));
    const get = key => parts.find(part => part.type === key).value;
    return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
  }

  // 来源始终是美西墙钟时间，按该日期的 PST/PDT 求瞬时值，不使用固定全年偏移。
  function sourceInstant(date, time) {
    const wall = Date.parse(`${date}T${time}:00Z`);
    for (const hours of [7, 8]) {
      const instant = wall + hours * 3600000;
      const local = zonedParts(instant, "America/Los_Angeles");
      if (local.date === date && local.time === time) return instant;
    }
    throw new RangeError("Unrepresentable TSS local time");
  }

  // 跨当地午夜的课拆成两个显示片段；原始事件引用仅供下载去重，文字字段不改写。
  function eventsInTimezone(events, zone) {
    if (zone === "America/Los_Angeles") return events.map(event => ({ ...event, sourceEvent: event }));
    return events.flatMap(event => {
      const start = zonedParts(sourceInstant(event.date, event.start), zone);
      const end = zonedParts(sourceInstant(event.date, event.end), zone);
      if (start.date === end.date) return [{ ...event, date: start.date, start: start.time, end: end.time, sourceEvent: event }];
      const parts = [{ ...event, date: start.date, start: start.time, end: "24:00", sourceEvent: event }];
      if (end.time !== "00:00") parts.push({ ...event, date: end.date, start: "00:00", end: end.time, sourceEvent: event });
      return parts;
    }).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || String(a.name).localeCompare(String(b.name)));
  }

  function rangeInTimezone(start, end, zone) {
    return { start: zonedParts(sourceInstant(start, "00:00"), zone).date,
      end: zonedParts(sourceInstant(end, "23:59"), zone).date };
  }

  function todayInDisplayZone(zone, now = new Date()) { return zonedParts(now.getTime(), zone).date; }

  // 固定 UTC 偏移不套用夏令时，与系统 IANA 时区分开处理。
  function utcOffsetZone(minutes) {
    if (!Number.isInteger(minutes) || minutes < -720 || minutes > 840) throw new RangeError("Invalid UTC offset");
    if (!minutes) return "UTC";
    const absolute = Math.abs(minutes);
    return `UTC${minutes < 0 ? "-" : "+"}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
  }

  // 先按来源学年/学期隔离；缺少关联时仅使用已核对的校历，其他记录保持未归属。
  function groupQuarters(events, courses = []) {
    const moduleKey = value => String(value ?? "").replace(/^0+(?=\d)/, "");
    const byModule = new Map(), groups = new Map();
    for (const course of courses) {
      const key = moduleKey(course.moduleId);
      if (!key) continue;
      if (!byModule.has(key)) byModule.set(key, new Map());
      byModule.get(key).set(JSON.stringify([course.academicYear, course.academicSession]), course);
    }
    for (const event of events) {
      const matches = [...(byModule.get(moduleKey(event.moduleId))?.values() || [])];
      const course = matches.length === 1 ? matches[0] : null;
      const sourceDate = (event.sourceEvent || event).date;
      const calendar = terms.find(term => sourceDate >= term.start && sourceDate <= term.end);
      const id = course ? JSON.stringify([course.academicYear, course.academicSession]) : calendar ? `calendar:${calendar.start}` : "unassigned";
      if (!groups.has(id)) groups.set(id, { id, name: course ? `${course.yearText} · ${course.sessionText}` : calendar?.name || "",
        source: course ? "booked" : calendar ? "calendar" : "unassigned", events: [], firstDate: event.date, lastDate: event.date });
      const group = groups.get(id);
      group.events.push(event);
      if (event.date < group.firstDate) group.firstDate = event.date;
      if (event.date > group.lastDate) group.lastDate = event.date;
    }
    return [...groups.values()].sort((a, b) => a.firstDate.localeCompare(b.firstDate) || a.id.localeCompare(b.id));
  }

  // 当前校历季度优先；其余情况选择距离今天最近的已读取学期。
  function defaultQuarter(groups, today = parser.todayInTimezone()) {
    if (!groups.length) return null;
    const calendar = terms.find(term => today >= term.start && today <= term.end);
    const current = groups.find(group => group.source !== "unassigned" && (calendar
      ? group.events.some(event => event.date >= calendar.start && event.date <= calendar.end)
      : today >= group.firstDate && today <= group.lastDate));
    if (current) return current.id;
    const distance = group => today < group.firstDate ? Date.parse(group.firstDate) - Date.parse(today)
      : today > group.lastDate ? Date.parse(today) - Date.parse(group.lastDate) : 0;
    const assigned = groups.filter(group => group.source !== "unassigned");
    return (assigned.length ? assigned : groups).reduce((a, b) => distance(b) < distance(a) ? b : a).id;
  }

  // 日期范围由用户明确应用；非法日期或倒置区间不能悄悄替换成其他范围。
  function validDateRange(start, end) {
    const valid = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "")
      && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
      && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
    return valid(start) && valid(end) && start <= end;
  }

  function eventsInRange(events, start, end) {
    return validDateRange(start, end) ? events.filter(event => event.date >= start && event.date <= end) : [];
  }

  // 星期范围只裁剪画面；0 是周一，右边界不包含，自动模式保留中间的空白星期。
  function displayWeekdays(plan, mode = "default", start = 0, end = 5) {
    const weekday = date => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const occupied = plan.days.filter(day => day.events.length).map(day => weekday(day.date));
    if (mode === "full") { start = 0; end = 7; }
    else if (mode === "auto") {
      start = occupied.length ? Math.min(...occupied) : 0;
      end = occupied.length ? Math.max(...occupied) + 1 : 5;
    } else if (mode === "weekdays") { start = 0; end = 5;
    } else if (mode !== "custom" || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 7 || start >= end) {
      start = 0; end = occupied.some(day => day >= 5) ? 7 : 5;
    }
    const days = plan.mode === "typical" || plan.mode === "week"
      ? Array.from({ length: end - start }, (_, offset) => {
        const date = parser.addDays(plan.weekStart, start + offset);
        return plan.days.find(day => day.date === date) || { date, events: [] };
      }) : plan.days.filter(day => weekday(day.date) >= start && weekday(day.date) < end);
    const items = days.flatMap(day => day.events);
    const startHour = items.length ? Math.max(0, Math.floor(Math.min(...items.map(item => item.start)) / 60) - 1) : 9;
    const endHour = items.length ? Math.min(24, Math.ceil(Math.max(...items.map(item => item.end)) / 60) + 1) : 17;
    return { ...plan, days, startHour, endHour, count: items.length, hiddenCount: plan.count - items.length, weekdayStart: start, weekdayEnd: end };
  }

  // 时间轴自适应到整点；手动范围裁剪显示但保留课程原始时间，不影响日历导出。
  function displayHours(plan, mode = "auto", start = 8, end = 22) {
    const items = plan.days.flatMap(day => day.events);
    if (mode === "full") { start = 0; end = 24; }
    else if (mode !== "custom" || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || start >= end) {
      start = items.length ? Math.floor(Math.min(...items.map(item => item.start)) / 60) : 9;
      end = items.length ? Math.ceil(Math.max(...items.map(item => item.end)) / 60) : 17;
    }
    const days = plan.days.map(day => ({ ...day, events: day.events.filter(item => item.end > start * 60 && item.start < end * 60)
      .map(item => ({ ...item, start: Math.max(item.start, start * 60), end: Math.min(item.end, end * 60) })) }));
    const count = days.reduce((sum, day) => sum + day.events.length, 0);
    const visible = days.flatMap(day => day.events.map(item => item.event));
    const dates = days.filter(day => day.events.length).map(day => day.date);
    const finals = plan.mode === "final" ? { firstDate: dates[0] || null, lastDate: dates.at(-1) || null,
      unmarkedCount: visible.filter(event => event.isExam !== true).length,
      unknownTermCount: visible.filter(event => finalSource(event) === "exam-flag").length } : {};
    return { ...plan, ...finals, days, count, hiddenCount: (plan.hiddenCount || 0) + plan.count - count,
      clippedCount: items.filter(item => item.start < start * 60 && item.end > start * 60 || item.start < end * 60 && item.end > end * 60).length,
      startHour: start, endHour: end };
  }

  // 自定义范围可以跨学期，但频次门槛仍在各学期内计算，再合并时间网格。
  function planTypicalRange(events, courses = []) {
    const plans = groupQuarters(events, courses).map(group => planTypicalWeek(group.events));
    const projected = plans.flatMap(plan => plan.days.flatMap(day => day.events.map(item => ({ ...item.event, date: day.date }))));
    const plan = planWeek(projected, "2026-01-05");
    return { ...plan, mode: "typical", weeks: Math.max(0, ...plans.map(item => item.weeks)),
      threshold: plans.length === 1 ? plans[0].threshold : 0, quarterCount: plans.length };
  }

  // 具体周不使用频次或考试筛选；周次按已核对季度起点或当前范围的首周编号。
  function planSpecificWeek(events, { range = null, weekStart = null, today = parser.todayInTimezone() } = {}) {
    const dates = events.map(event => event.date).sort();
    const calendar = dates.length ? terms.find(term => dates[0] >= term.start && dates.at(-1) <= term.end) : null;
    const custom = validDateRange(range?.start, range?.end);
    const start = custom ? range.start : calendar?.start || dates[0] || today;
    const end = custom ? range.end : calendar?.end || dates.at(-1) || start;
    const anchor = parser.mondayOf(start);
    const weekCount = Math.round((Date.parse(parser.mondayOf(end)) - Date.parse(anchor)) / 604800000) + 1;
    const target = validDateRange(weekStart, weekStart) ? weekStart : today < start ? dates[0] || start : today > end ? dates.at(-1) || end : today;
    const offset = Math.max(0, Math.min(weekCount - 1, Math.floor((Date.parse(parser.mondayOf(target)) - Date.parse(anchor)) / 604800000)));
    const monday = parser.addDays(anchor, offset * 7), sunday = parser.addDays(monday, 6);
    const rangeStart = monday < start ? start : monday, rangeEnd = sunday > end ? end : sunday;
    return { ...planWeek(eventsInRange(events, rangeStart, rangeEnd), monday), mode: "week", anchor, scopeStart: start, scopeEnd: end,
      weekNumber: offset + 1, weekCount, rangeStart, rangeEnd };
  }

  function finalSource(event) {
    event = event.sourceEvent || event;
    const term = terms.find(term => event.date >= term.start && event.date <= term.end);
    if (term) return event.date >= term.finalsStart ? "calendar" : null;
    // 未覆盖的学期不猜考试周，仅保留 TSS 明确标记的考试。
    return event.isExam === true ? "exam-flag" : null;
  }

  function minutes(time) {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins;
  }

  // 重叠课程放进同一组，再给每条课程分配并排的列。
  function placeDay(events) {
    const sorted = events.map(event => ({ event, start: minutes(event.start), end: minutes(event.end) }))
      .filter(item => item.end > item.start)
      .sort((a, b) => a.start - b.start || a.end - b.end);
    const groups = [];
    for (const item of sorted) {
      const group = groups.at(-1);
      if (group && item.start < group.end) {
        group.items.push(item);
        group.end = Math.max(group.end, item.end);
      } else groups.push({ items: [item], end: item.end });
    }
    return groups.flatMap(group => {
      const ends = [];
      const placed = group.items.map(item => {
        let column = ends.findIndex(end => end <= item.start);
        if (column < 0) column = ends.length;
        ends[column] = item.end;
        return { ...item, column };
      });
      return placed.map(item => ({ ...item, columns: ends.length }));
    });
  }

  // 只从已经捕获的事件计算自然周布局，不推测课程或假期。
  function planWeek(events, weekStart) {
    const weekEnd = parser.addDays(weekStart, 6);
    const selected = events.filter(event => event.date >= weekStart && event.date <= weekEnd);
    const showWeekend = selected.some(event => event.date === parser.addDays(weekStart, 5) || event.date === weekEnd);
    const dates = Array.from({ length: showWeekend ? 7 : 5 }, (_, offset) => parser.addDays(weekStart, offset));
    const placed = dates.map(date => ({ date, events: placeDay(selected.filter(event => event.date === date)) }));
    const valid = placed.flatMap(day => day.events);
    const first = valid.length ? Math.min(...valid.map(item => item.start)) : 9 * 60;
    const last = valid.length ? Math.max(...valid.map(item => item.end)) : 17 * 60;
    const startHour = Math.max(0, Math.floor(first / 60) - 1);
    const endHour = Math.min(24, Math.max(startHour + 1, Math.ceil(last / 60) + 1));
    return { weekStart, weekEnd, days: placed, count: selected.length, startHour, endHour };
  }

  // 以已读取日期覆盖的自然周估算学期长度，每个固定时段按不同日期计数。
  function planTypicalWeek(events) {
    const valid = events.filter(event => minutes(event.end) > minutes(event.start));
    const dates = valid.map(event => event.date).sort();
    const weeks = dates.length
      ? Math.round((Date.parse(parser.mondayOf(dates.at(-1))) - Date.parse(parser.mondayOf(dates[0]))) / 604800000) + 1
      : 0;
    const threshold = Math.ceil(weeks / 2);
    const groups = new Map();
    for (const event of valid) {
      if (event.isExam === true || finalSource(event) === "calendar") continue;
      const weekday = (new Date(`${event.date}T00:00:00Z`).getUTCDay() + 6) % 7;
      const key = JSON.stringify([event.code || event.name, event.type, event.section, weekday, event.start, event.end, event.room]);
      if (!groups.has(key)) groups.set(key, { event, weekday, dates: new Set() });
      groups.get(key).dates.add(event.date);
    }
    const regular = [...groups.values()].filter(group => group.dates.size >= threshold);
    // 用内部锚点复用时间布局；典型周界面只显示星期，不展示锚点日期。
    const anchor = "2026-01-05";
    const plan = planWeek(regular.map(({ event, weekday }) => ({ ...event, date: parser.addDays(anchor, weekday) })), anchor);
    return { ...plan, mode: "typical", weeks, threshold };
  }

  // 已知学期按官方期末周读取安排，避免 TSS 错误的 false 标记隐藏期末。
  function planFinal(events) {
    const exams = events.filter(event => finalSource(event) && minutes(event.end) > minutes(event.start));
    const unmarkedCount = exams.filter(event => event.isExam !== true).length;
    const unknownTermCount = exams.filter(event => finalSource(event) === "exam-flag").length;
    const dates = exams.map(event => event.date).sort();
    const firstDate = dates[0] || null;
    const lastDate = dates.at(-1) || null;
    const days = [];
    if (firstDate) {
      for (let date = firstDate; date <= lastDate; date = parser.addDays(date, 1)) {
        days.push({ date, events: placeDay(exams.filter(event => event.date === date)) });
      }
    }
    const times = days.flatMap(day => day.events);
    const startHour = times.length ? Math.max(0, Math.floor(Math.min(...times.map(item => item.start)) / 60) - 1) : 8;
    const endHour = times.length ? Math.min(24, Math.ceil(Math.max(...times.map(item => item.end)) / 60) + 1) : 18;
    return { mode: "final", days, count: exams.length, unmarkedCount, unknownTermCount, firstDate, lastDate, startHour, endHour };
  }

  globalThis.TritonCalPlan = { planWeek, planTypicalWeek, planFinal, groupQuarters, defaultQuarter, validDateRange, eventsInRange, planTypicalRange, displayWeekdays, displayHours, planSpecificWeek, eventsInTimezone, rangeInTimezone, todayInDisplayZone, utcOffsetZone };
})();
