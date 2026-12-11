# TritonCal Privacy Policy

Applies to the 0.10.0 preview. Last updated: 2026-12-11.

TritonCal is an independent student project. It is not affiliated with or endorsed by UC San Diego.

## Where it runs

The extension runs automatically on the exact HTTPS hosts in these eight appearance groups (sixteen exact hosts):

| Group | Hosts |
|---|---|
| TSS | `tss.ucsd.edu` |
| Canvas | `canvas.ucsd.edu` |
| UCSD Podcasts | `podcast.ucsd.edu` |
| UCSD SSO | `a5.ucsd.edu`, `tssproxy.ucsd.edu`, `api-ce13a1a7.duosecurity.com` |
| UCSD campus websites | `students.ucsd.edu`, `blink.ucsd.edu`, `catalog.ucsd.edu`, `www.ucsd.edu`, `ucsd.edu` |
| UCSD Parking | `ucsd.aimsparking.com` |
| PrairieLearn | `us.prairielearn.com` |
| UCSD HDH | `hdh-web.ucsd.edu`, `hdhughousing.ucsd.edu`, `pavo.ucsd.edu` |

Only the top-level TSS page observes timetable responses and hosts the timetable controller. The other seven groups run appearance code only. Appearance code also runs in matching child frames and related `about:blank` frames whose parent matches a supported host. There is no arbitrary host or subdomain wildcard. Origins outside this exact registry, including other authentication providers and embedded tools, are not matched. You sign in yourself; the extension does not read login forms, passwords, cookies or browsing history.

## What information it processes

On TSS only, the extension passively observes the schedule responses the current page receives on its own. From them it parses dates, start and end times, course codes and names, teaching types, rooms, exam flags, and the event and module numbers that identify each course. It does not process page content, assignments, answers, grades, parking/vehicle/payment records, housing applications/contracts/room or address records, media, credentials or form input on the other supported sites.

If the schedule arrives together with other responses in an OData batch response, the extension temporarily inspects that response within the current page, passes on only the schedule records and discards the rest. The extension never makes its own requests to TSS, and never replays or polls TSS endpoints.

## Storage and transfer

The extension has no server, analytics, advertising or remote code, and never sends your schedule to the developers or any third party. The parsed schedule is kept only in the current page's memory; after the page is refreshed or closed, the TSS page has to load it again. The extension has no background sync and no persistent schedule storage.

Your colour preference is stored locally: the chosen single colour is saved in the `localStorage` of the `tss.ucsd.edu` site (key `tritoncal:mono-color`), so it survives a refresh. It contains no schedule or identity information. Clearing that site's local data deletes this preference; removing the extension does not clear it automatically.

The English and Chinese translations are bundled with the extension; no online translation service is used. The interface follows the browser's UI language by default: Chinese browser locales use Simplified Chinese, and other locales use English. You can select English or Simplified Chinese manually, or return to Follow browser. The extension saves that preference (`auto`, `en` or `zh_CN`) in its own `chrome.storage.local`, under the key `tritoncal:language`. Existing manual choices are preserved. This contains no course or identity information and does not use cloud sync. Removing the extension deletes this language preference. Only the Settings page offers a language selector; the export dialog does not. Language choices affect interface controls and date headings, never event names, course types, titles or rooms. Missing course values use a dash rather than a translated placeholder. Offline HTML embeds the interface translations at download and preserves the source schedule data, including mixed-language text; it needs no network access when opened.

The global theme follows the system’s light/dark preference by default, as reported by the browser’s `prefers-color-scheme` media query. You can choose light or dark explicitly or return to Follow system. This global choice (`auto`, `light` or `dark`) is stored in `chrome.storage.local` under `tritoncal:theme`; inferred colours are never saved or transmitted. The popup and Settings page use that global theme. Offline HTML embeds the global preference when downloaded.

The Settings page continuously displays global language/theme, About and website sections. Navigation scrolls to the requested section. SSO, UCSD campus websites, Parking, PrairieLearn and HDH share an Other websites entry while retaining independent preferences. Each site defaults to Follow global and can independently choose Follow system, Light or Dark. Site-level Follow system reads the system directly, even if the global choice is manual. Explicit site modes (`global`, `auto`, `light` or `dark`) are stored under `tritoncal:siteThemeMode:<id>` for the same eight group IDs. The TSS timetable’s Theme menu edits the TSS site mode; it does not change the global theme. The site appearance switches remain separate booleans under `tritoncal:siteTheme:tss`, `tritoncal:siteTheme:canvas`, `tritoncal:siteTheme:podcast`, `tritoncal:siteTheme:sso`, `tritoncal:siteTheme:campus`, `tritoncal:siteTheme:parking`, `tritoncal:siteTheme:prairielearn` and `tritoncal:siteTheme:hdh`. Existing choices survive the update. Turning appearance off retains its theme preference for later use. The campus group covers its five listed hosts, and HDH its three listed hosts. Exact domains are available in each site section. Changes save automatically; these preferences contain no identity or schedule data, use no cloud sync, and are deleted when the extension is removed.

Site theming changes a theme marker on the document root and applies bundled CSS. On the exact TSS Proxy host, enabled dark mode also prepends an extension-owned `color-scheme` hint to the document head to set the early browser canvas. It checks only root/head availability and its own node, preserves existing metadata, and removes its hint for Light, site-off, print and forced-colour modes. It does not read page content, inspect form values, change system settings, invoke SAP theme-loading APIs, or request resources from the websites. Authentication appearance is limited to the two UCSD SSO hosts, the exact listed Duo tenant, and `https://tss.ucsd.edu/sap/saml2/sp/acs/500` (with an optional trailing slash). The TSS handoff uses the TSS switch; other TSS authentication routes remain excluded. The two UCSD SSO hosts receive login/error and password-field colours. Duo receives document, full-screen prompt and card colours, native colour-scheme styling, a filter scoped to the university wordmark, and colour changes for the observed security-key title, options link/button, illustration outline, primary actions, footer help link and diagnostic strip. The observed checkbox receives unchecked-state colours without changing its value; text/password fields and unrelated artwork are not targeted. JavaScript never reads the fields or their values, collects credentials, submits forms or takes part in authentication. Turning a group's switch off or selecting Light restores its original styles; print and forced-colour accessibility modes use the original site/browser styling. Offline HTML embeds the theme preference at download: automatic mode follows the device opening the file, while manual mode keeps that choice. You can also change the offline file's theme for the current session without extension APIs, persistent storage or network access.

When opened, the popup uses the current tab's URL locally to identify its supported origin and authentication-route policy, and displays only its hostname. It asks the top-frame extension scripts for the extension's own appearance state only; it does not ask for timetable readiness or open/export a timetable. These status replies contain no page content, course data or form values. Checking again repeats only these local status messages; it does not reload the website or request schedule data. The tab URL and status replies are not saved or transmitted to a server.

The default-on schedule-export feature adds an Export button beside More in the TSS Upcoming Classes card. It identifies only that existing button and its parent layout, without reading card text or form values, and observes element replacement to keep its own entry attached. The popup and Settings → Website settings → TSS share the independent local boolean `tritoncal:feature:scheduleExport`. Disabling it removes the entry and closes an open timetable dialog; passive in-memory schedule observation and appearance preferences are unchanged. The button opens the existing preview/export dialog.

The default-on Smart card layout feature adjusts only the TSS Student Overview card arrangement. It identifies the known layout and card elements, measures their geometry, and reuses their original DOM nodes. It does not read their text, input values or records, invoke SAP layout APIs, trigger original actions, or request resources. Its separate local boolean `tritoncal:feature:smartLayout` synchronizes the popup and Settings switch. Turning it off removes owned layout styles and restores the original order/positioning without altering schedule-export or appearance preferences.

When you click export, the browser downloads a file locally. ICS files contain course dates, times, names and rooms. Offline HTML files also contain the information needed to display the timetable, such as course types, but not raw responses or TSS event or module numbers. Downloaded files stay on your device until you delete them. If you send a file to someone or import it into an external calendar, that service handles the schedule information in the file under its own rules.

## Browser permissions

- Site match `https://tss.ucsd.edu/*`: lets the page scripts observe the schedule TSS has received, show the weekly timetable, and apply local site-wide theme styles, including matching child frames.
- Site matches `https://canvas.ucsd.edu/*` and `https://podcast.ucsd.edu/*`: local appearance only, including matching child frames; no page-content capture or processing.
- Site matches `https://a5.ucsd.edu/*` and `https://tssproxy.ucsd.edu/*`: local SSO appearance only, including CSS styling of authentication forms; no credential/form-value reads or authentication actions.
- Site match `https://api-ce13a1a7.duosecurity.com/*`: loading-shell and observed security-key-view colours on this exact UCSD Duo tenant, under the SSO switch. Its separate stylesheet targets the document canvas, observed prompt/card containers, semantic text/illustration colours, observed primary/link/copy controls and checkbox appearance, the diagnostic strip and only the wordmark image. It does not style text/password fields or iframe/form containers. No credential, device or verification-value reads, MFA approvals or authentication actions. Other Duo tenants are not matched.
- Site matches on the five campus hosts listed above: local campus-site appearance only, including matching child frames; no page-content capture or arbitrary subdomain access.
- Site matches `https://ucsd.aimsparking.com/*` and `https://us.prairielearn.com/*`: local appearance only, including matching child frames; no parking, payment, assessment, answer or other page-content capture. Other AIMS Parking and PrairieLearn hosts are not matched.
- Site matches `https://hdh-web.ucsd.edu/*`, `https://hdhughousing.ucsd.edu/*` and `https://pavo.ucsd.edu/*`: local HDH appearance only, including matching child frames; no housing, application, contract, room, address or account-content capture. Other HDH hosts are not matched.
- `storage`: saves only language, global and per-site theme preferences, the schedule-export and smart-layout feature switches and per-site appearance preferences, so the popup, Settings page, site pages and timetable share those choices.
- `activeTab`: identifies the current supported origin when the extension icon is clicked and queries its top-frame appearance state.

## Removal and feedback

To stop the extension, remove TritonCal on the browser's extensions page, then refresh or close the affected site tabs. Delete any downloaded files yourself.

Feedback from testers goes to whoever distributed this version to you. Reporting the install result, your browser name and a description of the problem is enough; you never need to send account names, passwords, student IDs or raw TSS responses.
