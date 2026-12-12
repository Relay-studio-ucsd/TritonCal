const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { names } = require("../scripts/package.cjs");
const { verifyMetadata, verifyResources } = require("../scripts/build-safari.cjs");
const { version } = require("../extension/manifest.json");
const root = path.join(__dirname, "..");
const safari = path.join(root, "safari");
const project = path.join(safari, "TritonCal.xcodeproj");
const read = file => fs.readFileSync(path.join(safari, file), "utf8");

test("Safari targets share the extension, minimal native bridge and Chrome version", () => {
  const projectText = read("TritonCal.xcodeproj/project.pbxproj");
  assert.ok(projectText.includes('path = "../extension"'));
  assert.deepEqual([...projectText.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map(match => match[1]), [version, version]);
  assert.doesNotMatch(projectText, /ENABLE_OUTGOING_NETWORK_CONNECTIONS|XCRemoteSwiftPackageReference|PBXShellScriptBuildPhase|\/Users\//);
  assert.match(projectText, /ENABLE_APP_SANDBOX.*= YES/);
  assert.equal(projectText.match(/CODE_SIGN_ENTITLEMENTS.*= macOS\.entitlements;/g)?.length, 4);
  assert.deepEqual([...read("macOS.entitlements").matchAll(/<key>([^<]+)<\/key>/g)].map(match => match[1]),
    ["com.apple.security.app-sandbox"]);
  assert.match(read("Extension/Info.plist"), /com\.apple\.Safari\.web-extension/);
  const handler = read("Extension/SafariWebExtensionHandler.swift");
  assert.match(handler, /completeRequest\(returningItems: nil\)/);
  assert.doesNotMatch(handler, /inputItems|userInfo|NSLog|print\(|Logger/);
  assert.doesNotMatch(handler + read("App/TritonCalApp.swift"), /URLSession|UserDefaults|WKWebView|hasAccessToPrivateData|HTTPCookieStorage|EventKit|pasteboard/i);
  assert.match(read("TritonCal.xcodeproj/xcshareddata/xcschemes/TritonCal.xcscheme"), /BlueprintName="SafariTests"/);
});

test("Safari app and shared extension use no screen or audio capture APIs", () => {
  const native = ["App/TritonCalApp.swift", "Extension/SafariWebExtensionHandler.swift", "Extension/Info.plist",
    "TritonCal.xcodeproj/project.pbxproj"].map(read).join("\n");
  assert.doesNotMatch(native, /ScreenCaptureKit|ReplayKit|AVCapture|AVAudio|CGWindowList|CGDisplayStream|CGRequestScreenCaptureAccess|NSMicrophoneUsageDescription/);
  for (const file of names.filter(name => /\.(?:js|html)$/.test(name))) {
    const code = fs.readFileSync(path.join(root, "extension", file), "utf8");
    assert.doesNotMatch(code, /\b(?:getDisplayMedia|getUserMedia|desktopCapture|tabCapture|captureVisibleTab|MediaRecorder)\b/, file);
  }
});

test("Xcode copy destinations exactly match the ZIP allowlist", { skip: process.platform !== "darwin" }, () => {
  const { objects } = JSON.parse(execFileSync("/usr/bin/plutil",
    ["-convert", "json", "-o", "-", path.join(project, "project.pbxproj")]));
  const target = Object.values(objects).find(item => item.productType === "com.apple.product-type.app-extension");
  const paths = [];
  for (const id of target.buildPhases) {
    const phase = objects[id];
    if (phase.isa === "PBXCopyFilesBuildPhase") assert.equal(phase.dstSubfolderSpec, "7");
    else if (phase.isa !== "PBXResourcesBuildPhase") continue;
    for (const file of phase.files) {
      const reference = objects[objects[file].fileRef];
      paths.push(path.posix.join(phase.dstPath || "", reference.path));
    }
  }
  assert.deepEqual(paths.sort(), [...names].sort());
});

test("Safari bundle checks reject extra, modified and missing web resources", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tritoncal-safari-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of names) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.join(root, "extension", name), file);
  }
  verifyResources(dir);
  fs.writeFileSync(path.join(dir, "Info.plist"), "");
  verifyResources(dir, true);
  assert.throws(() => verifyResources(dir), /Unexpected Safari resource/);
  const probe = path.join(dir, "sites/tss/EditorProbe.js");
  fs.writeFileSync(probe, "");
  assert.throws(() => verifyResources(dir, true), /Unexpected Safari resource/);
  fs.unlinkSync(probe);
  const popup = path.join(dir, "popup/popup.js");
  fs.appendFileSync(popup, "\n");
  assert.throws(() => verifyResources(dir, true), /Modified Safari resource/);
  fs.unlinkSync(popup);
  assert.throws(() => verifyResources(dir, true), /Missing Safari resources/);
});

test("Safari registration follows the signed container ID on Mac, iPhone and iPad", () => {
  for (const sdk of ["macosx", "iphonesimulator", "iphoneos"]) {
    const shared = { CFBundleVersion: "1", CFBundleShortVersionString: version, DTPlatformName: sdk,
      ...(sdk === "macosx" ? { LSMinimumSystemVersion: "15.4" } : { MinimumOSVersion: "18.4", UIDeviceFamily: [1, 2] }) };
    const app = { ...shared, CFBundleIdentifier: "test.local", CFBundlePackageType: "APPL" };
    const ext = { ...shared, CFBundleIdentifier: "test.local.Extension", CFBundlePackageType: "XPC!", NSExtension: {
      NSExtensionPointIdentifier: "com.apple.Safari.web-extension",
      NSExtensionPrincipalClass: "TritonCal_Extension.SafariWebExtensionHandler"
    } };
    verifyMetadata(app, ext, sdk);
    for (const invalid of [{ CFBundleIdentifier: "other" }, { CFBundleVersion: "2" }, { NSExtension: {} }]) {
      assert.throws(() => verifyMetadata(app, { ...ext, ...invalid }, sdk));
    }
    if (sdk !== "macosx") assert.throws(() => verifyMetadata({ ...app, UIDeviceFamily: [1] }, ext, sdk));
  }
});

test("Safari setup ships bilingual text, both appearances and native icon sizes", () => {
  const { strings } = JSON.parse(read("App/Localizable.xcstrings"));
  const swift = read("App/TritonCalApp.swift");
  for (const [key, entry] of Object.entries(strings)) {
    assert.ok(swift.includes('"' + key + '"'), key);
    assert.match(entry.localizations["zh-Hans"].stringUnit.value, /\p{Script=Han}/u);
  }
  const assets = path.join(safari, "App/Assets.xcassets");
  for (const group of ["AppIcon.appiconset", "Brand.imageset"]) {
    const folder = path.join(assets, group);
    const { images } = JSON.parse(fs.readFileSync(path.join(folder, "Contents.json")));
    assert.ok(images.some(item => item.appearances?.some(a => a.value === "dark")));
    for (const item of images) {
      const png = fs.readFileSync(path.join(folder, item.filename));
      const size = item.size ? parseInt(item.size) * parseInt(item.scale || "1") : 192;
      assert.equal(png.toString("ascii", 1, 4), "PNG");
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
      if (item.platform === "ios") assert.equal(png[25], 2, "opaque RGB app icon");
    }
  }
});
