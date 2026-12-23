import { db, dayKey } from "../db.js";
import { openPdf } from "../pdf.js";
import { figureCanvas } from "../figure.js";

/** Shows practical pictures; keeps each lecture's PDF open until close(). */
export function figureViewer() {
  const pdfs = new Map(); // docId -> Promise<pdf>
  let last = {}; // the quiz re-draws on every tap: reuse the picture instead of flickering
  const open = (docId) => {
    if (!pdfs.has(docId))
      pdfs.set(
        docId,
        db.get("blobs", docId).then((row) => {
          if (!row) throw new Error("The PDF for this picture isn't on this device.");
          return openPdf(row.blob);
        })
      );
    return pdfs.get(docId);
  };
  return {
    async show(host, q, reveal) {
      const k = `${q.id}|${reveal}|${host.clientWidth}`;
      if (last.k === k) return host.replaceChildren(last.canvas);
      try {
        const canvas = await figureCanvas(await open(q.docId), q, { reveal, maxW: host.clientWidth || 720, maxH: Math.max(240, innerHeight * 0.48) });
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", "Picture with one marked structure");
        if (!host.isConnected) return;
        last = { k, canvas };
        host.replaceChildren(canvas);
      } catch (e) {
        host.textContent = e.message;
      }
    },
    close() {
      pdfs.forEach((p) => p.then((d) => d.destroy(), () => {}));
      pdfs.clear();
    },
  };
}

export async function subjectsMap() {
  const list = await db.all("subjects");
  list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
  return { list, map: Object.fromEntries(list.map((s) => [s.id, s])) };
}

export async function docsMap() {
  const list = await db.all("docs");
  return { list, map: Object.fromEntries(list.map((d) => [d.id, d])) };
}

/** Aggregate the activity log by day. */
export async function activity() {
  const rows = await db.all("log");
  const byDay = {};
  for (const r of rows) {
    const d = (byDay[r.day] ||= { items: 0, correct: 0, graded: 0, seconds: 0, mcq: 0, mcqCorrect: 0, cards: 0 });
    d.seconds += r.seconds || 0;
    if (r.type === "focus") continue;
    d.items += r.count || 0;
    if (r.type === "mcq" || r.type === "case") {
      d.mcq += r.count || 0;
      d.mcqCorrect += r.correct || 0;
    }
    if (r.type === "card") d.cards += r.count || 0;
  }
  return { rows, byDay };
}

export function streak(byDay) {
  let n = 0;
  const d = new Date();
  if (!byDay[dayKey(d)]?.items) d.setDate(d.getDate() - 1); // today not started yet doesn't break it
  while (byDay[dayKey(d)]?.items) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function heatmapHTML(byDay, weeks = 22) {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - (weeks * 7 - 1));
  // align start to Monday so rows are weekdays
  while (start.getDay() !== 1) start.setDate(start.getDate() - 1);
  const cells = [];
  const d = new Date(start);
  while (d <= end) {
    const v = byDay[dayKey(d)]?.items || 0;
    const l = v === 0 ? 0 : v < 15 ? 1 : v < 40 ? 2 : v < 90 ? 3 : 4;
    cells.push(`<i data-l="${l}" title="${dayKey(d)}: ${v} items"></i>`);
    d.setDate(d.getDate() + 1);
  }
  return `<div class="heatmap" role="img" aria-label="Study activity over the last ${weeks} weeks">${cells.join("")}</div>`;
}

export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Late night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Feature 3: show the accuracy check (js/check.js) that was done when the item was made. */
export function checkHtml(item) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  if (!Array.isArray(item.check)) return `<div class="acc bad"><p>⚠ Not checked against your notes. Check your notes or ask a professional.</p></div>`;
  if (!item.check.length) return `<div class="acc ok"><p>✔ Found in your notes: "${esc(item.quote)}"</p></div>`;
  return `<div class="acc bad">${item.check.map((p) => `<p>⚠ ${esc(p)}</p>`).join("")}<p>Check your notes or ask a professional.</p></div>`;
}
