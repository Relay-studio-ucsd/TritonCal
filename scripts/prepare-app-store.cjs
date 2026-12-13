// 只在本机构建、测试和整理商店材料，不修改证书、注册 App ID 或上传文件。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { build } = require("./build-safari.cjs");
const { version } = require("../extension/manifest.json");
const { homepage, privacy, support } = require("../store/listing.json");
const listing = require("../store/app-store.json");
const root = path.join(__dirname, "..");
const output = path.join(root, "out/app-store", version);
const locales = ["en-US", "zh-Hans"];
const scenes = ["01-timetable", "02-week", "03-exports", "04-settings"];
const sizes = {
  macOS: ["1280x800", "1440x900", "2560x1600", "2880x1800"],
  iPhone: ["1260x2736", "1290x2796", "1320x2868", "1284x2778", "1242x2688"],
  iPad: ["2064x2752", "2048x2732"]
};

// App Store Connect 对文案按字符计数，对关键词和审核备注按 UTF-8 字节计数。
function validateListing(data) {
  const field = (value, max) => {
    assert.equal(typeof value, "string");
    assert.ok(value.trim() && [...value].length <= max, "Empty or oversized listing field");
  };
  field(data.name, 30);
  assert.deepEqual(Object.keys(data.localizations).sort(), locales);
  assert.ok(locales.includes(data.primaryLocale));
  assert.equal(new URL(data.supportURL).protocol, "https:");
  for (const copy of Object.values(data.localizations)) {
    field(copy.subtitle, 30);
    field(copy.promotionalText, 170);
    field(copy.description.join("\n\n"), 4000);
    assert.ok(Buffer.byteLength(copy.keywords) <= 100, "Keywords exceed 100 bytes");
    for (const term of copy.keywords.split(",")) assert.ok([...term.trim()].length > 2, "Short or missing keyword");
  }
  const notes = data.reviewNotes.join("\n\n");
  assert.ok(notes.trim() && Buffer.byteLength(notes) <= 4000, "Empty or oversized review notes");
}

// 不缩放、不裁剪。拒绝透明通道、错误设备尺寸和不属于该组测试的附件。
function screenshotSize(device, bytes) {
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "Expected a PNG");
  assert.equal(bytes.toString("ascii", 12, 16), "IHDR");
  assert.equal(bytes[24], 8);
  assert.equal(bytes[25], 2, "Expected opaque RGB");
  const size = bytes.readUInt32BE(16) + "x" + bytes.readUInt32BE(20);
  assert.ok(sizes[device].includes(size), device + " screenshot size " + size + " is not supported by this script");
  return size;
}

function collectScreenshots(device, directory, write) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, "manifest.json")));
  const expected = new Map();
  for (const locale of locales) for (const scene of scenes) {
    expected.set("Store-" + locale + "-" + scene, locale + "/" + device + "/" + scene + ".png");
  }
  let size;
  for (const group of manifest) {
    if (group.testIdentifier !== "SafariTests/testAppStoreScreenshots()") continue;
    for (const item of group.attachments) {
      const key = item.suggestedHumanReadableName.split("_")[0];
      assert.ok(expected.has(key), "Unexpected or duplicate screenshot " + key);
      assert.match(item.exportedFileName, /^[\da-f-]+\.png$/i);
      const file = path.join(directory, item.exportedFileName);
      assert.ok(fs.lstatSync(file).isFile());
      const png = fs.readFileSync(file);
      const current = screenshotSize(device, png);
      size ??= current;
      assert.equal(current, size);
      write(expected.get(key), png);
      expected.delete(key);
    }
  }
  assert.equal(expected.size, 0, "Missing screenshots: " + [...expected.keys()].join(", "));
  return size;
}

// 只对指定的测试模拟器运行 XCTest。原始测试包和设备信息始终留在本地。
function testDevice(device, id, work, write) {
  const mac = device === "macOS";
  const result = path.join(work, device + ".xcresult");
  const attachments = path.join(work, device);
  const derived = path.join(root, "out/safari", mac ? "build-mac" : "build-sim");
  const destination = mac ? "platform=macOS" : "platform=iOS Simulator,id=" + id;
  console.log("Running SafariTests on " + device);
  execFileSync("xcrun", ["xcodebuild", "-project", "safari/TritonCal.xcodeproj", "-scheme", "TritonCal",
    "-destination", destination, "-parallel-testing-enabled", "NO", "-derivedDataPath", derived,
    "-resultBundlePath", result, ...(mac ? ["CODE_SIGN_IDENTITY=-"] : []), "-quiet", "test"],
    { cwd: root, stdio: "inherit" });
  const summary = JSON.parse(execFileSync("xcrun", ["xcresulttool", "get", "test-results", "summary", "--path", result]));
  assert.equal(summary.result, "Passed");
  assert.equal(summary.skippedTests, 0);
  assert.ok(summary.passedTests >= 6);
  execFileSync("xcrun", ["xcresulttool", "export", "attachments", "--path", result,
    "--filter", "Store-*", "--output-path", attachments]);
  return { passedTests: summary.passedTests, screenshotSize: collectScreenshots(device, attachments, write) };
}

// 文案与截图分开生成。更新说明时保留原截图对应的测试记录。
function listingFiles(info, tests) {
  const data = { ...listing, version, build: info.CFBundleVersion, status: "local draft",
    developmentBundleID: info.CFBundleIdentifier, privacyURL: privacy.replace("{version}", version),
    issueTracker: support, marketingURL: homepage + "/tree/safari/v1.0.1", tests };
  const files = {
    "submission.json": JSON.stringify(data, null, 2) + "\n",
    "review-notes.txt": listing.reviewNotes.join("\n\n") + "\n"
  };
  for (const [locale, copy] of Object.entries(listing.localizations)) {
    files[locale + "/listing.txt"] = [listing.name, copy.subtitle, copy.promotionalText,
      copy.description.join("\n\n"), copy.keywords].join("\n\n") + "\n";
  }
  return files;
}

// 按本次生成的文件清单打包。签名、符号、设备标识和日志不进入商店文案包。
function prepare(iphone, ipad) {
  for (const id of [iphone, ipad]) assert.match(id || "", /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i,
    "Usage: npm run prepare:app-store -- IPHONE_SIMULATOR_ID IPAD_SIMULATOR_ID");
  assert.notEqual(iphone.toUpperCase(), ipad.toUpperCase());
  validateListing(listing);
  fs.mkdirSync(output, { recursive: true });
  const work = fs.mkdtempSync(path.join(output, "tests-"));
  const staging = path.join(work, "materials");
  const files = [];
  const write = (name, data) => {
    const file = path.join(staging, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data, { flag: "wx" });
    files.push(name);
  };
  const tests = {};
  for (const [device, id] of Object.entries({ macOS: null, iPhone: iphone, iPad: ipad })) {
    tests[device] = testDevice(device, id, work, write);
  }
  const archives = path.join(output, "archives");
  fs.mkdirSync(archives, { recursive: true });
  const mac = build("macos", archives);
  const ios = build("ios", archives);
  assert.equal(mac.CFBundleIdentifier, ios.CFBundleIdentifier);
  assert.equal(mac.CFBundleVersion, ios.CFBundleVersion);
  for (const [name, data] of Object.entries(listingFiles(mac, tests))) write(name, data);
  files.sort();
  write("SHA256SUMS.txt", files.map(file => {
    const digest = createHash("sha256").update(fs.readFileSync(path.join(staging, file))).digest("hex");
    return digest + "  " + file + "\n";
  }).join(""));
  const zip = execFileSync("/usr/bin/zip", ["-X", "-q", "-", ...files], { cwd: staging, maxBuffer: 64 * 1024 * 1024 });
  const target = path.join(output, "tritoncal-app-store-materials-" + version + ".zip");
  fs.writeFileSync(target, zip);
  execFileSync("/usr/bin/unzip", ["-tq", target]);
  console.log("Local materials: " + target);
  console.log("Local verification archives only. No distribution signing or upload was performed.");
}

module.exports = { collectScreenshots, listingFiles, screenshotSize, validateListing };
if (require.main === module) prepare(...process.argv.slice(2));
