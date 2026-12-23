import { db, uid, settings } from "../db.js";
import { icon, esc, toast, $, plural, rich } from "../ui.js";
import { openPdf, renderInto, pageSize, pageText } from "../pdf.js";
import { buildChunks, generateChunk, askLecture } from "../ai.js";
import { newCardState } from "../fsrs.js";
import { PROFILE } from "../profile.js";
import { go, session } from "../app.js";

// Items per page. Study notes are full pages of text (BigNotes counted lecture slides), so more per page.
// Standard on one page = 5 MCQs + 5 cards: the 10 answers the project asks us to check.
const DENSITY = {
  light: { essay: 0.3, practical: 2, mcq: 3, card: 3, casePer: 12, label: "Light" },
  standard: { essay: 0.6, practical: 4, mcq: 5, card: 5, casePer: 7, label: "Standard" },
  deep: { essay: 1, practical: 6, mcq: 8, card: 8, casePer: 4, label: "Deep" },
};

// "Identify the marked structure" repeats on purpose, so the answer is part of the identity
const figKey = (q) => `${q.page}|${q.stem}|${q.options[q.answerIndex].text}`.toLowerCase();

export async function render(el, [id]) {
  const doc = await db.get("docs", id);
  if (!doc) return go("library");
  const subject = await db.get("subjects", doc.subjectId);
  const blobRow = await db.get("blobs", id);
  if (!blobRow) {
    el.innerHTML = `<div class="page"><div class="callout warn">${icon("alert")}<div>The PDF file for this lecture is missing on this device.</div></div></div>`;
    return;
  }

  const st = settings.get();
  const state = {
    zoom: 1,
    dim: localStorage.getItem("pharmacard.dim") === "1",
    current: doc.lastPage || 1,
    from: doc.lastPage || 1,
    to: Math.min(doc.pages, (doc.lastPage || 1) + 4),
    types: { notes: false, mcqs: true, flashcards: true, cases: false, practical: false, essays: false }, // the project: MCQs + flashcards only
    density: "standard",
    images: "auto",
    focus: "",
    running: false,
    abort: null,
    tab: "gen",
    chat: [],
    asking: false,
  };
  const textCache = new Map();

  el.innerHTML = `<div class="reader ${state.dim ? "dim" : ""}" id="reader">
    <section class="reader-pane">
      <div class="reader-bar">
        <a class="icon-btn" href="#/subject/${doc.subjectId}" aria-label="Back to ${esc(subject?.name || "subject")}">${icon("left")}</a>
        <div class="grow" style="min-width:0">
          <div style="font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(doc.name)}</div>
          <div class="xs faint tabular" id="pind">Page ${state.current} of ${doc.pages}</div>
        </div>
        <button class="icon-btn" id="zout" aria-label="Zoom out">${icon("zoomOut")}</button>
        <button class="icon-btn" id="zin" aria-label="Zoom in">${icon("zoomIn")}</button>
        <button class="btn primary sm sheet-toggle" id="sheet" aria-controls="panel">${icon("sparkles", 16)} Generate</button>
        <button class="icon-btn ${state.dim ? "active" : ""}" id="dim" aria-label="Night reading" aria-pressed="${state.dim}">${icon("moon")}</button>
      </div>
      <div class="reader-scroll" id="scroll"></div>
    </section>
    <aside class="gen-panel" id="panel" aria-label="Generate study material"></aside>
  </div>`;

  // ---------- PDF ----------
  const scroll = $("#scroll", el);
  let pdf;
  try {
    pdf = await openPdf(blobRow.blob);
  } catch (e) {
    scroll.innerHTML = `<div class="callout warn" style="max-width:520px">${icon("alert")}<div>Couldn't open this PDF. ${esc(e.message)}<br><span class="faint">The PDF engine loads from the internet the first time — make sure you're online once.</span></div></div>`;
    renderPanel();
    return;
  }
  const size = await pageSize(pdf, 1);
  const ratio = size.h / size.w;
  const rendered = new Map(); // page -> {task}
  const pageEls = [];

  function cssWidth() {
    const avail = scroll.clientWidth - 48;
    return Math.max(280, Math.min(avail, 980) * state.zoom);
  }
  function layout() {
    const w = cssWidth();
    pageEls.forEach((p) => {
      p.style.width = w + "px";
      p.style.height = w * (p._ratio || ratio) + "px";
    });
  }

  for (let n = 1; n <= doc.pages; n++) {
    const p = document.createElement("div");
    p.className = "pdf-page";
    p.dataset.n = n;
    p.innerHTML = `<span class="pnum">${n}</span>`;
    scroll.appendChild(p);
    pageEls.push(p);
  }
  layout();

  async function draw(p) {
    const n = +p.dataset.n;
    if (rendered.has(n)) return;
    const canvas = document.createElement("canvas");
    p.prepend(canvas);
    rendered.set(n, { canvas });
    try {
      const pg = await pdf.getPage(n);
      const v = pg.getViewport({ scale: 1 });
      p._ratio = v.height / v.width;
      p.style.height = cssWidth() * p._ratio + "px";
      const task = await renderInto(pdf, n, canvas, cssWidth());
      const r = rendered.get(n);
      if (r) r.task = task;
    } catch (e) {
      if (e?.name !== "RenderingCancelledException") console.warn(e);
    }
  }
  function undraw(n) {
    const r = rendered.get(n);
    if (!r) return;
    try {
      r.task?.cancel?.();
    } catch {}
    r.canvas.width = r.canvas.height = 0;
    r.canvas.remove();
    rendered.delete(n);
  }
  function redrawAll() {
    [...rendered.keys()].forEach(undraw);
    layout();
    pageEls.forEach((p) => {
      const r = p.getBoundingClientRect();
      const sr = scroll.getBoundingClientRect();
      if (r.bottom > sr.top - 800 && r.top < sr.bottom + 800) draw(p);
    });
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const n = +e.target.dataset.n;
        if (e.isIntersecting) draw(e.target);
        else if (rendered.size > 10) undraw(n); // keep memory low on iPad
      }
    },
    { root: scroll, rootMargin: "900px 0px" }
  );
  pageEls.forEach((p) => io.observe(p));

  // Current page tracker
  let saveTimer;
  const curObs = new IntersectionObserver(
    (entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!vis) return;
      state.current = +vis.target.dataset.n;
      $("#pind", el).textContent = `Page ${state.current} of ${doc.pages}`;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => db.put("docs", { ...doc, lastPage: state.current }), 800);
    },
    { root: scroll, threshold: [0.35, 0.6] }
  );
  pageEls.forEach((p) => curObs.observe(p));

  // Jump to last page
  requestAnimationFrame(() => jump(doc.lastPage || 1));

  $("#zin", el).onclick = () => {
    state.zoom = Math.min(2.5, state.zoom + 0.2);
    const cur = state.current;
    redrawAll();
    jump(cur);
  };
  $("#zout", el).onclick = () => {
    state.zoom = Math.max(0.5, state.zoom - 0.2);
    const cur = state.current;
    redrawAll();
    jump(cur);
  };
  $("#dim", el).onclick = (e) => {
    state.dim = !state.dim;
    localStorage.setItem("pharmacard.dim", state.dim ? "1" : "0");
    $("#reader", el).classList.toggle("dim", state.dim);
    e.currentTarget.classList.toggle("active", state.dim);
    e.currentTarget.setAttribute("aria-pressed", state.dim);
  };
  const openSheet = (tab) => {
    const r = $("#reader", el);
    const same = state.tab === tab && r.classList.contains("sheet-open");
    if (state.tab !== tab) {
      state.tab = tab;
      renderPanel();
    }
    r.classList.toggle("sheet-open", !same);
  };
  $("#sheet", el).onclick = () => openSheet("gen");
  scroll.addEventListener("pointerdown", () => $("#reader", el).classList.remove("sheet-open"));

  let resizeT;
  const onResize = () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(redrawAll, 250);
  };
  window.addEventListener("resize", onResize);

  function jump(n, smooth = false) {
    const p = pageEls[n - 1];
    if (p) scroll.scrollTo({ top: p.offsetTop - 24, behavior: smooth ? "smooth" : "auto" });
  }

  function markRange() {
    pageEls.forEach((p) => p.classList.toggle("selected", +p.dataset.n >= state.from && +p.dataset.n <= state.to));
  }

  // ---------- Generate panel ----------
  function estimate() {
    const n = state.to - state.from + 1;
    const d = DENSITY[state.density];
    return {
      mcqs: state.types.mcqs ? Math.max(1, Math.round(n * d.mcq)) : 0,
      flashcards: state.types.flashcards ? Math.max(1, Math.round(n * d.card)) : 0,
      cases: state.types.cases ? Math.max(1, Math.round(n / d.casePer)) : 0,
      notes: state.types.notes ? Math.max(1, Math.ceil(n / 8)) : 0,
      practical: state.types.practical ? n * d.practical : 0,
      essays: state.types.essays ? Math.max(1, Math.round(n * d.essay)) : 0,
    };
  }

  function firstUngenerated() {
    const done = new Set(doc.generatedPages || []);
    let a = 1;
    while (a <= doc.pages && done.has(a)) a++;
    if (a > doc.pages) return null;
    let b = a;
    while (b + 1 <= doc.pages && !done.has(b + 1) && b - a < 9) b++;
    return [a, b];
  }

  const tabsHTML = () => ""; // BigNotes had an "Ask AI tutor" tab here: removed, the project allows 3 features only
  function bindTabs(panel) {
    panel.querySelectorAll("[data-tab]").forEach(
      (b) =>
        (b.onclick = () => {
          state.tab = b.dataset.tab;
          renderPanel();
        })
    );
  }

  async function lectureContext() {
    // whole lecture if it fits, otherwise a window around the current page
    const order = [];
    for (let d = 0; d < doc.pages; d++) {
      const a = state.current - d,
        b = state.current + d;
      if (d === 0) order.push(state.current);
      else {
        if (a >= 1) order.push(a);
        if (b <= doc.pages) order.push(b);
      }
    }
    const out = [];
    let chars = 0;
    for (const n of order) {
      if (!textCache.has(n)) textCache.set(n, pdf ? await pageText(pdf, n) : "");
      const t = textCache.get(n);
      if (chars + t.length > 60000) break;
      out.push({ page: n, text: t });
      chars += t.length;
    }
    return out.sort((x, y) => x.page - y.page);
  }

  function renderAsk() {
    const panel = $("#panel", el);
    const sugg = [
      `Explain page ${state.current} simply`,
      "What's high-yield in this lecture?",
      `Quiz me on page ${state.current}`,
      "Compare the most confusing concepts here",
      `اشرحلي صفحة ${state.current} بالعربي`,
    ];
    panel.innerHTML = `${tabsHTML()}
      <div><h2 class="h2">Ask about this lecture</h2>
      <p class="small faint" style="margin-top:4px">Answers come from the PDF with page references. You're on page ${state.current}.</p></div>
      <div class="chat" id="chat">${
        state.chat.length
          ? state.chat.map((m) => `<div class="bubble ${m.role === "user" ? "me" : "ai"}" ${/[\u0600-\u06FF]/.test(m.text) ? 'dir="auto"' : ""}>${m.role === "user" ? esc(m.text) : rich(m.text)}</div>`).join("")
          : `<div class="chips">${sugg.map((q) => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>`
      }${state.asking ? `<div class="bubble ai shimmer" style="width:70%;height:64px"></div>` : ""}</div>
      <form class="chat-input" id="askForm">
        <input class="input grow" id="askIn" placeholder="Ask anything — English or عربي" autocomplete="off" ${state.asking ? "disabled" : ""}>
        <button class="btn primary" type="submit" aria-label="Send" ${state.asking ? "disabled" : ""}>${icon("arrow", 18)}</button>
      </form>
      ${state.chat.length ? `<button class="btn ghost sm" id="clearChat" style="align-self:flex-start">${icon("reset", 14)} New chat</button>` : ""}`;
    bindTabs(panel);
    panel.scrollTop = panel.scrollHeight;
    const send = async (q) => {
      q = q.trim();
      if (!q || state.asking) return;
      state.chat.push({ role: "user", text: q });
      state.asking = true;
      renderAsk();
      try {
        const context = await lectureContext();
        const ans = await askLecture({ docName: doc.name, context, history: state.chat.slice(0, -1), question: q, lang: /[\u0600-\u06FF]/.test(q) ? "ar" : "en" });
        state.chat.push({ role: "model", text: ans });
      } catch (e) {
        state.chat.push({ role: "model", text: "⚠️ " + e.message });
      }
      state.asking = false;
      if (state.tab === "ask") renderAsk();
      setTimeout(() => $("#askIn", el)?.focus(), 50);
    };
    $("#askForm", panel).onsubmit = (e) => {
      e.preventDefault();
      send($("#askIn", panel).value);
    };
    panel.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => send(b.dataset.q)));
    const cc = $("#clearChat", panel);
    if (cc) cc.onclick = () => ((state.chat = []), renderAsk());
  }

  async function renderPanel() {
    if (state.tab === "ask") return renderAsk();
    const hasKey = !!settings.get().apiKey;
    const [qs, cards, cases, notes] = await Promise.all([db.by("questions", "docId", id), db.by("cards", "docId", id), db.by("cases", "docId", id), db.by("notes", "docId", id)]);
    const est = estimate();
    const ung = firstUngenerated();
    const panel = $("#panel", el);
    panel.innerHTML = `${tabsHTML()}
      <div>
        <div class="eyebrow" style="color:var(--primary)">${icon("sparkles", 14, 'style="display:inline;vertical-align:-2px"')} AI study builder</div>
        <h2 class="h2" style="margin-top:4px">Generate from pages</h2>
        <p class="small faint" style="margin-top:4px">Notes and questions are written only from what's on these pages, with page references.</p>
      </div>
      ${
        hasKey
          ? ""
          : PROFILE.demo
            ? `<div class="callout">${icon("sparkles")}<div><b>Live AI writing is switched on during the presentation.</b> The questions, cards, problems and notes for this lesson were already written by it, so open them from the Question bank, Flashcards or Notes.</div></div>`
            : `<div class="callout warn">${icon("key")}<div><b>One-time setup:</b> add your free Gemini key to start generating. <a href="#/settings" style="color:var(--primary);font-weight:600">Open Settings →</a></div></div>`
      }
      <div class="stack-sm">
        <span class="label">Pages</span>
        <div class="row">
          <div class="field grow"><label class="xs faint" for="pfrom">From</label><input class="input tabular" id="pfrom" type="number" inputmode="numeric" min="1" max="${doc.pages}" value="${state.from}"></div>
          <div class="field grow"><label class="xs faint" for="pto">To</label><input class="input tabular" id="pto" type="number" inputmode="numeric" min="1" max="${doc.pages}" value="${state.to}"></div>
        </div>
        <div class="chips">
          <button class="chip" data-range="cur">This page</button>
          <button class="chip" data-range="next">Next 5</button>
          ${ung ? `<button class="chip" data-range="ung">New: p${ung[0]}–${ung[1]}</button>` : ""}
          <button class="chip" data-range="all">All ${doc.pages}</button>
        </div>
        ${state.to - state.from + 1 > 25 ? `<p class="xs" style="color:var(--warning)">Large range — this will run in ${Math.ceil((state.to - state.from + 1) / 8)} batches and may hit the free-tier minute limit (it waits automatically).</p>` : ""}
      </div>
      <div class="stack-sm">
        <span class="label">Make</span>
        <div class="type-toggle" style="grid-template-columns:repeat(auto-fit,minmax(88px,1fr))">
          <button data-type="mcqs" aria-pressed="${state.types.mcqs}">${icon("questions", 22)}MCQs</button>
          <button data-type="flashcards" aria-pressed="${state.types.flashcards}">${icon("cards", 22)}Flashcards</button>
        </div>
      </div>
      <div class="stack-sm">
        <span class="label">Depth</span>
        <div class="segmented" role="group" aria-label="Depth">${Object.entries(DENSITY)
          .map(([k, v]) => `<button data-den="${k}" aria-pressed="${state.density === k}">${v.label}</button>`)
          .join("")}</div>
        ${state.types.practical ? `<p class="xs faint">Practical: questions on the pictures in these pages, with the labels covered. Pick the pages that have pictures; it uses more quota.</p>` : ""}
        <p class="xs faint tabular">≈ ${[est.mcqs && `${est.mcqs} MCQs`, est.flashcards && `${est.flashcards} cards`, est.cases && plural(est.cases, "case"), est.notes && plural(est.notes, "notes sheet"), est.practical && `up to ${est.practical} practical`, est.essays && `${est.essays} essay`].filter(Boolean).join(" · ") || "nothing selected"}</p>
      </div>
      <div class="row between">
        <div><div class="label">Read diagrams &amp; images</div><div class="xs faint">Sends page pictures too (slower, uses more quota)</div></div>
        <label class="switch"><input type="checkbox" id="imgs" ${state.images === "always" ? "checked" : ""} aria-label="Read diagrams and images"><span></span></label>
      </div>
      <div class="field">
        <label for="focus">Focus <span class="faint">(optional)</span></label>
        <input class="input" id="focus" value="${esc(state.focus)}" placeholder="e.g. mechanisms & side effects, skip history">
      </div>
      <div id="genbox">
        <button class="btn primary lg block" id="gen" ${!hasKey || !(est.mcqs + est.flashcards + est.cases + est.notes + est.practical + est.essays) ? "disabled" : ""}>${icon("sparkles")} Generate</button>
      </div>
      <div class="divider" style="margin:4px 0"></div>
      <div class="stack-sm">
        <span class="label">From this lecture</span>
        <div class="grid" style="gap:8px;grid-template-columns:repeat(2,1fr)">
          <a class="card interactive" style="padding:12px;text-align:center" href="#/qbank/${doc.subjectId}/${id}"><div class="stat-value" style="font-size:1.3rem">${qs.length}</div><div class="xs faint">MCQs</div></a>
          <a class="card interactive" style="padding:12px;text-align:center" href="#/cards/${doc.subjectId}/${id}"><div class="stat-value" style="font-size:1.3rem">${cards.length}</div><div class="xs faint">Cards</div></a>
        </div>
        ${qs.length ? `<button class="btn block" id="quizDoc">${icon("play", 16)} Quiz this lecture</button>` : ""}
      </div>`;
    markRange();
    bindTabs(panel);

    const clampP = (v) => Math.max(1, Math.min(doc.pages, parseInt(v) || 1));
    $("#pfrom", panel).onchange = (e) => {
      state.from = clampP(e.target.value);
      if (state.to < state.from) state.to = state.from;
      renderPanel();
    };
    $("#pto", panel).onchange = (e) => {
      state.to = clampP(e.target.value);
      if (state.to < state.from) state.from = state.to;
      renderPanel();
    };
    panel.querySelectorAll("[data-range]").forEach(
      (b) =>
        (b.onclick = () => {
          const r = b.dataset.range;
          if (r === "cur") state.from = state.to = state.current;
          if (r === "next") [state.from, state.to] = [state.current, Math.min(doc.pages, state.current + 4)];
          if (r === "ung") [state.from, state.to] = firstUngenerated();
          if (r === "all") [state.from, state.to] = [1, doc.pages];
          renderPanel();
          jump(state.from, true);
        })
    );
    panel.querySelectorAll("[data-type]").forEach(
      (b) =>
        (b.onclick = () => {
          state.types[b.dataset.type] = !state.types[b.dataset.type];
          renderPanel();
        })
    );
    panel.querySelectorAll("[data-den]").forEach(
      (b) =>
        (b.onclick = () => {
          state.density = b.dataset.den;
          renderPanel();
        })
    );
    $("#imgs", panel).onchange = (e) => (state.images = e.target.checked ? "always" : "auto");
    $("#focus", panel).oninput = (e) => (state.focus = e.target.value);
    $("#gen", panel).onclick = runGenerate;
    const qd = $("#quizDoc", panel);
    if (qd)
      qd.onclick = () => {
        session.quiz = { subjectId: doc.subjectId, docId: id, mode: "tutor", count: 20, filter: "smart" };
        go("quiz");
      };
  }

  async function runGenerate() {
    if (state.running) return;
    state.running = true;
    const box = $("#genbox", el);
    const want = estimate();
    const totals = { mcqs: 0, flashcards: 0, cases: 0, notes: 0, practical: 0, essays: 0 };
    const practicalIds = [];
    const mcqIds = [];
    const essayIds = [];
    state.abort = new AbortController();
    const setStatus = (html, pctDone) => {
      box.innerHTML = `<div class="card flat" style="padding:16px">
        <div class="row" style="gap:10px">${icon("reset", 18, 'class="spin" style="color:var(--primary)"')}<div class="grow small" style="font-weight:600">${html}</div></div>
        <div class="bar" style="margin-top:12px"><i style="width:${pctDone}%"></i></div>
        <div class="row between xs faint" style="margin-top:8px"><span class="tabular">${totals.mcqs} MCQs · ${totals.flashcards} cards · ${totals.cases} cases${want.practical ? ` · ${totals.practical} practical` : ""}${want.essays ? ` · ${totals.essays} essay` : ""}</span>
        <button class="btn ghost sm" id="cancel">Stop</button></div></div>`;
      $("#cancel", box).onclick = () => state.abort.abort();
    };
    setStatus("Reading pages…", 3);
    const doneTypes = [];
    try {
      const textTypes = want.essays + want.mcqs + want.flashcards + want.cases + want.notes;
      const chunks = textTypes ? await buildChunks(pdf, state.from, state.to, { images: state.images }) : [];
      const totalChars = chunks.reduce((a, c) => a + c.chars, 0) || 1;
      const genPages = new Set(doc.generatedPages || []);
      const existingStems = new Set((await db.by("questions", "docId", id)).map((q) => q.stem.trim().toLowerCase()));
      let carry = { cases: 0 };
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const share = ch.chars / totalChars;
        // distribute counts by content weight; cases accumulate fractional share
        carry.cases += want.cases * share;
        const w = {
          mcqs: want.mcqs ? Math.max(1, Math.round(want.mcqs * share)) : 0,
          flashcards: want.flashcards ? Math.max(1, Math.round(want.flashcards * share)) : 0,
          cases: 0,
          notes: want.notes ? 1 : 0,
          essays: want.essays ? Math.max(1, Math.round(want.essays * share)) : 0,
        };
        if (want.cases && (carry.cases >= 0.6 || (i === chunks.length - 1 && totals.cases === 0))) {
          w.cases = Math.max(1, Math.round(carry.cases));
          carry.cases = 0;
        }
        setStatus(`Writing batch ${i + 1} of ${chunks.length} · pages ${ch.pages[0]}–${ch.pages.at(-1)}`, 5 + (i / chunks.length) * 90);
        const out = await generateChunk(ch, w, {
          focus: state.focus,
          docName: doc.name,
          signal: state.abort.signal,
          onWait: (s) => setStatus(`Free-tier pause — continuing in ${s}s…`, 5 + (i / chunks.length) * 90),
        });
        const base = { docId: id, subjectId: doc.subjectId, createdAt: Date.now() };
        const fixPage = (p) => (ch.pages.includes(p) ? p : ch.pages[0]);
        const qsNew = [...out.mcqs, ...out.essays]
          .filter((q) => !existingStems.has(q.stem.trim().toLowerCase()))
          .map((q) => ({ ...base, id: uid(), ...q, page: fixPage(q.page), stats: { attempts: 0, correct: 0, lastWrong: false, lastAt: 0 }, flagged: false }));
        qsNew.forEach((q) => existingStems.add(q.stem.trim().toLowerCase()));
        const cardsNew = out.flashcards.map((c) => ({ ...base, id: uid(), ...c, page: fixPage(c.page), srs: newCardState(), suspended: false }));
        const casesNew = out.cases.map((c) => ({ ...base, id: uid(), ...c, page: fixPage(c.page), attempts: 0, best: null }));
        if (qsNew.length) await db.putMany("questions", qsNew);
        if (cardsNew.length) await db.putMany("cards", cardsNew);
        if (casesNew.length) await db.putMany("cases", casesNew);
        const notesNew = out.notes.map((n) => ({ ...base, id: uid(), ...n, pageFrom: ch.pages[0], pageTo: ch.pages.at(-1) }));
        if (notesNew.length) {
          // regenerating the same pages replaces the old sheet instead of duplicating it
          const old = (await db.by("notes", "docId", id)).filter((n) => n.pageFrom === ch.pages[0] && n.pageTo === ch.pages.at(-1));
          if (old.length) await db.delMany("notes", old.map((n) => n.id));
          await db.putMany("notes", notesNew);
        }
        totals.notes += notesNew.length;
        qsNew.forEach((q) => (q.essay ? essayIds : mcqIds).push(q.id));
        totals.mcqs = mcqIds.length;
        totals.essays = essayIds.length;
        totals.flashcards += cardsNew.length;
        totals.cases += casesNew.length;
        ch.pages.forEach((p) => genPages.add(p));
        doc.generatedPages = [...genPages].sort((a, b) => a - b);
        await db.put("docs", { ...doc, lastPage: state.current });
      }
      if (want.practical) {
        setStatus("Looking at the pictures…", 5);
        const pics = await buildChunks(pdf, state.from, state.to, { images: "always", maxPages: 4 });
        const seen = new Set((await db.by("questions", "docId", id)).filter((q) => q.fig).map(figKey));
        for (let i = 0; i < pics.length; i++) {
          const ch = pics[i];
          const at = 5 + (i / pics.length) * 90;
          setStatus(`Practical ${i + 1} of ${pics.length} · pages ${ch.pages[0]}–${ch.pages.at(-1)}`, at);
          const out = await generateChunk(ch, { practical: ch.pages.length * DENSITY[state.density].practical }, {
            focus: state.focus,
            docName: doc.name,
            signal: state.abort.signal,
            onWait: (s) => setStatus(`Free-tier pause — continuing in ${s}s…`, at),
          });
          const fresh = out.practical
            .filter((q) => !seen.has(figKey(q)) && seen.add(figKey(q)))
            .map((q) => ({ docId: id, subjectId: doc.subjectId, createdAt: Date.now(), id: uid(), ...q, stats: { attempts: 0, correct: 0, lastWrong: false, lastAt: 0 }, flagged: false }));
          if (fresh.length) await db.putMany("questions", fresh);
          practicalIds.push(...fresh.map((q) => q.id));
          totals.practical += fresh.length;
        }
        if (!totals.practical) toast("No new picture questions came out of these pages. Try pages with clear pictures.", "info", 6000);
      }
      doneTypes.push("ok");
    } catch (e) {
      if (e.name === "AbortError") toast("Stopped. Everything generated so far is saved.");
      else toast(e.message, "error", 6000);
    }
    state.running = false;
    await renderPanel();
    const sum = totals.mcqs + totals.flashcards + totals.cases + totals.notes + totals.practical + totals.essays;
    if (sum) {
      const res = document.createElement("div");
      res.className = "card flat";
      res.style.cssText = "padding:16px;border-color:color-mix(in srgb,var(--success) 40%,transparent);background:var(--success-soft)";
      res.innerHTML = `<div class="row" style="gap:10px;align-items:flex-start">${icon("check", 20, 'style="color:var(--success);flex:none"')}
        <div class="grow"><b>Done — ${[totals.mcqs && `${totals.mcqs} MCQs`, totals.flashcards && `${totals.flashcards} cards`, totals.cases && plural(totals.cases, "case"), totals.notes && plural(totals.notes, "notes sheet"), totals.practical && `${totals.practical} practical`, totals.essays && `${totals.essays} essay`].filter(Boolean).join(", ")}</b>
        <div class="row wrap" style="gap:8px;margin-top:10px">
          ${totals.practical ? `<button class="btn sm primary" id="tryPics">Start practical</button>` : ""}
          ${totals.essays ? `<button class="btn sm primary" id="tryEssay">Start essay</button>` : ""}
          ${totals.mcqs ? `<button class="btn sm primary" id="tryNow">Quiz them now</button>` : ""}
          ${totals.flashcards ? `<a class="btn sm" href="#/review/${doc.subjectId}">Review cards</a>` : ""}
        </div></div></div>`;
      $("#genbox", el).prepend(res);
      for (const [sel, ids] of [["#tryPics", practicalIds], ["#tryEssay", essayIds], ["#tryNow", mcqIds]]) {
        const b = $(sel, el);
        if (b)
          b.onclick = () => {
            session.quiz = { subjectId: doc.subjectId, docId: id, mode: "tutor", ids, count: 0 };
            go("quiz");
          };
      }
    }
  }

  renderPanel();

  return () => {
    io.disconnect();
    curObs.disconnect();
    window.removeEventListener("resize", onResize);
    state.abort?.abort();
    [...rendered.keys()].forEach(undraw);
    pdf?.destroy?.();
  };
}
