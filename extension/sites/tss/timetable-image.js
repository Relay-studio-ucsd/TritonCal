(() => {
  // SVG 仅由本地文字和几何图形组成；不复制宿主页 HTML、外链、脚本或身份字段。
  const escape = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
  const number = value => Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;

  // 只读取用户正在预览的画布，保留其中标题、边距、缩放与可见字段。
  function capture(canvas) {
    // 同步测量画布原始坐标；预览缩放在浏览器下一次绘制前恢复。
    const previewScale = canvas.style.scale;
    canvas.style.scale = "1";
    try { return measureCanvas(canvas); }
    finally { canvas.style.scale = previewScale; }
  }

  function measureCanvas(canvas) {
    const grid = canvas.querySelector(".grid");
    const box = canvas.getBoundingClientRect();
    const gridScale = grid.offsetWidth ? grid.getBoundingClientRect().width / grid.offsetWidth : 1;
    const paint = document.createElement("canvas"); paint.width = paint.height = 1;
    const context = paint.getContext("2d", { willReadFrequently: true });
    const color = value => {
      context.clearRect(0, 0, 1, 1); context.fillStyle = value; context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return a ? `rgba(${r},${g},${b},${number(a / 255)})` : "none";
    };
    const css = getComputedStyle(canvas);
    const scene = { width: Math.round(box.width), height: Math.round(box.height),
      background: color(css.backgroundColor), title: canvas.querySelector(".picture-title").textContent,
      subtitle: canvas.querySelector(".picture-caption")?.textContent || "", headerIncluded: true,
      color: color(css.getPropertyValue("--tc-text")), dark: canvas.dataset.theme === "dark",
      shadowColors: [color(css.getPropertyValue("--tc-shadow-dark") || "#c8c3d0"), color(css.getPropertyValue("--tc-shadow-light") || "#ffffff")], shapes: [] };
    const coordinates = node => {
      const rect = node.getBoundingClientRect();
      return { x: number(rect.left - box.left), y: number(rect.top - box.top), width: number(rect.width), height: number(rect.height) };
    };
    function rectangle(node) {
      const bounds = coordinates(node), style = getComputedStyle(node);
      const scale = grid.contains(node) ? gridScale : 1;
      scene.shapes.push({ ...bounds, kind: "rect", fill: color(style.backgroundColor), radius: (parseFloat(style.borderRadius) || 0) * scale,
        role: node.classList.contains("event") ? "event" : null, title: node.title || "", edgeScale: scale,
        depth: style.boxShadow.includes("inset") ? "inset" : null });
      for (const [edge, x, y, width, height] of [
        ["Left", bounds.x, bounds.y, parseFloat(style.borderLeftWidth) * scale, bounds.height],
        ["Bottom", bounds.x, bounds.y + bounds.height - parseFloat(style.borderBottomWidth) * scale, bounds.width, parseFloat(style.borderBottomWidth) * scale],
        ["Top", bounds.x, bounds.y, bounds.width, parseFloat(style.borderTopWidth) * scale]
      ]) {
        if (width && height && style[`border${edge}Style`] !== "none") scene.shapes.push({ kind: "rect", x, y, width, height, fill: color(style[`border${edge}Color`]), radius: 0 });
      }
    }
    function text(node) {
      const style = getComputedStyle(node);
      if (style.display === "none") return;
      const size = parseFloat(style.fontSize) * (grid.contains(node) ? gridScale : 1);
      const clipNode = node.closest(".event");
      const clip = clipNode ? coordinates(clipNode) : null;
      const ellipsis = style.textOverflow === "ellipsis" && node.scrollWidth > node.clientWidth;
      context.font = `${style.fontWeight} ${size}px Arial`;
      const rightEdge = node.getBoundingClientRect().right - context.measureText("…").width;
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let textNode; (textNode = walker.nextNode());) {
        const lines = []; let offset = 0;
        for (const character of textNode.textContent) {
          const range = document.createRange(); range.setStart(textNode, offset); offset += character.length; range.setEnd(textNode, offset);
          const rect = range.getBoundingClientRect();
          let line = lines.at(-1);
          if (!line || Math.abs(line.top - rect.top) > 1) { line = { top: rect.top, bottom: rect.bottom, left: rect.left, text: "" }; lines.push(line); }
          if (ellipsis && rect.right > rightEdge) { line.text += "…"; break; }
          line.text += character;
        }
        for (const line of lines) scene.shapes.push({ kind: "text", x: number(line.left - box.left),
          y: number(line.bottom - box.top - size * .2), text: line.text, size, weight: style.fontWeight,
          fill: color(style.color), clip, underline: style.textDecorationLine.includes("underline") });
      }
    }
    // 先绘制列底色和网格，再绘制卡片，保持原界面层级。
    for (const node of grid.querySelectorAll(".corner, .day-title, .hours, .day, .rule")) rectangle(node);
    for (const node of canvas.querySelectorAll(".picture-title, .picture-caption, .day-title, .hour-label")) text(node);
    for (const node of grid.querySelectorAll(".event")) {
      rectangle(node);
      for (const field of node.children) {
        const css = getComputedStyle(field);
        if (css.display === "none") continue;
        if (color(css.backgroundColor) !== "none" || css.boxShadow !== "none") rectangle(field);
        text(field);
      }
    }
    return scene;
  }

  // 内凹边缘使用矢量渐变，不把正文放进会栅格化的滤镜或外部图像。
  function svg(scene) {
    const rect = shape => `<rect x="${number(shape.x)}" y="${number(shape.y)}" width="${number(shape.width)}" height="${number(shape.height)}" rx="${number(shape.radius)}" fill="${escape(shape.fill)}"${shape.role ? ` data-kind="${escape(shape.role)}"` : ""}>${shape.title ? `<title>${escape(shape.title)}</title>` : ""}</rect>`;
    const text = (shape, index) => `${shape.clip ? `<clipPath id="text-${index}">${rect({ ...shape.clip, fill: "white" })}</clipPath>` : ""}<text${shape.clip ? ` clip-path="url(#text-${index})"` : ""} x="${number(shape.x)}" y="${number(shape.y)}" font-size="${number(shape.size)}" font-weight="${escape(shape.weight || 400)}" fill="${escape(shape.fill)}"${shape.underline ? ' text-decoration="underline"' : ""} xml:space="preserve">${escape(shape.text)}</text>`;
    const shadow = scene.shadowColors || (scene.dark ? ["#17141e", "#393541"] : ["#c8c3d0", "#ffffff"]);
    const gradients = [["top", 0, 0, 0, 1, shadow[0], .85, 0], ["left", 0, 0, 1, 0, shadow[0], .85, 0],
      ["bottom", 0, 0, 0, 1, shadow[1], 0, .75], ["right", 0, 0, 1, 0, shadow[1], 0, .75]]
      .map(([id, x1, y1, x2, y2, color, first, last]) => `<linearGradient id="edge-${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${escape(color)}" stop-opacity="${first}"/><stop offset="1" stop-color="${escape(color)}" stop-opacity="${last}"/></linearGradient>`).join("");
    const shapes = scene.shapes.map((shape, index) => {
      if (shape.kind !== "rect") return text(shape, index);
      const base = rect(shape);
      if (shape.depth !== "inset" && !shape.inset) return base;
      const edge = Math.min(9 * (shape.edgeScale || 1), shape.width / 3, shape.height / 3);
      const edges = [["top", shape.x, shape.y, shape.width, edge], ["left", shape.x, shape.y, edge, shape.height],
        ["bottom", shape.x, shape.y + shape.height - edge, shape.width, edge], ["right", shape.x + shape.width - edge, shape.y, edge, shape.height]];
      return `${base}<clipPath id="inner-${index}">${rect({ x: shape.x, y: shape.y, width: shape.width, height: shape.height, radius: shape.radius, fill: "white" })}</clipPath><g clip-path="url(#inner-${index})">${edges.map(([side, x, y, width, height]) => rect({ x, y, width, height, fill: `url(#edge-${side})` })).join("")}</g>`;
    }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${number(scene.width)}" height="${number(scene.height)}" viewBox="0 0 ${number(scene.width)} ${number(scene.height)}" role="img" aria-labelledby="title" font-family="Arial, sans-serif"><title id="title">${escape(scene.title)}</title><defs>${gradients}</defs>${rect({ x: 0, y: 0, width: scene.width, height: scene.height, fill: scene.background })}${scene.headerIncluded ? "" : (scene.titleLines || [scene.title]).map((line, index) => text({ x: 24, y: 36 + index * 30, size: 24, weight: 600, fill: scene.color, text: line })).join("")}${scene.headerIncluded ? "" : (scene.subtitleLines || [scene.subtitle]).map((line, index) => text({ x: 24, y: 32 + (scene.titleLines?.length || 1) * 30 + index * 20, size: 13, fill: scene.color, text: line })).join("")}${shapes}</svg>`;
  }

  // 默认四倍像素；先放大 SVG 的真实渲染尺寸，再解码，避免把低分辨率位图插值放大。
  function pngSize(width, height) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new RangeError("Invalid image size");
    const scale = Math.min(4, 16384 / width, 16384 / height, Math.sqrt(64000000 / (width * height)));
    return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
  }

  async function png(vector, width, height) {
    const size = pngSize(width, height);
    const source = new DOMParser().parseFromString(vector, "image/svg+xml");
    if (source.querySelector("parsererror")) throw new Error("Invalid SVG");
    source.documentElement.setAttribute("width", String(size.width));
    source.documentElement.setAttribute("height", String(size.height));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(source)], { type: "image/svg+xml" }));
    let canvas;
    try {
      const image = new Image(); image.src = url; await image.decode();
      canvas = document.createElement("canvas"); canvas.width = size.width; canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(image, 0, 0);
      return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG encoding failed")), "image/png"));
    } finally { if (canvas) canvas.width = canvas.height = 1; URL.revokeObjectURL(url); }
  }

  globalThis.TritonCalTimetableImage = { capture, svg, png, pngSize };
})();
