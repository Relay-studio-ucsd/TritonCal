const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('extension/sites/tss/timetable-image.js', 'utf8'), context);
const { svg } = context.TritonCalTimetableImage;

test('矢量导出保持中文、源课程文字、边界与内凹效果，转义所有文本，不引入页面 HTML', () => {
  const image = svg({ width: 640, height: 800, background: '#e9e7ed', color: '#292637', dark: false,
    title: 'Fall <2026> & "scope"', subtitle: '课程图', shapes: [
      { kind: 'rect', x: 24, y: 94, width: 180, height: 100, radius: 12, fill: '#e9e7ed', inset: true },
      { kind: 'text', x: 36, y: 116, text: '<script>bad()</script> & CSE-101\u0000', size: 14, fill: '#292637', weight: 600, underline: true }
    ] });
  assert.match(image, /viewBox="0 0 640 800"/); assert.match(image, /clip-path="url\(#inner-/);
  assert.match(image, /课程图/); assert.match(image, /&lt;script&gt;bad\(\)&lt;\/script&gt; &amp; CSE-101/);
  assert.doesNotMatch(image, /<script>|foreignObject|<image|href=|\u0000/);
  assert.match(image, /text-decoration="underline"/);
});

test('内凹矢量保留真实材质配色，无阴影滤镜或嵌入位图', () => {
  const image = svg({ width: 400, height: 300, background: '#282530', color: '#f0eaf5', title: 'Schedule', subtitle: 'UTC+08:00',
    shadowColors: ['#17141e', '#393541'], shapes: [
      { kind: 'rect', x: 20, y: 90, width: 150, height: 120, radius: 12, fill: '#2e3645', depth: 'inset' }
    ] });
  assert.match(image, /<linearGradient/); assert.match(image, /clip-path="url\(#inner-/); assert.match(image, /stop-color="#393541"/);
  assert.doesNotMatch(image, /<filter|<fe[A-Z]|<image|foreignObject/);
});

test('PNG 默认 4 倍尺寸，长图仍遵守像素预算和轴长限制', () => {
  const { pngSize } = context.TritonCalTimetableImage;
  const normal = pngSize(400, 300); assert.equal(normal.width, 1600); assert.equal(normal.height, 1200);
  const large = pngSize(2000, 8000); assert.equal(large.width * large.height, 64000000);
  const wide = pngSize(40000, 100); assert.equal(wide.width, 16384); assert.ok(wide.height > 0);
  assert.throws(() => pngSize(0, 100), /Invalid image size/);
});

test('共用画布只输出已有标题与边距，不额外添加标题块', () => {
  const image = svg({ width: 1000, height: 600, title: 'Fall 2026', subtitle: 'Typical week · UTC', headerIncluded: true,
    background: '#ffffff', color: '#111111', shapes: [{ kind: 'text', x: 24, y: 40, size: 24, text: 'Fall 2026', fill: '#111111' }] });
  assert.match(image, /viewBox="0 0 1000 600"/);
  assert.equal((image.match(/<text /g) || []).length, 1);
  assert.doesNotMatch(image, /Typical week · UTC/);
});
