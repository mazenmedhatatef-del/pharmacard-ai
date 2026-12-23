// Practical questions: a picture cropped out of a PDF page, with its printed labels covered
// and one structure marked. Boxes are [x0, y0, x1, y1] as fractions of the page.

/** Gemini box [ymin, xmin, ymax, xmax] on a 0–1000 grid → page fractions, or null if unusable. */
export function toBox(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return null;
  const [y0, x0, y1, x1] = b.map((v) => Math.min(1, Math.max(0, v / 1000)));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
}

const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\b(the|a|an|of)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Exact match only: near-misses are different structures in anatomy (ilium / ileum). */
export function gradeTyped(q, text) {
  const t = norm(text);
  return !!t && [q.options[q.answerIndex].text, ...(q.accept || [])].some((a) => norm(a) === t);
}

/** Boxes of the words the PDF itself knows about (exact, unlike the AI's guesses). */
async function printedWords(page, vp) {
  const { items } = await page.getTextContent();
  return items
    .filter((it) => /\p{L}{3,}/u.test(it.str || "")) // keep "A", "1", "C2": questions can point at those
    .map((it) => {
      const [a, b, c, d, e, f] = it.transform;
      const w = it.width / (Math.hypot(a, b) || 1);
      const h = it.height / (Math.hypot(c, d) || 1);
      const pts = [[0, -0.25], [w, -0.25], [0, h], [w, h]].map(([x, y]) => vp.convertToViewportPoint(a * x + c * y + e, b * x + d * y + f));
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    });
}

/** Draw q's picture into a new canvas that fits maxW × maxH CSS pixels. */
export async function figureCanvas(pdf, q, { reveal = false, maxW = 720, maxH = 420 } = {}) {
  const page = await pdf.getPage(q.page);
  const { box, target, hide } = q.fig;
  const v1 = page.getViewport({ scale: 1 });
  const fw = (box[2] - box[0]) * v1.width;
  const fh = (box[3] - box[1]) * v1.height;
  const css = Math.min(maxW / fw, maxH / fh);
  const scale = css * Math.min(window.devicePixelRatio || 1, 2);
  const W = v1.width * scale;
  const H = v1.height * scale;
  const vp = page.getViewport({ scale, offsetX: -box[0] * W, offsetY: -box[1] * H });

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(fw * scale);
  canvas.height = Math.ceil(fh * scale);
  canvas.style.width = `${Math.round(fw * css)}px`;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  const px = (b) => [(b[0] - box[0]) * W, (b[1] - box[1]) * H, (b[2] - box[0]) * W, (b[3] - box[1]) * H];
  const u = scale / css; // one CSS pixel
  if (!reveal) {
    ctx.fillStyle = "#9aa7b8";
    for (const [x0, y0, x1, y1] of [...hide.map(px), ...(await printedWords(page, vp))]) {
      ctx.fillRect(x0 - 2 * u, y0 - 2 * u, x1 - x0 + 4 * u, y1 - y0 + 4 * u);
    }
  }
  const [x0, y0, x1, y1] = px(target);
  ctx.beginPath();
  ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.max(10 * u, (x1 - x0) / 2 + 3 * u), Math.max(10 * u, (y1 - y0) / 2 + 3 * u), 0, 0, Math.PI * 2);
  for (const [w, color] of [[6, "#fff"], [3, reveal ? "#0f9d58" : "#e0243f"]]) {
    ctx.lineWidth = w * u;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  return canvas;
}
