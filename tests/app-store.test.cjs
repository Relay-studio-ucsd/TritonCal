const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { collectScreenshots, listingFiles, screenshotSize, validateListing } = require("../scripts/prepare-app-store.cjs");
const listing = require("../store/app-store.json");
const { homepage, privacy } = require("../store/listing.json");
const { version } = require("../extension/manifest.json");
const root = path.join(__dirname, "..");

test("App Store copy fits both locales and keeps a UTF-8 byte budget for keywords and review notes", () => {
  validateListing(listing);
  assert.deepEqual(listing.platforms, ["iOS", "macOS"]);
  for (const change of [
    data => { data.localizations["zh-Hans"].keywords = "课".repeat(34); },
    data => { data.localizations["en-US"].subtitle = "a".repeat(31); },
    data => { data.reviewNotes = ["文".repeat(1334)]; },
    data => { data.supportURL = null; },
    data => { data.supportURL = "file:///tmp/support"; },
    data => { delete data.localizations["zh-Hans"]; }
  ]) {
    const data = structuredClone(listing);
    change(data);
    assert.throws(() => validateListing(data));
  }
});

test("Both listings cover campus tools and link to the matching guide, with all exports in review notes", () => {
  assert.equal(listing.supportURL, homepage + "/blob/support/README.md");
  for (const [locale, copy] of Object.entries(listing.localizations)) {
    const description = copy.description.join("\n\n");
    for (const term of ["Safari", "TSS", "TritonLink Classic", "ICS"]) assert.ok(description.includes(term), term);
    const keywords = copy.keywords.toLowerCase().split(",");
    for (const term of ["tss", "ucsd", "triton"]) assert.ok(keywords.includes(term), term);
    const guide = locale === "zh-Hans" ? "README.zh-CN.md" : "README.md";
    assert.ok(description.includes(`${homepage}/blob/support/${guide}`));
  }
  const notes = listing.reviewNotes.join("\n\n");
  for (const type of ["ICS", "PNG", "SVG", "HTML"]) assert.ok(notes.includes(type), type);
  const app = fs.readFileSync(path.join(root, "safari/App/TritonCalApp.swift"), "utf8");
  assert.ok(app.includes('Text("Try a sample timetable")'));
  assert.match(notes, /Try a sample timetable\. No sign-in or Safari permissions are needed/);
  assert.match(notes, /fictional classes/);
  assert.match(notes, /university manages its own sign-in/i);
});

test("Updated listing files preserve screenshot evidence and exclude signing details", () => {
  const evidence = { macOS: { passedTests: 4, screenshotSize: "2560x1600" } };
  const info = { CFBundleIdentifier: "example.app", CFBundleVersion: "9", Team: "private-team" };
  const files = listingFiles(info, evidence);
  assert.deepEqual(Object.keys(files).sort(), ["en-US/listing.txt", "review-notes.txt", "submission.json", "zh-Hans/listing.txt"]);
  const record = JSON.parse(files["submission.json"]);
  assert.equal(record.build, "9");
  assert.equal(record.developmentBundleID, info.CFBundleIdentifier);
  assert.equal(record.version, version);
  assert.deepEqual(record.tests, evidence);
  assert.doesNotMatch(files["submission.json"], /private-team/);
  assert.equal(files["review-notes.txt"], listing.reviewNotes.join("\n\n") + "\n");
  for (const [locale, copy] of Object.entries(listing.localizations)) {
    assert.deepEqual(record.localizations[locale], copy);
    assert.equal(files[locale + "/listing.txt"], [listing.name, copy.subtitle, copy.promotionalText,
      ...copy.description, copy.keywords].join("\n\n") + "\n");
  }
});

test("The native privacy link points to the same public policy as the store listing", () => {
  const app = fs.readFileSync(path.join(root, "safari/App/TritonCalApp.swift"), "utf8");
  const url = privacy.replace("{version}", version);
  assert.ok(app.includes('Link("Privacy Policy", destination: URL(string: "' + url + '")'));
  const policy = fs.readFileSync(path.join(root, "extension/PRIVACY.md"), "utf8");
  assert.ok(policy.includes("Applies to version " + version + "."));
  assert.equal(listing.appPrivacyDraft.dataCollected, false);
  assert.equal(listing.appPrivacyDraft.tracking, false);
});

test("The app bundles the privacy manifest without adding resources to the web extension", { skip: process.platform !== "darwin" }, () => {
  const plist = name => JSON.parse(execFileSync("/usr/bin/plutil",
    ["-convert", "json", "-o", "-", path.join(root, "safari", name)]));
  const { objects } = plist("TritonCal.xcodeproj/project.pbxproj");
  const target = Object.values(objects).find(item => item.productType === "com.apple.product-type.application");
  const resources = target.buildPhases.map(id => objects[id]).find(item => item.isa === "PBXResourcesBuildPhase");
  assert.ok(resources.files.some(id => objects[objects[id].fileRef].path === "PrivacyInfo.xcprivacy"));
  assert.deepEqual(plist("App/PrivacyInfo.xcprivacy"), { NSPrivacyTracking: false });
});

// 只测试 PNG 头与目标机型的匹配；实际 PNG 由 WebKit 在三个目标上生成。
test("Store screenshots must match the target dimensions and use opaque RGB", () => {
  const header = Buffer.alloc(26);
  header.write("89504e470d0a1a0a0000000d49484452", "hex");
  header[24] = 8;
  header[25] = 2;
  for (const [device, width, height] of [["iPhone", 1320, 2868], ["iPad", 2064, 2752], ["macOS", 2560, 1600]]) {
    header.writeUInt32BE(width, 16);
    header.writeUInt32BE(height, 20);
    assert.equal(screenshotSize(device, header), width + "x" + height);
    assert.throws(() => screenshotSize(device === "iPad" ? "iPhone" : "iPad", header));
  }
  header[25] = 6;
  assert.throws(() => screenshotSize("macOS", header), /opaque RGB/);
  assert.throws(() => screenshotSize("macOS", Buffer.alloc(26)), /Expected a PNG/);
});

test("XCTest logs, device metadata and unexpected attachments stay out of the store package", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tritoncal-store-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const manifest = path.join(dir, "manifest.json");
  const record = { testIdentifier: "SafariTests/testAppStoreScreenshots()", attachments: [{
    suggestedHumanReadableName: "Store-zh-Hans-03-exports_0_ABC.png", exportedFileName: "../ABC.png"
  }] };
  const reject = pattern => {
    fs.writeFileSync(manifest, JSON.stringify([record]));
    assert.throws(() => collectScreenshots("iPhone", dir, assert.fail), pattern);
  };
  reject(/did not match/);
  record.attachments[0].suggestedHumanReadableName = "Store-personal_0_ABC.png";
  reject(/Unexpected or duplicate/);
  record.testIdentifier = "SafariTests/testEditorAndDownloads()";
  reject(/Missing screenshots/);
});
