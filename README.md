# TritonCal — UCSD TSS schedule viewer

English | [简体中文](README.zh-CN.md)

TritonCal is a desktop browser extension for Chrome and Arc. It takes the classes the UCSD TSS home page has already loaded and shows them as a typical week and a finals view, with full course codes, titles, times and rooms. It can export a calendar file (.ics) or a standalone offline HTML timetable. TritonCal is an independent student project, not affiliated with or endorsed by UC San Diego.

Latest recorded release: **v0.6.0**, on [GitHub Releases](https://github.com/Relay-studio-ucsd/TritonCal/releases). The current source version is **0.9.0**, not yet released: it follows browser language and system light/dark preferences by default, with manual overrides. The redesigned popup and timetable use the browser toolbar as their entry point. The instructions below describe this source version; v0.6.0 still has the previous interface. Chrome Web Store publication is deferred because developer registration requires a fee, so the extension is loaded manually.

## Install

You don't need Node.js, the developer tools or any copied TSS responses.

1. Use this checkout's `extension` folder for the unreleased version. For a published version, download `tritoncal-extension-preview-<version>.zip` from [Releases](https://github.com/Relay-studio-ucsd/TritonCal/releases) and extract it to get the `extension` folder.
2. Type `chrome://extensions` into the browser's address bar (Arc: `arc://extensions`) and press Enter.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the extracted `extension` folder. That folder must directly contain `manifest.json`.
5. Sign in to [TSS](https://tss.ucsd.edu/fiori/) yourself, go to the home page and **fully reload it once** (`⌘R` on Mac, `Ctrl+R` on Windows).
6. Click TritonCal in the browser's Extensions menu or pin its icon to the toolbar, then click **Open schedule**. You can also use `Ctrl+Shift+K` (`⌘⇧K` on Mac) to open the toolbar popup.

The interface follows your browser's UI language by default: Chinese locales use Simplified Chinese; other languages use English. Use the **Language** menu to choose English, Simplified Chinese or Follow browser. If you previously chose a language manually, that choice is preserved. The browser will mention that this local extension can run on `tss.ucsd.edu`; it needs that to read the schedule TSS has already loaded.

## Features

- **Typical week** groups recurring class slots. **Finals** shows the loaded events in the supported UCSD finals periods.
- Colour by course or by one colour (seven presets or any custom colour). Every card shows the full course title, time and room.
- The **Language** menu is available in the timetable and toolbar popup; automatic or manual choices stay synchronized across both. Dates and weekdays follow the resolved language. The extension's name on the browser's extensions page is managed by the browser.
- **Theme** defaults to **Follow system**, updating when the system colour preference changes. Choose **Light** or **Dark** manually in the popup or under **Appearance** in the timetable; the choice is saved and synchronized. This themes TritonCal's interface, including course cards and controls.
- **Calendar .ics** exports every class date the TSS tab has actually received; the button shows how many. ICS files use fixed English labels such as Lecture and Exam and keep course titles and room names exactly as TSS supplies them.
- **Offline timetable .html** creates a standalone timetable (see below).

## Offline timetable on your phone (experimental)

In the desktop week view, click **Offline timetable .html** to get `tritoncal-offline.html`. It contains only what the timetable needs to display, with no TSS event numbers and no raw responses. It keeps the language used at download and works without the extension or an internet connection, and you can move between real calendar weeks.

Offline HTML also includes the theme preference from download. **Follow system** follows the device opening the file, and a manual Light/Dark choice is retained. The offline Theme menu lets you change it for the current session.

Send the file to your own phone and open it in a browser that supports local HTML. Some file previewers don't run scripts; if you see only the title and no classes, report your phone model and how you opened the file. The file is a snapshot and does not update, so download it again after your courses change. It contains your personal schedule, so don't share it as if it were the extension. Phone use has not been checked on real devices yet.

## Troubleshooting

- **Can't find the extensions page:** type `chrome://extensions` into the address bar and press Enter, not into a web page's search box.
- **No "Load unpacked" button:** turn on **Developer mode** on the extensions page first.
- **"Manifest file is missing":** extract the ZIP first, then select the folder that directly contains `manifest.json`.
- **Can't find the entry:** open the browser's Extensions menu and select TritonCal; pin it to the toolbar for quicker access. Version 0.8.0 has no floating button on TSS.
- **Open schedule says no schedule was received:** make sure TSS's own course area has loaded, then fully reload the TSS home page. The extension relies on the schedule the page receives itself and cannot request it for TSS.
- **The typical week is empty:** let TSS load the whole term. Only slots that meet the frequency threshold appear.
- **Final is empty:** finals dates may not be loaded yet, or the term is outside the supported calendar and TSS has no exam flag. Check Final Examination in the TSS course details. Loading no events does not mean you have no courses.

If it still doesn't work, report the browser name and the status shown in the toolbar popup.

## Update and uninstall

- **Update:** replace the contents of your `extension` folder with the new version, click the reload button for TritonCal on the extensions page, then refresh TSS. Don't move or delete the folder while you use the extension.
- **Uninstall:** find TritonCal on the extensions page, click **Remove**, then refresh or close the TSS tab. Delete any downloaded `.ics` and `.html` files yourself.

## Sharing and testing

When letting someone try it, share **only** the release ZIP or the `extension` folder, never a project's `input/` folder, which may contain personal schedules and student IDs. Each person signs in to TSS with their own account and loads the extension in their own browser.

What to check (desktop first; calendar import is optional):

- Does **Open schedule** in the toolbar popup open the timetable after a TSS home-page reload?
- Does Language follow the browser by default, support manual selection, and synchronize with the timetable? Can it return to Follow browser?
- Does Theme follow the system by default, update live, preserve manual Light/Dark choices and return to Follow system in both views?
- Does each regular slot appear once in the typical week? Does Final include the finals confirmed in TSS, with unflagged items labelled "Finals-period event"?
- Are the time, course title and room of any two courses correct and fully visible?
- Do **By course** and **Single color** switch, and do the presets and custom colour apply immediately and survive a reload?

Feedback format: `Browser: ____; Toolbar entry: works/problem; Language: correct/problem; Typical week and Finals: correct/problem; Times and rooms: correct/problem; Description: ____.`

Never send account names, passwords, student IDs or raw TSS responses. If you choose to send a screenshot, crop it to the extension's area.

## Data and limitations

The extension only observes schedule responses TSS has already received. It never starts, replays or polls TSS requests, never automates the page, and never handles login details. It has no server, analytics or online translation. Schedule data stays in page memory. Only the single-colour choice (in TSS's local storage) and the language and theme choices (in the extension's own storage) are saved. Exported files contain your timetable, so keep them private. Details: [privacy policy](extension/PRIVACY.md).

- Rooms appear only when TSS fills in `Room`. The `Location` field can be just the campus name, so it is never shown as a room.
- If TSS loads incomplete data, the timetable is incomplete too. A slot appears in the typical week only if it occurs in at least half of the loaded weeks, rounded up. Slots are grouped by course code, type, section, weekday, start and end time, and room. Exams are left out. There is no term filter yet.
- Final covers Fall 2026, Winter 2027 and Spring 2027 using the [official UCSD calendar](https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html). In those terms, midterms are not shown. Events without an exam flag are labelled "Finals-period event", so confirm them against Final Examination in the course details. For other terms, only explicitly flagged exams appear, and these may include midterms. An empty Final view does not mean you have no exams.
- After installing, reload the TSS home page so it loads the schedule again. The extension never requests it.
- The extension is built for desktop. Windows appearance and phone compatibility have not yet been tested on real devices. Exported files are snapshots and do not update.

## Development

```sh
git clone https://github.com/Relay-studio-ucsd/TritonCal.git
cd TritonCal
npm test
npm run package
```

Requires Node.js 20 or newer, with no npm dependencies. `npm test` runs `tests/`. `npm run package` regenerates the bundled translations and writes preview and store-candidate ZIPs to `out/` from an explicit file allowlist. The optional `scripts/check-ui.cjs` browser check uses a separately installed Playwright and Chrome with fake data; it never opens TSS.

All technical documentation (TSS interfaces, data model, architecture, decisions, versioning, release status and history) is in [MAINDOC.md](MAINDOC.md). AI agents start from [AGENTS.md](AGENTS.md). Keep personal captures in the ignored `input/` folder and build output in the ignored `out/` folder.
