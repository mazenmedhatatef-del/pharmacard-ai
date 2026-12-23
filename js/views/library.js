import { db, uid, deleteSubject, deleteDoc } from "../db.js";
import { icon, esc, modal, toast, confirmDialog, GLYPHS, COLORS, emptyState, daysUntil, plural, $ } from "../ui.js";
import { inspect } from "../pdf.js";
import { subjectsMap } from "./common.js";
import { go } from "../app.js";
import { isPhysio, isSchool, isDental, isBusiness } from "../profile.js";

const PHYSIO_PRESETS = [
  ["Anatomy", "bone"],
  ["Physiology", "heart"],
  ["Kinesiology", "pulse"],
  ["Biomechanics", "bone"],
  ["Exercise Therapy", "heart"],
  ["Electrotherapy", "flask"],
  ["Neuroanatomy", "microscope"],
  ["Orthopedics", "bone"],
  ["Pathology", "pulse"],
  ["Pharmacology", "pill"],
];
const DENTAL_PRESETS = [
  ["Dental Anatomy", "bone"],
  ["Oral Histology", "microscope"],
  ["Dental Materials", "flask"],
  ["Operative Dentistry", "target"],
  ["Prosthodontics", "bone"],
  ["Oral Pathology", "pulse"],
  ["Periodontology", "shield"],
  ["Endodontics", "zap"],
  ["Oral Surgery", "heart"],
  ["Pharmacology", "pill"],
];
const MED_PRESETS = [
  ["Pharmacology", "pill"],
  ["Pharmaceutics", "flask"],
  ["Pharmacognosy", "leaf"],
  ["Medicinal Chemistry", "dna"],
  ["Clinical Pharmacy", "heart"],
  ["Microbiology", "bug"],
  ["Physiology", "pulse"],
  ["Biochemistry", "microscope"],
];
const SCHOOL_PRESETS = [
  ["Physics", "zap"],
  ["Chemistry", "flask"],
  ["Biology", "dna"],
  ["Mathematics", "target"],
  ["Geology", "microscope"],
  ["Arabic", "file"],
  ["English", "file"],
  ["French", "file"],
  ["History", "calendar"],
  ["Geography", "folder"],
];
const BUSINESS_PRESETS = [
  ["Financial Accounting", "flask"],
  ["Cost Accounting", "file"],
  ["Finance", "pulse"],
  ["Marketing", "target"],
  ["Management", "case"],
  ["Human Resources", "award"],
  ["Microeconomics", "zap"],
  ["Macroeconomics", "library"],
  ["Business Statistics", "pulse"],
  ["Business Law", "shield"],
];
const PRESETS = isBusiness ? BUSINESS_PRESETS : isSchool ? SCHOOL_PRESETS : isDental ? DENTAL_PRESETS : isPhysio ? PHYSIO_PRESETS : MED_PRESETS;

export async function render(el) {
  const { list } = await subjectsMap();
  const [docs, qs, cards] = await Promise.all([db.all("docs"), db.all("questions"), db.all("cards")]);
  const count = (arr, id) => arr.filter((x) => x.subjectId === id).length;

  el.innerHTML = `<div class="page">
    <header class="page-head">
      <div><div class="eyebrow">Library</div><h1 class="h1" style="margin-top:6px">Your subjects</h1></div>
      <div class="actions"><button class="btn primary" id="add">${icon("plus")} New subject</button></div>
    </header>
    ${
      list.length
        ? `<div class="grid grid-auto">${list
            .map((s) => {
              const d = s.examDate ? daysUntil(s.examDate) : null;
              return `<a class="card interactive subject-card" href="#/subject/${s.id}" style="--c:${s.color}">
              <div class="row between"><div class="subject-glyph">${icon(s.glyph || "library", 22)}</div>
                ${d !== null && d >= 0 ? `<span class="badge ${d <= 7 ? "red" : d <= 21 ? "amber" : ""}">${icon("calendar", 12)} ${d}d</span>` : ""}</div>
              <div><div class="h3">${esc(s.name)}</div>
              <div class="small faint" style="margin-top:4px">${plural(count(docs, s.id), "lecture")} · ${count(qs, s.id)} Qs · ${count(cards, s.id)} cards</div></div>
            </a>`;
            })
            .join("")}</div>`
        : `<div class="card">${emptyState(
            "library",
            "Start with your subjects",
            "Add the subjects you're studying this term — then drop lecture PDFs into each one.",
            `<div class="chips" style="justify-content:center;margin-top:8px;max-width:560px">${PRESETS.slice(0, 8)
              .map((p) => `<button class="chip" data-preset="${p[0]}" aria-pressed="false">${icon(p[1], 16)} ${p[0]}</button>`)
              .join("")}</div>
             <button class="btn primary" id="addPresets" style="margin-top:12px" disabled>Add selected</button>`
          )}</div>`
    }
  </div>`;

  $("#add", el).onclick = async () => {
    const s = await subjectForm();
    if (s) go("subject/" + s.id);
  };
  const picks = new Set();
  el.querySelectorAll("[data-preset]").forEach((b) => {
    b.onclick = () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on);
      on ? picks.add(b.dataset.preset) : picks.delete(b.dataset.preset);
      $("#addPresets", el).disabled = !picks.size;
    };
  });
  const ap = $("#addPresets", el);
  if (ap)
    ap.onclick = async () => {
      let i = 0;
      for (const name of picks) {
        const p = PRESETS.find((x) => x[0] === name);
        await db.put("subjects", { id: uid(), name, glyph: p[1], color: COLORS[i % COLORS.length], order: i, examDate: null, createdAt: Date.now() });
        i++;
      }
      toast(`Added ${plural(picks.size, "subject")}`, "success");
      render(el);
    };
}

async function subjectForm(existing) {
  const s = existing || { name: "", glyph: "library", color: COLORS[0], examDate: "" };
  let glyph = s.glyph;
  let color = s.color;
  return modal({
    title: existing ? "Edit subject" : "New subject",
    body: `<div class="stack">
      <div class="field"><label for="sname">Name</label>
        <input class="input" id="sname" list="presetNames" value="${esc(s.name)}" placeholder="e.g. ${isBusiness ? "Marketing" : "Physiology"}" autocomplete="off">
        <datalist id="presetNames">${PRESETS.map((p) => `<option value="${p[0]}">`).join("")}</datalist></div>
      <div class="field"><label for="sexam">Exam date <span class="faint">(optional)</span></label>
        <input class="input" id="sexam" type="date" value="${s.examDate ? String(s.examDate).slice(0, 10) : ""}"></div>
      <div class="field"><span class="label">Icon</span><div class="chips" id="glyphs">${GLYPHS.map(
        (g) => `<button class="chip" data-g="${g}" aria-label="${g}" aria-pressed="${g === glyph}" style="width:44px;padding:0;justify-content:center">${icon(g, 18)}</button>`
      ).join("")}</div></div>
      <div class="field"><span class="label">Colour</span><div class="chips" id="colors">${COLORS.map(
        (c) => `<button class="chip" data-c="${c}" aria-label="Colour ${c}" aria-pressed="${c === color}" style="width:44px;padding:0;justify-content:center"><span class="dot" style="background:${c};width:18px;height:18px"></span></button>`
      ).join("")}</div></div>
    </div>`,
    onMount(root) {
      root.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => {
        glyph = b.dataset.g;
        root.querySelectorAll("[data-g]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      }));
      root.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => {
        color = b.dataset.c;
        root.querySelectorAll("[data-c]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      }));
      const n = root.querySelector("#sname");
      n.addEventListener("change", () => {
        const p = PRESETS.find((x) => x[0].toLowerCase() === n.value.trim().toLowerCase());
        if (p && !existing) {
          glyph = p[1];
          root.querySelectorAll("[data-g]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.g === glyph));
        }
      });
    },
    actions: [
      { label: "Cancel", kind: "ghost", value: () => null },
      {
        label: existing ? "Save" : "Create",
        kind: "primary",
        value: async (root) => {
          const name = root.querySelector("#sname").value.trim();
          if (!name) {
            root.querySelector("#sname").focus();
            toast("Give the subject a name", "error");
            return false;
          }
          const examDate = root.querySelector("#sexam").value || null;
          const all = await db.all("subjects");
          const obj = { ...(existing || { id: uid(), createdAt: Date.now(), order: all.length }), name, glyph, color, examDate };
          await db.put("subjects", obj);
          return obj;
        },
      },
    ],
  });
}

export async function renderSubject(el, [id]) {
  const s = await db.get("subjects", id);
  if (!s) return go("library");
  const docs = (await db.by("docs", "subjectId", id)).sort((a, b) => (a.order ?? a.addedAt) - (b.order ?? b.addedAt));
  const [qs, cards, cases] = await Promise.all([db.by("questions", "subjectId", id), db.by("cards", "subjectId", id), db.by("cases", "subjectId", id)]);
  const c = (arr, docId) => arr.filter((x) => x.docId === docId).length;
  const d = s.examDate ? daysUntil(s.examDate) : null;

  el.innerHTML = `<div class="page">
    <a href="#/library" class="btn ghost sm" style="margin-left:-12px;margin-bottom:12px">${icon("left", 16)} Library</a>
    <header class="page-head">
      <div class="row" style="gap:16px;align-items:center">
        <div class="subject-glyph" style="--c:${s.color};width:56px;height:56px;border-radius:18px">${icon(s.glyph || "library", 28)}</div>
        <div><h1 class="h1">${esc(s.name)}</h1>
        <div class="small faint" style="margin-top:4px">${plural(docs.length, "lecture")} · ${qs.length} questions · ${cards.length} cards · ${plural(cases.length, "case")}
        ${d !== null ? ` · <span style="color:${d <= 7 ? "var(--danger)" : "inherit"}">exam ${d >= 0 ? `in ${d} days` : "passed"}</span>` : ""}</div></div>
      </div>
      <div class="actions">
        <button class="btn" id="edit">${icon("edit", 16)} Edit</button>
        ${qs.length ? `<a class="btn" href="#/qbank/${id}">${icon("questions", 16)} Practice</a>` : ""}
        ${cards.length ? `<a class="btn primary" href="#/review/${id}">${icon("play", 16)} Review cards</a>` : ""}
      </div>
    </header>

    <label class="dropzone" id="drop" for="file">
      <div class="empty-icon" style="width:56px;height:56px;border-radius:18px;background:var(--primary-soft);color:var(--primary);display:grid;place-items:center">${icon("upload", 26)}</div>
      <div style="font-weight:650;color:var(--text)">Add your study notes (PDF)</div>
      <div class="small">Tap to choose from Files, or drag &amp; drop · multiple allowed</div>
      <input type="file" id="file" accept="application/pdf,.pdf" multiple class="sr-only">
    </label>
    <div id="uploading" class="stack-sm" style="margin-top:12px"></div>

    <div class="section">
      <div class="section-head"><h2 class="h2">Lectures</h2></div>
      ${
        docs.length
          ? `<div class="stack-sm">${docs
              .map(
                (doc) => `<div class="row" style="gap:8px">
            <a class="doc-row" href="#/doc/${doc.id}">
              <div class="doc-thumb">PDF</div>
              <div class="grow"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(doc.name)}</div>
                <div class="xs faint" style="margin-top:2px">${doc.pages} pages · ${(doc.size / 1048576).toFixed(1)} MB${doc.hasText ? "" : " · scanned"}</div>
                <div class="row wrap" style="gap:6px;margin-top:8px">
                  <span class="badge blue">${c(qs, doc.id)} MCQs</span><span class="badge teal">${c(cards, doc.id)} cards</span><span class="badge violet">${c(cases, doc.id)} cases</span>
                  ${doc.generatedPages?.length ? `<span class="badge">${doc.generatedPages.length}/${doc.pages} pages generated</span>` : ""}
                </div></div>
              ${icon("right", 18, 'style="color:var(--text-3)"')}
            </a>
            <button class="icon-btn" data-del="${doc.id}" aria-label="Delete ${esc(doc.name)}">${icon("trash", 18)}</button></div>`
              )
              .join("")}</div>`
          : `<p class="small faint">No lectures yet — add one above.</p>`
      }
    </div>
    <div class="section"><button class="btn danger sm" id="delSub">${icon("trash", 14)} Delete subject</button></div>
  </div>`;

  const input = $("#file", el);
  const drop = $("#drop", el);
  input.onchange = () => upload([...input.files]);
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    upload([...e.dataTransfer.files]);
  });

  async function upload(files) {
    if (!files.length) return;
    const host = $("#uploading", el);
    let ok = 0;
    for (const f of files) {
      // Feature 1 checks: only PDFs, not empty, has real text (the accuracy check needs the words)
      if (!/\.pdf$/i.test(f.name)) {
        toast(`${f.name}: this file type is not supported. Save your notes as PDF.`, "error", 6000);
        continue;
      }
      if (!f.size) {
        toast(`${f.name}: the file is empty.`, "error", 6000);
        continue;
      }
      const row = document.createElement("div");
      row.className = "doc-row";
      row.innerHTML = `<div class="doc-thumb shimmer"></div><div class="grow"><b>${esc(f.name)}</b><div class="xs faint">Reading pages…</div></div>${icon("reset", 18, 'class="spin"')}`;
      host.appendChild(row);
      try {
        const meta = await inspect(f);
        if (!meta.hasText) throw new Error("no text found (too short or a scanned picture). Use notes with typed text.");
        const docId = uid();
        await db.put("blobs", { id: docId, blob: f });
        await db.put("docs", {
          id: docId,
          subjectId: id,
          name: f.name.replace(/\.pdf$/i, ""),
          pages: meta.pages,
          hasText: meta.hasText,
          size: f.size,
          addedAt: Date.now(),
          lastPage: 1,
          generatedPages: [],
        });
        ok++;
      } catch (e) {
        console.error(e);
        toast(`Couldn't read ${f.name}: ${e.message}`, "error", 5000);
      }
      row.remove();
    }
    if (ok) {
      toast(`Added ${plural(ok, "lecture")}`, "success");
      await renderSubject(el, [id]);
    }
  }

  $("#edit", el).onclick = async () => {
    if (await subjectForm(s)) renderSubject(el, [id]);
  };
  $("#delSub", el).onclick = async () => {
    if (await confirmDialog(`Delete ${s.name}?`, "This removes the subject, its PDFs and every question, card and case generated from them. This can't be undone.")) {
      await deleteSubject(id);
      toast("Subject deleted");
      go("library");
    }
  };
  el.querySelectorAll("[data-del]").forEach(
    (b) =>
      (b.onclick = async () => {
        const doc = docs.find((x) => x.id === b.dataset.del);
        if (await confirmDialog(`Delete "${doc.name}"?`, "The PDF and all questions, cards and cases made from it will be removed. This can't be undone.")) {
          await deleteDoc(doc.id);
          toast("Lecture deleted");
          renderSubject(el, [id]);
        }
      })
  );
}
