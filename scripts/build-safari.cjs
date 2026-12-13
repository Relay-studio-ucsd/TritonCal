// 用本机 Xcode 构建 Safari 容器。只做本机签名或编译校验，不访问开发者账号。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { names, archive } = require("./package.cjs");
const root = path.join(__dirname, "..");
const source = path.join(root, "extension");
const output = path.join(root, "out", "safari");
const { version } = require("../extension/manifest.json");
const platforms = {
  macos: { directory: "build-mac", destination: "macOS", sdk: "macosx",
    signing: ["CODE_SIGN_IDENTITY=-", "CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO"] },
  simulator: { directory: "build-sim", destination: "iOS Simulator", sdk: "iphonesimulator", signing: [] },
  ios: { directory: "build-ios", destination: "iOS", sdk: "iphoneos", signing: ["CODE_SIGNING_ALLOWED=NO"] }
};

// 只接受白名单中的原始文件和 Release 版 iOS 扩展必需的包元数据。
function verifyResources(directory, ios = false, signed = false) {
  const expected = new Set(names);
  const metadata = new Set(ios ? ["Info.plist", "TritonCal Extension", "_CodeSignature/CodeResources"] : []);
  if (ios && signed) metadata.add("embedded.mobileprovision");
  function visit(prefix) {
    for (const entry of fs.readdirSync(path.join(directory, prefix), { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        visit(name + "/");
        continue;
      }
      assert(entry.isFile(), "Unexpected link or special file: " + name);
      if (metadata.has(name)) continue;
      assert(expected.delete(name), "Unexpected Safari resource: " + name);
      const bytes = fs.readFileSync(path.join(directory, name));
      assert(bytes.equals(fs.readFileSync(path.join(source, name))), "Modified Safari resource: " + name);
    }
  }
  visit("");
  assert.equal(expected.size, 0, "Missing Safari resources: " + [...expected].join(", "));
}

// 核对主应用与扩展的版本、设备类型、标识符和 Safari 注册点。
function verifyMetadata(app, ext, sdk) {
  for (const info of [app, ext]) {
    assert.equal(info.CFBundleShortVersionString, version);
    assert.equal(info.DTPlatformName, sdk);
    if (sdk === "macosx") assert.equal(info.LSMinimumSystemVersion, "15.4");
    else {
      assert.equal(info.MinimumOSVersion, "18.4");
      assert.deepEqual(info.UIDeviceFamily, [1, 2]);
    }
  }
  assert.equal(app.CFBundlePackageType, "APPL");
  assert.equal(ext.CFBundlePackageType, "XPC!");
  assert(app.CFBundleVersion && app.CFBundleIdentifier);
  assert.equal(app.CFBundleVersion, ext.CFBundleVersion);
  assert.equal(ext.CFBundleIdentifier, app.CFBundleIdentifier + ".Extension");
  assert.equal(ext.NSExtension.NSExtensionPointIdentifier, "com.apple.Safari.web-extension");
  assert.equal(ext.NSExtension.NSExtensionPrincipalClass, "TritonCal_Extension.SafariWebExtensionHandler");
}

function readInfo(directory, key) {
  // 归档顶层含 JSON 无法表示的日期，只提取要验证的应用属性。
  const operation = key ? ["-extract", key] : ["-convert"];
  return JSON.parse(execFileSync("/usr/bin/plutil", [...operation, "json", "-o", "-", path.join(directory, "Info.plist")]));
}

// 分开检查实际签名。扩展只有沙盒，主应用允许启动 WebKit 和系统保存面板。
function verifySandbox(bundle, host = false) {
  const input = execFileSync("/usr/bin/codesign", ["--display", "--entitlements", "-", "--xml", bundle],
    { stdio: ["ignore", "pipe", "pipe"] });
  const rights = JSON.parse(execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", "-"], { input }));
  const allowed = { "com.apple.security.app-sandbox": true };
  if (host) {
    allowed["com.apple.security.files.user-selected.read-write"] = true;
    allowed["com.apple.security.network.client"] = true;
  }
  assert.deepEqual(rights, allowed);
}

// 主程序只附带示例页与公开虚构学期，禁止打包测试探针和个人抓包。
function verifySample(directory) {
  const sample = new Set(["Sample.html", "Sample.js", "term-events.json"]);
  for (const name of sample) {
    const original = path.join(root, name === "term-events.json" ? "fixtures" : "safari/App", name);
    assert(fs.lstatSync(path.join(directory, name)).isFile(), "Expected a regular file: " + name);
    assert(fs.readFileSync(path.join(directory, name)).equals(fs.readFileSync(original)), "Changed sample: " + name);
  }
  // iOS 的 PlugIns 由 verifyResources 单独逐项核对。
  function visit(prefix) {
    for (const entry of fs.readdirSync(path.join(directory, prefix), { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        if (name !== "PlugIns") visit(name + "/");
      } else {
        assert(entry.isFile(), "Unexpected link or special file: " + name);
        if (/\.(?:json|html|js)$/i.test(name)) assert(sample.has(name), "Unexpected host resource: " + name);
      }
    }
  }
  visit("");
}

// 每个平台单独存放构建缓存。真机包需要由使用者在 Xcode 中选择自己的开发团队后签名。
function build(name, archiveDirectory) {
  const { directory, destination, sdk, signing } = platforms[name];
  const derived = path.join(output, directory);
  const mac = name === "macos";
  const release = mac ? "Release" : "Release-" + sdk;
  const xcarchive = archiveDirectory && path.join(archiveDirectory, "TritonCal-" + destination + "-local.xcarchive");
  if (xcarchive) assert(name === "macos" || name === "ios", "Simulator builds cannot be archived for distribution");
  const app = xcarchive ? path.join(xcarchive, "Products/Applications/TritonCal.app")
    : path.join(derived, "Build", "Products", release, "TritonCal.app");
  execFileSync("xcrun", ["xcodebuild", "-project", "safari/TritonCal.xcodeproj", "-scheme", "TritonCal",
    "-configuration", "Release", "-destination", "generic/platform=" + destination,
    "-derivedDataPath", derived, ...signing, "-quiet", ...(xcarchive ? ["-archivePath", xcarchive, "archive"] : ["build"])],
    { cwd: root, stdio: "inherit" });
  const container = mac ? path.join(app, "Contents") : app;
  const plugins = path.join(container, "PlugIns");
  assert.deepEqual(fs.readdirSync(plugins), ["TritonCal Extension.appex"]);
  const extension = path.join(plugins, "TritonCal Extension.appex", mac ? "Contents" : "");
  const info = readInfo(container);
  verifyMetadata(info, readInfo(extension), sdk);
  assert.equal(info.ITSAppUsesNonExemptEncryption, false);
  verifySample(path.join(container, mac ? "Resources" : ""));
  verifyResources(mac ? path.join(extension, "Resources") : extension, !mac);
  const privacy = path.join(container, mac ? "Resources" : "", "PrivacyInfo.xcprivacy");
  assert.deepEqual(JSON.parse(execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", privacy])),
    { NSPrivacyTracking: false });
  if (mac) {
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app]);
    verifySandbox(app, true);
    verifySandbox(path.dirname(extension));
    if (!xcarchive) execFileSync("/usr/bin/ditto", ["-c", "-k", "--keepParent", "--norsrc", app,
      path.join(output, "tritoncal-macos-local-" + version + ".zip")]);
  }
  if (xcarchive) {
    const properties = readInfo(xcarchive, "ApplicationProperties");
    assert.equal(properties.ApplicationPath, "Applications/TritonCal.app");
    assert.equal(properties.CFBundleIdentifier, info.CFBundleIdentifier);
    assert.equal(properties.CFBundleShortVersionString, version);
    assert.equal(properties.CFBundleVersion, info.CFBundleVersion);
    assert.deepEqual([...properties.Architectures].sort(), mac ? ["arm64", "x86_64"] : ["arm64"]);
    assert.equal(info.LSApplicationCategoryType, "public.app-category.education");
    assert.equal(mac ? info.CFBundleIconName : info.CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName, "AppIcon");
    for (const binary of ["TritonCal.app", "TritonCal Extension.appex"]) {
      assert.ok(fs.existsSync(path.join(xcarchive, "dSYMs", binary + ".dSYM")), "Missing symbols for " + binary);
    }
  }
  console.log(`Verified ${names.length} Safari resources in ${path.relative(root, app)}` +
    (name === "ios" ? " (unsigned, build check only)" : ""));
  return info;
}

module.exports = { build, verifyResources, verifyMetadata, verifySample };
if (require.main === module) {
  const targets = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(platforms);
  for (const target of targets) assert(Object.hasOwn(platforms, target), "Expected macos, simulator or ios");
  fs.mkdirSync(output, { recursive: true });
  for (const target of targets) build(target);
  const zip = "tritoncal-safari-" + version + ".zip";
  fs.writeFileSync(path.join(output, zip), archive(""));
  console.log("Created out/safari/" + zip + " for temporary installation in Safari on Mac");
}
