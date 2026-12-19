const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "../extension/manifest.json"), "utf8"));
const siteMatches = {
  tss: ["https://tss.ucsd.edu/*"], canvas: ["https://canvas.ucsd.edu/*"], podcast: ["https://podcast.ucsd.edu/*"],
  sso: ["https://a5.ucsd.edu/*", "https://tssproxy.ucsd.edu/*", "https://api-ce13a1a7.duosecurity.com/*"],
  campus: ["https://students.ucsd.edu/*", "https://blink.ucsd.edu/*", "https://catalog.ucsd.edu/*", "https://www.ucsd.edu/*", "https://ucsd.edu/*"],
  parking: ["https://ucsd.aimsparking.com/*"], prairielearn: ["https://us.prairielearn.com/*"], hdh: ["https://hdh-web.ucsd.edu/*", "https://hdhughousing.ucsd.edu/*", "https://pavo.ucsd.edu/*"]
};

test("permissions stay minimal and site matches use only the eight explicitly supported groups", () => {
  assert.deepEqual(manifest.permissions, ["activeTab", "storage"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.background, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  assert.deepEqual(manifest.options_ui, { page: "options/options.html", open_in_tab: true });
  assert.ok(manifest.content_scripts.length > 0);
  for (const script of manifest.content_scripts) {
    assert.ok(script.matches.length > 0);
    assert.ok(script.matches.every(match => Object.values(siteMatches).flat().includes(match)));
    if (!script.css) assert.deepEqual(script.matches, ["https://tss.ucsd.edu/*"], "schedule capture and timetable only run on TSS");
  }
});

test("only site theming runs in matching child frames; capture and timetable remain top-frame only", () => {
  const entries = manifest.content_scripts.filter(script => script.js.includes("shared/site-theme.js"));
  assert.equal(entries.length, 9, "eight groups use nine entries because Duo has its own loading-shell stylesheet");
  for (const [id, matches] of Object.entries(siteMatches)) {
    const group = entries.filter(script => script.css.some(file => file.startsWith(`sites/${id}/`)));
    assert.ok(group.length);
    assert.deepEqual(group.flatMap(entry => entry.matches), matches);
    for (const entry of group) {
      assert.equal(entry.run_at, "document_start");
      assert.equal(entry.all_frames, true);
      assert.equal(entry.match_about_blank, true);
      assert.notEqual(entry.world, "MAIN");
      assert.deepEqual(entry.js, ["shared/theme.js", "shared/site-preferences.js", "shared/site-theme.js"]);
    }
  }
  const duo = entries.find(entry => entry.matches.includes("https://api-ce13a1a7.duosecurity.com/*"));
  assert.deepEqual(duo.css, ["sites/sso/duo-theme.css"], "the tenant does not receive the UCSD login-form stylesheet");
  for (const script of manifest.content_scripts.filter(script => !entries.includes(script))) {
    assert.notEqual(script.all_frames, true);
    assert.notEqual(script.match_about_blank, true);
  }
});

test("Podcast controls run only on top-level watch pages in the isolated world", () => {
  const players = manifest.content_scripts.filter(entry => entry.js.includes("sites/podcast/player.js"));
  assert.equal(players.length, 1);
  const [entry] = players;
  assert.deepEqual(entry.matches, siteMatches.podcast);
  assert.deepEqual(entry.include_globs, ["https://podcast.ucsd.edu/watch*"]);
  assert.deepEqual(entry.css, ["sites/podcast/player.css"]);
  assert.deepEqual(entry.js, ["shared/theme.js", "shared/site-preferences.js", "shared/features.js", "sites/podcast/player.js"]);
  assert.notEqual(entry.world, "MAIN");
  assert.notEqual(entry.all_frames, true);
});

test("TSS appearance starts after passive capture but before timetable modules", () => {
  const entries = manifest.content_scripts;
  const capture = entries.findIndex(entry => entry.js?.includes("sites/tss/capture.js"));
  const appearance = entries.findIndex(entry => entry.css?.includes("sites/tss/site-theme.css"));
  const timetable = entries.findIndex(entry => entry.js?.includes("sites/tss/content.js"));
  assert.ok(capture >= 0 && appearance >= 0 && timetable >= 0);
  assert.ok(capture < appearance && appearance < timetable, "the small root-theme controller must precede the larger timetable entry");
  assert.equal(entries[capture].world, "MAIN");
  for (const index of [capture, appearance, timetable]) assert.equal(entries[index].run_at, "document_start");
});
