// PDF loading, rendering and text extraction via Mozilla pdf.js (loaded lazily from CDN, cached offline by the SW).

const PDFJS_VER = "4.10.38";
// legacy build = polyfilled, so it also runs on older iPadOS/Safari (the modern build needs iPadOS 17.4+)
const BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VER}/legacy/build/`;
let lib;

export async function pdfjs() {
  if (lib) return lib;
  lib = await import(/* @vite-ignore */ BASE + "pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = BASE + "pdf.worker.min.mjs";
  return lib;
}

export async function openPdf(blob) {
  const p = await pdfjs();
  const data = new Uint8Array(await blob.arrayBuffer());
  return p.getDocument({ data, isEvalSupported: false }).promise;
}

/** Plain text of one page, lines rebuilt from text item positions. */
export async function pageText(doc, n) {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  let out = "";
  let lastY = null;
  for (const it of tc.items) {
    if (!("str" in it)) continue;
    const y = it.transform?.[5];
    if (lastY !== null && Math.abs(y - lastY) > 2) out += "\n";
    else if (out && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
    out += it.str;
    lastY = y;
  }
  return out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Render a page to a JPEG (base64, no prefix) — used for scanned or diagram-heavy pages. */
export async function pageImage(doc, n, maxW = 1400) {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const scale = Math.min(2.2, maxW / v1.width);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const url = canvas.toDataURL("image/jpeg", 0.82);
  canvas.width = canvas.height = 0;
  return url.split(",")[1];
}

/** Render a page into a given canvas element, sized to cssWidth. */
export async function renderInto(doc, n, canvas, cssWidth) {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const scale = (cssWidth / v1.width) * dpr;
  const vp = page.getViewport({ scale });
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  const task = page.render({ canvasContext: canvas.getContext("2d"), viewport: vp });
  await task.promise;
  return task;
}

export async function pageSize(doc, n = 1) {
  const page = await doc.getPage(n);
  const v = page.getViewport({ scale: 1 });
  return { w: v.width, h: v.height };
}

/** Quick metadata for a freshly added file. */
export async function inspect(blob) {
  const doc = await openPdf(blob);
  const pages = doc.numPages;
  let sample = "";
  for (let i = 1; i <= Math.min(3, pages); i++) sample += (await pageText(doc, i)) + "\n";
  doc.destroy();
  return { pages, hasText: sample.trim().length >= 100 };
}
