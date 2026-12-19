const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

test("打包白名单排除私人数据，ZIP 清单与扩展版本一致", () => {
  const root = path.join(__dirname, "..");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tritoncal-package-"));
  try {
    fs.cpSync(path.join(root, "extension"), path.join(temp, "extension"), { recursive: true });
    fs.mkdirSync(path.join(temp, "scripts"));
    fs.copyFileSync(path.join(root, "scripts/package.cjs"), path.join(temp, "scripts/package.cjs"));
    fs.copyFileSync(path.join(root, "scripts/build-locales.cjs"), path.join(temp, "scripts/build-locales.cjs"));
    fs.writeFileSync(path.join(temp, "extension/private.json"), "do-not-distribute");
    fs.writeFileSync(path.join(temp, "extension/.DS_Store"), "finder metadata");
    execFileSync(process.execPath, [path.join(temp, "scripts/package.cjs")]);
    const version = JSON.parse(fs.readFileSync(path.join(root, "extension/manifest.json"))).version;
    for (const [kind, prefix] of [["extension-preview", "extension/"], ["store-candidate", ""]]) {
      const zip = fs.readFileSync(path.join(temp, "out", `tritoncal-${kind}-${version}.zip`));
      const end = zip.subarray(-22);
      assert.equal(end.readUInt32LE(0), 0x06054b50);
      assert.equal(end.readUInt16LE(10), 50);
      let cursor = end.readUInt32LE(16);
      const names = [];
      while (cursor < zip.length - 22) {
        assert.equal(zip.readUInt32LE(cursor), 0x02014b50);
        const length = zip.readUInt16LE(cursor + 28);
        const name = zip.subarray(cursor + 46, cursor + 46 + length).toString();
        const local = zip.readUInt32LE(cursor + 42);
        assert.equal(zip.readUInt32LE(local), 0x04034b50);
        const size = zip.readUInt32LE(local + 18);
        const start = local + 30 + zip.readUInt16LE(local + 26);
        assert.deepEqual(zip.subarray(start, start + size), fs.readFileSync(path.join(temp, "extension", name.slice(prefix.length))));
        names.push(name);
        cursor += 46 + length;
      }
      assert.equal(names.length, 50);
      assert.ok(names.includes(prefix + "sites/podcast/player.css"));
      assert.ok(names.includes(prefix + "sites/podcast/player.js"));
      assert.ok(names.includes(prefix + "sites/tss/header-cards.js"));
      assert.ok(names.includes(prefix + "sites/tss/personal-details.js"));
      for (const name of ["sites/tss/dashboard.js", "shared/features.js", "sites/tss/export-entry.js", "shared/locales.js", "shared/i18n.js", "shared/theme.js", "shared/site-preferences.js", "shared/site-theme.js", "sites/tss/site-theme.css", "sites/canvas/site-theme.css", "sites/podcast/site-theme.css", "sites/sso/site-theme.css", "sites/campus/site-theme.css", "sites/parking/site-theme.css", "sites/prairielearn/site-theme.css", "sites/hdh/site-theme.css", "sites/tss/plan.js", "sites/tss/timetable-image.js", ...["en","zh_CN","es","zh_TW","ko","vi","ja","fil"].map(id => `_locales/${id}/messages.json`), "PRIVACY.md"]) {
        assert.ok(names.includes(prefix + name));
      }
      assert.ok(names.includes(`${prefix}manifest.json`));
      assert.ok(names.includes(`${prefix}sites/sso/duo-theme.css`));
      for (const name of ["options/options.html", "options/options.js"]) assert.ok(names.includes(prefix + name));
      assert.ok(names.includes(`${prefix}icons/icon-128.png`));
      for (const size of [16, 32]) assert.ok(names.includes(`${prefix}icons/icon-dark-${size}.png`));
      assert.ok(names.every(name => !/private|DS_Store|input|node_modules/.test(name)));
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
