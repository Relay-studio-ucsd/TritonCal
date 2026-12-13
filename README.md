# TritonCal Support

English | [简体中文](README.zh-CN.md) · [Privacy policy](extension/PRIVACY.md)

For help with TritonCal, bug reports or feature requests, email **[zizhaolaisuimuqu.git@gmail.com](mailto:zizhaolaisuimuqu.git@gmail.com)**. You can also [open a public issue](https://github.com/Relay-studio-ucsd/TritonCal/issues/new) on GitHub.

Include your device, operating system, browser and TritonCal versions, what you tried and what happened. **Keep your schedule private.** Omit student IDs, login details, verification codes, exported files and raw browser logs. Use fictional classes in examples.

## Quick help

- **Enable Safari.** On Mac, open Safari → Settings → Extensions. On iPhone or iPad, open Settings → Apps → Safari → Extensions → TritonCal. Turn on TritonCal and allow the sites you use. Private Browsing access is optional.
- **Find your timetable.** Allow access to `tss.ucsd.edu` and turn on **Schedule export** in TritonCal. Sign in on [TSS](https://tss.ucsd.edu/fiori/) and reload Student Overview. Look for **Export** beside **More** in **Upcoming Classes**.
- **Save a copy.** Choose the week or finals view before exporting. On small screens, scroll above the preview for the download controls. Export again after a schedule change to get an updated copy.
- **Change a site's theme.** Open TritonCal in your browser, choose **Detailed settings** and check the appearance switch for that site. Refresh the page after changing site access.

TritonCal is an independent student project. For enrollment, university sign-in or corrections to your official schedule, contact UC San Diego directly.

<details>
<summary>Installation, features and troubleshooting for Safari, Chrome and Arc</summary>

## UCSD TSS schedule viewer

TritonCal runs in Chrome and Arc on desktop. This branch also packages the same extension for Safari on Mac, iPhone and iPad. It takes the classes the UCSD TSS home page has already loaded and shows them as a typical week, a specific dated week and a finals view, with full course codes, titles, times and rooms. It can export a calendar file (.ics), a standalone offline HTML timetable, or PNG/SVG images. TritonCal is an independent student project, not affiliated with or endorsed by UC San Diego.

**[TritonCal 1.0.1](https://github.com/Relay-studio-ucsd/TritonCal/releases/tag/v1.0.1)** introduces the calendar-and-trident icon, a dark toolbar variant and a raised icon across the popup, Settings and timetable editor. Install from the GitHub release below while Chrome Web Store publication is pending.

## Install

### Safari development build

The `safari/v1.0.1` branch targets macOS 15.4 with Safari 18.4 or later, and iOS/iPadOS 18.4 or later. The GitHub release below is for Chrome and Arc. The Safari port is a local development build.

- To **try it temporarily on Mac**, open Safari → Settings → Advanced and show features for web developers. In the Developer tab, choose **Add Temporary Extension** and select this checkout’s `extension/` folder or the generated `out/safari/tritoncal-safari-1.0.1.zip`. Safari removes it on quit or after 24 hours.

  **Before authenticating**, note that Safari 27.0.1 turned on **Allow unsigned extensions** for the entire Safari session during our test. Turning it off also hid TritonCal. Quitting Safari resets the setting. If you need to keep unsigned extensions blocked, use a developer-signed build instead.
- To **run the app from Xcode**, open [TritonCal.xcodeproj](safari/TritonCal.xcodeproj) in Xcode 26.2 or later, select the **TritonCal** scheme, choose your destination and run. For a physical iPhone or iPad, configure your signing team for both app and extension. See [Apple’s testing guide](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension) for device requirements and local Mac signatures.
- To **enable TritonCal** on Mac, open Safari → Settings → Extensions. On iPhone or iPad, open Settings → Apps → Safari → Extensions → TritonCal. Use this path if the setup button opens the Settings home screen. Enable TritonCal, grant access to the sites you use and sign in to [TSS](https://tss.ucsd.edu/fiori/) yourself. Reload Student Overview and choose **Export** next to **More** in **Upcoming Classes**.
- To **open the popup**, choose **TritonCal** from the Safari toolbar on Mac, the page menu on iPhone or the puzzle-piece Extensions menu on iPad. Choose **Detailed settings** to open the full settings page. You can leave **Allow in Private Browsing** off.

On both iOS 27 simulators, TritonCal sometimes showed setup instructions after a restart even though the extension was enabled. Opening Safari once and returning to TritonCal refreshed the status.

### Chrome and Arc

You don't need Node.js, the developer tools or any copied TSS responses.

1. Download [tritoncal-extension-preview-1.0.1.zip](https://github.com/Relay-studio-ucsd/TritonCal/releases/download/v1.0.1/tritoncal-extension-preview-1.0.1.zip) and extract it to get the `extension` folder. Developers can also use this checkout's `extension` folder.
2. Type `chrome://extensions` into the browser's address bar (Arc: `arc://extensions`) and press Enter.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the extracted `extension` folder. That folder must directly contain `manifest.json`.
5. Sign in to [TSS](https://tss.ucsd.edu/fiori/) yourself, go to the home page and **fully reload it once** (`⌘R` on Mac, `Ctrl+R` on Windows).
6. In TSS Student Overview, choose **Export** beside **More** in the **Upcoming Classes** card to preview and export your schedule. The toolbar popup controls whether this entry is enabled (on by default); `Ctrl+Shift+K` (`⌘⇧K` on Mac) opens that popup.

The interface follows your browser's UI language by default: Chinese locales use Simplified Chinese; other languages use English. Click a settings-category row in the toolbar popup to open that section directly, or choose **Detailed settings** for the full Settings page. Its **Language** selector offers English, Simplified Chinese and Follow browser; changes save automatically. The export dialog has no Language menu; course content always keeps the wording read from TSS. If you previously chose a language manually, that choice is preserved. The browser lists access to the sixteen exact hosts in the supported-sites table below; other subdomains and third-party origins are not covered. Only TSS processes timetable data and the booked-course quarter lookup; the other sites receive appearance changes only.

## Features

The popup follows the active page: supported pages show their current host, reported appearance and a local appearance switch. TSS additionally shows the default-on Schedule export switch, independently of appearance. The popup does not open the timetable; use Export beside More on TSS. If the page cannot report its status, the popup says it is unavailable. The SSO switch includes TSS Proxy and the exact UCSD Duo tenant, whose adapter styles the loading shell and observed security-key/failure views, including titles, actions, checkbox, footer and illustration. The confirmed TSS ACS handoff follows the TSS switch and has no timetable controls. Reload the extension and refresh affected tabs to use them.

- **Timetable preview & export** uses an inset Neumorphism interface. Its picture defaults to TritonLink Classic, with Fiori and Neumorphism also available, each with Light/Dark and a time axis or compact course lists. The default weekday range is at least Mon–Fri and expands to Mon–Sun for weekend classes; fixed/manual bounds stay available. Automatic/manual weekday and hour ranges control the preview and PNG/SVG downloads. The picture fits its preview without scrolling, and image downloads preserve the canvas aspect ratio, title, margins and course arrangement; PNG downloads default to 4× resolution; SVG keeps text, shapes and inset gradients as vectors. These picture bounds do not remove occurrences from ICS/offline exports; those follow the selected quarter or applied dates, and Specific week when chosen. The picture's initial colour resolves current appearance, then remains independent of website/global theme choices.

- **Specific week** lets you choose a numbered, dated week or move to the previous/next one. It shows actual meetings without the Typical week frequency filter, including one-off courses and exams. All downloads then use that week. Click the timezone label to choose the system timezone, UTC or a fixed offset such as UTC-8/UTC+8; dates and midnight crossings are converted too. Calendar exports retain the correct original TSS timezone.

- **Smart card layout** adapts TSS Student Overview cards to available width and content height, putting Upcoming Classes and Booked Courses first. Booked Courses uses compact rows; tall Booked Courses and DES lists can use two internal columns when space permits. Cards expand without internal scrollbars, supporting narrow windows, split views and wide screens. Rearrangements move smoothly and respect the system's reduced-motion preference. The independent switch is on by default in the TSS popup and Settings → Website settings → TSS; turn it off to restore the native arrangement. The site's chosen background image stays visible behind the dark cards.
- **Quarter** separates the preview by academic year and session, defaulting to the current or nearest loaded quarter. Opening Export reads the complete booked-course list once to obtain source quarter names; failed reads offer Retry and fall back to the bundled calendar where available. **Typical week** groups recurring slots within the selected quarter; **Finals** shows its loaded finals-period events. Choose Custom date range to enter inclusive start/end dates and apply them explicitly. Quarter and date selections scope both preview and downloads; switching Typical week/Finals does not drop other source dates within that selection; Specific week explicitly narrows the export to that week.
- Colour by course or by one colour (seven presets or any custom colour). Fiori and Neumorphism show full titles, times and rooms; Classic uses the reference’s compact time/code/room format.
- **Language** is configured on the Settings page; automatic or manual choices stay synchronized, and the popup summarizes the current choice. Dates and weekdays follow the resolved language. The extension's name on the browser's extensions page is managed by the browser.
- **Settings** uses raised navigation on the left and continuous settings sections on the right; links scroll to each section and highlight your reading position. The website navigation contains TSS, Canvas, Podcasts and Other websites; the last groups SSO, UCSD campus websites, Parking, PrairieLearn and HDH without combining their preferences. Global settings contain language, the global theme and About. Each website defaults to **Follow global** and can independently choose **Follow system / Light / Dark**. Global theme defaults to Follow system. The timetable’s Appearance menu changes only its picture; it does not edit the TSS or global theme. Site appearance, export and layout switches remain independent; changes save automatically.
- **Website appearance** on the Settings page has eight independent groups: **TSS, Canvas, UCSD Podcasts, UCSD SSO, UCSD campus websites, UCSD Parking, PrairieLearn, and UCSD HDH**, all enabled by default. Each group lists its exact domains. The campus group covers five hosts, and HDH covers its resident portal, public undergraduate-housing site and Pavo housing-information host. Turn a group off to restore its original styles. Site styles cover navigation, cards, tables, forms, hover states and dialogs. **Light** restores original site colours. The two UCSD SSO sites receive login/error appearance styles, while the listed Duo tenant receives loading-shell and security-key/failure-view colours, including a targeted university-wordmark filter. TSS also themes its confirmed ACS handoff; other authentication routes remain excluded. The extension never reads their values or performs authentication. Origins outside the listed hosts, print and forced-colour accessibility modes are excluded. Artwork and media keep their colours; selected header wordmarks and explicitly targeted navigation/disclosure and Duo security-key pictograms are adapted for dark backgrounds.
- **Download ICS** exports every loaded class date within the selected quarter or applied date range, narrowed to the chosen week in Specific week; the button shows how many. Event names, course types, titles and rooms retain their source wording regardless of interface language.
- **Download HTML** creates a standalone timetable (see below).

## Supported website appearance

One Settings switch controls each row. These are the exact supported HTTPS hosts and representative appearance areas; they do not imply complete visual acceptance of every page or business workflow. See **Data and limitations** below for the inspection boundaries.

| Settings group | Supported hosts and public entries | Appearance areas |
|---|---|---|
| TSS | [tss.ucsd.edu](https://tss.ucsd.edu/) | Shell/navigation, Fiori Elements and Product Home loading skeletons, overview cards, course/detail tables, forms, calendars and dialogs |
| Canvas | [canvas.ucsd.edu](https://canvas.ucsd.edu/) | Dashboard/loading cards, course navigation, content panels, calendar, menus and editor controls |
| UCSD Podcasts | [podcast.ucsd.edu](https://podcast.ucsd.edu/) | Header/sidebar, directory/search tables, tabs and player/detail scaffolding |
| UCSD SSO | [a5.ucsd.edu](https://a5.ucsd.edu/), [tssproxy.ucsd.edu](https://tssproxy.ucsd.edu/), [api-ce13a1a7.duosecurity.com](https://api-ce13a1a7.duosecurity.com/) | UCSD login/error layouts, Proxy early-canvas hint and Duo loading, security-key and failure views; no authentication handling |
| UCSD campus websites | [students.ucsd.edu](https://students.ucsd.edu/), [blink.ucsd.edu](https://blink.ucsd.edu/), [catalog.ucsd.edu](https://catalog.ucsd.edu/), [www.ucsd.edu](https://www.ucsd.edu/), [ucsd.edu](https://ucsd.edu/) | Shared campus headers, navigation, cards, tables, forms and public drawers |
| UCSD Parking | [ucsd.aimsparking.com](https://ucsd.aimsparking.com/) | Portal navigation, panels, tables, notices and permit-category buttons |
| PrairieLearn | [us.prairielearn.com](https://us.prairielearn.com/) | Navigation, course/table framing, controls and code-block surfaces/syntax colours |
| UCSD HDH | [hdh-web.ucsd.edu](https://hdh-web.ucsd.edu/), [hdhughousing.ucsd.edu](https://hdhughousing.ucsd.edu/), [pavo.ucsd.edu](https://pavo.ucsd.edu/) | Resident-portal framing, public housing FAQ/rates, and legacy RMS backgrounds, tables and navigation |

## HTML timetable (experimental)

In **Timetable preview & export**, click **Download HTML** to get `tritoncal-offline.html`. It contains only what the timetable needs to display, with no TSS event numbers and no raw responses. It keeps the language used at download and works without the extension or an internet connection, and you can move between real calendar weeks.

Offline HTML also includes the theme preference from download. **Follow system** follows the device opening the file, and a manual Light/Dark choice is retained. The offline Theme menu lets you change it for the current session.

Send the file to your own phone and open it in a browser that supports local HTML. Some file previewers don't run scripts; if you see only the title and no classes, report your phone model and how you opened the file. The file is a snapshot and does not update, so download it again after your courses change. It contains your personal schedule, so don't share it as if it were the extension. Phone use has not been checked on real devices yet.

## Troubleshooting

If **Safari shows no Export button**, check that TritonCal is enabled and has access to `tss.ucsd.edu`. Reload the page after granting access. On small screens, scroll the controls above the preview to reach the download buttons.

### Chrome and Arc installation

- **Can't find the extensions page:** type `chrome://extensions` into the address bar and press Enter, not into a web page's search box.
- **No "Load unpacked" button:** turn on **Developer mode** on the extensions page first.
- **"Manifest file is missing":** extract the ZIP first, then select the folder that directly contains `manifest.json`.
- **Can't find the entry:** open TSS Student Overview and find **Export** beside **More** under Upcoming Classes. Ensure **Schedule export** is enabled in the toolbar popup or Settings → Website settings → TSS, and reload the TSS home page after reloading the extension. No floating entry is added.
- **Export is disabled:** make sure TSS's own course area has loaded, then fully reload the TSS home page. The extension relies on the schedule the page receives itself and cannot request it for TSS.
- **The typical week is empty:** let TSS load the whole term. Only slots that meet the frequency threshold appear.
- **Final is empty:** finals dates may not be loaded yet, or the term is outside the supported calendar and TSS has no exam flag. Check Final Examination in the TSS course details. Loading no events does not mean you have no courses.

If it still doesn't work, report the browser name and the status shown in the toolbar popup.

## Update and uninstall

In **Safari**, rerun the Xcode app or reload the temporary extension after edits. Disable the extension in Safari settings and remove the containing app to uninstall it. Remove temporary installations in Safari’s Extensions pane. Refresh affected tabs and delete unwanted exports separately.

**Chrome and Arc**

- **Update:** replace the contents of your `extension` folder with the new version, click the reload button for TritonCal on the extensions page, then refresh affected site tabs. Source edits need the same reload and refresh. Don't move or delete the folder while you use the extension.
- **Uninstall:** find TritonCal on the extensions page, click **Remove**, then refresh or close the affected site tabs. Delete any downloaded `.ics` and `.html` files yourself.

## Sharing and testing

When letting someone try it, share **only** the release ZIP or the `extension` folder, never a project's `input/` folder, which may contain personal schedules and student IDs. Each person signs in to TSS with their own account and loads the extension in their own browser.

What to check (desktop first; calendar import is optional):

- Does **Export** beside **More** in TSS Upcoming Classes open the timetable/export dialog? Does the popup/Settings feature switch remove and restore the entry without affecting site appearance?
- Does Language follow the browser by default, support manual selection on the Settings page, synchronize with the timetable and update the popup summary? Can it return to Follow browser?
- Does the global theme follow the system by default, and can each site independently choose Follow global, Follow system, Light or Dark without changing other sites? Does the timetable initialize from current appearance, then keep its independent Light/Dark picture choice?
- On the TSS subpages you use, are navigation, course tables, forms, date pickers, dialogs and embedded TSS views readable in dark mode? Does Light restore the original colours without clearing input?
- Do all eight appearance groups follow the same preference, including matching embedded views? Does each checkbox restore only its group's original styles? Check the supported SSO hosts without sharing or recording credentials.
- Does each regular slot appear once in the typical week? Does Final include the finals confirmed in TSS, with the note counting unflagged items while preserving their source labels?
- Are the time, course title and room of any two courses correct and fully visible?
- Do **By course** and **Single color** switch, and do the presets and custom colour apply immediately and survive a reload?

Feedback format: `Browser: ____; Toolbar entry: works/problem; Language: correct/problem; Typical week and Finals: correct/problem; Times and rooms: correct/problem; Description: ____.`

Never send account names, passwords, student IDs or raw TSS responses. If you choose to send a screenshot, crop it to the extension's area.

## Data and limitations

The extension observes schedule responses TSS has already received. Opening Export may issue one bounded same-origin read of booked-course quarter metadata, with explicit retry after failure. It does not poll, change university records or handle login details. Canvas, Podcasts, the three SSO hosts, the supported campus websites, UCSD Parking, PrairieLearn and the three HDH hosts receive bundled CSS and a document-root theme marker; their content and form inputs are not processed. It has no server, analytics or online translation. Schedule data stays in page memory. Only the single-colour choice (in TSS's local storage) and language, theme and per-site switch preferences (in the extension's own storage) are saved. Exported files contain your timetable, so keep them private. Details: [privacy policy](extension/PRIVACY.md).

- Rooms appear only when TSS fills in `Room`. The `Location` field can be just the campus name, so it is never shown as a room.
- If TSS loads incomplete data, the timetable is incomplete too. A slot appears in the typical week only if it occurs in at least half of the loaded weeks, rounded up. Slots are grouped by course code, type, section, weekday, start and end time, and room. Exams are left out. Recurrence is calculated within each selected quarter, including when a custom range spans quarters.
- Final covers Fall 2026, Winter 2027 and Spring 2027 using the [official UCSD calendar](https://blink.ucsd.edu/instructors/resources/academic/calendars/2026.html). In those terms, midterms are not shown. The note counts events without an exam flag; source course labels remain unchanged. Confirm them against Final Examination in the course details. For other terms, only explicitly flagged exams appear, and these may include midterms. An empty Final view does not mean you have no exams.
- After installing, reload the TSS home page so it loads the schedule again. The extension never requests it.
- Safari checks use synthetic schedules in macOS WebKit and iPhone and iPad simulators. Live TSS, physical mobile devices and Windows appearance still need user testing. Exported files are snapshots and do not update.
- The TSS audit covers the overview, course-detail sections, academic-history, holds, appointment, personal/privacy screens, filter dialogs and My Timetable's Day, Work Week, Week and Month views. Missing Grades is limited to its authorization error, empty frame and accessible filter controls; grade records were unavailable. The per-page matrix in [MAINDOC.md §6.8](MAINDOC.md#68-site-wide-dark-appearance) distinguishes screenshots, computed-style checks and inaccessible states.
- Real inspection covers the recorded Canvas, Podcasts, a5 error/login-layout and campus screens, plus public Parking/HDH framing and representative housing Home/FAQ/rates components. The latest temporary source previews also checked Parking permit-category button colours, PrairieLearn code wrappers/syntax colours and Pavo legacy RMS backgrounds/table headings/navigation, using structural styles and crops that exclude private records or assessment text. These previews require an extension reload and page refresh to persist; they do not establish installed-extension acceptance of every state. Authentication/MFA, payments, permit orders, housing applications, answers and submissions were not exercised as workflows; see the per-page limits in [MAINDOC.md §6.8](MAINDOC.md#68-site-wide-dark-appearance).
- TSS's navigation placeholder and Fiori skeleton loading screen have dark surfaces and shimmer colours. Frame recording identified these later white layers even though the initial page background was already dark; the loading check now covers those phases too. Chrome's pre-DOM blank frame and asynchronously loaded manual preferences remain separate startup limitations.

## Development

On this branch, `npm run build:safari` builds all three local Xcode destinations and checks every embedded extension file. See [Safari testing and build outputs](MAINDOC.md#83-safari-builds-and-tests).

For [Apple App Store preparation](MAINDOC.md#103-apple-app-store-preparation), the project can generate local verification archives, English and Simplified Chinese listing copy, and screenshots with fictional courses. The Safari version is still in development and has not been submitted for App Review.

```sh
git clone --branch safari/v1.0.1 https://github.com/Relay-studio-ucsd/TritonCal.git
cd TritonCal
npm test
npm run package
```

Requires Node.js 20 or newer, with no npm dependencies. `npm test` runs `tests/`. `npm run package` regenerates the bundled translations and inline brand SVG, then writes preview and store-candidate ZIPs to `out/` from an explicit file allowlist. Store metadata and reviewer instructions live in `store/listing.json`; `scripts/prepare-store.cjs` uses the same external browser environment to generate localized listing copy and synthetic screenshots under ignored `out/store/<version>/`. The optional `scripts/check-ui.cjs` browser check uses a separately installed Playwright and Chrome with fake data; it never opens TSS.

`scripts/check-site-themes.cjs` retains the original five-site synthetic fixtures; its earlier full five-group pass is historical. The current focused TSS check (`--tss-only`), `scripts/check-additional-themes.cjs` for a5/Parking/PrairieLearn/HDH, and the complete bilingual `scripts/check-ui.cjs` run passed. The additional check covers the compact popup, Detailed settings entry, eight switches/domains, defaults, synchronization, restoration, contrast and preserved assets with fake data. All browser checks use isolated headless browsers and local servers, never real sites or your signed-in profile. Generated ZIPs contain 40 allowlisted files, including a separate Duo loading-shell stylesheet. See [MAINDOC.md §8](MAINDOC.md#8-fixtures-and-tests) for commands and exact scope; synthetic screenshots do not establish full real-site acceptance.

All technical documentation (TSS interfaces, data model, architecture, decisions, versioning, release status and history) is in [MAINDOC.md](MAINDOC.md). AI agents start from [AGENTS.md](AGENTS.md). Keep personal captures in the ignored `input/` folder and build output in the ignored `out/` folder.

</details>
