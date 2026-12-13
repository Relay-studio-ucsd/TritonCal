# TritonCal — Main Documentation

All technical documentation for TritonCal lives in this file (rule: [AGENTS.md](AGENTS.md)). The only other Markdown files are `AGENTS.md` (the only source of instructions for AI agents), `CLAUDE.md` (a one-line `@AGENTS.md` pointer so Claude Code loads AGENTS.md automatically; tool entry files may contain nothing else), the READMEs and `extension/PRIVACY.md`. The READMEs and PRIVACY.md are kept separate from this file but are updated whenever what they say changes. Open questions belong in [GitHub Issues](https://github.com/Relay-studio-ucsd/TritonCal/issues), not here.

**Authorship.** Work is credited to the git name that committed or submitted it; see §11 for how the history was attributed. This file was consolidated on 2026-11-21, at Nya~'s request, from the former `docs/01`–`docs/07`, `CLAUDE.md` and `fixtures/README.md` (last versions at commit `65ce62a`). The text was written by Claude Opus 5.5 and checked against the code and `git log`.

The 0.8.0 and 0.9.0 documentation updates were written by GPT-6 (Codex), credited in the commits' `Co-Authored-By` trailers. The 0.10.0 documentation in `109de71` and `387077b` was also written by GPT-6 (Codex), with zizha as the configured human git author. The 1.0.0 implementation and documentation were written by GPT-6 (Codex) at zizha's request. The subsequent UI design decision below was requested by zizha; its implementation and documentation were written by GPT-6 (Codex).

## Contents

1. [Project overview and rules](#1-project-overview-and-rules)
2. [TSS background and interfaces](#2-tss-background-and-interfaces)
3. [Data capture](#3-data-capture)
4. [Data model](#4-data-model)
5. [Extension architecture](#5-extension-architecture)
6. [Technical decisions](#6-technical-decisions)
7. [Internationalization](#7-internationalization)
8. [Fixtures and tests](#8-fixtures-and-tests)
9. [Versioning](#9-versioning)
10. [Release status](#10-release-status)
11. [History](#11-history)

---

## 1. Project overview and rules

### 1.1 Goal

The `safari/v1.0.1` branch packages the web extension from tag `v1.0.1` (`24e7505`) for Mac, iPhone and iPad. GPT-6 (Codex) wrote the Safari port, tests and documentation with zizha as the configured git author. The branch retains the public release version. See [§5.9](#59-safari-web-extension) for the implementation and [§8.3](#83-safari-builds-and-tests) for local builds.

TritonCal is a Chrome Manifest V3 browser extension (used in Chrome and Arc on desktop). It passively reads the courses a UCSD student has booked in **TSS** (Triton Student System, `tss.ucsd.edu`), shows them as a typical, specific-week or finals timetable inside the TSS page, and exports an ICS calendar file, a standalone offline HTML timetable, or a PNG/SVG image of the selected view. It is an independent student project, not affiliated with or endorsed by UC San Diego.

Current source version: **1.0.1**, released for public distribution on 2026-12-11 at zizha's request. It also offers system-following dark themes for eight independently controlled groups on sixteen exact hosts: TSS, Canvas, UCSD Podcasts, UCSD SSO, selected UCSD campus websites, UCSD Parking, PrairieLearn and UCSD HDH. Only TSS processes timetable data; the other seven groups receive appearance changes only. The toolbar popup summarizes settings and opens a dedicated Settings page for language, theme and site switches. The release and Chrome Web Store preparation status are recorded in §10.

### 1.2 Planned scope

Decided by Nya~ on 2026-11-21:

- **More sites.** The extension will also run on Canvas, podcast and other UCSD pages. TSS is the first site; §5 describes the layout that supports more.
- **Backend integration** is planned.

The backend plan reverses a non-goal from the original roadmap: "no backend, no accounts, no storing anyone's data on a server" (2026-10-02). Before any backend code is written, `extension/PRIVACY.md` (which currently says there is no server), the manifest guards in `tests/manifest.test.cjs` and the list of data that may leave the browser all need an explicit decision. See §5.7.

### 1.3 Hard rules (non-negotiable)

- **Read-only data access.** Verified TSS read endpoints may be queried within the student's existing signed-in browser session, with requests scoped to the feature being implemented. Ordinary read-only page navigation is permitted. Never read credentials, automate authentication, or change bookings or other academic records. The SSO appearance adapters on the exact `a5.ucsd.edu`, `tssproxy.ucsd.edu` and `api-ce13a1a7.duosecurity.com` hosts, plus the confirmed TSS ACS handoff, still apply appearance changes only: CSS, a document-root marker and an owned early colour-scheme hint on TSS Proxy; they do not read form inputs.
- **Privacy.** Real captures go in `input/`, which is git-ignored because they contain student IDs and booking GUIDs. The folder is not in the repository; create it locally when you need it. Never commit them, and never paste raw responses into docs or code comments. Use the fake data in `fixtures/` for examples.
- **Zero dependencies.** Use Node ≥ 20 built-ins and plain static files. No frameworks, bundlers or npm dependencies. (The optional UI check `scripts/check-ui.cjs` uses an externally installed Playwright; nothing is added to `package.json`.)
- **Real data over guesses.** Trust only fields marked verified in §2. Anything else must be confirmed against a real captured response before parsing code is written for it.
- **Ask about look and feel; don't guess.** UI direction is settled with the maintainers first; decisions so far are in §6.2.

### 1.4 Working conventions (for people and AI assistants)

- Move one change at a time and show the result before starting the next.
- When someone has to act in the browser (for example, capturing a response), give exact, followable steps, then wait.
- Extension code consists of classic scripts. Each file is one IIFE that publishes a single `globalThis.TritonCal*` object, because content scripts cannot use ES module imports (§5.4). Node scripts and tests are CommonJS `.cjs`. Write modern JavaScript (`const`, template literals) and give key functions a one-line comment in Chinese, the existing convention in the code.
- Run tests with `node --test`, using inputs from `fixtures/`. Every pure function has a test.
- Verify exports by using them, not by reading the generated text. For example, import an ICS file into a real calendar and check the holidays and the times after daylight saving ends.

---

## 2. TSS background and interfaces

The initial research is dated 2026-10-02 (Daniel Chen, `a06d3b7`); it was updated after a real capture on 2026-10-19. **Verified** means the field was seen in a real TSS response. Entries dated 2026-08 come from the TritonPlan project's verification records.

### 2.1 What TSS is

- TSS launched in July 2026, replacing My TritonLink, ISIS and WebReg. From Fall 2026 on, all course enrollment (TSS calls it *booking*) happens there.
- The entry point `https://sis.ucsd.edu` redirects to `https://tss.ucsd.edu/fiori`. Schedule of Classes is `https://tss.ucsd.edu/fiori#YSchedule-view`.
- TSS runs on SAP Student Lifecycle Management (SLcM) with a SAPUI5 / Fiori front end, implemented by invenioLSI with minimal customization.
- Official help mentions two places to see a schedule: Student Overview → **Upcoming Events** (orange = class, blue = holiday) and **Schedule of Classes**. There is no export, print, ICS or calendar sync, and Upcoming Events does not show rooms. That gap is what TritonCal fills.

### 2.2 How schedule data reaches the browser

SAPUI5 pages contain no data. After loading, the page requests **OData** (a REST/JSON protocol) responses and renders them, so the student's own browser already holds the full timetable as JSON (visible in DevTools → Network, filter `odata`). TritonCal copies timetable responses the browser has already received. Its separate Export-triggered read-only booked-course lookup obtains quarter metadata (§5.3); it does not request another timetable.

SAP often bundles several requests into one `POST …/$batch` with a multipart response that embeds several JSON documents. The same data can arrive as a standalone response or inside a `$batch`, and both cases are handled.

TSS re-requests the home-page data only on a **full page reload**; navigation inside the app does not trigger it again.

### 2.3 Known OData endpoints

All URLs are prefixed with `https://tss.ucsd.edu`.

**Home page**

| Endpoint | Format | Content | Status | Used? |
|---|---|---|---|---|
| `GET /sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventListSet?$filter=(EventDate ge datetime'…' and EventDate le datetime'…')` | OData v2 `{"d":{"results":[…]}}` | One row per class meeting, already expanded by date: `EventId`, `ModuleId`, `EventDate` (`/Date(ms)/`), `EventName`, `CourseName`, `TeachingMethod`, `EventIsExam`, `StartTime` / `EndTime` (`PT11H00M00S`), `Room`, `Location`, `Building`, `StartDate` / `EndDate`. This is the data behind Upcoming Events. | Verified 2026-10-19 in a real response after a normal login and full reload | **Yes, the timetable-event source** |
| `GET /sap/opu/odata/ited/BC_OVP_BOOKED_MODULES_SRV/ModuleSet` | OData v2 | Booked courses, one row per course: `SmShort` ("CSE-101"), `SmStext` (title), `SmObjid` (zero-padded module id), `AcademicYear` ("2026"), `AcademicSession` ("002"), `Credits`. Booked courses only: no waitlist, no status field. | Verified 2026-08-11 / 08-21 (TritonPlan); complete fields verified 2026-12-11 | Yes: quarter lookup on Export open |
| `GET /sap/opu/odata/ited/EVENT_TIMETABLE_SRV/EventDetailSet(ModuleId='…',EventId='…',EventDate=datetime'…')` | OData v2 single entity | Includes `AcademicYear`, `AcademicSession`, `SessionDesc`, `YearDesc`, `ClassType`, `Notes`, `EventIsExam`, `EventType`, `EvobtypeText` and `TeachingMethod`. The three-part key identifies an occurrence. | Cached service metadata and read-only detail requests verified 2026-12-11 | No |

Limits seen in the 2026-10-19 capture (156 rows):

- `Room` is sometimes empty.
- `Location` may contain only the campus name, so it cannot be used as a room.
- `Building` was empty in every row.
- `EventIsExam = false` does not rule out a final. On 2026-10-20, two real finals listed in Schedule of Classes had `false` in `EventListSet`.

**Quarter investigation, 2026-12-11 (inspection/documentation: GPT-6 (Codex)).** The maintainer temporarily authorized active read-only requests for this investigation. That investigation did not change the capture implementation; the subsequent quarter-selection fix adds the bounded lookup described in §5.3. Full `ModuleSet` and `EventListSet` responses were examined in memory; no raw responses or identity/booking values were saved in the repository.

- `ModuleSet` also supplies `AcademicYearText` and `AcademicSessionText`. The observed mappings were academic year `2026`, text `2026/2027`, session `002` = Fall Quarter and session `003` = Winter Quarter. Winter events dated 2027 still use academic year `2026`; the event's calendar year is not a substitute. Spring/summer codes were not verified.
- The homepage's booked-course card explicitly takes only the first five response rows with `splice(0,5)`. Its JSON view model is therefore not the complete course response. The complete response inspected here had no continuation link. The homepage timetable request also spanned multiple calendar years rather than a selected quarter.
- `EventListSet` has no academic-year/session fields in either the observed JSON or its cached service definition. All positive-duration event rows in this snapshot matched exactly one academic-year/session pair via `ModuleId` = `SmObjid`. The remaining zero-duration rows were holiday markers. No repeated module across quarters occurred in this snapshot; a module ID alone is not proven sufficient for a student repeating a course in different quarters.
- Four `EventDetailSet` samples (the first and last timed event in each observed quarter) returned matching year/session codes and their descriptions. This verifies a direct occurrence-keyed source of quarter identity. The shipped extension does not yet request these details; the samples do not establish all account states.
- Finals identification is still unresolved by these responses. Every observed list row had `EventIsExam = false` and empty `EvobtypeText`. The four detail samples also had false exam flags and empty assessment text. Extra checks on the two last-occurrence samples found empty `ClassType`/`Notes`, no explicit final label in the inspected descriptive fields, and `TeachingMethod = Lecture`. Those events' dates falling within the bundled finals ranges does not independently establish that they are finals. `StartDate`/`EndDate` are event date fields, not verified official quarter/finals boundaries. The separately documented Schedule of Classes `Sched` text remains a candidate source; its reliable association has not been established by this investigation.

**My Courses page**

| Endpoint | Format | Content | Status | Used? |
|---|---|---|---|---|
| `POST /sap/opu/odata/ITUS/PR_MY_MODULES_V2_SRV/$batch` → `ModuleHeaderSet` | OData v2 inside `$batch` | Each course plus the booked package: `EventPackageAbbr` ("P-001-001"), `SmStatusText` ("Booked" / "Waitlisted"), `WaitlistBooking` | Verified 2026-08-19 / 08-21 (TritonPlan) | No |

**Schedule of Classes** (public; could fill in missing rooms, instructors and final exam times)

| Endpoint | Format | Content | Status | Used? |
|---|---|---|---|---|
| Course search `YUCSD_CON_MODULE` | OData v4 `{"@odata.context":…,"value":[…]}` | `CourseAbbr`, `CourseTitle`, `ModuleID`, `CreditsDisplay`, `DepartmentText` | Verified (TritonPlan) | No |
| A course's `_sections` navigation | OData v4 | One row per Event × EventPackage: `EventAbbr` ("001-000-LE"), `TeachingMethod` ("LE"), `InstructorName`, `EventPkgText` ("CSE-008A (P-001-001)"), `BeginDate` / `EndDate`, and `Sched`, a preformatted multi-line string | Verified (TritonPlan) | No |

`Sched` examples:

```
M, W, F 1:00 PM - 1:50 PM In Person @ Center Hall 115
Tu, Th 11:00 AM - 12:20 PM In Person @ Galbraith Hall Room 242
Final Examination 12/08/2026 11:30 AM - 2:29 PM In Person @ York Hall Room 2622
Midterm Examination 10/31/2026 10:00 AM - 11:50 AM In Person
Schedule Not Defined
```

Day codes are `M Tu W Th F Sa Su`, comma-separated, with 12-hour times. `@ location` is optional (online classes have none), and the text after `" Room "` is the room number, though some locations omit the word "Room". A course's lecture and discussion are separate Events with separate `Sched` lines. **The extension has no `Sched` parser.** Filling rooms from Schedule of Classes is an idea, not a feature.

**Other endpoints** (not useful here): `ysd_appttimes` holds enrollment time windows and contains PII, so never store it. `YUCSD_I_PREREQ_TREE` is the prerequisite tree.

### 2.4 2026–27 academic calendar

Source: [UCSD Academic and Administrative Calendar 2026–2027](https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html).

| Quarter | Quarter begins | Instruction begins | Instruction ends | Finals | Holidays (no classes) |
|---|---|---|---|---|---|
| Fall 2026 | 2026-09-21 (Mon) | 2026-09-24 (Thu) | 2026-12-04 (Fri) | 12-05 – 12-12 | 11-11 Veterans Day; 11-26 – 11-27 Thanksgiving |
| Winter 2027 | 2027-01-04 | 2027-01-04 (Mon) | 2027-03-12 (Fri) | 03-13 – 03-20 | 01-18 MLK Day; 02-15 Presidents' Day |
| Spring 2027 | 2027-03-24 | 2027-03-29 (Mon) | 2027-06-04 (Fri) | 06-05 – 06-11 | 03-26 Farmworkers Day (before instruction); 05-31 Memorial Day |

The `terms` table in `extension/sites/tss/plan.js` stores, for each quarter, the begin date, the first day of finals and the last day of finals. These three ranges are bundled constants, not an automatically refreshed calendar.

The timetable event model itself has no quarter identifier. `parseBookedModules` retains only module IDs and source academic-year/session codes and descriptions from the complete booked-module response. `groupQuarters` associates unique module matches with those quarter identities, with the three verified calendar ranges as a fallback. Other or ambiguous records remain accessible as unassigned rather than being silently placed in a source quarter. The dialog selects one quarter before planning Typical week or Final.

`content.js` replaces the current in-memory snapshot with the latest accepted timetable response. Opening Export triggers a bounded same-origin GET of the complete `ModuleSet`, with a ten-second abort deadline, concurrent-request coalescing, in-memory caching until the next accepted timetable response, and explicit retry after failure. Readiness/status checks and passive timetable arrivals do not trigger the lookup. The initial preview can already use verified calendar groups; late metadata preserves the selected quarter, scroll and focus. The default is the current quarter where identifiable, otherwise the nearest loaded quarter. Previews and exports are scoped to the selected quarter or applied custom date range. Typical week / Final do not further reduce occurrence downloads to recurring/finals slots; Specific week explicitly limits all downloads to meetings intersecting that displayed week. Implementation/documentation: GPT-6 (Codex).

US daylight saving time ends on **2026-11-01** (PDT → PST). Calendar times must therefore carry `TZID=America/Los_Angeles`; a fixed UTC offset would shift every class after November by an hour.

### 2.5 Related projects and removed references

| Project | Relation |
|---|---|
| [TritonPlan](https://github.com/hfjddjksaj/tritonplan) (MIT) | Course planner for TSS; source of the verified endpoint fields above and a reference for passive interception and `Sched` parsing. It plans future courses and does not export ICS. |
| [Schtoics](https://github.com/isaiahtx/Schtoics) (GPL) | Old WebReg → ICS in Python; ideas for academic-calendar scraping and holiday gaps. |
| Calendarize WebReg / WebReg2Cal | Chrome extensions for the old WebReg, now obsolete; evidence that the need is long-standing. |
| [CapMorningStar/ucsd-schedule](https://github.com/CapMorningStar/ucsd-schedule) | Manual Fall 2026 scheduler with ICS export in a single HTML page. |

Removed with `docs/` on 2026-11-21 and recoverable with `git show 65ce62a:<path>`:

- `docs/reference/tritonplan/`: a verbatim 2026-10-02 snapshot of five TritonPlan files (`interceptor.ts`, `extract-odata.ts`, `tss-types.ts`, `parse-sched.ts`, `time.ts`) with its MIT notice. TritonCal's code is its own; if TritonPlan code is ever copied verbatim, include its MIT copyright notice.
- `docs/reference/screenshots/apple-calendar-fall2026.jpg`: macOS Calendar, first week of Fall 2026. Titles use the TSS `EventName` format "CSE-101-LE (001-000)" and show no rooms. Source of `fixtures/fall2026-sample.json`. How those courses got into Apple Calendar was never established.
- `docs/reference/screenshots/old-webreg-spring2026.png`: the old WebReg timetable (Spring 2026), with per-course colors, times, titles, types and rooms.

Sources: [TSS Login and Navigation](https://students.ucsd.edu/my-tritonlink/tools/tool-help/tss-login-nav.html) · [TSS Project (ESR)](https://esr.ucsd.edu/projects/student/ecosystem/core-sis.html) · [UCSD Guardian, 2026-05-11](https://ucsdguardian.org/2026/05/11/new-student-system-to-replace-my-tritonlink-by-july/) · [Student Tools](https://students.ucsd.edu/my-tritonlink/tools/) · [TritonPlan source](https://github.com/hfjddjksaj/tritonplan)

---

## 3. Data capture

### 3.1 In the extension (normal path)

`extension/sites/tss/capture.js` runs in the page's **MAIN world** at `document_start` and wraps `window.fetch` and `XMLHttpRequest.prototype.open` / `send`. Original requests pass through untouched, and the script never sends a request of its own.

**Retired passive-only restriction (2026-12-11).** zizha removed the requirement that data access must be passive. It had conflated the initial implementation with a permanent architectural restriction: passive observation still depends on user-triggered requests, while a scoped read of the same verified endpoint can obtain the same authorized data without repeating navigation. The quarter investigation also showed that a card's retained data can be truncated, so observing its rendered model is not equivalent to inspecting the complete response. Access is now assessed by what it reads or changes, its scope and its handling of private data, rather than request initiation alone. Authentication handling and academic-record writes remain outside the feature scope. The v0.10.0 release at `bb6648b` retained passive capture. The subsequent source fix adds a scoped booked-course lookup when Export opens; timetable capture itself remains passive. Any future implementation must keep the installation and privacy descriptions accurate. Documentation: GPT-6 (Codex).

The former restriction first appeared in `a06d3b7` (2026-10-02, committed by Daniel Chen), in the original `CLAUDE.md` and `docs/01-background-tss.md` / `docs/02-data-capture.md`. Its recorded objective was identical server-visible traffic and no authentication handling. Those records contain no comparative evaluation, official UCSD prohibition on read-only API requests, or evidence of account bans.

- It only looks at same-origin responses whose path ends in `/EVENT_TIMETABLE_SRV/EventListSet` (kind `direct`) or matches `/sap/opu/odata/<namespace>/<service>/$batch` (kind `batch`), and only successful ones (`response.ok` for fetch, 2xx for XHR).
- From a `$batch` body it cuts out every `{"d": …}` document with a quote- and escape-aware brace matcher. It keeps only rows whose `__metadata.type` ends with `EVENT_TIMETABLE_SRV.EventList`, so other personal data in the same batch never leaves the MAIN world.
- It forwards the result with `window.postMessage(…, location.origin)` (§5.3).

After installing the extension, the user must **fully reload** the TSS home page so TSS requests the timetable again.

### 3.2 DevTools (debugging and field checks)

1. Open `https://tss.ucsd.edu/fiori` in Chrome and sign in yourself (no tool or AI takes part in login).
2. Open DevTools (`F12`, or `Cmd+Option+I` on Mac) → **Network**, filter `odata`, and enable **Preserve log**.
3. Fully reload the page (`Cmd+R` / `F5`).
4. Find `EventListSet?$filter=(EventDate …`. It may be its own row or inside a `$batch` row.
5. Open it → **Response**, and save the text as `input/timetable.json`. A `$batch` response is multipart text; save it whole.
6. Alternatively, right-click the request list → **Save all as HAR with content** → `input/tss.har`. HAR is JSON, with each response body in `content.text`.

Everything under `input/` (and any `*.har`) is git-ignored. The folder is not in the repository, so create it before saving. Re-check field names against a fresh capture before relying on them, since TSS may change.

`$batch` response shape:

```
--BATCH_xxx
Content-Type: application/http
Content-Transfer-Encoding: binary

HTTP/1.1 200 OK
Content-Type: application/json

{"d":{"results":[{"__metadata":{"type":"ITED_EVENT_TIMETABLE_SRV.EventList"},"EventId":"00001078",...}]}}
--BATCH_xxx--
```

To parse it, find each `{"d":`, brace-match the complete JSON, call `JSON.parse`, and identify the endpoint by `__metadata.type`: `EVENT_TIMETABLE_SRV.EventList`, `BC_OVP_BOOKED_MODULES_SRV.Module` or `PR_MY_MODULES_V2_SRV.ModuleHeader`.

**SAP formats**

- `"EventDate": "/Date(1790208000000)/"` is milliseconds since the epoch at **UTC midnight** of that calendar day, so `new Date(ms).toISOString().slice(0, 10)` gives `"2026-09-24"`. Do not convert to local time; in California that would move the date back a day.
- `"StartTime": "PT13H00M00S"` is an ISO 8601 duration (OData v2 `Edm.Time`) and means 13:00.

### 3.3 Hand-written data

For tests and UI work, write events directly in the event format of §4.1; `fixtures/term-events.json` is the example (§8.1).

---

## 4. Data model

### 4.1 Event (produced by `sites/tss/parser.js`)

`TritonCalParser.parseTimetable(body)` takes an `EventListSet` JSON string and returns `{ totalRows, events }`. Each event looks like this:

```js
{
  id: "00001078",                    // EventId (string)
  moduleId: "00012345",              // ModuleId, or ""
  date: "2026-09-24",                // EventDate as its UTC calendar date
  start: "13:00", end: "13:50",      // StartTime / EndTime, Los Angeles wall-clock time
  name: "CSE-101-LE (001-000)",      // EventName (falls back to CourseName)
  code: "CSE-101",                   // parsed from name; null if the format is unknown
  type: "LE",                        // parsed from name; null if unknown (TeachingMethod is not used)
  section: "001-000",                // parsed from name; null if unknown
  title: "Design and Analysis of Algorithms", // CourseName, or ""
  room: "Center Hall 115",           // trimmed Room, or null; Location and Building are ignored
  isExam: false                      // EventIsExam === true
}
```

Parsing rules:

- A row is dropped if it lacks `EventId`, a date or a time, or if `end <= start`. TSS sends holidays and other all-day markers as zero-length rows.
- Rows repeating the same `EventId|date|start` are dropped as duplicates.
- Events are sorted by date, start time and name.
- `code`, `type` and `section` come from the pattern `^(.+)-([A-Z]{2})\s+\(([^)]+)\)$`. Unrecognized names are kept as they are, with those three fields set to `null`; the parser never guesses.
- Events live only in the page's memory. The raw response is never stored.

The shared modules (`ics.js`, `offline.js`) and the TSS planning and rendering code all consume this shape. **A parser for a new site should emit the same shape** so it can reuse them.

### 4.2 Derived views (`sites/tss/plan.js`)

- `planWeek(events, weekStart)` lays out one natural week. It shows Monday–Friday, adding Saturday and Sunday only if they have events. Overlapping events sit side by side in columns. The hour range runs from one hour before the earliest event to one hour after the latest; an empty week defaults to 08:00–18:00.
- `planTypicalWeek(events)` and `planFinal(events)` follow the rules in §6.3. The editor composes quarter-aware plans with `groupQuarters`, `planTypicalRange` and `planSpecificWeek`, source-aware timezone conversion, and explicit weekday/hour presentation bounds; its fitted axis overrides the legacy `planWeek` padding. Offline HTML retains the natural-week planner.

### 4.3 The original `schedule.json` design (not implemented)

The 2026-10-02 plan defined a `schedule.json` contract (a term with holidays, courses → components → meetings, exams, and optional occurrences) for a static-HTML and command-line pipeline. The project switched to the extension on 2026-10-19 and never built that pipeline. Only `fixtures/fall2026-sample.json` uses the format. The full design can be read with `git show 65ce62a:docs/03-data-model.md`.

---

## 5. Extension architecture

Introduced in 0.7.0 (`f7445c9`), when the extension was split into shared and site-specific code for the multi-site plan in §1.2.

### 5.1 Layout

```
extension/
├── manifest.json            MV3 manifest; the source of truth for the version (§9)
├── _locales/en, zh_CN/      Translation sources (§7)
├── icons/                   Toolbar and store icons
├── shared/                  Event-model utilities and shared preferences
│   ├── locales.js           Generated from _locales by scripts/build-locales.cjs; do not edit
│   ├── i18n.js              Language state, translation and date formatting
│   ├── theme.js             System/manual state, standalone material and host colour tokens
│   ├── features.js          Independent default-on page features
│   ├── site-preferences.js  Exact site origins and independent appearance switches
│   ├── site-theme.js        Root appearance controller and Proxy early-canvas hint
│   ├── ics.js               ICS generator
│   └── offline.js           Standalone offline HTML generator
├── sites/
│   ├── tss/                 TSS timetable and appearance
│   │   ├── capture.js       MAIN world: passive fetch/XHR observer
│   │   ├── parser.js        EventListSet → events; date helpers
│   │   ├── plan.js          UCSD term calendar; typical week, Final and week layout
│   │   ├── timetable-image.js Live picture-canvas vector snapshot and local PNG encoding
│   │   ├── week-view.js     Full-screen timetable dialog
│   │   ├── site-theme.css   Local dark overrides for shared SAPUI5 and neutral HTML controls
│   │   ├── export-entry.js  Export button beside Upcoming Classes → More
│   │   ├── dashboard.js     Optional adaptive card ordering and sizing
│   │   └── content.js       In-memory capture state and embedded-entry wiring
│   ├── canvas/site-theme.css Canvas appearance only
│   ├── podcast/site-theme.css UCSD Podcasts appearance only
│   ├── sso/                 Login-page appearance
│   │   ├── site-theme.css   UCSD SSO appearance on two exact hosts only
│   │   └── duo-theme.css    Exact UCSD Duo tenant loading, security-key and error views
│   ├── campus/site-theme.css Selected UCSD campus CMS hosts
│   ├── parking/site-theme.css UCSD AIMS Parking appearance only
│   ├── prairielearn/site-theme.css PrairieLearn appearance only
│   └── hdh/site-theme.css    HDH resident portal, undergraduate-housing site and Pavo housing information
├── popup/                   Compact toolbar status/settings overview (popup.html, popup.js)
├── options/                 Dedicated settings page (options.html, options.js)
└── PRIVACY.md               Privacy policy shipped in the ZIP (the install guide is the root README)
```

Outside `extension/`: `scripts/` (locale build, packaging, optional browser checks and store material generation), `store/listing.json` (submission metadata, not runtime code), `tests/`, `fixtures/`, `input/` (created locally for real captures only, ignored, not in the repository) and `out/` (ignored build output).

### 5.2 Modules

| File | Runs in | Publishes | Needs at load time | Calls later |
|---|---|---|---|---|
| `sites/tss/capture.js` | TSS page, MAIN world | none (sets `window.__tritonCalCaptureInstalled`) | none | none |
| `shared/locales.js` | isolated world, popup, options | `TritonCalMessages` | none | none |
| `shared/i18n.js` | isolated world, popup, options | `TritonCalI18n` | `TritonCalMessages`, `chrome.storage` | none |
| `shared/theme.js` | isolated world, popup, options | `TritonCalTheme` | `chrome.storage`; optional `matchMedia` | none |
| `shared/features.js` | TSS isolated world, popup, options | `TritonCalFeatures` | `chrome.storage` | none |
| `shared/site-preferences.js` | isolated world, popup, options | `TritonCalSitePreferences` | `chrome.storage`, `URL`; optional `matchMedia` | `TritonCalTheme.resolved` for inherited themes |
| `shared/site-theme.js` | isolated world, supported documents/frames | `TritonCalSiteTheme` | `TritonCalTheme`, `TritonCalSitePreferences`, document root and URL | none |
| `sites/tss/parser.js` | isolated world | `TritonCalParser` | none | none |
| `sites/tss/plan.js` | isolated world | `TritonCalPlan` (quarter/date planning, actual weeks, display bounds and source-aware timezone conversion) | `TritonCalParser` | none |
| `shared/ics.js` | isolated world | `TritonCalIcs` | none | none |
| `shared/offline.js` | isolated world | `TritonCalOffline` | none | `TritonCalI18n`, `TritonCalTheme` |
| `sites/tss/timetable-image.js` | isolated world | `TritonCalTimetableImage` (`capture`, `svg`, `png`) | none | Owned timetable DOM, canvas, Blob URLs |
| `sites/tss/week-view.js` | isolated world | `TritonCalWeekView` (`create`) | `TritonCalI18n`, `TritonCalTheme`, `TritonCalSitePreferences`, `TritonCalPlan`, `TritonCalIcs`, `TritonCalOffline` | `TritonCalTimetableImage` |
| `sites/tss/export-entry.js` | TSS isolated world | `TritonCalExportEntry` | `TritonCalI18n`, `TritonCalFeatures`, `TritonCalSitePreferences` | Callbacks provided by content.js |
| `sites/tss/dashboard.js` | TSS isolated world | `TritonCalDashboard` | `TritonCalFeatures`, layout DOM and geometry | none |
| `sites/tss/content.js` | isolated world | none | `TritonCalI18n`, `TritonCalTheme`, `TritonCalFeatures` | `TritonCalParser`, `TritonCalWeekView`, `TritonCalExportEntry`, `TritonCalDashboard` |
| `popup/popup.js` | popup page | none | `TritonCalI18n`, `TritonCalTheme`, `TritonCalSitePreferences`, `TritonCalFeatures` | `chrome.tabs`, `chrome.runtime.openOptionsPage` |
| `options/options.js` | options page | none | `TritonCalI18n`, `TritonCalTheme`, `TritonCalSitePreferences`, `TritonCalFeatures` | Shared preference setters |

### 5.3 Runtime flow

1. **Capture → content script.** `capture.js` posts `{ channel: "tritoncal:timetable:v1", url, kind: "direct" | "batch", body }` to `location.origin`. `content.js` accepts the message only if `event.source === window`, the origin matches, the channel matches, and the URL path is again an `EventListSet` or a `$batch`. It then calls `parseTimetable` and keeps `{ totalRows, events, capturedAt }` in memory.
2. **Initialization.** Once language, theme and feature preferences and `document.body` are ready, `content.js` prepares the hidden week view and `export-entry.js` mounts the enabled Export entry in the Upcoming Classes footer beside More. No floating launcher or small panel is added.
3. **Week view.** `week-view.js` renders a full-screen dialog (closed shadow DOM, host `#tritoncal-week-root`) with Typical week / Finals and grouped colour/export controls. A source-backed Quarter selector scopes both previews before planning. It has no language selector; interface language is configured only in Settings. It re-renders when new data arrives while open. Escape closes it, Tab stays within the dialog, and closing restores the previous focus. Language changes and resizing preserve the scroll position and current control.
4. **Popup.** `popup.js` describes the active tab: host and reported appearance state (dark, original, disabled, authentication-excluded or unavailable). Supported pages offer a switch for their appearance group. Eligible TSS pages also offer the default-on **Schedule export** and **Smart card layout** switches. There is no Your schedule card, timetable-readiness query or action that opens/exports a timetable in the popup. The only tab message is the top-frame-only `tritoncal:get-site-status`, returning `{ site, state, preference }` from owned markers/preferences. Missing/invalid replies are unavailable; retries only repeat this local check. Category links open the relevant Settings section; **Detailed settings** opens all settings. The shortcut remains `Ctrl+Shift+K` (`Cmd+Shift+K` on Mac), opening the controls popup.
5. **Settings.** The manifest opens `options/options.html` in a browser tab. Raised left navigation groups **General** and **About** under global settings, followed by **TSS**, **Canvas**, **UCSD Podcasts** and **Other websites**. The right side is one continuous document in that order. Other websites contains SSO, UCSD campus websites, Parking, PrairieLearn and HDH, retaining each group’s independent controls. General contains interface language and the global theme. Each website section contains its appearance switch and **Follow global / Follow system / Light / Dark** theme selection, plus a collapsed list of exact hosts. TSS also contains the independent default-on Schedule export and Smart card layout switches. Navigation scrolls to the chosen section, while passive scrolling updates its location highlight without adding browser-history entries or moving keyboard focus. At 760 px and below, a sticky grouped section selector replaces the sidebar links. Both modes reserve an anchor offset, and reduced motion skips smooth scrolling. Controls wait for initial reads and save on change. New hashes are `#global`, `#about`, `#other` and the site IDs; the popup links directly to General or the active site's detail. Legacy hashes `#appearance-settings`, `#feature-settings` and `#site-theme-settings` still focus their original controls after preferences and native fragment navigation finish. Unknown hashes do nothing; ordinary preference updates preserve the controls and focus.
6. **Language.** `i18n.js` separates the preference (`auto`, `en`, `zh_CN`) from the resolved language. It defaults to the browser UI language, preserves existing manual choices, and listens to `storage.onChanged` so the Settings page, popup summary and week view stay synchronized, including when automatic and manual preferences resolve to the same language.
7. **Theme.** `theme.js` owns the global automatic/manual choice used by the popup, Settings and downloaded offline HTML. `site-preferences.js` separately resolves each site's choice: `global` inherits the global result, `auto` reads the system directly, and `light`/`dark` remain manual. The timetable editor initially resolves the current TSS appearance into an explicit Light or Dark picture choice. After initialization, its two-choice menu controls the artifact independently and does not modify site/global preferences or follow later system changes. The choice survives closing/reopening in the same page but is not persisted across reloads. Offline HTML continues to embed the global theme preference.
8. **Site appearance.** Nine appearance content-script entries for eight independent groups inject each group's CSS and `shared/theme.js` → `shared/site-preferences.js` → `shared/site-theme.js` at `document_start`, with `all_frames` and `match_about_blank`. The exact HTTPS host registry is in §6.8; no arbitrary host or subdomain wildcard is used. The controller sets/removes `data-tritoncal-site-theme` on the document root and reads that owned marker for the popup status reply. The authentication-route helper lives in `site-preferences.js` so the popup and controller share the same policy; the controller retains its earlier helper alias. CSS handles late controls and SPA routes. Matching child frames run theme code, not capture or timetable handlers. Authentication routes are excluded except on the three exact SSO hosts and the exact TSS ACS handoff in §6.8. Related blank/srcdoc frames inherit the parent URL's group and exclusion policy.

### 5.4 Why globals, and why load order matters

All scripts listed in one `content_scripts` entry run as classic scripts in the same isolated world, and content scripts cannot `import`. Each file therefore publishes one global, and several files read other globals **when they load** (`plan.js` reads `TritonCalParser`, and `week-view.js` destructures `TritonCalPlan`). The order in `manifest.json` is part of the contract:

`shared/locales.js` → `shared/i18n.js` → `shared/theme.js` → `shared/features.js` → `shared/site-preferences.js` → `sites/tss/parser.js` → `sites/tss/plan.js` → `shared/ics.js` → `shared/offline.js` → `sites/tss/week-view.js` → `sites/tss/export-entry.js` → `sites/tss/dashboard.js` → `sites/tss/content.js`

Each site-theme entry is independently loadable as `shared/theme.js` → `shared/site-preferences.js` → `shared/site-theme.js`. Shared modules reuse existing globals instead of creating duplicate preferences or listeners. There is no dependency on which entry starts first. These entries follow Chrome's [matching-frame and related blank-frame rules](https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts#frames); origins outside the explicit registry, including external authentication providers and embedded tools, are not matched. The TSS theme entry precedes the timetable entry so its small controller can mark the root before the larger timetable scripts initialize; the MAIN capture entry remains first.

`tests/modules.test.cjs` loads the isolated-world scripts in manifest order and fails if any `globalThis.TritonCal*.member` referenced in any extension file does not exist.

`capture.js` must run in the MAIN world, because only there can it see the page's own `fetch` and XHR. The MAIN and isolated worlds share nothing except `window.postMessage`.

### 5.5 Shared versus site code

- `shared/` holds the event-model utilities and reusable language/appearance controllers. The site-preferences module contains the explicit supported-origin registry.
- `sites/<site>/` holds everything site-specific: how to observe the site, how to parse it, and its UI.
- `plan.js` and `week-view.js` stay in `sites/tss/` for now, because they embed the UCSD term calendar and TSS-specific UI. Move them, or the parts a second site needs, into `shared/` when that site exists, not before.

### 5.6 Adding a site (checklist)

1. Create `extension/sites/<site>/`. An appearance-only site needs CSS and a registry entry in `shared/site-preferences.js`. Add data-access/parser/content scripts only if data functionality is separately authorized; data access follows §1.3, and parsers should emit the §4.1 event shape.
2. Add `content_scripts` entries for the site's `matches`, listing the shared files the site needs. Each entry is injected independently.
3. Widen `tests/manifest.test.cjs` deliberately. Its allowlist contains only the explicit §6.8 HTTPS hosts, and capture/timetable entries remain TSS-only. Update `extension/PRIVACY.md` and both root READMEs in the same change.
4. Add the new files to the allowlist in `scripts/package.cjs`, update the count in `tests/package.test.cjs` and add matching file references and resource destinations to the Safari extension target (§5.9).
5. Keep `tests/modules.test.cjs` loading all isolated-world entries together and each entry independently. Shared modules that appear in more than one entry must remain idempotent.
6. Add synthetic fixtures and tests for the new site's styles and any parser.

### 5.7 Backend (planned, not built)

There is no `background/` folder or service worker yet; an empty placeholder would be dead code. A backend will need:

- a `background.service_worker` entry in the manifest;
- probably `host_permissions` for the backend origin;
- changes to `tests/manifest.test.cjs`, which asserts that `background` and `host_permissions` are absent;
- a rewrite of `extension/PRIVACY.md`;
- a decision on exactly what data leaves the browser (§1.2).

### 5.8 Guards enforced by tests

- `manifest.test.cjs`: permissions are exactly `["activeTab", "storage"]`; there are no `host_permissions`, no `background` and no `externally_connectable`. Content scripts match only the exact §6.8 hosts; capture and timetable scripts remain in the TSS top frame.
- `capture.test.cjs`: only `EventListSet` rows are forwarded, other rows in a `$batch` are dropped, failed responses and other origins are ignored, and the page's request passes through unchanged.
- `content.test.cjs`: schedule status remains false until passive data and the view are ready, accepts a received empty timetable, returns only a boolean, does not open the view during checks, and rejects foreign capture messages.
- `package.test.cjs`: the ZIPs contain exactly the 40 allowlisted files (including `PRIVACY.md`, shared appearance modules, nine site CSS files, the timetable-image module and the two options-page files) and nothing private (`input/`, `.DS_Store`, stray files).
- `site-preferences.test.cjs`: default-enabled switches use independent keys, synchronize safely across pages, preserve newer changes during initial reads, and accept only exact supported HTTPS origins.
- `site-theme.test.cjs` and `manifest.test.cjs`: only theming enters matching child/related blank frames, authentication paths are skipped outside the exact SSO origins and the exact TSS ACS handoff, delayed/replaced document roots work, and the controller never requests resources or reads page/form content.
- `offline.test.cjs`: offline HTML holds no TSS ids and cannot be broken out of with `</script>`.
- `modules.test.cjs`: cross-module references resolve (§5.4).
- `agent-entry.test.cjs`: AI tool entry files (`CLAUDE.md` and similar) exist only at the allowed paths and contain only a one-line pointer to `AGENTS.md`.

### 5.9 Safari Web Extension

The shared `TritonCal` scheme in `safari/TritonCal.xcodeproj` builds a SwiftUI setup app and embeds `TritonCal Extension.appex` on macOS, iOS and iPadOS. The target minimums are macOS 15.4 with Safari 18.4, and iOS/iPadOS 18.4. The manifest relies on main-world injection at document start for the passive TSS observer and related blank-frame injection for appearance. Keep the capture and appearance scopes in §5.3 separate. See [Apple’s compatibility guide](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility) and [Safari 18.4 WebKit changes](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/).

The Xcode Web Extension group points at `../extension`. Explicit copy phases preserve the paths of the 40 files in `scripts/package.cjs`. Both browsers use the same manifest, popup, options, translations, scripts, images and styles. Two changes in `extension/` distinguish this branch from tag `v1.0.1`. The short-viewport rule in `week-view.js` lets the workspace scroll vertically at heights up to 580 CSS pixels, keeping at least 320 pixels for the preview. Image export uses the same canvas as preview. The English extension description in `_locales/en/messages.json` and the generated `shared/locales.js` is now 106 characters to fit the 112-character limit reported by Apple's distribution validator.

The app reads the extension’s enabled state on Mac and from iOS/iPadOS 26.2. The user can open settings with the corresponding SafariServices API. Earlier mobile systems show manual instructions. [Apple’s settings API](https://developer.apple.com/documentation/safariservices/sfsafarisettings/openextensionssettings%28foridentifiers%3Acompletionhandler%3A%29) may land at the Settings home screen in the simulator. The full path is Settings → Apps → Safari → Extensions → TritonCal. Website access remains under the user's control. Reload TSS after granting access.

The native request handler completes requests without reading their input. The extension retains its existing permissions and data flow (§1.3 and §6.7). Safari keeps its own local preferences. The setup text has an English and Simplified Chinese string catalog. The checked-in native icons use the v1.0.1 calendar and trident. To regenerate only the native PNGs after a brand change, use `node scripts/build-brand.cjs --safari` in the optional external Playwright environment from §8.2.

**Try a sample timetable** opens a separate Mac window or a full-screen view on iPhone and iPad. GPT-6 (Codex) implemented and documented this offline mode at zizha's request. `SampleBrowser.swift` loads the bundled extension in a temporary WebKit controller. `Sample.html` and `Sample.js` supply a fictional dashboard and one example for each of the eight appearance groups. Their base URLs let WebKit match the real content scripts. Only the TSS example passes the 128 fictional records in `fixtures/term-events.json` to the timetable parser through the existing same-origin message. Empty module IDs skip the quarter lookup. The popup, settings, editor and exporters come from the extension.

The sample uses a nonpersistent website data store and extension controller. WebKit classifies this in-memory tab as private. Its private-data and site grants apply only to that controller and cannot change Safari's permissions. The sample blocks remote HTTP(S) and WebSocket resources with a content rule list, limits navigation and applies a restrictive content security policy to the page. A user can open the project or privacy links in the system browser. On macOS the sandboxed host needs the network client entitlement for WebKit even to render the in-memory page. Its user-selected file entitlement enables the system save panel. Only the four expected TSS blob downloads can reach that panel. Closing the sample discards its preferences and leaves user-saved exports intact.

The app explains local processing before activation. A user-initiated link opens the [public privacy policy](https://github.com/Relay-studio-ucsd/TritonCal/blob/v1.0.1/extension/PRIVACY.md) in the system browser. The native app bundles `PrivacyInfo.xcprivacy` with no tracking, tracking domains, collected data types or required-reason APIs. The setup app and native handler use no third-party SDK. See [§10.3](#103-apple-app-store-preparation) for the separate App Store Connect disclosures.

---

## 6. Technical decisions

Who decided what and when is recorded in §11. Entries here state the current rule.

### 6.1 Stack

- Node.js ≥ 20, plain JavaScript, zero npm dependencies. Tests use the built-in `node --test` and load extension files into `vm` contexts.
- The extension is Chrome MV3 with no build step; `scripts/build-locales.cjs` generates translations; `scripts/build-brand.cjs` refreshes the shared inline mark from the SVG source.
- ICS and ZIP files are written by hand-rolled code: `shared/ics.js`, and `scripts/package.cjs` (uncompressed ZIP with CRC32 and fixed 1980-01-01 timestamps, so the same sources produce the same ZIP).

### 6.2 User interface

- **Calendar-and-trident identity (1.0.1, 2026-12-11).** zizha supplied a calendar reference and the angular diagonal UCSD Triton trident reference, and requested replacing the calendar's month/date text with the trident. The new mark retains the rounded paper and binding rings, with a UCSD navy header (`#182B49`), yellow rings/outline (`#FFCD00`), light paper (`#F5F0E6`) and a navy diagonal trident. It replaces the old blue calendar and text-only T in the toolbar, popup, Settings and timetable-editor header. Dark owned UI uses a deep navy paper/header, a visible border and a solid yellow trident; inline SVG colours follow the interface's resolved theme through shared CSS variables. Two additional transparent 16/32 px dark PNGs bring current extension archives to 40 files. No month, date or TM text is embedded. `extension/icons/icon.svg` is the single vector source; `scripts/build-brand.cjs` generates the inline `TritonCalTheme.brandMark` used in owned UI without remote assets or new web-accessible resources. Run `node scripts/build-brand.cjs --png` with the external Playwright/Chrome environment to regenerate the committed transparent 16/32/48/128 px PNGs. Ordinary packaging refreshes only the inline SVG and needs no additional dependency. In popup/Settings contexts where `chrome.action` is available, `shared/theme.js` calls `action.setIcon` at load and on system colour-scheme changes, selecting the light or dark PNG pair independently of manual interface colour. Icon paths are resolved with `chrome.runtime.getURL()` so nested popup/Settings documents always load from the extension root. Relative `icons/...` strings were reproduced as missing action icons in Chrome 159 because they resolve under the calling page directory; catching the API rejection does not prevent Chrome from logging that load error. No permission or background service is added. Before an extension page opens, Chrome can show the generic manifest icon; after that page closes, later system changes are applied at the next opening. Chrome custom toolbar themes are not directly detected. Implementation and this documentation were written by GPT-6 (Codex). The published v1.0.0 archives retain their original icons; the v1.0.1 packages and store materials include the new icon. Verification passed 135 unit tests, the full bilingual UI/loading/export checks, and store-generation checks of resolved paper brightness and trident/paper contrast in both schemes. Transparent dark 16/32 px raster assets and the 40-file packages were checked against current source.
- **Standalone extension UI: inset Neumorphism.** On 2026-12-11, zizha chose inset Neumorphism for TritonCal's own documents: the toolbar popup, dedicated Settings page and exported offline timetable. This supersedes the earlier white-card/Immersive Translate direction. A common grey-violet material, rounded corners and paired inner shadows make panels and controls appear recessed. Pink accents remain for actions and selection. Both light and dark modes use this treatment; hover, pressed, checked, disabled and keyboard-focus states remain distinguishable. The later Options navigation and brand-mark decisions are explicit exceptions: the Options sidebar and brand-mark bases in the popup, Settings and timetable editor are raised using the shared `--tc-raised` shadows, while selected navigation and right-side detail cards remain inset. The raised brand bases use the same surface colour in light/dark modes; forced colours remove decorative shadows. Text, borders and native checkbox marks communicate state independently of shadows. Forced-colour mode replaces the decorative depth with system-colour boundaries; offline printing removes depth and uses a light canvas.
- **Website integrations follow their host; the editor is TritonCal UI.** The embedded Export button and appearance-only adapters keep the website's design language, and do not restyle websites as Neumorphism. On 2026-12-11, zizha explicitly classified the full timetable preview/export editor as TritonCal's own component: its shell, sidebar, fields, view selectors, download actions and header therefore use the standalone inset Neumorphism material in both schemes. This supersedes the previous Fiori-style editor controls. The selected timetable picture remains separate: TritonLink Classic is the default, with Fiori and inset Neumorphism available. A closed shadow root scopes the editor. There are no floating launchers or small panels.
- The timetable sidebar groups quarter/date scope, view, composition, appearance and exports. On narrow screens the groups move above the timetable. The picture supports either a proportional time axis or compact chronological course lists for all three styles.
- Colour by course, or a single colour. Single colour offers seven presets (mist, ocean, lavender, sage, olive, sand, rose) and a native custom picker. The choice is stored in TSS-origin `localStorage` under `tritoncal:mono-color`; if storage is unavailable, the choice lasts for the session.
- Fiori and Neumorphism cards show source course code/type, title, time and room. TritonLink Classic follows the supplied reference: square coloured blocks, time first, source code/type next, and an underlined room; the full source title remains in the card tooltip. No source field is translated. Timeline density adapts to the available canvas height, retaining code/time first and full source details in the card tooltip; compact mode uses natural card height. Picture exports use the same visible field density as the canvas, rather than a separate full-detail layout.
- The time grid has a 12 px inset at top and bottom so the first and last hour labels are visible (`53f195a`).
- The complete timetable fits its available preview area with no grid scrollbar. Timeline preview keeps the full available width and fits hours vertically, with course-code/time/detail density chosen by block height; full details remain in the native card tooltip. Compact preview scales uniformly when necessary. Resizing recalculates the fit. The single visible `.picture-canvas` includes the scope heading, view/timezone caption, margins and fitted grid. PNG/SVG serialize this exact canvas and retain its aspect ratio, field visibility and course geometry; resizing updates the shared composition. There is no detached export layout or export-only heading/padding. Editor controls may scroll independently on smaller windows.
- The popup retains current-page information and local appearance/feature switches. Website actions belong in the website: TSS **Export** is beside **More** in the Upcoming Classes footer and opens the existing timetable/export dialog. The Schedule export preference is enabled by default and is shared with Settings → Website settings → TSS. Turning it off removes the entry and closes an open dialog, while passive in-memory schedule capture and the independent theme choice remain unchanged. Smart card layout is a separate default-on feature with its own popup/Settings switch.
- The popup maintenance patch uses an 18 px rounded content shell with shared light/dark colours; Chrome and the operating system retain control of the native popup window border. Retry controls retain a usable focus target while checking and restore focus to the result action, without reclaiming focus if the user moves elsewhere. Duplicate recovery instructions are suppressed when the TSS card already explains the next step.
- Desktop comes first. Phone layout exists (narrow screens get a full-screen dialog) but has not been checked on a real device.

Upgrading from an earlier preview: reload TritonCal on the browser's extensions page, then fully reload the TSS home page yourself. In Student Overview, use **Export** beside **More** in Upcoming Classes. Enable **Schedule export** in the toolbar popup or Settings → Website settings → TSS if the entry was turned off. The old bottom-right launcher remains removed. The toolbar shortcut opens the control popup; it does not execute a website action or request timetable data. If Export is disabled while the feature is on, wait for TSS to receive its schedule data or reload the home page yourself.

**Global theme preferences (introduced in 0.9.0).** The global preference offers **Follow system / Light / Dark**. With no saved choice, the resolved theme follows the browser's `prefers-color-scheme` media query, including live changes. A manual Light/Dark choice persists until Follow system is restored. Only the preference (`auto`, `light`, `dark`) is saved under `tritoncal:theme` in `chrome.storage.local`; automatic mode never saves an inferred scheme. Invalid/removed values restore automatic mode. Failed storage or unavailable media-query APIs leave the current interface usable with the existing fallback behaviour. Revision checks prevent stale initial reads from overwriting a newer local choice or storage notification.

`TritonCalTheme.styles()` generates the standalone light/dark material and inset-shadow variables for the popup, Settings page and offline HTML. `styles(true)` retains host-scoped Fiori variables for ordinary integrations. The owned editor calls `styles(true, "standalone")` for shadow-scoped standalone material, then scopes `styles(true, "host", '.scroll[data-style="fiori"]')` to its Fiori picture only; choosing that picture does not switch the editor shell back to website styling. Preference resolution and synchronization are shared; visual treatment is separated by context. Native controls use `color-scheme`; course backgrounds blend existing course colours with the surface while borders and the saved single-colour choice remain intact. These styles stay scoped to TritonCal's UI. From 0.10.0 the same preference also controls enabled site adapters (§6.8), without changing browser/system settings. The Settings page controls the global default and per-site choices. The timetable’s Appearance group now edits only the picture’s explicit Light/Dark and style choices; the popup summarizes the global interface preference and reports the current site’s own mode.

**Embedded entry (requested by zizha on 2026-12-11).** On the real Student Overview, `__box52` was the right-aligned flex row containing the Upcoming Classes More button. Its generated box number is not used as a selector: the adapter locates the observed stable button `application-YStudent-Overview-component---card12Original--idMoreButton` and inserts an owned sibling wrapper immediately before its flex item. It builds a native button using the same SAP button classes, without cloning the original element or copying handlers, data or values. A child-list observer batches reconciliation around SAP re-renders using only that fixed ID and parent structure. It does not read card text or forms, perform original-page actions or request data. The entry waits for passively received data, survives a changed box ID, updates its label with language changes and is removed when disabled or on excluded authentication routes. `tritoncal:feature:scheduleExport` is an independent local boolean, enabled when absent/invalid; late reads cannot overwrite newer changes. Implementation and documentation: GPT-6 (Codex).

**Adaptive TSS dashboard (requested by zizha on 2026-12-11).** The real Student Overview uses absolute-positioned SAP OVP wrappers with inline widths, heights and translations. At the observed 1920 px viewport, most wrappers were about 307 px wide, the DES card was 1280 px tall, Booked Courses occupied two columns and Upcoming Classes was constrained to one. A temporary preview confirmed that the existing calendar/event columns can sit beside each other when given room; that preview and the temporary DOM ordering were removed after inspection.

`sites/tss/dashboard.js` implements an optional, default-on **Smart card layout** feature, independent of exports and appearance. It is confined to the confirmed Student Overview hash and OVP container. A local boolean `tritoncal:feature:smartLayout` synchronizes popup and Settings controls. The controller reuses the original card nodes and handlers. It moves Upcoming Classes and Booked Courses first, followed by campus apps, other links, profile, DES and Alumni; unknown cards follow in their original relative order. DOM order matches that priority order, and atomic node moves or a focus-preserving fallback retain keyboard focus. Disabling the feature or leaving the route removes owned attributes/styles and restores original card order and native positioning. The site-theme stylesheets continue to handle colours only.

Container width, rather than a fixed device category, determines 1–5 columns, with 288 px minimum column width and 16 px gutters. Upcoming Classes spans two columns when possible, with a 624 px maximum width; its calendar/event layout stacks in narrow cards. Booked Courses starts as a narrow card. Booked Courses and DES each expand to two internal columns when their single-column content exceeds a viewport-sensitive height target (400–640 px) and at least 592 px is available for the expanded card (two 288 px tracks and their 16 px gutter). Each arrangement measures the single-column geometry before applying the chosen columns in the same animation frame, so reduced wrapping after expansion cannot make the decision oscillate. Natural card height is measured after width changes and rounded into 4 px CSS Grid row spans, providing a deterministic masonry-like packing heuristic rather than a claim of globally optimal two-dimensional packing. **Cards have no internal scrolling:** navigation and course lists expand fully, and scrolling stays at page level. Navigation labels can wrap, and their flex/grid children can shrink rather than forcing horizontal overflow. `ResizeObserver` watches the container and card content, child-list observation handles late/replaced cards, and a single queued animation frame batches measurement and updates. Only IDs, classes, parent relationships and geometry are used; card text, input values and records are not read or stored. No SAP layout API, original-page action or network request is invoked. The source version remains 0.10.0. Implementation/documentation: GPT-6 (Codex).

**Compact Booked Courses (2026-12-11).** The observed object-list rows used 125 px per course, with stacked credit units and metadata. The adapter keeps the original rows, content, focus targets and More handler, but uses 14 px wrapping course titles and credits, inline 12 px credit units, and wrapping 12 px course-code/term metadata. Unnecessary list margins and fixed content heights are removed. A temporary live preview reduced the five loaded rows to about 62 px each and displayed all five without internal scrolling; 320 px and 360 px viewport checks also found no internal card scroll regions. Narrow-card previews displayed all five loaded courses at 378 px and, after enabling five outer columns, about 299 px. DES used two internal columns within the corresponding two-track card. The final 1920 px preview and 320 px check found no internal dashboard scroll region after navigation labels were allowed to wrap. It does not load the remaining courses behind More. These temporary styles confirm those rendered arrangements; the automatic column decisions have synthetic coverage and require an extension reload for persistent use. Implementation/documentation: GPT-6 (Codex).

**Compact Upcoming Classes (2026-12-11).** zizha requested reducing the card's actual space consumption, rather than forcing one column or stretching the event area into the unused space. The five-column wide-screen arrangement reduces its two-track width, and a 624 px cap prevents unnecessarily wide cards at intermediate sizes. Intrinsic-width `.sapUiVlt` wrappers and the fixed-width event list become fluid within that bound. At card widths of at least 576 px, a CSS container query places the calendar on the left and events, compact left-aligned Export/More controls and the existing legend on the right. `display:contents` on the calendar's non-interactive layout wrapper lets CSS place the original legend below the events without moving or cloning SAP nodes. This fills the former empty lower-right area while retaining the original calendar, legend, controls and handlers. The narrow fallback keeps the calendar, legend and events vertically stacked; the calendar's maximum width keeps its days inside the card. The final live preview changed the wide card from 772 × 436 px to about 614 × 328 px (excluding its 16 px external bottom gutter). Separate 640 px and 320 px viewport checks retained the two-column and stacked modes respectively, with no document overflow; all 35 displayed calendar day cells fit in the 320 px view. These are temporary source-style previews; reloading TritonCal is required for persistent use. Implementation/documentation: GPT-6 (Codex).

**Existing backdrop and continuous motion (requested by zizha on 2026-12-11).** The broad dark-theme canvas rules made `#canvas`, the overview app host and DynamicPage containers opaque above the user's chosen shell image. When the observed `.sapUiShellBackgroundImage.sapUiGlobalBackgroundImageForce` exists, the appearance adapter now makes only that image layer and those outer overview containers transparent with normal image blending. The original image declaration and opacity remain unchanged, card surfaces remain opaque, and the dark root/body remain underneath as a loading fallback. This preservation is independent of Smart card layout. A temporary live preview restored the existing image through all four formerly opaque containers; screenshots were limited to the backdrop and Upcoming Classes and were emitted directly, not saved.

The layout controller uses a FLIP-style position transition on each original `.sapUiComponentContainer`, with a 280 ms Web Animations `translate` and `cubic-bezier(.22,1,.36,1)` easing. It records positions relative to the layout root so page scrolling does not become a movement offset. A new target during movement starts from the current animated position; an unchanged target keeps its existing animation. The first mount and replacement roots do not fly in from unrelated native positions. Only owned animations are canceled on feature disable, route exit, hidden documents or a live `prefers-reduced-motion: reduce` change. Reduced motion applies the final layout immediately. Translation does not scale text, replace SAP's own transforms, clone cards or create an overlay. Root clipping with an 8 px visual margin prevents temporary horizontal page overflow while retaining card shadows/focus outlines. A live temporary motion preview recorded moving original cards during resize without horizontal overflow, and the viewport override was reset. Persistent source behavior, including interrupted movement and reduced-motion changes, is checked with invented data in the browser regression below. Implementation/documentation: GPT-6 (Codex).

**Return-from-subpage repair (2026-12-11).** zizha reported that entering a subpage and returning made the dashboard look differently ordered. Live inspection found a fixed priority DOM order and allocated row spans, but no `data-tritoncal-layout` marker: SAP absolute positioning was visible again. Restoring that single owned marker immediately restored the adaptive grid. Navigating to Schedule of Classes and back reproduced the missing marker after TSS recreated/repainted the overview. The earlier regression changed the hash only and did not simulate SAP clearing extension-owned attributes after the controller had mounted.

The controller now checks its marker and stylesheet on every arrangement and watches only relevant layout attributes: the root marker/column variables, each tracked card's row-span style and internal-column marker, and availability of its owned stylesheet. If SAP clears this state, the next batched arrangement restores it before sizing. Expected values and idempotent writes prevent the observer from continually reacting to its own repairs; disabling the feature disconnects this observer before restoring native state. A new negative test failed on the previous code when the marker was removed from a cached container. The repaired browser check also covers inline-style resets, a replaced root followed by a later marker wipe, identical full-card geometry after a refresh with the same content, and zero continuing mutations at rest. After zizha reloaded the extension, a real Schedule of Classes → Back check retained the `smart` marker and relative card positioning. This confirms that observed navigation case; it does not establish every subpage workflow. Code/documentation: GPT-6 (Codex).

**Options navigation and per-site themes (requested by zizha on 2026-12-11).** Global settings contain language, global theme and About. Site-specific appearance and functional controls are grouped by website. Following zizha’s clarification, all sections remain continuously visible; the navigation locates them rather than switching panels. SSO through HDH share an Other websites navigation entry, with five compact rows inside one inset card and unchanged preferences. Each row shows the site name, resolved appearance, theme selector and enable switch; descriptions and exact hosts stay in a collapsed disclosure. On narrow screens, selectors move below the name and switch. The left rail uses raised Neumorphism, with an inset selected item; the right detail cards and controls remain inset. A sticky compact section selector replaces the links on narrow screens. Explicit navigation scrolls smoothly unless reduced motion is requested. A batched passive scroll handler highlights the section crossing the reading offset, without rewriting the URL or stealing focus. Direct hashes to grouped sites still reach their individual blocks; clicking the same hash again repositions it. Language/storage updates preserve controls and focus. About contains the version and project/privacy links; local-storage implementation notes are not shown in the main flow.

Existing `tritoncal:siteTheme:<id>` enable booleans are preserved. New `tritoncal:siteThemeMode:<id>` values are `global` (default), `auto`, `light` or `dark`. `themePreference`, `resolvedTheme` and `setThemePreference` in `site-preferences.js` share resolution across Settings, the site controller, popup status and the timetable editor's initial default. Global inheritance uses `TritonCalTheme.resolved()`; site `auto` has its own system media-query listener so a manual global choice cannot suppress system changes. Separate revision counters for flags and modes protect concurrent changes and late initial reads. Invalid/removed modes restore inheritance; storage failures retain usable session choices. Defaults and inferred colours are not written. The enabled switch and theme mode remain independent, and each key is saved separately. The Proxy early canvas hint uses the effective SSO mode. The timetable editor now has its own Light/Dark picture choice; it no longer edits the TSS site mode. Standalone offline HTML continues to embed the global preference at download. No manifest scope, permission type, site action, capture path or source version changes. Implementation/documentation: GPT-6 (Codex).

### 6.3 Typical week and Final

**Finals-week hypothesis checked on 2026-12-11 (GPT-6 (Codex)).** The official [2025–2026](https://blink.ucsd.edu/instructors/resources/academic/calendars/2025.html), [2026–2027](https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html) and [2027–2028](https://blink.ucsd.edu/instructors/resources/academic/calendars/2027.html) calendars cover nine regular Fall/Winter/Spring quarters. In all nine, finals start the day after instruction ends and finish on the official quarter-end date. Fall/Winter finals span eight inclusive days (Saturday through the following Saturday); Spring spans seven (Saturday through Friday). Selecting only the final seven days would omit the first Saturday in Fall/Winter.

"Week twelve" is not invariant. Counting the Monday-based week containing the official quarter-begin date as week one, Fall 2026 finals span weeks 11–12, Winter 2027 spans weeks 10–11, and Spring 2027 spans weeks 11–12. The week number also depends on whether administrative quarter start or instruction start is used. Summer sessions have different lengths and final-exam arrangements. Therefore the verified relationship uses official instruction/quarter boundaries, not a fixed week number or the last event the student's page happens to have loaded. The inspected timetable responses have not supplied official quarter-end dates. No last-loaded-week or twelfth-week heuristic has been enabled.

Following zizha's request, the Final view retains existing exam-flag handling and adds unobtrusive English/Chinese text explaining that flags and finals-period filtering can omit or misclassify events and that the course's actual exam arrangements take precedence. Source flags and export data remain unchanged.

**Mixed-quarter failure and acceptance gap (2026-12-11).** zizha reported an empty Typical week despite loaded course events. The live dialog showed 26 weeks of combined Fall/Winter data and a threshold of 13 distinct dates. A recurring slot in a roughly ten-week quarter could not satisfy that threshold, so the algorithm filtered out every class and presented the result as though no regular classes existed.

The frequency rule first appears in `18c801b` (2026-10-25, git author IpoKlay). `f7445c9` (Nya~, co-authored by Claude Opus 5.5) moved that existing code into `plan.js` without changing its behavior. These commit records identify introduction and migration, not who personally approved functional acceptance. The recorded single-term fixture checks do not establish multi-quarter acceptance, and no named acceptance record for this case was found. PR #6's absence of a formal approving review is recorded separately in §10; a merge is not evidence that this scenario was exercised.

Editorial assessment requested by zizha: the filter achieved a spectacular 100% success rate at removing the student's timetable. Combining two quarters and a winter break into one imaginary semester was creative calendar arithmetic; calling the resulting blank screen “no regular classes” made the implementation's mistake look like a fact about the student's schedule. An empty timetable is not minimalist design—it is the feature failing its only job. Passing a single-quarter fixture was an excellent way to certify that a single-quarter fixture worked.

The repair partitions events before applying recurrence or finals rules, exposes the selected quarter, preserves all source occurrences within the selected scope for exports, and adds a mixed Fall/Winter browser regression with failed metadata, retry and late source-label replacement. Implementation and this report: GPT-6 (Codex).

**User-controlled scope (requested by zizha on 2026-12-11).** Quarter selection scopes both previews and downloads. The same selector offers Custom date range with native start/end date inputs and an explicit Apply action. Bounds are inclusive. Invalid, missing or reversed dates cannot replace the last valid applied interval, and edits survive metadata, theme and language refreshes. Custom ranges may cross quarters; `planTypicalRange` calculates recurrence separately per quarter before combining the weekly grid, preventing the original global-span failure from returning. Final continues to apply its documented calendar/exam-flag rules within the selected dates; entering dates alone does not mark events as exams. Typical week and Final occurrence downloads include every source occurrence in the selected scope; Specific week explicitly narrows them to the chosen week. Custom date bounds apply to dates in the selected display timezone, retaining a complete source meeting if a midnight fragment intersects the selection. Empty selections disable downloads and say that no loaded events are in the range. No date-range action requests a new timetable from TSS; it filters the loaded snapshot. Implementation/documentation: GPT-6 (Codex).

**Typical week** (`planTypicalWeek`)

- Groups events by (code, or name if there is no code; type; section; weekday; start; end; room) and counts **distinct dates** per group.
- `weeks` is the number of natural weeks from the earliest to the latest event in the selected quarter. A group is kept if it occurs on at least `ceil(weeks / 2)` dates. The UI shows both numbers and asks the user to let TSS load the whole term.
- Excludes events with `isExam === true` and any event inside a known finals period.
- Planning retains weekend slots and uses the internal anchor week of 2026-01-05; presentation then applies the user's weekday/time bounds below. The default picture is at least Monday–Friday and expands to Monday–Sunday for retained weekend slots. An explicit narrower user choice can hide slots, with an explicit hidden-slot count.

**Final** (`planFinal`)

- **Known terms** (Fall 2026 – Spring 2027, per §2.4): every loaded event from the first day of finals to the end of finals is shown, whatever its `isExam` value. The note counts unflagged events; their source course labels are not replaced. Midterms in known terms are not shown.
- **Other terms**: only events with `isExam === true` are shown (these may include midterms), with a note asking the user to check.
- Exams are never inferred from duration or from previous years' dates. An empty Final view does not mean there are no exams.
- Why: on 2026-10-20, two real finals were found with `EventIsExam = false`. The 0.5.2 rule, which required `isExam === true`, was replaced in 0.5.3.

ICS and offline HTML exports contain **all loaded events within the selected quarter or applied custom date range**, on their real dates. Typical-week recurrence and Final filters do not discard additional occurrences from those downloads; Specific week is an explicit additional date restriction for all downloads.

**Picture composition and styles (requested by zizha on 2026-12-11; implementation/documentation: GPT-6 (Codex)).** The weekday selector defaults to a minimum **Mon–Fri** (`[0,5)`, Monday = 0), expanding to **Mon–Sun** (`[0,7)`) whenever retained/displayed meetings reach Saturday or Sunday. A shorter week does not reduce this default minimum. Fixed Mon–Fri, fixed Mon–Sun, Fit to classes and manual inclusive weekday bounds remain explicit choices; data updates do not override them. Auto trims both outer edges to occupied weekdays while retaining empty weekdays in between; an empty schedule falls back to Mon–Fri. Finals keep their real dated columns, restricted to the selected weekday interval. New timetable data, metadata, language changes and style changes preserve manual composition choices.

A single **Time arrangement** selector combines Fit time axis, Full day (00:00–24:00), manual whole-hour bounds and Compact (no idle gaps). Auto uses the containing whole hours of the earliest start and latest end among the visible weekdays, without the old extra hour at either edge. Compact stacks each day's events in chronological order with natural text height, independently of idle-time duration. All three styles support both timeline and compact layouts. Manual time bounds clip only presentation geometry while retaining the original event-time text; hidden and boundary-clipped slot counts are shown. These weekday/hour controls affect the preview and PNG/SVG, not occurrence-based ICS/offline downloads. The latter remain scoped by quarter/custom dates and, when chosen, Specific week.

**Light/Dark** and **Timetable style** are separate controls. There is no Auto option in picture colour settings: current appearance is only the initial resolved default. Styles are Fiori (existing picture), inset Neumorphism (the original grey-violet canvas and recessed course cards/weekday headings in both schemes; Dark course fills now blend deeper course hues rather than pale grey tints), and **TritonLink Classic**, using the maintainer-supplied reference's pale blue canvas, weekday columns, square course blocks and room underlines. The spelling is TritonLink. New editors start with TritonLink Classic. Classic defaults to Compact, the other styles to Fit time axis; once the user chooses an arrangement, switching styles preserves it. Classic adapts its canvas for Dark, and chooses black/white course text for contrast against each block colour. Editor controls use TritonCal's own inset Neumorphism; the chosen picture style does not restyle the editor shell or TSS.

**Editor naming (requested by zizha, 2026-12-11; implementation/documentation: GPT-6 (Codex)).** The visible editor title and dialog accessible name are **Timetable preview & export / 课表预览与导出**, rather than the product name alone. Download actions consistently use **Download PNG / SVG / ICS / HTML** (Chinese: **下载 PNG / SVG / ICS / HTML**); the ICS action retains its occurrence count. The HTML action no longer uses “Offline timetable .html” as a UI label. The generated HTML document is titled **TritonCal · Timetable / TritonCal · 课表** with a **Timetable / 课表** heading. It remains a self-contained week navigator, and its existing `tritoncal-offline.html` filename and generator API are unchanged.

**Specific week (requested by zizha, 2026-12-11).** The third view uses `planSpecificWeek` and the actual dated meetings, with no recurrence threshold and no exam-only exclusion. Users can enter a week number and choose Go/Enter, or use previous/next buttons. Empty weeks remain selectable. Every numbered choice shows its real inclusive dates and the Week 1 anchor. For the three verified quarters, the initial scope uses the bundled quarter-start/end dates; numbering begins with the Monday containing that start. Other source quarters begin at the first loaded week; custom ranges begin at their own first week. These are explicitly dated scope-relative numbers, not a claim about UCSD's official teaching-week numbering. A numeric control avoids creating an unbounded dropdown for long custom intervals. The selected Monday survives metadata/data/style/timezone refreshes; changing the quarter or applying new custom dates resets it within that scope. This gives a direct fallback for one-off meetings or slots omitted by the half-of-weeks heuristic. ICS/offline downloads include complete source meetings intersecting the selected displayed week; midnight display fragments are deduplicated back to one occurrence. PNG/SVG include only that week's displayed grid and a dated week caption.

**Display timezone (requested by zizha, 2026-12-11).** The existing timezone caption is now the selection control: its visible `span.timezone` wraps the current value and an overlaid native select, with keyboard focus shown on the badge. There is no separate sidebar timezone field, and the badge stays available in narrow layouts. It defaults to the browser's system IANA timezone and offers UTC plus hourly fixed offsets from UTC-12:00 through UTC+14:00, including UTC-08:00 and UTC+08:00. Fixed offsets never apply daylight saving. This replaces the fixed Pacific Time caption and is an in-memory picture setting, independent of global/site themes. `eventsInTimezone` converts verified TSS America/Los_Angeles wall times using their actual dates and PST/PDT, then splits a meeting across displayed dates when it crosses midnight. Course wording and source records stay unchanged. Quarter identity and finals membership remain based on source data, including a final whose UTC date falls outside the bundled source calendar boundary. Custom date selection and Specific week use the displayed dates; a meeting intersecting them is exported once in full. ICS continues to use the unchanged America/Los_Angeles source times and VTIMEZONE, and offline HTML keeps its existing source-time display. A Typical week can contain different time slots across a DST transition in another timezone; Specific week shows the actual chosen dates without applying the frequency threshold. Invalid/unrepresentable conversions explicitly fall back to labelled source time rather than silently shifting courses. Implementation/documentation for these follow-ups: GPT-6 (Codex).

**PNG/SVG image export.** `sites/tss/timetable-image.js` captures the visible `.picture-canvas` directly. Its width and height become the SVG viewBox and base PNG dimensions; PNG's usual 4× density uniformly increases pixel dimensions. Compact-grid scaling is retained in serialized coordinates, font sizes, borders and inset depth. There is no detached grid, temporary capture stage, export-only title or additional padding. Hidden fields/hour labels stay hidden; ellipsized labels and clipping follow the canvas. Full source details remain in live card tooltips and SVG event descriptions. It reads measured browser line breaks into SVG rectangles and text rather than copying host HTML or using `foreignObject`, external images, fonts or scripts. Colour normalization uses a one-pixel 2D canvas created with `willReadFrequently: true` because it repeatedly samples pixels with `getImageData`; the separate draw-only PNG context keeps its default configuration. The scope title and view/timezone caption are already present inside the shared canvas. Editor controls, warnings and the Typical week frequency explanation stay outside that canvas and are excluded from PNG/SVG. SVG contains XML-escaped native text, rectangles, clipping paths and vector gradients for inset edges. It has no embedded bitmap, foreignObject, blur/drop-shadow filter or filter-wrapped text. Native 400% rendering is checked separately from opening the SVG in an image previewer. Unavailable fonts use local fallbacks. PNG defaults to 4× resolution, reduced where necessary to keep each axis at most 16,384 px and total canvas area at most 64 million pixels. Before decoding the SVG for PNG, its root width/height are set to the target raster dimensions while preserving the source viewBox; the canvas draws that decoded target-size image without upscaling a lower-resolution bitmap. Canvas backing storage is released after encoding. Image files contain the displayed course wording, not event/module identifiers or raw responses. No image export performs a network request. Empty displayed schedules disable image download, while valid quarter/date occurrence downloads remain independently available. The two new actions download `tritoncal-timetable.png` and `tritoncal-timetable.svg`. The export area lists the download actions without a redundant all-events explanatory paragraph; the ICS action retains its occurrence count. Existing offline HTML remains available and is not redesigned by these picture controls.

### 6.4 ICS export (`shared/ics.js`)

- One `VEVENT` per loaded occurrence within the selected scope, with no `RRULE` and no `EXDATE`. Holidays are simply absent, because TSS sends no meeting for them; its zero-length markers are dropped by the parser.
- Header: `PRODID:-//TritonCal//TSS Course Calendar//EN`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`, `X-WR-CALNAME:TritonCal Courses`, `X-WR-TIMEZONE:America/Los_Angeles`.
- A `VTIMEZONE` for America/Los_Angeles (DST from the second Sunday of March to the first Sunday of November). `DTSTART` and `DTEND` use `TZID=America/Los_Angeles:YYYYMMDDTHHMMSS`, never a `Z` suffix.
- `UID` is `tritoncal-<two 32-bit hashes of EventId|date|start>@local`. It stays the same across re-exports, so re-importing updates rather than duplicates, and it does not expose TSS ids. Events with duplicate UIDs are skipped.
- `SUMMARY` joins the original event name and course title (without duplicating identical values). If the event name is unavailable, it uses the source code/type; a wholly missing name is represented by `—`. Source type abbreviations are not expanded or translated. A true exam flag is retained as `CATEGORIES:EXAM`, rather than replacing the event name with an English/Chinese label.
- `DESCRIPTION` is the original `EventName`, including any section already present. `LOCATION` is written only when a room is known; no translated placeholder is exported.
- Escaping follows RFC 5545 for `\`, `;`, `,` and newlines. Lines are folded at 75 UTF-8 bytes without splitting a character, and every line ends with CRLF.
- Event names, titles, types and rooms remain as supplied, including mixed-language data. Interface language does not affect the calendar output. Calendar protocol identifiers and metadata use stable values.
- Real-world check: on 2026-10-20, a 0.4.0 export was imported into a temporary Google Calendar. All 111/111 events imported with correct times before and after DST ended, and there were no classes on 11/11 or 11/26–27. The temporary calendar was then deleted. Apple Calendar import was not tested.

The original plan (one VEVENT per weekly meeting with `RRULE` and holiday `EXDATE`s, UIDs like `<code>-<type>-<section>-<days>-<start>@kebiao`) was never implemented.

### 6.5 Offline HTML (`shared/offline.js`)

- Embeds only `date`, `start`, `end`, `code`, `type`, `name`, `title`, `room` and `isExam`: no `EventId`, no `ModuleId`, no raw response.
- Embeds the interface translations and locale active at download, so navigation and date headings work without the extension or a network connection. Course text is a separate source-data snapshot: codes/types, titles and rooms remain as read, with `—` for missing values; it never substitutes a translated exam label into a course card.
- Embeds the theme preference and shared CSS. Automatic mode follows the device opening the file via a CSS media query, rather than freezing the desktop's resolved scheme. Explicit Light/Dark choices are retained. The offline Theme selector changes the current document only; it uses no extension API, persistent storage or network connection.
- Data and translations are serialized with `<`, `>` and `&` escaped, so course text cannot end the script block.
- It navigates real calendar weeks. The file is a snapshot, does not update, and contains the user's personal schedule.

### 6.6 Distribution: GitHub Releases, not the Chrome Web Store

Decided on 2026-10-23. The Chrome Web Store needs a paid developer registration (US$5 in Google's 2020 announcement; the dashboard shows the actual amount). Public, unlisted and private listings all need registration and review, so the fee was not paid and nothing was submitted. GitHub Releases is the official download.

If the extension is listed later, prepare:

- A public privacy URL (`extension/PRIVACY.md` on GitHub) and GitHub Issues as the support contact.
- At least one 1280×800 screenshot of the real UI using fixture data, never a personal schedule. The 440×280 promo tile does not replace it.
- The purpose statement must describe the loaded TSS timetable, local exports and optional local appearance changes on all eight groups in §6.8. Permission justifications: `activeTab` (find the current tab when the toolbar icon is clicked), the exact site matches (§6.7) and `storage` (language, theme and site-switch preferences only). Tick "no remote code".
- Expect review to take days, sometimes weeks; contact support after three weeks. New publishers can initially publish two extensions.

### 6.7 Permissions

| Permission | Why |
|---|---|
| Content scripts on `https://tss.ucsd.edu/*` | Observe the loaded schedule in the top frame, show the timetable, and theme all matching TSS documents/child frames |
| Content scripts on `https://canvas.ucsd.edu/*` and `https://podcast.ucsd.edu/*` | Local appearance only, including matching child frames; no schedule/content capture |
| Content scripts on `https://a5.ucsd.edu/*` and `https://tssproxy.ucsd.edu/*` | Local SSO appearance only, including password-field styling through CSS; no credential/form reads or authentication actions |
| Content scripts on the five campus hosts in §6.8 | Local campus-site appearance only; no page-content capture or arbitrary subdomain access |
| Content scripts on `https://ucsd.aimsparking.com/*` and `https://us.prairielearn.com/*` | Local Parking/PrairieLearn appearance only; no parking, payment, assessment or other page-content capture |
| Content scripts on `https://hdh-web.ucsd.edu/*`, `https://hdhughousing.ucsd.edu/*` and `https://pavo.ucsd.edu/*` | Local HDH appearance only; no housing/application/contract/account-content capture |
| `activeTab` | Identify the active supported origin and query its top-frame appearance state when the toolbar popup opens |
| `storage` | Store language (`tritoncal:language`), theme (`tritoncal:theme`), page features (`tritoncal:feature:scheduleExport`, `tritoncal:feature:smartLayout`) and eight independent group switches (`tritoncal:siteTheme:<id>`) |

There are no host permissions, no background worker and no external messaging (§5.8).

### 6.8 Site-wide dark appearance

The adapters in 0.10.0 support eight appearance groups on sixteen exact hosts. Each group retains its default-on appearance switch and has a separate **Follow global / Follow system / Light / Dark** preference. Follow global is the default; the global default follows the system. Site-level Follow system reads the system directly even when the global theme is manual. The popup reports the active site’s mode and opens its detail section; **Detailed settings** opens the settings entry point. Site sections show descriptions and expandable exact-domain lists. Changes save automatically; disabling appearance restores only that group’s original site styling and retains its chosen theme for later use. TSS export/layout features and standalone interface appearance remain independent.

| Group id | Exact HTTPS hostnames | Behaviour |
|---|---|---|
| `tss` | `tss.ucsd.edu` | TSS appearance; timetable processing remains in the top frame only |
| `canvas` | `canvas.ucsd.edu` | Canvas appearance only |
| `podcast` | `podcast.ucsd.edu` | UCSD Podcasts appearance only |
| `sso` | `a5.ucsd.edu`, `tssproxy.ucsd.edu`, `api-ce13a1a7.duosecurity.com` | UCSD SSO appearance on the first two hosts; loading shell and observed security-key/error views on the exact Duo tenant |
| `campus` | `students.ucsd.edu`, `blink.ucsd.edu`, `catalog.ucsd.edu`, `www.ucsd.edu`, `ucsd.edu` | Campus CMS appearance only; one switch controls this explicit group |
| `parking` | `ucsd.aimsparking.com` | UCSD AIMS Parking appearance only |
| `prairielearn` | `us.prairielearn.com` | PrairieLearn appearance only |
| `hdh` | `hdh-web.ucsd.edu`, `hdhughousing.ucsd.edu`, `pavo.ucsd.edu` | HDH resident-portal, public undergraduate-housing and Pavo housing-information appearance only; one switch controls all three |

This maintenance patch adds `tssproxy.ucsd.edu` and the exact UCSD Duo tenant to the existing SSO switch; `109de71` remains the historical fourteen-host 0.10.0 commit. The current registry has sixteen exact hosts across the same eight groups, implemented by nine appearance entries, and the source version remains 0.10.0. The new origin receives appearance code only, with no credential/form-value reads, authentication actions or timetable capture. A hostname match does not establish visual acceptance of every login state.

The later user-assisted slow observation identified `api-ce13a1a7.duosecurity.com` and `/sap/saml2/sp/acs/500` as white loading stages. Earlier automated polling did not retain the complete transition or white-frame sequence, so this is not a claim of end-to-end visual acceptance. The initial separate Duo stylesheet covered only document/body canvas colours and native colour scheme. On 2026-12-10, the user paused the real Duo loading page: the extension's dark marker and root/body paint were present, but the opaque `#pwl-prompt-root` still painted `rgb(231, 233, 237)` and `.card--white-label__prompt` painted white. The adapter now also paints those observed layers and filters only `.logo--white-label img` inside that prompt root. A live DevTools CSS preview confirmed a dark shell, a readable university wordmark and unchanged element geometry. That paused view had no loaded MFA controls. After the user allowed it to finish loading, the real security-key view exposed a dark title (`#363f44`), a low-contrast options link (including its hover colour) and a dark illustration outline. The adapter now overrides the existing prompt-scoped font/link/illustration colour variables and the observed `.Card__SecondaryButton` hover/active text colour. Live CSS previews verified the title, link, illustration, hover/active states and retained keyboard-focus ring, with unchanged geometry. No input fields were present in this view. Other MFA methods and the complete authentication transition have not been visually accepted. No provider theme attributes, form values or authentication state are changed. A later real security-key failure view also exposed a white primary-button gradient, a dark footer help link and a light diagnostic strip. These now receive scoped normal/hover/active colours; the primary action also has a disabled paint. The observed checkbox receives a dark unchecked surface while its checked paint and value remain untouched. Live inspection verified normal, hover, active and keyboard-focus paints with unchanged geometry. Diagnostic text/identifiers and input values were not collected.

`isTssRelay` permits only the exact HTTPS TSS client-500 ACS path (plus an optional trailing slash), leaving other clients, neighbouring paths and authentication routes excluded. The relay uses the TSS switch; the popup checks appearance only and hides timetable actions there. Temporary network/CPU throttling used for observation was restored to normal. Source version 0.10.0 and all other supported origins are unchanged.

Read-only inspection of the open proxy login-choice page confirmed the missing theme marker and white document/title surfaces. A temporary dark source preview verified the header, main canvas, footer, text and two exact public wordmarks (`UCSanDiegoExtendedStudies.svg` and `ucsd_incommon_logo.png`). Their filters do not apply to ordinary images; the footer wordmark remains unchanged. The yellow provider option retains its original normal fill/text colours, and the two provider buttons retain their observed positions and dimensions. The observed navigation-menu classes also receive dark and hover styles. The public choice page had no credential inputs; no provider link or authentication control was activated. Screenshots were emitted directly, not saved, and the inspector stylesheet was removed after inspection. Persistent use requires reloading the extension and refreshing the page. The synthetic SSO fixture, injected through the new proxy match, passed system/manual appearance, site-off/Light restoration, contrast, print, forced colours, invented wordmark rendering and normal yellow-option preservation. Unit tests passed 89/89. The SSO label is generic across the group, and the source version remains 0.10.0.

There is no arbitrary host or subdomain wildcard: `*.ucsd.edu`, `*.aimsparking.com` and `*.prairielearn.com` are not matched. Each group stores its boolean in a separate `tritoncal:siteTheme:<id>` key, so concurrent edits to different groups cannot overwrite one another. Invalid/removed values restore enabled; revision guards preserve newer choices during asynchronous initialization. Matching HTML paths, newly rendered SPA routes and matching child frames receive the group's shared rules. Light restores original site styles. The seven non-TSS groups do not acquire timetable capture, parsers or page-data handlers. Parking, PrairieLearn and HDH use their own switches and local CSS through the existing shared controller; the exact origins do not enable other tenants or related HDH hosts.

TSS's `site-theme.css` overrides public SAP theme parameters for newer controls and supplies class-based fallbacks for older compiled SAPUI5 styles. Families include shell/navigation, OVP cards, QuickView forms, Unified calendar legends, notifications, object-page navigation/content sections, lists/tables, inputs, tabs, dialogs/popovers/tooltips, empty states and calendars. Loading styles also cover the shell navigation placeholder, UI5 block layer, Fiori Elements skeletons and the separate Product Home skeleton family (`plPHPCardVersion1`–`4`, tile children, header panels and `plText`/chart shimmers), with dark shimmer bars rather than hidden placeholders. Hover, focus and selected states use dark surfaces; error/warning/success/information distinctions, validation borders and calendar legend swatches remain distinct.

Canvas styles cover dashboard cards, course-page navigation/content, modules, calendar/planner scaffolding, file rows, discussion/conversation panels, menus/dialogs and TinyMCE controls. Course colour regions, filled calendar event chips and artwork retain their colours. White assignment-event chips receive dark surfaces and readable text while preserving their course-colour borders. Stable InstUI semantic suffixes cover the navigation tray, composite search-field facade/icon area and radio labels rather than generated CSS hashes. Neutral authored text/background declarations are matched by complete values so coloured emphasis is preserved. Cross-school coverage areas and component names were researched in [Canvas Dark Mode's stylesheet](https://github.com/DeGrandis/canvas-dark-mode/blob/master/plugin/css/styles.css) and [Better Canvas](https://github.com/UseBetterCanvas/bettercanvas). The inspected Canvas Dark Mode tree did not expose a license file; [Better Canvas's license](https://github.com/UseBetterCanvas/bettercanvas/blob/main/LICENSE) is AGPL-3.0. Only component clues and coverage areas were used; no implementation or assets from either project were copied into TritonCal.

A Canvas Dashboard refresh follow-up reproduced a light loading graphic after the root was already dark: each `.ic-DashboardCard__placeholder-svg` contained `.ic-DashboardCard__placeholder-animates` with `path`, `rect` and `circle` fills at `rgb(234,237,237)`. The adapter now changes only those loading-shape fills to the dark divider (`rgb(54,71,89)`). A temporary source preview in an owned QA tab confirmed the dark placeholder in real refresh frames, followed by the original course covers. CPU throttling briefly extended this short phase for inspection; it was reset, network throttling was reset, and the QA tab was closed. The original `placeholder` animation and 0.5 s duration remained, and the ready course-colour paints, background image and 0.6 image-overlay opacity matched the earlier observations. Real crops covered only the loading/cover region and were emitted directly, not saved. This fixes the observed SVG layer; the separate pre-DOM and asynchronous-preference limits below still apply.

A subsequent three-tab follow-up inspected the already-open Parking permit-category page, PrairieLearn question-page scaffolding and Pavo housing-information page in parallel. Parking's `.panel.panel-default > button` rule forced important dark text over a dark surface; the adapter now wins that specific selector and provides readable normal, hover, keyboard-focus and disabled states. Five observed monochrome navbar sprite classes also receive the existing icon treatment. PrairieLearn's `.pl-code > .rounded` wrappers remained white, while Pygments supplied black, dark green and dark magenta text. The wrapper and neutral code text now follow the dark palette, with separate lighter green/magenta syntax colours. Cropped source previews verified the actual button/code surfaces; no assessment text, responses, grades, form values or account records were read or saved.

Pavo used a third HDH hostname that was outside the earlier two-host scope. `pavo.ucsd.edu` now joins the existing HDH switch, with exact-origin manifest/registry checks and no new permission type, capture path or authentication exception. The observed legacy RMS layout receives dark document/component backgrounds, table headers and borders, an environment notice and readable inline navy/blue/red text while retaining warning distinctions. A temporary colour-only preview verified the real document background (`rgb(20,27,36)`), table headers (`rgb(39,52,66)`) and inline colours through structural paint metadata and crops limited to blank background or public column labels. The decorative housing photograph retains its original pixels. The page's scroll position and content were preserved, and all three tabs' temporary inspector styles were removed. These are source previews; reloading TritonCal and refreshing the tabs is still required for persistent use. Housing records, permit selection/order submission and assessment interactions were not inspected or exercised.

Podcasts styles cover the UCSD header/sidebar, tabs, directory/search tables, announcements, detail/help scaffolding and matching embedded course-list frames. SSO and campus styles cover the shared UCSD layout, navigation, forms, panels, tables, notices and legacy header wordmarks. Password inputs on the supported SSO hosts may receive CSS colours, but no JavaScript reads their values, inspects login forms or participates in authentication. Colour filters are limited to explicitly targeted UCSD/HDH header wordmarks, the monochrome navigation search glyph, HDH's existing FAQ expand/collapse pseudo-element and TSS's exact public Disability Services navigation image (`img.sapMImg.sapMSLIImg[src="/sap/public/bc/ui2/logon/img/disability_services.png"]`). That image's dark-blue/yellow wheelchair becomes a readable light-grey silhouette; ordinary content images, media pixels and chart series retain their colours.

The shared controller uses bundled CSS and a root attribute only. It does not invoke SAP `applyTheme`, fetch another theme, inspect content or form values, rewrite application stylesheets or perform page actions. A document-level child-list observer only handles the appearance/replacement of the document root; late controls are covered by CSS without a subtree scan or DOM polling. The overrides are restricted to screen media with forced colours disabled, preserving printing and operating-system high-contrast handling. Known login (including `Login.aspx`), SAML/OAuth and other authentication paths remain excluded except on the three exact SSO origins and the exact TSS ACS client-500 handoff. Other external authentication providers remain outside the registry.

The TSS theme entry is placed before the timetable entry to apply the root marker earlier during loading. Initial automatic mode resolves synchronously from the browser's system preference; explicit saved choices and disabled groups are confirmed asynchronously through extension storage. This reduces avoidable initialization delay but does not guarantee zero white frames: Chrome's initial blank frame precedes DOM styling, and a saved manual dark choice on a light system is not known until its asynchronous read completes. There is no permanent `:root:not(marker)` dark fallback, because absence of the marker also means a disabled group or excluded route.

The earlier five-group inspection on 2026-12-10 used connected Chrome, read-only navigation and real screenshots, supplemented by computed-style checks and the synthetic regressions in §8. No account, enrollment or privacy changes were submitted.

| Site | Screens and interaction states inspected |
|---|---|
| TSS | Student Overview; launchpad/home empty states; Schedule of Classes, requirements and sections; Adapt Filters dialog; Booked Courses and a course detail; Academic History bookings; Holds; Appointment Times; Personal Details and Privacy Details |
| Canvas | Dashboard; course home/syllabus; Courses tray; Assignments search/radio controls; Calendar, including mini calendar, course list and assignment-event chips |
| Podcasts | Directory and embedded course list; help page; a real watch page, metadata/Tips, player Settings menu and transcript sidebar; playback left paused |
| UCSD SSO | The a5 stale-request error page, header wordmark and footer; actual credential/MFA entry was not exercised |
| Campus websites | Student Tools, Catalog, Blink and the UCSD homepage, including narrow navigation, wordmarks, news/content modules and unchanged hero/media images |

A further read-only TSS pass entered all eight entries in the inspected **Main Campus** menu. This records the screens and states below, without account/course identifiers, personal values or saved real-page screenshots.

| Main Campus entry | Subsections and states actually inspected in this pass |
|---|---|
| Schedule of Classes | Academic Year and Term value-help dialogs; course-detail views with **Notes**, **Enrollment Requirements** and **Class Sections**. Class Sections was scrolled to its observed bottom (maximum scroll position: 2016 px). The later parallel A inspection also rendered and separately captured a completed **Description**, correcting the earlier placeholder-only observation. |
| My Academic History | **Bookings**, **Academic History**, **Cumulative Summary**, **External Work**, **Admissions**, **Degrees Awarded** and **Academic Events**; also the **By Course** display and **External Work Detail** view. |
| My Appointment Times | Entry opened and its visible appointment-time controls/panels inspected. |
| My Holds | Empty items state inspected. |
| My Personal Details | **Addresses**, **Related Persons**, **Lived Name**, **Social Identity** and **Tuition Information**. |
| My Privacy Details | Checkbox rendering inspected read-only; no choices changed. |
| My Bank Accounts | Empty master/detail state inspected; no account actions performed. |
| Triton Enrollment Authorization | Empty request-list state inspected; **Create Request** was not activated. |

This pass exposed five white panel-title strips, left/right anchor-bar arrow fades, responsive table-subrow backgrounds, active column-header hover surfaces and narrow/tall FlexibleColumnLayout separators. Source rules now address `.sapMPanelHdr`, `.anchorBarArrowLeft`/`.anchorBarArrowRight`, `.sapMListTblSubRow`, `.sapMColumnHeaderActive` and `.sapFFCLColumnSeparator`. Temporary source-style previews checked the panel/header, anchor-fade, subrow and active-header changes. The final combined preview also confirmed the visible 16 px column separator at `#273442` and readable column-header hover at `#304356` with `#edf2f7` text; the former white separator was dark in the real screenshot. Other separators had zero width and remained hidden. Both anchor-fade ends were inspected at the observed scroll limits (0 and 79 px), and all five panel-title strips were dark in screenshots. These source changes require reloading the extension and refreshing TSS for persistent use. The inspected Main Campus entries do not constitute acceptance of every business state, Extended Studies or other TSS menus.

After the installed extension was reloaded, real screenshots confirmed the a5 error-page theme, Canvas calendar/search fixes and readable TSS neutral-status text without its former white text shadow. Later source-style previews checked the newly found Appointment Times FilterBar/inverted status badges, Privacy Details checkboxes, and campus header, mobile wordmark and event-card corrections. Source-style previews are temporary inspector styles, not an extension update; reload TritonCal and refresh affected tabs to apply subsequent source changes permanently.

A follow-up frame recording of a real TSS reload reproduced white loading layers after the root was already dark: first `#navigationBar-shellArea`, then `.sapUiBlockLayer.sapUiPlaceholder` containing the white `.sapFePlaceholderContainer`, `.sapFeHeader` and `.sapFeContent` skeleton. The initial dark screenshot had missed these later phases. These specific surfaces and their shimmer shapes now have scoped dark colours; their layout, loading animation and application-controlled lifetime are preserved. A second real reload with the source CSS delta temporarily applied recorded 51 frames and showed the dark navigation strip and visible dark skeleton/shimmer in place of those white layers; computed colours agreed with the screenshots. The temporary inspector stylesheet was removed after validation. The isolated loading regression checks these intermediate layers as well as the first animation frame with delayed storage and late page styles. Chrome's pre-DOM blank frame and asynchronous saved preferences remain separate startup limitations.

On 2026-12-10, a user-provided screenshot of `#Shell-home` showed white cards after the page canvas was already dark. The loaded `product_homes1/css/placeHolder.css` identifies a different Product Home placeholder family from the earlier `sapFe` skeleton: `plPHPCardVersion1`–`4`, tile children, card headers and `plText`/chart shapes. The adapter now paints those exact component classes independently of the optional `.plPHP` ancestor and preserves their animations and layout. The public SIS entry returned a 302 to `https://tss.ucsd.edu/fiori`; no SIS content-script match was added for a redirect that renders no page. A temporary QA tab reached TSS, but did not retain the brief Product Home stage for post-fix visual acceptance. Its network/CPU throttles were restored, temporary styling was removed and the tab was closed. The user's original TSS tab was left unchanged. The synthetic regression below covers the newly identified cards; the full live SIS/SSO transition remains a separate acceptance check.

The subsequent Proxy-specific inspection of the current `/idp/profile/SAML2/POST/SSO` document found an owned dark marker and `#141b24` root background, but no body and a zero-height root. Network blocking had accidentally been enabled by the user, prolonging this initial state. A temporary minimum-height preview changed the root geometry but did not establish a fix for the initial white frame; that sizing change was removed. After network access was restored, the real login-choice page was visually confirmed dark. Its head had no `color-scheme` metadata. The original browser-default frame before rendering has not been captured or accepted as fixed. The controller now prepends its own `<meta name="color-scheme" content="dark">` at the start of the exact Proxy document's head while its group is enabled, the resolved theme is dark and screen/forced-colour preferences permit styling. This follows the [early colour-scheme guidance](https://web.dev/articles/color-scheme) for choosing the browser's default canvas before styles finish loading. It observes only direct root children to handle a delayed/replaced head, never inspects the body, and removes only its own hint on Light, site-off, print or forced colours. Native metadata is preserved. This change still requires installed-extension acceptance of the real initial transition.

A subsequent parallel actual-page audit on 2026-12-10 split TSS inspection between three temporary QA tabs. Following the user's suggestion, two additional Chrome windows separated the A and B tabs from C's original window; all three could capture their own real screenshots in parallel. The tables below record individual pages, modes and popups, rather than inferring coverage from a related control family. Screenshots were emitted directly for inspection and were not saved to files. Reports retained public UI labels, classes and colours only, without personal values. No account, enrollment, appointment or privacy changes were submitted.

The root inspection separately hovered and captured each shell-header control and profile-menu item below. Search and Notifications initially exposed white `.sapUshellShellHeadItmCntnt` interiors. In the final temporary source preview, all six header hover screenshots were dark and the two interiors inherited `rgb(48,67,86)`. The logo's original image/filter combination could report a white computed colour while rendering dark; the screenshot, rather than that isolated computed value, determined its result. Notification-arrow `::after` colours were checked as dark surface/divider (`rgb(30,40,52)` / `rgb(54,71,89)`), but its body was not visually rechecked: automatic approval review declined a screenshot that could expose private notification content, and no notification contents were read.

| Root: shell-header control or profile-menu item | Actual inspection and limit |
|---|---|
| Back | Final source-preview hover screenshot remained dark. |
| Navigate to Home — logo | Final source-preview hover screenshot remained dark with no rendered white block. |
| Triton Student System — title | Final source-preview hover screenshot remained dark. |
| Open Search | Final source-preview hover screenshot confirmed the dark inner surface; expanded search field was `rgb(23,33,44)`. |
| Notifications | Final source-preview hover screenshot confirmed the dark inner surface; notification-body visual acceptance is excluded. |
| Profile | Final source-preview hover screenshot remained dark. |
| Profile — Recent Activities | Individual menu-item hover remained dark. |
| Profile — Frequently Used | Individual menu-item hover remained dark. |
| Profile — App Finder | Individual menu-item hover remained dark. |
| Profile — Settings | Individual menu-item hover remained dark. |
| Profile — About | Individual menu-item hover remained dark. |
| Profile — App Support | Individual menu-item hover remained dark. |
| Profile — Manage Cards | Individual menu-item hover remained dark. |
| Profile — Sign Out | Individual menu-item hover remained dark; Sign Out was not activated. |
| Title menu — Home | Menu opened and actual hover screenshot remained dark. |
| Title menu — All My Apps | Menu opened and actual hover screenshot remained dark. |
| All My Apps — Student Catalog | Real popup screenshot inspected: 12 application entries, selected Student Catalog and Back control were dark. Each visible entry's accessible landing was independently checked, including Missing Grades' authorization-limited state and My Timetable below. This is directory-entry coverage, not acceptance of every account record or business state. |

| A: Schedule of Classes screen or state | Actual inspection and limit |
|---|---|
| Initial filters | Actual form and initial no-results prompt captured. |
| Academic Year value help | Popup opened and real screenshot inspected. |
| Term value help | Popup opened and real screenshot inspected. |
| Academic Level value help | Multi-value popup opened and real screenshot inspected. |
| Department — Search and Select | Actual popup exposed white dummy rows, virtual scrollbar and custom selection boxes; final source-preview screenshot showed no remaining white surface of at least 8 × 8 px in the inspected popup. |
| Department — Define Conditions | Separate popup mode opened and real screenshot inspected. |
| Department — Show Filters | Expanded Search and Select filters opened and real screenshot inspected. |
| Department — local selection/unselection | Public row selected and unselected, restored to No Items or Conditions Selected, then Cancel. Final source preview retained 16 × 16 px boxes and original empty/`U+E05B` glyph states, with default `rgb(23,33,44)` and checked `rgb(37,65,95)` surfaces. No filter selection was applied. |
| Building value help | Visible list view opened and real screenshot inspected; individual building records were not exhaustively visited. |
| Location value help | Popup opened and real screenshot inspected. |
| Modality value help | Multi-value popup opened and real screenshot inspected. |
| Instructor value help | Visible list view opened and real screenshot inspected; individual instructor records were not exhaustively visited. |
| Day of the Week value help | Popup opened and real screenshot inspected. |
| Section ID — Define Conditions | Actual dialog opened and captured; this picker had no Search and Select tab. |
| Seats Available value help | Popup opened and real screenshot inspected. |
| Wishlisted value help | Popup opened and real screenshot inspected. |
| Adapt Filters — List View | Actual dialog mode opened and captured; no field checkbox changes, then Cancel. |
| Adapt Filters — Group View | Separate dialog mode opened and captured; no field checkbox changes, then Cancel. |
| Results table | Actual results screenshot inspected. |
| Results — Course header hover | Real screenshot confirmed `rgb(48,67,86)` surface / `rgb(237,242,247)` text. |
| Results — Title header hover | Separate real screenshot confirmed the same readable dark hover colours. |
| Results — Units header hover | Separate real screenshot confirmed the same readable dark hover colours. |
| Results — Increments header hover | Separate real screenshot confirmed the same readable dark hover colours. |
| Column settings — main | Actual popover opened and captured. |
| Column settings — Sort | Separate subpage opened and captured. |
| Column settings — Group | Separate subpage opened and captured. |
| Column settings — Columns | Separate subpage opened and captured. |
| View Settings — Columns | Actual tab opened and captured; exited with Cancel without saving preferences. |
| View Settings — Sort | Separate tab opened and captured; exited with Cancel without saving preferences. |
| View Settings — Group | Separate tab opened and captured; exited with Cancel without saving preferences. |
| Additional Options | Actual popup captured; only Add Card to Insights was offered and was not executed. |

Three public course-detail cases were inspected without recording course names or identifiers. A transient absence after a fresh reload is kept distinct from content that had rendered in an earlier SPA visit.

| A: anonymous course-detail case and region | Actual inspection and limit |
|---|---|
| Case 1 — Class Sections | Real top and bottom screenshots inspected. |
| Case 1 — Description | Actual course-description content rendered and real screenshot inspected. |
| Case 2 — Enrollment Requirements | Real screenshot and final source preview confirmed the NodeOpen `::before` glyph (`U+E1E2`) at `rgb(157,204,255)`; leaf content remained `none`. |
| Case 2 — Description | Actual course-specific content captured during the earlier SPA visit; absent after the final fresh reload, so permanent availability is not claimed. |
| Case 2 — Class Sections | Full one-section body captured after application-busy/reload recovery; Go To Booking was not clicked. |
| Case 3 — Notes | Actual Department Notes rendered and separately captured. |
| Case 3 — Enrollment Requirements | Completed content rendered and separately captured. |
| Case 3 — Class Sections | Actual top, middle, later and end-region screenshots inspected; the last observed scroll was 2588 px of a 2880 px maximum, showing the final class/lab followed by Description. |
| Case 3 — Description | Genuine course-specific description rendered and separately captured, superseding the earlier placeholder-only exclusion. |

| A: My Courses screen or state | Actual inspection and limit |
|---|---|
| Modules list — top | Actual list screenshot inspected; seven rendered rows, no record edits. |
| Modules list — bottom | Separate bottom screenshot inspected. |
| Filter dialog — default | Actual dialog opened and captured. |
| Filter — Status | Actual options opened and captured, then Cancel. |
| Filter — Year/Period | Actual options opened and captured, then Cancel. |
| Filter — Program of Study | Default control surface inspected; account-specific options were not read. |
| Booked module — Classes top | Actual detail screenshot inspected without changing enrollment. |
| Booked module — Classes bottom | Separate bottom screenshot inspected. |
| Classes — first More meeting list | Actual popover opened and captured; no export or download. |
| Classes — second More meeting list | Separate actual popover opened and captured; no export or download. |
| Booked module — Instructor | Actual anchor content opened and captured. |
| Booked module — Information | Actual anchor content opened and captured. |
| My Courses — title navigation | Actual Home / All My Apps popup captured; neither option selected in A's check. |

A entered My Courses from the Appointment Times footer. Root independently clicked the Home Booked Courses card's More entry and confirmed `#ZUSModule-display?TileType=MYMOD&sap-app-origin-hint=&/MyModules`, the My Courses/Modules list and dark Search/Filter toolbar. The earlier “Booked Courses” wording refers to this entry/card and booked-module detail, not a separately observed application. No Book, Save, Drop, Favorite, Calendar Download, Grading or Credits business controls were used.

The Missing Grades entry was reached through the actual title menu → All My Apps → Student Catalog item. This session lacked service authorization. Only the public error, empty frame and accessible filter metadata below were inspected; no technical error details were expanded, access settings changed or academic information submitted.

| A: Missing Grades screen or state | Actual inspection and limit |
|---|---|
| Authorization alert | Cropped real screenshot showed a readable dark Error dialog denying service access; detailed error content was not expanded. |
| Empty frame | After Close, a cropped real screenshot showed only the NoData row and initial set-filters/Go prompt. No grade records or values were read. |
| Academic Year filter | Empty public control shell captured; options were not selected or applied. |
| Academic Session filter | Empty public control shell captured; options were not selected or applied. |
| Department filter | Empty public control shell captured; options were not selected or applied. |
| Public toolbar and column metadata | Cropped real screenshot inspected four metadata headers, including Number of Ungraded Bookings; Go was not clicked. |
| Adapt Filters — List View | Opened and captured readable dark public field metadata; no checkbox change or OK. |
| Adapt Filters — Group View | Selected and captured after restoring own-tab capture; surface `rgb(30,40,52)`. Screenshot covered Basic empty controls and the collapsed Missing Grades metadata group, not hidden group contents. |
| Settings | Not tested; no Settings state from another application is substituted as acceptance. |
| Grade list and details | Unavailable because this session lacked authorization; no record, grade or populated-detail acceptance claimed. |

The dialog was dismissed and the Missing Grades QA tab/window closed. No values were selected or saved, no exports were invoked and no real screenshot files were created. No new appearance defect was found in the accessible public states; that result does not extend to the unauthorized grade records.

My Timetable was reached through the actual title menu → All My Apps → Student Catalog item, confirming the distinct `#ZTimetable-display` route. It uses the previously uninspected `.sapMSinglePC` family. Initial Week screenshots exposed white grid/axis layers, followed by a white row border and a low-contrast current-time marker. The final source-preview checks below cover the actual corrected controls. Screenshots were cropped to public toolbars, blank grid/axis edges and the legend, protecting event-body text and personal timetable values.

| C: My Timetable screen or state | Actual final source-preview inspection and limit |
|---|---|
| Day | Actual one-column view entered; public toolbar and blank axis/grid screenshot inspected after the fixes. |
| Work Week | Actual five-column view entered; public toolbar and blank axis/grid screenshot inspected after the fixes. |
| Week | Actual stable seven-column view entered; public toolbar and blank axis/grid screenshot inspected after the fixes. |
| Month | Actual Month view entered; public toolbar and blank calendar edges screenshot inspected after the fixes. |
| Week grid | Actual after screenshot and styles confirmed `#1e2834` rather than the original white surface. |
| Week time axis / weekend | Actual after screenshots and styles confirmed `#273442` surfaces. |
| Week row border | Actual after screenshot confirmed a readable `#364759` divider at 1 px. |
| Current-time label and line | Actual after screenshot and styles confirmed `#e6a8ff` text and 2 px `::after` line, replacing the low-contrast dark-purple marker. |
| Month day / Today surfaces | Actual after screenshot and styles confirmed `#1e2834`. |
| Month nonworking days / week numbers | Actual after screenshot and styles confirmed `#273442` surfaces and `#edf2f7` day/week-number text. |
| Month current-day marker | Actual after screenshot confirmed a 2 px `#e6a8ff` border. |
| Month day hover | Actual hover screenshot remained dark. |
| Full Day | Actual view toggle showed hours 0–23 and 1152 px grid height. |
| Working Hours restored | Actual return showed hours 8–19 and 576 px grid height; this view-range toggle was not a persisted setting change. |
| Date picker | Actually opened and captured, then dismissed with Escape; no date selected. |
| Independent Filter | Not provided in the inspected UI (`count = 0`); no filter state is substituted from another app. |
| Inline Legend — full public crop | `.sapUiUnifiedLegend.sapMPlanCalLegend` was scrolled into view and captured after the fixes; the Calendar heading was `#edf2f7`. This was an inline legend, not a popup. |
| Legend — Today | Actual after crop showed dark fill and a 2 px light-purple marker. |
| Legend — Selected | Original blue selection fill and border retained in the actual after crop. |
| Legend — semantic swatches | All five original colours retained: `#d58215`, `#1193a2`, `#8b9668`, `#ee82ee`, `#bd0000`. |
| Home Upcoming Classes — More | After returning normally to `#YStudent-Overview`, the enabled public More control was clicked. It remained on Home with no dialog, new tab or observed window-open event; this session produced no confirmable landing or alias. It is not accepted as another path to `#ZTimetable-display`. |

| B: Academic History screen or state | Actual inspection and limit |
|---|---|
| Bookings | Real screenshot and academic-period arrow hover; cards, tables, links and status/unit labels inspected. |
| Bookings — Academic Period dropdown | Opened and captured; dark options and selected state inspected, then closed without selecting another value. |
| Bookings — overflow menu | Opened and captured; the visible Triton Enrollment Authorization link was not invoked. |
| Academic History — By Quarter | Real screenshot of the information strip, program-type tab and quarter tables; no active sortable-column control was available in this state. |
| Academic History — By Course | Real screenshot of search, course table and responsive subrows; selected view-button hover inspected. |
| Cumulative Summary | Real screenshot of the future-release information state; a populated summary was unavailable and is not accepted by this check. |
| External Work — Summary | Separate real screenshot of the summary table and Summary-button hover. |
| External Work — Detail | Separate real screenshot of mapped-credit detail and tables, including Detail-button hover. |
| Admissions | Real screenshot exposed a white shadow on non-inverted `.sapMObjStatusSuccess > .sapMObjStatusText`. A final read-only source-style recheck confirmed `rgb(162,226,181)` and `text-shadow: none`; the attempted public-heading crop timed out, so that final recheck supplies computed-style evidence rather than a new screenshot acceptance. |
| Degrees Awarded | Real screenshot of the empty table and future-release messages; no existing degree-detail state was available. |
| Academic Events | Real screenshot of the table and information banner, including the data-pending message state. |
| By Course — Course Work Settings, Fields | Opened and captured the dialog's search, field list, checked controls and buttons; no checkbox choices changed. |
| Course Work Settings — Sort | Separate real screenshot of sort controls; exited with Cancel without applying a sort or reset. |

Each of Academic History's seven anchor sections was visited. By Quarter/By Course and External Work Summary/Detail were checked as distinct rendered modes. Computed-style inspection also covered rendered offscreen controls; this does not mean every row of a long personal table received an individual screenshot.

| B: Appointment Times / Holds screen or state | Actual inspection and limit |
|---|---|
| Appointment Times — First Pass | Visible card captured in the main-page screenshot; filter, information and semantic inverted-status styling inspected. |
| Appointment Times — Second Pass | Visible card independently inspected in the same main-page screenshot. |
| Appointment Times — Instruction Session Enrollment | Visible card independently inspected in the same main-page screenshot; no further tabs were available. |
| Appointment Times — Academic Year dropdown | Opened and captured; selected option and dark list inspected without changing the value. |
| Appointment Times — Academic Session dropdown | Opened and captured in B's separate window without changing the value; a dark-blue `::before` caret was the original defect. The final source-style recheck confirmed the `.sapMInputBaseIcon` and its `::before` both at `rgb(157,204,255)`. The later screenshot/input attempt timed out with the dropdown still closed, so a final open/hover screenshot is not claimed. |
| My Holds — list | Real screenshot of “No items available”; no existing hold-detail state was available. |
| My Holds — active column-header hover/click | Hover/focus captured with readable dark styling. Clicking did not expose a column popup, so no popup state is claimed. |

| C: Personal Details / related screen or state | Actual inspection and limit |
|---|---|
| My Personal Details — Addresses | Cropped public UI screenshot and personal-field colour checks were readable; personal values were excluded from the crop. |
| My Personal Details — Related Persons | Cropped public UI screenshot and personal-field colour checks were readable; personal values were excluded from the crop. |
| My Personal Details — Lived Name | Cropped public UI screenshot and personal-field colour checks were readable; personal values were excluded from the crop. |
| My Personal Details — Social Identity | Cropped public UI screenshot and personal-field colour checks were readable; personal values were excluded from the crop. |
| Tuition Information — CA Residency | Separate readable panel-title screenshot; `.sapMPanelHdr` surface `#1e2834`, text `#edf2f7`. |
| Tuition Information — Current Tuition Cohort | Separate readable panel-title screenshot; `.sapMPanelHdr` surface `#1e2834`, text `#edf2f7`. |
| Tuition Information — UCSA | Separate readable panel-title screenshot; `.sapMPanelHdr` surface `#1e2834`, text `#edf2f7`. |
| Tuition Information — UCGPC | Separate readable panel-title screenshot; `.sapMPanelHdr` surface `#1e2834`, text `#edf2f7`. |
| Tuition Information — Opt-out | Separate readable panel-title screenshot; `.sapMPanelHdr` surface `#1e2834`, text `#edf2f7`; no preference changed. |
| Personal Details header — Expand | Actual expanded state and control hover captured. |
| Personal Details header — Collapse | Actual collapsed state and control hover captured. |
| Personal Details header — Pin | Readable control-hover screenshot; Pin was not activated. |
| Definitions — top | Readable real screenshot at the top of the rendered content. |
| Definitions — bottom | Separate readable real screenshot after scrolling to the bottom. |
| My Privacy Details — top | Readable real screenshot and checkbox appearance inspection, without reading checked values. |
| My Privacy Details — bottom | Separate readable real screenshot at the observed 1075 px scroll maximum; 20 rendered rows inspected without reading checked values or changing choices. |
| My Bank Accounts — master | Empty master state captured; a light computed underlay covered by dark child content was not treated as a visible white-background defect. |
| My Bank Accounts — detail | Empty detail state captured; no existing bank-account detail or account action exercised. |
| Triton Enrollment Authorization — list | Readable NoData state captured; no request created. |
| Triton Enrollment Authorization — Filters | Readable Filters popup opened and captured, then dismissed without applying a request change. |
| Triton Enrollment Authorization — Academic Year dropdown | Opened and captured as a separate readable dropdown state without selecting a value. |
| Triton Enrollment Authorization — Academic Session dropdown | Opened and captured as a separate readable dropdown state without selecting a value. |
| Triton Enrollment Authorization — Status dropdown | Opened and captured as a separate readable dropdown state without selecting a value. |
| Triton Enrollment Authorization — Status Reason dropdown | Readable empty dropdown captured; populated options were unavailable and are not accepted by this check. |
| Triton Enrollment Authorization Request — Student Catalog entry | Root independently opened the actual catalog entry and confirmed `#YTEA-studentView`, the same previously inspected landing. Public NoData list, Go and Create Request were visible; only Delete was confirmed disabled. No Create, Delete or Go action was invoked. |

C then inspected all 26 visible entries across Alumni, DES and More Links. Real screenshots covered the three card grids and selected hover states; the sampled hover surface/text were `#304356` / `#edf2f7`. Each entry's observed landing, alias or handoff is recorded below. External destinations were checked only for their navigation hostname, without inspecting destination content or handling authentication. A matched Canvas or a5 hostname here does not establish additional visual acceptance of that application or its login flow. The DES Disability Services card exposed a separate contrast defect: the dark-blue wheelchair in its transparent PNG was hard to distinguish on a dark card. Root's final source preview used `brightness(0) invert(.9)` on that exact image and confirmed a readable light-grey wheelchair in the actual screenshot. Other grid/hover screenshots were readable.

| C: menu group | Actual public entry | Observed landing, alias or handoff; acceptance limit |
|---|---|---|
| Alumni | My Personal Details | Stayed on Home in this session; no new tab or native dialog. No landing acceptance claimed. |
| Alumni | Order Transcripts | `www.parchment.com`; external hostname only. |
| DES | Course Catalog | `extendedstudies.ucsd.edu`; destination hostname only. |
| DES | Certificate Audit | `itsuachieve.ucsd.edu` → `tssproxy.ucsd.edu`; gate/handoff observed, application content uninspected. |
| DES | Disability Services | `extendedstudies.ucsd.edu`; destination hostname only. The TSS card's exact wheelchair PNG was separately confirmed readable in the final source-preview screenshot. |
| DES | Extended Studies Canvas | `extcanvas.ucsd.edu` → `tssproxy.ucsd.edu`; gate/handoff observed, application content uninspected. |
| DES | Financial Assistance | `extendedstudies.ucsd.edu`; destination hostname only. |
| DES | Legal Name Change | `extendedstudies.ucsd.edu`; destination hostname only. |
| DES | My Academic History | Alias of the already-inspected `#YStudent-myAcademicHistory`; no new TSS landing. |
| DES | My Applications | `apply-des.ucsd.edu`; asynchronous new-tab destination confirmed in an isolated recheck, hostname only. |
| DES | My Personal Details | Alias of the already-inspected `#YStudent-myPersonalDetails`; no new TSS landing. |
| DES | My Privacy Details | Alias of the already-inspected `#YSharingPermission-maintain`; no new TSS landing. |
| DES | My Holds | Alias of the already-inspected `#YStudent-myHolds`; no new TSS landing. |
| DES | Order Transcripts | `www.parchment.com`; external hostname only. |
| DES | Student Services Contact Information | `extendedstudies.ucsd.edu`; destination hostname only. |
| DES | TritonPay | `commerce.cashnet.com`; external hostname only, no billing content or payment action. |
| DES | Veterans Education Benefits | `extendedstudies.ucsd.edu`; destination hostname only. |
| More Links | Canvas | `canvas.ucsd.edu`; destination hostname only in this pass. |
| More Links | Class Planner | `classplanner.apps.ucsd.edu` → `a5.ucsd.edu`; authentication handoff only. |
| More Links | Degree Audit | `itsuachieve.ucsd.edu` → `tssproxy.ucsd.edu`; gate/handoff observed, application content uninspected. |
| More Links | Financial Aid | `act.ucsd.edu` → `a5.ucsd.edu`; authentication handoff only. |
| More Links | Order Transcripts | `www.parchment.com`; external hostname only. |
| More Links | Triton Cash Account | `eacct-ucsd-sp.transactcampus.com`; external hostname only. |
| More Links | TritonPay | `commerce.cashnet.com`; external hostname only, no billing content or payment action. |
| More Links | U.S. Citizens Register to Vote | `registertovote.ca.gov`; external hostname only. |
| More Links | Virtual Advising Center | `vac.ucsd.edu` → `a5.ucsd.edu`; authentication handoff only. |

| Final source-preview control family | Actual recheck and preservation limit |
|---|---|
| Five calendar-legend outer frames | Actual screenshots confirmed surface `rgb(30,40,52)` and border `rgb(54,71,89)`; all five inner semantic swatches retained their original colours. |
| Month picker | Its original 264 × 208 px white panel was dark in the final real screenshot; dimensions remained unchanged. |
| Year picker | Its original 264 × 208 px white panel was dark in the final real screenshot; dimensions remained unchanged. |
| Calendar weekday border | Former white 1 px border used the dark divider, retaining its width. |
| Four calendar-header control hovers | Each actual hover screenshot was dark. |
| Year-cell hover | Actual hover screenshot was dark. |
| Object-header icon shell | Actual source-preview image and styles confirmed `rgb(39,52,66)` at the original 80 × 80 px size. |
| Large Information status | Actual source preview confirmed `rgb(173,212,255)` text without the former white shadow. |
| Slider labels | Actual source preview confirmed `rgb(189,202,216)` with no text shadow; ticks and application-controlled clipping/layout were unchanged. |
| Root scrollbar and corner | Actual source preview confirmed thumb `rgb(82,102,123)` over `rgb(20,27,36)`, with a `rgb(20,27,36)` corner. |
| Solid wrapper | Computed source-preview surface was `rgb(30,40,52)`; its collapsed, application-controlled height was zero, so no visible expanded surface is accepted by this measurement. |
| Department grid rows/dummies | Final real popup screenshot and styles confirmed `rgb(30,40,52)` surfaces and `rgb(39,52,66)` scroll header. |
| Department virtual-scroll hosts | Final real popup screenshot and styles confirmed dark element/bar surfaces at the observed 17/16 × 396 px dimensions, preserving their sizes. |

All temporary audit tabs/windows and their external child tabs were closed, including the final My Timetable QA window. Temporary inspector styles in those QA tabs disappeared with them. The two B rechecks above distinguish final computed-style evidence from screenshots that could not be completed; the Home Upcoming Classes More entry retains its unconfirmed-landing limitation. These source previews are temporary, not an extension reload, and do not establish that every business state or every loading frame has been accepted.

The later exact-host expansion and actual a5 login-layout follow-up used the limited evidence below. These are temporary source-style previews, not installed-extension or complete private-workflow acceptance.

| Site / actual view | Evidence and limits |
|---|---|
| a5 — existing SINGLE SIGN-ON layout, `/tritON/profile/SAML2/Redirect/SSO` | Public title/card-edge before/after crops and computed styles confirmed `.sso-screen` changed from cream `rgb(245,240,230)` to `rgb(30,40,52)`, and `.signing .s-type` from `rgb(102,102,102)` to `rgb(189,202,216)`. No input values were read, fields clicked, login submitted or SSO URL replayed. The earlier stale-request screen did not establish this layout's acceptance; actual credential/MFA flows remain untested. |
| Parking — public portal framing | Actual after crop covered the public header, readable wordmark and cart control. News panel/header/body and ten home-card surfaces had computed dark-style evidence; reliable real after-hover screenshots were not completed. This is not a whole-page or full installed-adapter visual pass. |
| Parking — restricted or gated states | The public Order Items view showed no available permit types. `/login/` remains excluded by the authentication policy. Ticket lookup/payment/appeal routes stopped at Cloudflare verification and were not bypassed. Authenticated account, vehicle, billing and citation content is not accepted by this audit; no purchase, payment, appeal or account change was submitted. |
| PrairieLearn — `/` public framing and controls | Real crops checked brand/Home navigation, Home hover, the blue Courses card header, the neutral Add course button and its hover, the account menu's public Settings row, and footer links/branding. The menu was closed without Settings/Logout navigation and Add course was not clicked. The blue header remained `rgb(13,110,253)`. |
| PrairieLearn — table and media limits | Only compiled Bootstrap table variables and cell/striped-shadow colours were sampled; course records were not read. The footer PNG's existing white pixels remain as ordinary media, without a colour filter. Course/assessment pages, grades, answers, submissions and course changes were not accepted as workflows. |
| HDH portal — `/ssoAD/rmsportal/home/index/U` | Public header/wordmark and Resident Portal title crops were checked before/after. The actual plain header section and outer header use `rgb(23,51,77)`; body/title use `rgb(20,27,36)` / `rgb(237,242,247)`. The exact header PNG is readable through its local wordmark filter. Housing applications, contracts, room/address fields and account content were not inspected or accepted. No authentication or application action was performed. |
| Undergraduate Housing — `/` | Real after crops checked the public header/sprite wordmark, search glyph, navigation hover and photo heading. The search icon is an existing Glyphicons `::before`, so clearing the button's background gradient does not remove it. Ordinary content images remained unfiltered and the existing photo background URL was retained; the blue content panels and news fallback had computed dark-style evidence. |
| Undergraduate Housing — `/faq/index.html` | The public Financial & Billing FAQ section was opened and closed. Expanded header/text used `rgb(37,65,95)` / `rgb(237,242,247)`. Its existing `h2::after` expand/collapse SVG received a local light-glyph filter; the original URL, content and 30 × 25 px dimensions were retained. The expanded after crop was readable; the collapsed asset/state also had computed evidence. This was public guidance, not a personal billing view. |
| Undergraduate Housing — `/living-on-campus/housing-contract/rates.html` | Public sidebar and two table variants had computed surface/text/divider checks. The two blue header accents remained distinct, with readable text. Public prices were not copied into fixtures or documentation; other public routes and private housing workflows are not implied by these samples. |

The a5 preview remained on the user's existing login screen. The added-site QA tabs/windows and their temporary inspector styles were closed. The detailed Settings page and eight-group preference behaviour were verified separately with synthetic data (§8); the live previews above do not establish installed automatic-mode, all-frame or every-page acceptance. Parking's accepted evidence is deliberately limited to the stated crop and computed styles, rather than every account-bearing screen reached during navigation.

These checks cover real screens and control families, rather than every account/business state, future TSS application, campus route or embedded third-party tool. Actual authentication/MFA, unvisited custom pages and physical-device acceptance remain outside these passes. Only synthetic data is used in repository fixtures and saved test screenshots; real account information was not copied into them. Future site changes may need additional overrides.

---

### 6.9 Candidate sites and inspection inventory

The sixteen exact hosts now matched by the eight appearance groups are listed in §6.8. A host match does not establish visual acceptance of all its pages. This inventory originally listed unmatched candidates; the status column records the undergraduate-housing host's later activation without enabling unrelated origins. Parking, PrairieLearn and the separate HDH portal are active entries in §6.8 rather than extra candidates here. `transportation.ucsd.edu` remains a distinct unmatched public guidance site; `hdhdining.ucsd.edu` is not covered by the HDH name alone.

Public entries were checked on 2026-12-10 using the official [Student Tools directory](https://students.ucsd.edu/my-tritonlink/tools/index.html), [Student Forms directory](https://students.ucsd.edu/my-tritonlink/forms/), [Blink service links](https://blink.ucsd.edu/) and [V5 CMS client list](https://department.ucsd.edu/about/client-list.html). The V5 label describes the listed public content site, not every application on that hostname. No account sign-in or user-browser inspection was performed for this inventory. Priorities indicate inspection order: **P0** for common student workflows, **P1** for public resources and related services, and **P2** for staff or external platforms.

| Priority | Host and official entry | Service / page family | Representative screens to inspect | Current status |
|---|---|---|---|---|
| P0 | [itsuachieve.ucsd.edu](https://itsuachieve.ucsd.edu/uAchieveDashboard/general/selectinstitution.html?src=institutionrequired) | Degree Audit / uAchieve entry; official menus currently differ | Institution selection, audit report, expandable requirements | Unmatched; not visually inspected |
| P0 | [degree-planner.ucsd.edu](https://degree-planner.ucsd.edu/) | Degree-planning application entry | Plan list, quarter grid, course-search dialog | Unmatched; not visually inspected |
| P0 | [vac.ucsd.edu](https://vac.ucsd.edu/) | Virtual Advising Center application entry | Home, advising-message list and read-only detail | Unmatched; not visually inspected |
| P0 | [finaidportal.ucsd.edu](https://finaidportal.ucsd.edu/) | Current FAS student portal; public entry reaches a5 authentication | Portal home, award/task lists, expandable instructions | Application unmatched; a5 authentication host is in §6.8; no visual inspection of the application |
| P0 | [student-sis.ucsd.edu](https://student-sis.ucsd.edu/studenttuitioninformation/) | Tuition-information application / authentication entry | Tuition view, tables and loading states | Unmatched; not visually inspected |
| P0 | [support.ucsd.edu](https://support.ucsd.edu/students) | Student/IT support portal; public fetch returned a JavaScript loading shell | Public knowledge articles, search, service catalog and dialogs | Unmatched; not visually inspected |
| P0 | [realportal.ucsd.edu](https://realportal.ucsd.edu/) | Consolidated REAL, CCR and AIP application | Opportunity list, filters, detail and record list | Unmatched; not visually inspected |
| P1 | [itsweb.ucsd.edu](https://itsweb.ucsd.edu/directory/search) | Faculty/staff directory application; destination of the old act directory link | Advanced-search form, selects and results table | Unmatched; not visually inspected |
| P1 | [sa-web.ucsd.edu](https://sa-web.ucsd.edu/onbasesso/Register/RegisterForm?formName=UN_Part-Time_Form) | Student OnBase electronic-form entry | Form shell, instructions, validation and step navigation without submission | Unmatched; not visually inspected |
| P1 | [gradforms.ucsd.edu](https://gradforms.ucsd.edu/halftime/) | Graduate electronic-form entry | Half-time/leave form shell and steps without submission | Unmatched; not visually inspected |
| P1 | [academicaffairs.ucsd.edu](https://academicaffairs.ucsd.edu/Modules/Evals/SET/Reports/Search.aspx) | V5 content host with a SET `.aspx` reporting route | Evaluation search, filters and report tables | Unmatched; not visually inspected |
| P1 | [cape.ucsd.edu](https://cape.ucsd.edu/responses/Results.aspx) | V5 content host with historical CAPE `.aspx` reports | Historical search, results table and report detail | Unmatched; not visually inspected |
| P1 | [fas.ucsd.edu](https://fas.ucsd.edu/forms/index.html) | Financial Aid & Scholarships public V5 site | Forms, FAQ/drawers and cost tables | Unmatched; not visually inspected |
| P1 | [sfs.ucsd.edu](https://sfs.ucsd.edu/) | Student Financial Solutions public V5 site | Billing guidance, tutorials, cards and tables | Unmatched; not visually inspected |
| P1 | [transportation.ucsd.edu](https://transportation.ucsd.edu/) | Transportation Services public V5 site | Commute and parking/permit guidance, account handoffs | Unmatched; not visually inspected |
| P1 | [hdhughousing.ucsd.edu](https://hdhughousing.ucsd.edu/) | Undergraduate Housing public V5 site | Home, public FAQ/drawers and rates-table families | Now active in the `hdh` group (§6.8); only the recorded public screens/states are accepted |
| P1 | [hdhdining.ucsd.edu](https://hdhdining.ucsd.edu/) | Dining Services public V5 site | Dining plans, location/time information and tables | Unmatched; not visually inspected |
| P1 | [iseo.ucsd.edu](https://iseo.ucsd.edu/) | International Services & Engagement Office public V5 site | Service guides, lists and drawers; application handoffs separately | Unmatched; not visually inspected |
| P1 | [library.ucsd.edu](https://library.ucsd.edu/) | Library site; public fetch returned an Anubis access-denied page | Home and search handoff in a normal browser; search destination not recorded here | Unmatched; not visually inspected |
| P1 | [calendar.ucsd.edu](https://calendar.ucsd.edu/) | Campus events application entry; structure uninspected | Event list, calendar, filters and detail | Unmatched; not visually inspected |
| P1 | [tritongpt.ucsd.edu](https://tritongpt.ucsd.edu/app) | TritonGPT web application; root entry redirects to `/app` | Home, conversation sidebar, settings and menus without sending content | Unmatched; not visually inspected |
| P2 | [ecotimecampus.ucsd.edu](https://ecotimecampus.ucsd.edu/) | Staff time-reporting application entry | Read-only timesheet, date picker and menus | Unmatched; not visually inspected |
| P2 | [uclearning.ucsd.edu](https://uclearning.ucsd.edu/) | Staff learning entry; final application origin not recorded | Course catalog, learning record and dialogs | Unmatched; not visually inspected |
| P2 | [ucsd.joinhandshake.com](https://ucsd.joinhandshake.com/login) | External Handshake platform | Sign-in landing, job list and detail | External origin unmatched; not visually inspected |
| P2 | [commerce.cashnet.com](https://commerce.cashnet.com/cashneti/static/epayment/ucsdpay/login?sso=true) | External TritonPay billing application | Sign-in landing, read-only bill/status screens and dialogs; no payment actions | External origin unmatched; not visually inspected |

Entry and migration status recorded during research:

- **TritonPay:** `tritonpay.ucsd.edu` redirected to the already-matched `students.ucsd.edu/finances/billing-payment/` content page. Its Student Login link leads to the separate Cashnet origin listed above. The content page and billing application are distinct inspection targets. See [Billing & Payment](https://students.ucsd.edu/finances/billing-payment/index.html).
- **Directory:** the official `act.ucsd.edu/directory/search` link redirected to `itsweb.ucsd.edu/directory/search`, so the destination host is listed once. This observation applies to that directory path, not every application on `act.ucsd.edu`. See [Campus and Health directory links](https://blink.ucsd.edu/technology/help-desk/directory/index.html).
- **REAL/CCR/AIP:** the public `real.ucsd.edu` site announces that `realportal.ucsd.edu` combines the former REAL, CCR and AIP platforms. The new application is listed once rather than treating the old `myccr` entry as another equally current application. The announcement site is itself a separate public content host. See the [REAL Portal migration announcement](https://real.ucsd.edu/).
- **Financial aid:** the current FAS forms page links to `finaidportal.ucsd.edu` and its separate document-submission service on `ucsd.studentforms.com`. The public portal entry reached a5 authentication; that does not establish theme coverage inside the application. The older `act` Financial Aid menu item does not by itself identify the current portal. See [FAS Forms](https://fas.ucsd.edu/forms/index.html).
- **Degree Audit:** the Student Tools menu pointed to uAchieve, while the Student Forms menu pointed to TSS. Both official entry states are recorded without classifying either authenticated workflow as retired or fully inspected. See [Student Tools](https://students.ucsd.edu/my-tritonlink/tools/index.html) and [Student Forms](https://students.ucsd.edu/my-tritonlink/forms/).

---

## 7. Internationalization

- Two languages, English (`en`) and Simplified Chinese (`zh_CN`). The **Language** selector appears only on the Settings page and offers **Follow browser / English / Simplified Chinese**. With no saved preference, the interface follows `chrome.i18n.getUILanguage()`: Chinese variants (`zh`, `zh-*`, `zh_*`) map to Simplified Chinese, and other languages fall back to English. If the API is unavailable, it uses `navigator.language`, then English. The TSS page's own language is not used.
- The language entry in `chrome.storage.local` holds the explicit preference (`auto`, `en`, `zh_CN`) under `tritoncal:language`; the resolved language is not saved. Existing `en` and `zh_CN` choices remain manual overrides. Invalid or removed preferences restore automatic mode. Language changes are synchronized across views, and late initial storage reads cannot overwrite a newer selection or storage notification. In automatic mode a browser `languagechange` event re-resolves the language; new pages also resolve it on startup. Dates and weekdays use the resolved language through `Intl.DateTimeFormat`.
- **Translation source**: `extension/_locales/en/messages.json` and `extension/_locales/zh_CN/messages.json`. Each key's `description` names the files that use it. Run `npm run build:locales` after editing them to regenerate `extension/shared/locales.js`, which is bundled so no translation is fetched online. Chrome itself still uses `_locales` for the manifest name and description on the extensions page.
- Language choices are labelled in the current interface language, and the selector always shows the saved preference. English interface labels contain no Chinese characters; source course content can contain any language.
- **Source content and interface language are separate** (requested by zizha on 2026-12-11; implementation/documentation by GPT-6 (Codex)). The export dialog has no Language control. Changing Settings language changes interface controls and formatted date headings only; it never translates or rewrites event names, course codes/types, titles or rooms. Missing course values use `—`, not translated replacement text. Mixed-language source data is preserved without inferring a data locale. ICS content and the offline HTML schedule payload remain independent of the interface choice; offline navigation embeds the UI locale active at download.
- When adding a key, add it to both catalogs. `tests/i18n.test.cjs` checks that the keys and placeholders match and that `locales.js` is up to date.

Migration does not overwrite a saved manual choice. To restore the browser default after upgrading, select **Language → Follow browser** on the Settings page. This stores `auto` and updates both views immediately; it does not clear the schedule or the single-colour preference. With no saved choice, automatic mode needs no storage write. Browser UI language changes that require restarting the browser take effect when the extension loads again.

The old per-key string table (`docs/07-i18n-strings.md`) duplicated the two catalogs and was removed; the catalogs are the reference.

---

## 8. Fixtures and tests

### 8.1 Fixtures (`fixtures/`, safe to commit)

| File | Format | Used by | Content |
|---|---|---|---|
| `term-events.json` | §4.1 events (128) | `week.test.cjs`, `scripts/check-ui.cjs` | Expanded sample term with 13 regular slots and 2 finals, including one invented exam |
| `tss-anonymized.json` | raw `EventListSet` | `integration.test.cjs` | Anonymized response with fake ids and values, 3 rows (2 valid) |
| `tss-ui.html` | synthetic HTML/CSS controls | `scripts/check-site-themes.cjs` | Hand-written SAPUI5-like controls, including real-inspection regression families, with fake values |
| `canvas-ui.html` | synthetic HTML/CSS controls | `scripts/check-site-themes.cjs` | Dashboard cards, navigation tray, course/module content, calendar colour preservation, rich-content/editor controls, forms and dialogs with fake values |
| `canvas-loading.html` | staged synthetic Dashboard loading | `scripts/check-canvas-loading.cjs` | Five invented SVG skeletons, late light site CSS, delayed preferences and ready colour/image cards; no real courses or image assets |
| `podcast-ui.html` | synthetic HTML/CSS controls | `scripts/check-site-themes.cjs` | Directory, announcement, header/sidebar, course-list frame, help/details and media scaffolding with fake values; not a captured watch page |
| `sso-ui.html` | synthetic HTML/CSS controls | `scripts/check-site-themes.cjs`, `scripts/check-additional-themes.cjs` | Fake a5 authentication form, cream login wrapper/subtitle, notices, control states and header; autofill not exercised; no real credentials |
| `auth-loading.html` | synthetic loading, late security-key/error views and invented provider panel/artwork | `scripts/check-auth-loading.cjs` | Intercepted HTTPS-only fixture for the exact Duo tenant and TSS ACS path; no real login response, assertion, device or verification data |
| `campus-ui.html` | synthetic HTML/CSS controls | `scripts/check-site-themes.cjs` | Campus CMS navigation, drawers, forms, tables and authored colour examples with fake values |
| `parking-ui.html` | synthetic HTML/CSS controls | `scripts/check-additional-themes.cjs` | Invented parking-portal navigation, cards, notices, controls and tables; no real account, vehicle or payment data |
| `prairielearn-ui.html` | synthetic HTML/CSS controls | `scripts/check-additional-themes.cjs` | Invented Bootstrap-style navigation/cards/tables and local actions; no real courses, assessments or answers |
| `hdh-ui.html` | synthetic HTML/CSS controls | `scripts/check-additional-themes.cjs` | Invented portal/public-site frames, wordmarks, FAQ glyphs, search, tables and artwork; no real housing records |
| `fall2026-sample.json` | original `schedule.json` (§4.3) | nothing | Copied by hand from the Apple Calendar screenshot. Meeting days and times match the screenshot; course titles, credits, final times and "Center Hall 115" are invented. |

Anonymize any real response before it becomes a fixture: replace GUIDs, student IDs and `ModregId` values with fake ones and keep only the structure.

### 8.2 Tests (`tests/`, run with `npm test`)

| File | Covers |
|---|---|
| `capture.test.cjs` | Passive observation, `$batch` filtering, origin checks |
| `content.test.cjs` | Boolean-only schedule readiness, delayed view/data, valid empty timetables and rejected foreign messages |
| `parser.test.cjs` | Date and time parsing, dropped rows, unknown names, Los Angeles week boundaries |
| `week.test.cjs` | `planWeek`, `planTypicalWeek`, `planFinal` |
| `ics.test.cjs` | DST, holidays, UID stability, escaping, folding |
| `offline.test.cjs` | Field minimization, injection safety |
| `i18n.test.cjs` | Catalogs, persistence, sync, race conditions, generated file |
| `theme.test.cjs` | System defaults, live changes, manual overrides, persistence, sync, failure/race handling, shared CSS scoping |
| `site-preferences.test.cjs` | Exact origins, independent switches, defaults, persistence, synchronization, failure/race handling |
| `site-theme.test.cjs` | Eight-group/frame startup, routing, exact-host SSO and exact-path TSS handoff exceptions, root replacement, idempotency, marker-only status replies and passive/local operation |
| `proxy-canvas.test.cjs` | Owned Proxy colour-scheme hint, late/replaced head/root, exact origin, manual/site-off/accessibility removal, native metadata preservation and no authentication-content reads |
| `integration.test.cjs` | Anonymized response → parse → plan → ICS |
| `manifest.test.cjs` | Permission/scope guards and theme-before-timetable initialization order |
| `package.test.cjs` | ZIP allowlist and contents |
| `safari.test.cjs` | Shared source, native metadata, minimal bridge, checks for screen and audio capture APIs, setup localization, icons, edited or extra resources and Xcode copy destinations (the last check uses macOS `plutil`) |
| `modules.test.cjs` | Load order and cross-module references |
| `agent-entry.test.cjs` | AI tool entry files are one-line pointers to `AGENTS.md` |

The current source passes 135 unit tests, including system-based toolbar icon selection and safe API-failure handling, including shared-canvas heading serialization, owned-editor/host-picture style scoping, explicit-week scopes, source-aware timezone conversion/DST/midnight splitting/fixed UTC offsets, weekday/hour presentation bounds, filter-free inset vector serialization and bounded 4× PNG sizing, quarter parsing/partitioning, default selection, metadata read coalescing/cache/retry, and independent site-theme inheritance/system/manual modes, persistence, stale-read protection, failure handling, Proxy early-canvas overrides, feature preferences and adaptive card sizing. The earlier Proxy maintenance patch passed 98 tests. Synthetic authentication/loading results do not establish live first-frame acceptance.

The historical 0.10.0 Proxy maintenance patch had **98 tests, all passing**; the baseline commit (`109de71`) had 81. The 0.9.0 baseline had 60 passing tests; 0.8.0 had 48 and 0.7.0 had 42.

`scripts/check-ui.cjs` is an optional browser regression using externally installed Playwright and Chrome (`TRITONCAL_CHROME`), an isolated headless browser and fake data. Its latest complete run passed both languages, automatic/manual interface language and global/site themes, independent picture Light/Dark, the descriptive bilingual header and download labels, default Classic, inset editor material and scoped Fiori pictures, synchronization through Settings, compact-popup summaries/height, keyboard focus, labels, full card text, both views, colours, persistence, responsive layouts, actual fixture export buttons and offline HTML. Loading-phase checks also passed. Previews are under ignored `out/i18n/`. The script never opens TSS or the user's profile and is separate from `npm test`; no dependency is added to the project. The popup maintenance patch passed the complete bilingual UI/loading/export run again, as well as the focused TSS theme run and all four additional-site fixtures with the new typed status mocks.

The current `check-quarters.cjs` additionally verifies Specific week in both languages and schemes: one-off courses omitted by Typical week reappear, empty weeks are selectable, week navigation and quarter resets stay bounded, custom dates and actual-week ICS/offline/SVG exports are scoped correctly, UTC midnight fragments trigger default weekend expansion and deduplicate for source-time ICS, and post-DST times use PST. A separate Asia/Tokyo browser context confirms that the default is the real browser timezone and that switching to UTC moves course dates/times rather than just relabelling the caption. The header-only selector is checked with fixed UTC-8/UTC+8, including the distinction between UTC-8 and summer Pacific time.

`scripts/check-timetable-images.cjs` uses invented seven-day, mixed-language courses in isolated Chrome contexts to check English/Chinese × light/dark, manual/default/automatic weekday bounds, whole-day/manual/adaptive hours, compact mode in all three styles, source-text preservation, actual SVG and PNG downloads, shared-canvas capture with identical heading, margins and geometry, filter-free inset gradients, 4× image dimensions/XML parsing, native 400% SVG text scaling and SVG/PNG detail crops, and a 390 px editor. The shared-canvas matrix verifies matching SVG dimensions/aspect ratio and every course rectangle against the visible canvas, repeats the ratio check at 390 px, and asserts that the frequency explanation is absent. Its complete run includes 48 matrix PNG/SVG downloads plus four narrow-window SVG downloads; the encoding-failure retry, empty-image state and picture-bound/ICS independence checks also passed. It uses the external Playwright setup shared by other UI checks; no dependency or host permission is added. Synthetic screenshots and exported files remain under ignored `out/timetable-images/`. These checks do not establish installed-extension acceptance on a signed-in TSS page.

`node scripts/check-action-icons.cjs` loads the actual built store-candidate ZIP in a disposable Chrome profile using the external Playwright/Chrome environment. It enables extension support only in that temporary browser and uses the DevTools Extensions domain to load the unpacked candidate; no user profile or university account is accessed. The real popup and Settings documents each pass dark → light → dark changes, requiring successful `chrome.action.setIcon` decoding of both 16/32 px PNGs, extension-root URLs, and no browser console/page errors. The original relative-path error was reproduced with the real API before the fix: `icons/icon-dark-16.png` failed from the popup while the corresponding `chrome.runtime.getURL()` URL succeeded. The corrected package passed both nested-page regressions, as did all 135 unit tests. This check complements the existing UI fixtures, whose action mock did not resolve icon paths.

`scripts/check-popup.cjs` exercises the context-aware control popup using invented tab URLs and fixed-shape appearance replies. Its current 30 states per language cover unsupported/restricted/excluded pages, missing/invalid replies, site groups, independent TSS feature state, per-site/manual/system/inherited theme status, contextual Settings links, language/theme synchronization, delayed appearance-reply focus and startup hash handling. The current run passed 60 states with a maximum popup height of 585 px after the layout switch was added. It asserts that no timetable query or execution message leaves the popup and that no schedule card/open action remains. Previews are under ignored `out/popup/`; the native height limit remains 600 px. The previous 64-state readiness/action matrix belongs to `387077b`/`a3daa5c`, before actions moved into TSS.

To reproduce the browser check with existing external tools:

```sh
NODE_PATH=/path/to/external/node_modules TRITONCAL_CHROME=/path/to/chrome node scripts/check-ui.cjs
```

The 0.8.0 fixture run passed in English and Chinese at desktop, 600 px and 390 px widths. It clicked the real export buttons, checked that the ICS contained all 128 fixture occurrences rather than just the 13 typical-week slots, and opened the downloaded HTML in a separate context with network requests blocked. `popup-ready.png`, `typical-default.png`, `final.png` and `mobile.png` under each locale's output directory are useful visual checkpoints. Generated screenshots and exported fixture files stay under ignored `out/` and are not release inputs.

The 0.9.0 run also checks live light/dark changes, synchronized manual overrides, reload persistence, and at least 4.5:1 text contrast for the dark dialog surface, course cards and primary export button. It verifies that the host page is unchanged and opens the actual downloaded offline HTML with a dark preference despite downloading under light, then exercises manual and automatic offline choices. Dark previews are `popup-dark.png`, `typical-dark.png` and `offline-dark.png` in each locale's output directory.

`scripts/check-site-themes.cjs` covers five group fixtures: TSS, Canvas, Podcasts, SSO and campus. The complete pre-commit run passed using the dedicated Settings page and the eight-group/fourteen-host registry committed in `109de71`. It checks legacy SAP controls/parameters, routes and late panels; Canvas content/trays/search/editor/calendar colours; Podcasts scaffolding/frames; fake SSO forms; campus navigation/drawers/forms; theme restoration, matching frames and contrast. It blocks foreign requests and uses no signed-in profile. Outputs remain under ignored `out/tss-theme/`. The current eight-group/sixteen-host registry, independent switches and exact SSO/ACS appearance exceptions have unit coverage. Synthetic pages do not establish real-site or account-state acceptance.

Run `node scripts/check-site-themes.cjs --tss-only` to reuse the TSS fixture checks while skipping browser checks for the other four legacy group fixtures. The latest focused run covers panel titles, anchor fades, responsive subrows, column separators, empty/academic-history states, sorting, related frames, input/action preservation and contrast. The parallel audit added regressions for shell-icon interiors under hover/keyboard focus/expanded states, popup arrows, standard and virtual table scrollbar hosts, collapsed solid headers, tree and input glyphs, status text shadows, slider labels, filler cells and native table-selector painting. Checkbox glyphs, dimensions and action counts are preserved.

Home checks cover month/year picker padding, weekday borders and legend framing with unchanged semantic swatches. A synthetic image at the exact public navigation-asset path checks the pictogram exception while ordinary artwork remains unfiltered. My Timetable checks reproduce the separate SinglePlanningCalendar hour grid, all-day band, time axis, weekend cells, month cells and week-number gutter. They verify readable day/time labels, divider lines and current-time indicators while preserving line/marker dimensions and an invented event's coded colours. The Today legend key matches the readable current-time marker; the Selected key retains its original colours and dimensions.

The focused run also verifies manual/system themes and original-style restoration for Light, the TSS switch, printing and forced colours. Negative runs removing only the shell-interior inheritance, filler-cell selector or SinglePlanningCalendar grid selector reproduced the corresponding white-surface failures. The fixture browser disables background timer/renderer throttling so popup-to-page storage broadcasts remain observable across its local tabs. This records the latest focused regression result; the earlier five-group result remains a separate historical run.

`scripts/check-additional-themes.cjs` covers the current SSO, Parking, PrairieLearn and HDH fixtures. It shares the local fixture server, isolated theme context and contrast helper in `scripts/site-theme-fixtures.cjs` with the original site check. Run all four, or select existing fixture IDs without changing production host access:

```sh
NODE_PATH=/path/to/external/node_modules TRITONCAL_CHROME=/path/to/chrome node scripts/check-additional-themes.cjs
NODE_PATH=/path/to/external/node_modules TRITONCAL_CHROME=/path/to/chrome node scripts/check-additional-themes.cjs --sites=hdh
```

The latest complete additional-site run passed the real a5-style cream wrapper/subtitle reproduction; default automatic mode without inferred storage writes; live system/manual changes; independent disable/Light restoration; print/forced-colour restoration; at least 4.5:1 sampled text contrast; and fake action/input preservation. It also passed the compact popup's actual `openOptionsPage` entry, absence of detailed popup controls, eight Settings switches and exact-domain descriptions, automatic saving and cross-page summaries, English/Chinese rendering, popup height within 600 px and a 390 px Settings layout. HDH checks preserve both image/photo backgrounds and the FAQ pseudo-element's asset, content and dimensions; the other fixtures preserve their ordinary media and coded colours.

The committed 0.10.0 verification was **81/81 unit tests**, the complete bilingual `check-ui.cjs` run (including loading phases and exports), the complete five-group `check-site-themes.cjs` run, and all four additional-site fixtures, all passing. Both 0.10.0 ZIPs were generated with **33 allowlisted files**. The earlier 28-file/five-group build is historical. The generated Settings/popup previews under ignored `out/additional-themes/` include `popup-dark-zh_CN.png`, `settings-dark-zh_CN.png` and `settings-narrow.png`; all data in those images and site-fixture previews is invented. These results do not establish real private parking, housing or assessment-workflow acceptance.

The 2026-12-11 inset Neumorphism follow-up passed the existing full English/Chinese UI check, including Fiori-style injected timetable light/dark modes, responsive layout, focus, preference synchronization and exports. Additional local-only previews covered the standalone popup, Settings page and regenerated offline HTML in both languages and schemes, 390 px Settings/offline layouts, forced-colour boundaries/focus and a light, shadow-free offline print view. Browser-normalized colour sampling checked representative headings, descriptions, controls and course-card text at a contrast ratio of at least 4.5:1. This also led to a darker standalone light-mode primary action colour. Representative standalone, injected and print screenshots were visually reviewed; all content was synthetic and previews remain under ignored `out/material/` and `out/i18n/`. These checks do not claim installed-extension acceptance on a real TSS page. The source version remains 0.10.0 and all 98 unit tests pass.

The source-language follow-up removes the export dialog's Language control and tests mixed English/Chinese course data before and after a Settings language change. In the complete bilingual UI run, course-card text remains identical, ICS output is identical with a fixed export timestamp, and rendered offline course text is identical despite translated interface navigation. Keyboard trapping now starts at Close. Source exam flags remain in calendar categories and display styling/notes without replacing course labels. The source field payload regression also passes in `npm test` (104 tests). Synthetic screenshots including `source-language.png` were visually reviewed; no real account data is used.

`node scripts/check-dashboard.cjs` exercises seven invented SAP-shaped cards at 320, 360, 480, 608, 623, 624, 640, 800, 1024, 1235, 1248, 1280, 1535, 1536, 1600 and 1920 px widths, with different heights, both light/dark schemes and a parent-only width change. Booked Courses reproduces the observed object-list structure with invented data. Upcoming Classes reproduces its intrinsic-width vertical-layout wrapper, fixed event-list width and legend holders; assertions check bounded card width, fluid internal widths, legend placement below events in the wide mode, and the calendar staying inside its card. A long invented SAP navigation row verifies that narrower cards can wrap labels without inner scrolling. The check covers compact course rows, complete long titles, short lists staying narrow, tall Booked Courses/DES lists using two internal columns only when space permits, and no internal card scroll regions. A controlled wrapping-height difference near the column threshold reproduced repeated column switching on the earlier implementation; measuring single-column geometry now passes that regression. A synthetic gradient behind the observed shell/overview wrappers verifies the chosen backdrop and opacity are preserved, outer layers are transparent, card surfaces remain opaque, and the no-image case retains its dark loading canvas. Motion checks verify actual running translations, continuity when retargeted, no transient horizontal overflow, live reduced-motion cancellation and feature-off cleanup. Geometry screenshots wait only for owned finite motion, preserving the separate idle-mutation regression. The check also covers no overlapping cards, natural content fit, source-order/native-position restoration, independent popup/Settings switches, saved-off startup, route changes and original click handlers. A late high-priority card tests keyboard-focus preservation, and delayed content growth tests row-span updates. Synthetic screenshots are under ignored `out/dashboard/`; the real layout previews and route-return checks above do not establish installed-extension acceptance of every live screen size or state.

`node scripts/check-quarters.cjs` uses invented Fall/Winter courses and a complete synthetic ModuleSet response to check separate recurrence thresholds, current-quarter selection, failed-read calendar fallback, explicit retry, stable selection when source labels arrive, quarter-scoped finals, quarter/date-scoped ICS and offline exports, cached reads and 390 px layouts in English/Chinese and light/dark modes. Outputs stay under ignored `out/quarters/`.

`node scripts/check-options.cjs` checks English/Chinese and light/dark settings in isolated contexts, raised navigation and inset selection/details, all eight site setting blocks in a continuous document, the four-entry website navigation, five grouped Other websites blocks, four site theme choices, default inheritance without storage writes, global/system independence on real fixture controllers, reload persistence, enable/feature independence, focus preservation, manual-scroll highlighting without history changes, same-hash navigation, reduced-motion positioning, old fragment links, About, sticky navigation at 320/390 px and forced colours. Screenshots under ignored `out/options/` use invented content. The complete bilingual timetable check also confirms that a picture-specific Light/Dark choice does not alter TSS, global popup/Settings or offline preferences. The five base-site and four additional-site checks use the new navigation while retaining original appearance, frame, form, contrast and accessibility assertions.

For a local visual preview, run `scripts/check-options.cjs --serve` with the same external Playwright environment. It prints a loopback URL and serves the actual settings source with an in-memory preference mock; it cannot read or update the installed extension's settings. This is also the browser-tool fallback when `chrome-extension://` pages cannot be controlled. The local Chrome preview does not establish installed-extension acceptance; reload TritonCal to use the new preference/controller code persistently.

`node scripts/check-export-entry.cjs` verifies the new embedded entry with a synthetic replica of the observed More-button wrapper, not real user records. It checks initial passive-data readiness, keyboard opening and focus return, a real fixture ICS download, independent popup/Settings feature toggles, removal and dialog closure, authentication exclusion and reattachment after replacing `__box52` with another generated ID. English/Chinese light/dark previews are under ignored `out/export-entry/`. The actual placement was inspected read-only in Chrome; installed-extension acceptance of the new entry still requires reloading TritonCal and refreshing TSS.

For the authentication loading views, run `node scripts/check-auth-loading.cjs` with the external Playwright/Chrome environment above. It passed 18 cases: the exact Duo tenant, TSS ACS relay and Proxy SSO route under automatic dark/light, manual dark/light and site-off, a narrow Duo viewport, plus excluded neighbouring ACS/security routes. The Proxy fixture deliberately removes its body first: the active root keeps its dark CSS colour before the body is restored; Light, site-off, print and forced-colour modes preserve the unadapted head-only document. The same cases verify the owned Proxy hint is present for enabled dark mode and absent for Light, site-off, print and forced colours. This verifies the early hint and document styling, not Chrome's browser-default frame before rendering. Every HTTPS document and appearance asset is fulfilled from local fixture/source data, and every other request is aborted; no real authentication endpoint is contacted. Four frames per resolved state check the document canvas and the separate opaque Duo prompt/card layers; late white author styles cannot repaint them. Each Duo case then inserts synthetic security-key and error views after the shell. It verifies text contrast of at least 4.5:1, link and primary-button hover colours, keyboard-focus visibility, disabled primary paint, unchanged warning colour, diagnostic/footer paints and the illustration token. The invented checkbox is checked and unchecked only in the isolated fixture to verify that painting preserves its state and checked colours. The check also covers the targeted wordmark filter, unchanged geometry and unrelated provider control/artwork styling, and original print/forced-colour paints. Synthetic previews are under ignored `out/auth-loading/`. The earlier 12-case canvas-only fixture did not represent the two opaque layers and could pass while the real page remained light; a negative run of the updated fixture with the previous canvas-only CSS failed on the opaque full-screen prompt layer. A separate negative run with shell-only CSS failed when the late security-key title appeared. Removing the subsequent error-view rules also made the updated fixture fail on the white primary action. These checks do not guarantee Chrome's pre-DOM blank frames or acceptance of the live MFA workflow.

For the focused TSS loading regression, run `scripts/check-ui.cjs --loading-only` (or set `TRITONCAL_LOADING_ONLY=1`) with the same external Playwright/Chrome settings. Its staged fake startup covers the missing body, navigation placeholder, both Fiori Elements and Product Home skeleton families, late legacy styles and loading completion. Product Home coverage includes all four card variants, their header/tile surfaces and animated bars/chart pseudos; an extra automatic-dark case omits the optional `.plPHP` wrapper so card theming does not depend on that ancestor. The intermediate layers are sampled separately from the document root so a dark root cannot hide a white skeleton regression. The fixed CSS passed five cases: automatic dark with and without the optional Product Home wrapper, manual light, manual dark and site-off, including animation/layout preservation and original print/forced-colour handling. Negative checks against the pre-fix CSS caught the white navigation placeholder and, with that failure masked in isolation, the old light skeleton bars. Removing only the new Product Home block also reproduced a light `sample-php-` layer in the updated regression. Screenshots and colour/frame samples use only synthetic content under `out/i18n/loading/`.

For the Canvas cover-loading regression, run `node scripts/check-canvas-loading.cjs` with the same external Playwright/Chrome settings. It samples at least four animation frames per stage: a root before the body, SVG placeholders, late original light CSS, resolved preferences, ready course colours and a delayed invented background image. Automatic dark, saved dark on a light system, manual Light and Canvas-off cases passed. The intentionally delayed storage gate distinguishes provisional system styling from the resolved saved choice. Print and forced-colour paints are compared to the unadapted page; animation, opacity changes, geometry, ARIA, pseudo-elements, ready artwork and the synthetic action handler are preserved. `--negative` removes only the new fill rule from the CSS response in memory and succeeds only when it detects the expected light-placeholder regression. Synthetic screenshots and frame JSON remain under ignored `out/canvas-loading/`.

The three-tab follow-up also extended `check-additional-themes.cjs` and the existing invented Parking/PrairieLearn/HDH fixtures. `--sites=parking,prairielearn,hdh` passed with the HDH fixture injected through the Pavo manifest match. The checks include the important-colour category buttons in normal/hover/keyboard-focus states, code wrapper and distinct syntax-token contrast, RMS surfaces and inline text, all three HDH domains in Settings, manual Light, site-off, print and forced-colour restoration. Six desktop/narrow synthetic screenshots were visually reviewed; no real records or page assets were copied into these fixtures. The required `npm test` run passed 81/81 after the exact monochrome sprite filter allowlist was updated.

### 8.3 Safari builds and tests

Use full Xcode 26.2 or later on a Mac with the relevant platform SDKs. The app uses Apple’s system frameworks. No package installation is needed. Choose the shared **TritonCal** scheme and a Mac or iOS simulator in Xcode. Run launches the setup app. Test runs the offline WebKit suite. The equivalent commands from the repository root are below.

```sh
npm test
npm run build:safari
xcodebuild -project safari/TritonCal.xcodeproj -scheme TritonCal \
  -destination 'platform=macOS' CODE_SIGN_IDENTITY=- -parallel-testing-enabled NO test
xcrun simctl list devices available
# Replace SIMULATOR_ID with a local iPhone or iPad simulator identifier and run for each.
xcodebuild -project safari/TritonCal.xcodeproj -scheme TritonCal \
  -destination 'platform=iOS Simulator,id=SIMULATOR_ID' -parallel-testing-enabled NO test
```

`npm run build:safari` accepts an optional list of targets after `--`, for example `npm run build:safari -- macos`. Each target uses a separate derived data directory under `out/safari/`. The script checks the app and extension metadata, the plug-in list and the exact bytes of every web resource. The root-level files in `tritoncal-safari-1.0.1.zip` match the Chrome store-candidate ZIP from the same checkout. Mac Safari can load the ZIP via Settings → Developer → Add Temporary Extension. Follow [Apple’s testing guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) for temporary installation, local signatures and developer membership requirements.

| Target | Product under `out/safari/` | Use |
|---|---|---|
| `macos` | `build-mac/Build/Products/Release/TritonCal.app` and `tritoncal-macos-local-1.0.1.zip` | Ad hoc local build. The script checks both signatures. The extension has only the sandbox entitlement. The host also has network client and user-selected file access for the sample (§5.9). |
| `simulator` | `build-sim/Build/Products/Release-iphonesimulator/TritonCal.app` | Shared iPhone and iPad simulator app |
| `ios` | `build-ios/Build/Products/Release-iphoneos/TritonCal.app` | Unsigned device compilation check |

For physical devices, choose the team in Signing & Capabilities for both targets. The publisher registered the default `io.github.relay-studio-ucsd.TritonCal` and its `.Extension` identifier. For another team, set the project-level `TRITONCAL_BUNDLE_ID` to an available identifier. The extension adds `.Extension` automatically. The local commands above do not upload anything. Apple distribution requires separate signing and [distribution steps](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension).

`SafariTests` runs inside the host app on Mac and the mobile simulators. It uses a nonpersistent WebKit controller and synthetic documents with the supported origins as base URLs. WebKit treats the test’s in-memory tab as private, so the test controller sets [`hasAccessToPrivateData`](https://developer.apple.com/documentation/webkit/wkwebextensioncontext/hasaccesstoprivatedata) for that isolated tab. This setting has no effect on Safari’s windows, cookies or permissions. The tests use the existing `tss-layout.html`, `tss-export.html` and `term-events.json` fixtures. Network access from the sample pages is blocked. Simulator tests use the host app’s actual window.

- The packaged extension tests exercise XHR batch filtering, disabled and ready export states, focus and Escape, the toolbar action and shortcut registration, popup messages, options navigation, language and preference synchronization, all 16 host matches, the eight independent switches, blank child frames and the Canvas login exclusion.
- The editor test adds `EditorProbe.js` to the isolated world of a disposable copy. It retains the closed shadow root, provides a same-origin quarter response after a simulated failure and drives the existing controls. When WebKit suspends animation frames in a hidden offscreen test view, the test copy schedules the dashboard callback with a timer. Visible simulator windows use native animation frames. Release builds exclude the probe and test HTML fixtures. The host bundles only the fictional term data and its own sample page and script for this feature.
- `testOfflineSample` uses the packaged extension to exercise the sample dashboard, popup, site settings and all eight appearance groups. `testSampleExports` drives the same sample browser with a disposable instrumented copy of the extension. It verifies the four files delivered to the save panel, rejects unexpected filenames and empty output, and checks that no quarter lookup occurred.
- WebKit downloads the ICS, HTML, SVG and PNG to a temporary directory. The tests check the 128-event schedule across daylight saving time, reopen the offline HTML and navigate weeks, inspect course rectangles in the SVG and decode the PNG at four times the SVG dimensions. Short Mac WebKit viewports also exercise scrolling and repeat the SVG download. Xcode retains synthetic screenshots and example downloads as test attachments.
- `testAppStoreScreenshots` uses the same isolated editor and sample courses. It changes language and appearance with the actual controls, then captures a typical week, a specific week, all four download controls and Settings in each language. The test writes opaque RGB PNGs from WebKit pixels at the original resolution. It has no access to the Mac desktop or any Safari profile.

---

## 9. Versioning

Adopted on 2026-11-21 at Nya~'s request. Earlier versions did not follow written rules (see the history table).

### 9.1 Scheme

Versions follow semantic versioning, `MAJOR.MINOR.PATCH`. While the project is at 0.x:

- **MINOR** (0.x.0): new user-visible features, or changes to structure, packaging or permissions. Examples: 0.6.0 (Issue #3 features), 0.7.0 (file layout).
- **PATCH** (0.x.y): fixes and small adjustments that change no structure, permissions or packaging.
- **1.0.0**: zizha requested a major release and Chrome Web Store preparation on 2026-12-11, ending the preview-only distribution plan. From 1.0 onward, incompatible changes increment MAJOR, backward-compatible features increment MINOR, and fixes increment PATCH. A GitHub release does not imply Chrome Web Store approval.
- Changes to documentation only do not bump the version.

### 9.2 Where the version appears

Update all of these together in one commit:

- `extension/manifest.json` → `version`. This is authoritative; `scripts/package.cjs` names the ZIPs from it.
- `package.json` → `version`.
- `safari/TritonCal.xcodeproj/project.pbxproj` → both project-level `MARKETING_VERSION` entries. The app and extension inherit their build number from `CURRENT_PROJECT_VERSION`.
- `extension/PRIVACY.md`, first line (version and date).
- The setup app’s privacy link in `safari/App/TritonCalApp.swift` must match the versioned policy in the store materials. Verify the link is live before submitting to Apple.
- The root `README.md` and `README.zh-CN.md` (latest release, and the version on `main`).

Tag releases as `vX.Y.Z`.

### 9.3 Version history

| Version | Date | In git? | Summary | Tests |
|---|---|---|---|---|
| 0.2.0 | 2026-10-20 | no (local only) | `$batch` extraction, in-page week switching; on the real TSS site in Arc: 12 events this week, 11 next week | 6 |
| 0.3.0 | 2026-10-20 | no | Time-grid week view, side-by-side overlaps, colour toggle, horizontal scroll on phones | 9 |
| 0.4.0 | 2026-10-20 | no | Local ICS export; Google Calendar import 111/111 | 14 |
| 0.5.0 | 2026-10-20 | no | Offline HTML export; a classmate ran it on a second account | 22 |
| 0.5.1 | 2026-10-20 | yes: `7567c2b`, PR #4 | Icons, privacy policy, install troubleshooting, packaging allowlist | 22 |
| 0.5.2 | 2026-10-20 | no | Issue #3 items 1–5; Final strictly required the exam flag | 28 |
| 0.5.3 | 2026-10-20 | no | Final uses the official finals periods | 31 |
| 0.5.4 | 2026-10-20 | no | Bilingual UI following the browser language | 36 |
| 0.5.5 | 2026-10-20 | no | In-extension language switch, default Chinese, `storage` permission | 40 |
| 0.6.0 | 2026-10-25 | yes: `01ae4a5`, PR #6 → `65ce62a` | The 0.5.2–0.5.5 work rebuilt as six Issue #3 commits; released as v0.6.0 on 2026-11-21 | 40 |
| 0.7.0 | 2026-11-21 | yes: `f7445c9` | Multi-site layout (§5); no behaviour change; not yet released | 42 |
| 0.8.0 | 2026-12-09 | yes: `56f5deb` | Browser-language defaults with manual/automatic selection; redesigned toolbar popup and timetable; floating entry removed; not yet released | 48 |
| 0.9.0 | 2026-12-09 | yes: `a1dc76a` | Follow system / Light / Dark themes across the popup, timetable and offline HTML; 21-file ZIP; not yet released | 60 |
| 0.10.0 | 2026-12-10 | yes: `109de71` | TSS/Canvas/Podcasts/a5/campus/Parking/PrairieLearn/HDH dark styles; eight independent switches; compact popup and dedicated Settings page; matching frames, system default and original-style restoration; 33-file ZIP; not yet released | 81 |
| 0.10.0 (maintenance) | 2026-12-11 | yes: `387077b` | Current-page popup status and settings links; rounded shell; Proxy/Duo and exact TSS ACS appearance; Product Home skeletons; owned early Proxy colour hint; 34-file ZIP; version unchanged and not yet released | 98 |
| 0.10.0 (release) | 2026-12-11 | yes: `bb6648b`, tag `v0.10.0` | Cumulative desktop preview: appearance adapters, embedded export, adaptive dashboard, continuous Settings and independent site themes; published with a 37-file preview ZIP | 114 |
| 1.0.0 | 2026-12-11 | tag `v1.0.0`; feature commit `752674d` | Quarter/custom-date and actual-week scopes, timezone selection, shared preview/4× PNG/native SVG, Classic default and inset editor; public-distribution release and store submission materials; 38-file extension ZIPs | 133 |
| 1.0.1 | 2026-12-11 | tag `v1.0.1` | Calendar-and-trident icon, dark toolbar variant, raised brand marks and refreshed store materials | 135 |

Versions marked "no" were local iterations recorded in the project log. Their work reached git through the 0.5.1 upload or the six 0.6.0 commits. The log mentions a local backup branch `codex/backup-local-0.5.5-2026-10-25` (`6886304`); it is not on `origin`.

---

## 10. Release status

Release record updated on 2026-12-11 (documentation by GPT-6 (Codex)):

- **v0.6.0 is released** ([release page](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v0.6.0)), published by Nya~ on 2026-11-21.
  - Tag `v0.6.0` points to `65ce62a`, the PR #6 merge and the last commit before the 0.7.0 restructure; the code is exactly as IpoKlay wrote it.
  - It was built from that commit (40/40 tests pass). The only asset is `tritoncal-extension-preview-0.6.0.zip` (21 files, SHA-256 `d443ff652ca020798d11b5d83ad932d75bfb262e44e2d03ebb6f727dd292a039`), and its privacy link points to the `v0.6.0` copy of `PRIVACY.md`.
  - PR #6 had no formal approving review (GitHub status `REVIEW_REQUIRED`). Daniel Chen commented "good" and merged it with admin rights.
- **v0.10.0 is released** ([release page](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v0.10.0)), published on 2026-12-11 from `bb6648b56d594129f07b5dde901ae47b35057827`. It includes the appearance patches, standalone Neumorphism, embedded export, adaptive TSS cards, continuous Options navigation and independent site themes.
  - All 114 unit tests passed before packaging. The only attached asset is `tritoncal-extension-preview-0.10.0.zip`, containing 37 allowlisted files, each verified against that commit; SHA-256 `08de398054a7e5886af626342d30e95e84fca5fba0212dfe02b0691ad30fc8ea`. The store-candidate ZIP was built but not published.
  - The release tag, latest-release entry, asset digest, install instructions and versioned privacy link were verified. The manual acceptance items below remain open; publishing this desktop preview does not establish every live-site workflow.

- **v1.0.0 is released** ([release page](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v1.0.0)), published on 2026-12-11 from `e9111a1` after the quarter-aware editor feature commit `752674d`. Chrome Web Store submission and approval remain pending.
  - All 133 unit tests and the complete bilingual UI/loading, quarter/date/week/timezone and image checks passed. The image run exercised 48 PNG/SVG downloads across languages, schemes, styles and layouts, plus four narrow SVG downloads. Store generation passed with ten 1280×800 screenshots, bundled icon, localized descriptions, permission/privacy fields and reviewer notes; representative screenshots were visually inspected.
  - Both installable archives have 38 allowlisted files. Downloaded GitHub assets were checked against `SHA256SUMS.txt`; every extension file in both ZIPs was compared byte-for-byte with tag `v1.0.0`. The tag, latest-release status and tagged privacy URL were verified.
  - Published SHA-256: preview `f9b984dca1bd74b781550b32952572613baba985d2202cb26bc51e544d0dcb73`; store candidate `da1264aa5b905f7827b67740e281312fbd0542d799ad20480bc129ca8cdeb4ea`; store materials `76b3ad28d8be0f929570935f5a40bbf28bb2e3e93099689f908685388361e0c7`. The separately attached materials ZIP is not an extension package.

- **[v1.0.1](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v1.0.1)** packages the icon changes described in §6.2. Both extension ZIPs contain 40 files. Store screenshots, listing icon, reviewer materials and tagged privacy link are refreshed for this patch.

Release procedure:

1. On the commit being released, run `npm test` (all pass), then `npm run package`. This writes `out/tritoncal-extension-preview-<version>.zip` (files under an `extension/` folder) and `out/tritoncal-store-candidate-<version>.zip` (manifest at the root), each with 40 allowlisted files in the current source.
2. Create tag `v<version>` and release title `TritonCal <version>`. Attach the preview ZIP, root-level store-candidate ZIP, store materials ZIP and SHA-256 checksums. The store materials are separate from the installable extension. The release notes contain the changes, the four-step install and the privacy link.
3. Check the tag, every attachment and its checksum, and the links in both READMEs. Download both extension ZIPs and compare their contents with the tagged source. Update this section with the observed release status.

Manual acceptance still open for public distribution; the read-only real-page checks in §6.8 do not replace installed-extension acceptance:

- Install from the release ZIP in a fresh browser profile and reload TSS.
- Check the browser-language default, a manual language choice and return to automatic mode with the installed extension.
- Check Follow system, live OS colour changes, manual Light/Dark overrides and offline themes with the installed extension.
- Inspect real Student Overview, My Courses, Schedule of Classes and other used TSS apps, including dialogs and embedded views, under dark/light/system preferences. Synthetic fixtures do not replace this acceptance.
- Verify all eight appearance groups on the installed extension, including matching embedded views, and ensure each checkbox restores only its group's original appearance. Check login/error screens and the Duo loading, security-key and failure views on the exact supported SSO hosts without storing or sharing credentials; a stale-request error page or a paused loading shell does not establish login-form or MFA acceptance.
- Check the native scrollbars on Windows.
- Check on a real phone (not a desktop release requirement).

### 10.1 Chrome Web Store preparation

On 2026-12-11, zizha explicitly reversed the earlier decision to defer Chrome Web Store publication because of the registration fee. The 2026-10-23 history entry remains a historical record, not current policy. This release starts store preparation; no store item, submission or approval is claimed. Implementation, listing copy and this documentation were written by GPT-6 (Codex).

Submission copy is maintained as machine-readable store metadata in `store/listing.json`, with English and Simplified Chinese descriptions, a workspace-focused single-purpose statement, permission justifications, local-data disclosures and reviewer instructions. The localized manifest name and short description now cover timetable exports and website themes rather than calling the product an experimental schedule preview. Website access remains restricted to the same sixteen exact hosts; preparing a listing adds no permissions, tracking, server or runtime dependencies.

To reproduce the material, first run `npm run package`, then run `node scripts/prepare-store.cjs` with the external Playwright/Chrome environment in §8. It creates `out/store/<version>/` containing `submission.json`, localized plain-text listing copy, reviewer notes, the existing 128 px icon and five 1280×800 PNG screenshots per locale. The screenshots show the actual editor's Classic/light, Fiori/dark and Neumorphism/dark views plus light/dark Settings, using invented courses in an isolated local fixture. They contain no real account, university response, credential or browsing data. They illustrate the UI; they do not establish live university workflow acceptance. Zip this directory separately as `tritoncal-store-materials-<version>.zip`; it is not an installable extension. Upload `tritoncal-store-candidate-<version>.zip`, whose manifest is at the root, to the developer dashboard. Keep the historical `extension-preview` filename for the manual-install archive so existing installation tooling remains compatible.

The prepared dashboard fields are:

| Field | Prepared value |
|---|---|
| Name and short description | Localized manifest messages; generated into the listing text files |
| Category / languages | Productivity; English and Simplified Chinese |
| Homepage / support | Repository homepage / GitHub Issues, as recorded in `submission.json` |
| Privacy URL | The public `extension/PRIVACY.md` pinned to the release tag |
| Single purpose | Personalizing the supported UCSD student web workspace with timetable/export, layout and appearance tools |
| Permissions | `activeTab` for popup origin/status; `storage` for preferences; sixteen exact content-script host matches for the documented site features |
| Remote code | No; executable scripts, styles and translations are bundled |
| Data handling | Website content for the local TSS timetable; web browsing activity limited to the transient active-tab URL used by popup controls. Disclose these categories even though no developer/third-party transmission occurs; do not select a blanket no-data declaration. No browsing-history log is created. |
| Limited use | The policy now explicitly states compliance and limits data to the disclosed features; no sale, advertising, unrelated use or credit decisions |
| Reviewer access | Public-site appearance and Settings are testable without a university account. Timetable acceptance requires authorized UCSD access; no credentials are bundled or requested from users. The publisher must arrange university-approved reviewer access or an accepted demonstration if requested. |

The publishing account has not been selected or inspected. Remaining account-specific steps are developer registration and any fee, account/email and two-step verification, publisher identity/contact and any trader declarations required by the dashboard, distribution choices, approved reviewer access if needed, and submission for review. These are distinct from the completed GitHub release and local material preparation. After approval, add the actual store URL to both READMEs and record the item ID/status here; do not invent a listing URL.

Official requirements checked on 2026-12-11: [publishing flow](https://developer.chrome.com/docs/webstore/publish), [registration](https://developer.chrome.com/docs/webstore/register), [listing fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [image specifications](https://developer.chrome.com/docs/webstore/images), [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy), [local-data disclosure FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), and [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use). Required artwork is a 128 px PNG icon and at least one screenshot (1280×800 or 640×400, up to five); optional promotional tiles have not been generated. Official review determines whether the submitted purpose, package and disclosures are accepted.

### 10.2 Local Safari verification

GPT-6 (Codex) verified the initial Safari port using Xcode 27.2, macOS 27.0.1 and iOS 27.0 simulators for iPhone and iPad. The Release builds contain the same 40 web files from this branch. The Mac build includes arm64 and x86_64. The unsigned iOS device build compiles for arm64. macOS registered the embedded extension and both simulators listed TritonCal in Safari settings. The app’s settings shortcut opened the Settings home screen on both simulators, so the manual path remains visible.

The local Node suite passed all 141 tests on Mac. The app and extension need no screen or audio recording access. The test target takes snapshots of its own synthetic WebKit views. The local Chrome checks passed for the popup (30 states per language), settings, export entry, quarter selection and dashboard. The settings check now compares the About version to the manifest version.

Compared with tag `v1.0.1` at the same sizes, all 104 original Chrome timetable reference images retained their dimensions. Of these, 100 matched byte for byte and the remaining four differed by at most one RGB level per channel. In the WebKit fixture runs, 23 of 24 matching screenshots from before and after the short-viewport change were identical. The remaining iPhone screenshot differed by one colour level at a single pixel. These comparisons cover the sampled views in each engine. Safari controls, fonts and browser chrome may render differently from Chrome.

All three WebKit tests in §8.3 passed on each destination. The iPhone system calendar import preview recognized all 128 synthetic events in the downloaded ICS. CSE-101 ran from 13:00 to 13:50 in Los Angeles on September 25, November 2 and December 4. There were no classes on November 11 or during the November 26–27 break. The preview was inspected without saving events. The external Chrome timetable check passed in both languages and appearances, including 812 × 320 landscape downloads.

GPT-6 (Codex) also verified the installed Release app in Safari on both simulators. After enabling **Allow Extension** in Settings, the setup app reported **Enabled in Safari**. After a simulator reboot, the app initially showed setup instructions on both devices. Opening Safari once and returning to TritonCal restored the enabled status without touching the switch. The private browsing switch stayed off and the site access settings were left unchanged. On a local test page, the iPhone page menu and the iPad Extensions menu both opened TritonCal. The popup identified the unsupported local host and showed all eight groups enabled. **Detailed settings** opened the full options page with compact navigation on iPhone and a sidebar on iPad. These checks used a separate, temporary XCUITest runner and required no Mac screen or audio recording access.

GPT-6 (Codex) verified local installation of the ZIP in macOS Safari 27.0.1 via **Add Temporary Extension**. Safari listed TritonCal 1.0.1 under **Temporary** with the extension enabled, private browsing off and all 15 displayed website entries set to **Ask**. The manifest still matches 16 exact hosts. Authenticating this operation enabled **Allow unsigned extensions** for the Safari session. Turning that switch off removed TritonCal from the visible list. See [Apple’s testing guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) for the lifetime of temporary installations and unsigned extension support.

Checking individual website permission prompts, testing on physical iPhones and iPads and checking live UCSD pages remain manual checks. The initial port used no UCSD account, live timetable or distribution certificate. Later distribution checks are recorded below.

### 10.3 Apple App Store preparation

On 2026-12-12 GPT-6 (Codex) prepared the Apple listing, native privacy disclosure, screenshot tests and local archive checks with zizha as the configured git author. This work targets the existing `safari/v1.0.1` branch, version 1.0.1, build 1. It does not create a GitHub release. The [multiplatform app record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-platforms/) covers iOS (iPhone and iPad) and macOS under one app identifier in Education.

**Reproduce the materials.** Use §8.3 and two dedicated simulators. The command runs XCTest on the Mac and installs a test host in each selected simulator. It makes no changes to website grants or private browsing in Safari. Use an iPhone 17 Pro Max and a 13-inch iPad Pro, or other sizes supported by `scripts/prepare-app-store.cjs`.

```sh
npm test
xcrun simctl list devices available
# Replace both identifiers with the corresponding simulator UDIDs.
npm run prepare:app-store -- IPHONE_SIMULATOR_ID IPAD_SIMULATOR_ID
```

The script reads `store/app-store.json`, checks the localized field lengths and validates the [screenshot dimensions](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/). It runs the WebKit tests and Xcode Release archive action. Outputs stay under the ignored `out/app-store/1.0.1/` directory.

- `tritoncal-app-store-materials-1.0.1.zip` contains the English (US) and Simplified Chinese listing text, 24 synthetic screenshots, review notes, submission metadata and checksums. Unpack it locally and run `shasum -a 256 -c SHA256SUMS.txt` inside. App Store Connect takes the individual fields and images. XCTest logs, device identifiers, archives and signing data stay outside this ZIP.
- `archives/` contains a local ad hoc Mac archive and an unsigned iOS archive. The script validates the application and extension IDs, build numbers, architectures, icons, privacy manifest, debug symbols and all 40 web resources. These archives are for local verification only. The ZIP from §8.3 remains the temporary Mac Safari install.
- `tests-*/` contains the local XCTest results and extracted PNGs for each run. Share only the reviewed materials, never the raw test results.

**Verified locally on 2026-12-12.** GPT-6 (Codex) ran all 146 Node tests and all four WebKit tests on each of macOS, iPhone 17 Pro Max Simulator and 13-inch iPad Pro Simulator. All passed. The Mac archive contains arm64 and x86_64, and the unsigned iOS archive contains arm64. Each of the 40 web resources matched the checkout. The temporary Safari ZIP was byte-identical to the build from `ced7f61`. The extracted materials matched all 28 checksum entries. The screenshot sizes were 2560 × 1600 on Mac, 1320 × 2868 on iPhone and 2064 × 2752 on iPad. These checks used fictional schedules and did not involve a live student account or Apple’s distribution validation.

**Distribution check on 2026-12-13.** GPT-6 (Codex) updated the setup app, tests and documentation with zizha as the configured git author. All 151 Node tests passed. All six WebKit tests passed on each of macOS, iPhone 16 Simulator and 11-inch iPad Pro Simulator. A developer-signed Mac build also opened the sample, its three timetable views, the popup, settings and native save panels. These checks used fictional data. The revised listing and review notes retained the original 24 screenshots and their test records. All 28 checksums passed after extraction.

Both signed archives matched the 40 shared web resources and the three host sample files. Apple validated and processed both builds. Reopening each draft in App Store Connect confirmed that 1.0.1 (1) and its offline sample instructions were saved. Both versions remained in **Prepare for Submission**.

**Distribution and review**

1. The app and extension share a version and build number. Use the registered identifiers in §8.3 and the publishing team for both targets. For a replacement build, increment the build number, archive each platform in Release, validate and upload through Xcode with the publisher's authorization. Check the processed build selected on each platform. The local build scripts never sign for distribution or upload.
2. The publisher selected free distribution with the US as the base storefront and excluded mainland China. The drafts use the [English](https://github.com/Relay-studio-ucsd/TritonCal/blob/support/README.md) and [Simplified Chinese](https://github.com/Relay-studio-ucsd/TritonCal/blob/support/README.zh-CN.md) support guides. Keep App Review contact details, correspondence and signing materials private. Check rights, ratings, territories, any trader declarations and both localized pages before submission.
3. The published [App Privacy](https://developer.apple.com/app-store/app-privacy-details/) label is **Data Not Collected**. The developer receives no schedule, browsing activity or telemetry. The optional same-origin quarter lookup in §5 uses the existing TSS session. No developer backend or third-party SDK receives the response. Both host builds declare `ITSAppUsesNonExemptEncryption = NO` and use the system’s HTTPS support. Reassess privacy and [export compliance](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) when data flows or encryption change.
4. The publisher requested Apple's prior approval to use the offline sample in place of a university account under [App Review Guideline 2.1(a)](https://developer.apple.com/app-store/review/guidelines/#app-completeness). Apple acknowledged receipt. Approval was still pending at the time of this check. Confirm the access arrangement and update the review sign-in fields accordingly before submission. Never send personal university credentials or real course records. Physical mobile devices and the live university site remain unverified.

---

## 11. History

**How work is attributed.** Each entry names the git name that committed or submitted the work (GitHub user `dan9574` is Daniel Chen). Entries from 2026-10-19 to 2026-10-25 come from the project log in the former `CLAUDE.md` and docs, which refer to "the user". That work was committed and submitted (PR #4, PR #6) by **IpoKlay**, so it is credited to IpoKlay. The log does not name anyone else, except an unnamed classmate who tested on a second account.

| Date | Who | What | Evidence |
|---|---|---|---|
| 2026-10-02 | Daniel Chen | Project started (then named "kebiao"): TSS research, data-capture options, the `schedule.json` design, the M0–M4 roadmap, reference screenshots, TritonPlan excerpts, `fixtures/fall2026-sample.json`. The log notes the docs were drafted with Claude Code. | `a06d3b7` |
| 2026-10-19 | IpoKlay | Priority changed: build a read-only extension on real TSS data first, with calendar export second. First real `EventListSet` capture: 156 rows, of which 111 are timed and 45 are zero-length markers; valid classes ran 2026-09-24 to 2026-12-10, with none on 11/11 or 11/26–27. `StartTime`, `EndTime` and `Room` verified. | project log; `7567c2b` |
| 2026-10-20 | IpoKlay | 0.2.0–0.5.1 built and tested on the real TSS site in Arc. UI direction confirmed (§6.2). ICS imported into Google Calendar (§6.4). A classmate reported it "works" on a second account, without itemized checks. Phone testing deferred. | project log; `7567c2b`; PR #4 |
| 2026-10-20 | Daniel Chen | Merged PR #4 (extension 0.5.1). | `c1faf07` |
| 2026-10-20 | IpoKlay | 0.5.2–0.5.5: Issue #3 changes; found from Schedule of Classes that two finals had `EventIsExam = false` (→ 0.5.3); bilingual UI, then in-extension switching (0.5.4 → 0.5.5). | project log |
| 2026-10-23 | IpoKlay | Decided against paying for the Chrome Web Store; GitHub Releases is the download. | `b58195b` |
| 2026-10-25 | IpoKlay | 0.6.0: Issue #3 as six commits (`53f195a` hour labels, `dfbb573` rounded panel, `c5dbb59` popup, `07670d5` colours, `18c801b` typical week / Final, `0a11a53` bilingual), version bump `01ae4a5`, release docs `bf6b4d7` / `4df3ae0`. Opened PR #6. | PR #6 |
| 2026-10-26 | Daniel Chen | Merged PR #6. | `65ce62a` |
| 2026-11-21 | Nya~ | Decided that the extension will expand to other sites (Canvas, podcast and others) and integrate a backend. Asked for a multi-site layout, a written versioning scheme, all docs in one English MAINDOC with git-name attribution, an English AGENTS.md as the only source of agent instructions (tool entry files such as `CLAUDE.md` allowed only as one-line pointers to it, enforced by a test; tool instruction folders git-ignored), and English-first READMEs, with the in-ZIP `extension/README*` guides merged into the root READMEs (release ZIP 22 → 20 files). Removed the empty `input/` placeholder, since no code reads it. Published Release v0.6.0 from `65ce62a`; the next release is v0.7.0. Translated `extension/PRIVACY.md` into English from 0.7.0 on (v0.6.0 ships the Chinese original). Code and docs written by Claude Opus 5.5. | `f7445c9`, `103d569` and the follow-up commits that day |
| 2026-12-09 | zizha | Committed 0.8.0: browser-language defaults, preserved manual preferences and a return-to-automatic option; redesigned toolbar popup and timetable; removed the floating launcher and small panel. Updated the bilingual installation guides and privacy policy. Code and documentation co-authored by GPT-6 (Codex); 48 tests and bilingual fixture UI checks passed. | `56f5deb` |
| 2026-12-10 | zizha | 0.10.0: added local dark appearance for eight groups on fourteen exact hosts, independent site switches and a compact popup with a dedicated Settings page. Covered TSS/Canvas loading layers, Parking permit-category buttons, PrairieLearn code blocks and the Pavo RMS layout. Code and documentation co-authored by GPT-6 (Codex); inspection limits and synthetic/real evidence are recorded in §6.8 and §8. | `109de71` |
| 2026-12-11 | zizha | 0.10.0 maintenance patch: refined popup status, retries and settings-section links; rounded the content shell and removed the local-storage footer. Added Proxy/Duo appearance, the exact TSS ACS handoff, Product Home loading skeletons and an early Proxy colour hint. Updated bilingual docs, privacy boundaries and regression fixtures. Version kept at 0.10.0; live Proxy first-frame acceptance remains pending. Code and documentation co-authored by GPT-6 (Codex). | `387077b` |
| 2026-12-11 | zizha | Requested 1.0.0 and Chrome Web Store preparation, reversing the earlier fee-based deferral. Released the quarter-aware editor with custom dates, actual weeks, timezone controls, shared-canvas PNG/SVG and a Classic default. Store metadata, local-data disclosures and synthetic screenshots were prepared; store submission/approval remains separate. Code, copy and documentation co-authored by GPT-6 (Codex). | `752674d`, tag `v1.0.0` |
