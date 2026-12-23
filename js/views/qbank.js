import { db, settings, logActivity } from "../db.js";
import { icon, esc, toast, $, $$, plural, pct, ring, rich, confirmDialog, emptyState, subjectBadge, haptic, fmtDuration, confetti, banner, german } from "../ui.js";
import { markEssay } from "../ai.js";
import { essayScore, toHits } from "../essay.js";
import { subjectsMap, docsMap, shuffle, figureViewer, checkHtml } from "./common.js";
import { gradeTyped } from "../figure.js";
import { go, session } from "../app.js";

const L = "ABCDEFGH";
const FIG = `<div class="fig shimmer"></div>`;
const FILTERS = [
  ["smart", "Smart mix"],
  ["unseen", "Unseen"],
  ["wrong", "Incorrect"],
  ["flagged", "Flagged"],
  ["practical", "Practical"],
  ["essay", "Essay"],
  ["all", "All"],
];

function pick(questions, cfg) {
  let pool = questions.filter((q) => (!cfg.subjectId || q.subjectId === cfg.subjectId) && (!cfg.docId || q.docId === cfg.docId));
  if (cfg.mode === "exam") pool = pool.filter((q) => !q.essay); // 72 s a question is for choices, not writing
  if (cfg.ids) {
    const set = new Set(cfg.ids);
    return shuffle(pool.filter((q) => set.has(q.id)));
  }
  if (cfg.since) pool = pool.filter((q) => q.createdAt >= cfg.since);
  if (cfg.topic) pool = pool.filter((q) => (q.topic || "").trim() === cfg.topic);
  switch (cfg.filter) {
    case "unseen":
      pool = pool.filter((q) => !q.stats?.attempts);
      break;
    case "wrong":
      pool = pool.filter((q) => q.stats?.lastWrong);
      break;
    case "essay":
      pool = pool.filter((q) => q.essay);
      break;
    case "practical":
      pool = pool.filter((q) => q.fig);
      break;
    case "flagged":
      pool = pool.filter((q) => q.flagged);
      break;
    case "newest":
      pool = [...pool].sort((a, b) => b.createdAt - a.createdAt);
      return pool.slice(0, cfg.count || pool.length);
    case "smart": {
      // wrong first, then unseen, then lowest accuracy / oldest seen
      const score = (q) => {
        const a = q.stats?.attempts || 0;
        if (q.stats?.lastWrong) return 0 + Math.random() * 0.5;
        if (!a) return 1 + Math.random() * 0.5;
        return 2 + q.stats.correct / a + Math.random() * 0.5;
      };
      pool = [...pool].sort((x, y) => score(x) - score(y));
      return shuffle(pool.slice(0, cfg.count || pool.length));
    }
  }
  return shuffle(pool).slice(0, cfg.count || pool.length);
}

export async function render(el, [subjectId = "", docId = ""]) {
  const [{ list: subjects, map: smap }, { list: docs, map: dmap }, questions] = await Promise.all([subjectsMap(), docsMap(), db.all("questions")]);
  const cfg = { subjectId, docId, filter: "smart", count: 20, mode: "tutor", ...(session.qbankCfg || {}), ...(subjectId ? { subjectId, docId } : {}) };
  let search = "";
  let showN = 30;
  const pics = figureViewer();

  function draw() {
    const scoped = questions.filter((q) => (!cfg.subjectId || q.subjectId === cfg.subjectId) && (!cfg.docId || q.docId === cfg.docId));
    const avail = pick(questions, { ...cfg, count: 0 }).length;
    const cnt = (f) => pick(questions, { ...cfg, filter: f, count: 0 }).length;
    const docsOf = docs.filter((d) => !cfg.subjectId || d.subjectId === cfg.subjectId);
    const list = scoped.filter((q) => !search || (q.stem + " " + q.topic).toLowerCase().includes(search.toLowerCase())).sort((a, b) => b.createdAt - a.createdAt);
    const att = scoped.reduce((a, q) => a + (q.stats?.attempts || 0), 0);
    const cor = scoped.reduce((a, q) => a + (q.stats?.correct || 0), 0);
    const seen = scoped.filter((q) => q.stats?.attempts).length;

    el.innerHTML = `<div class="page">
      <header class="page-head">
        <div><div class="eyebrow">Practice</div><h1 class="h1" style="margin-top:6px">Question bank</h1>
        <p class="small faint" style="margin-top:6px">${scoped.length} questions · ${pct(seen, scoped.length)}% seen · ${pct(cor, att)}% correct</p></div>
      </header>
      ${
        !questions.length
          ? `<div class="card">${emptyState("questions", "No questions yet", "Open a lecture in your Library and tap <b>Generate</b> — MCQs appear here.", `<a class="btn primary" href="#/library">${icon("library")} Go to Library</a>`)}</div>`
          : `
      <section class="card card-hero pad-lg">
        <div class="grid grid-2" style="gap:20px">
          <div class="field"><label for="fs">Subject</label><select class="select" id="fs"><option value="">All subjects</option>${subjects
            .map((s) => `<option value="${s.id}" ${s.id === cfg.subjectId ? "selected" : ""}>${esc(s.name)}</option>`)
            .join("")}</select></div>
          <div class="field"><label for="fd">Lecture</label><select class="select" id="fd"><option value="">All lectures</option>${docsOf
            .map((d) => `<option value="${d.id}" ${d.id === cfg.docId ? "selected" : ""}>${esc(d.name)}</option>`)
            .join("")}</select></div>
        </div>
        <div class="stack-sm" style="margin-top:20px"><span class="label">Questions</span>
          <div class="chips">${FILTERS.filter(([k]) => !["practical", "essay"].includes(k) || cfg.filter === k || scoped.some((q) => (k === "essay" ? q.essay : q.fig))).map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${cfg.filter === k}">${l} <span class="badge">${cnt(k)}</span></button>`).join("")}</div></div>
        <div class="row wrap" style="margin-top:20px;gap:20px;align-items:flex-end">
          <div class="stack-sm"><span class="label">How many</span><div class="segmented">${[10, 20, 40, 0]
            .map((n) => `<button data-n="${n}" aria-pressed="${cfg.count === n}">${n || "Max"}</button>`)
            .join("")}</div></div>
          <div class="stack-sm"><span class="label">Mode</span><div class="segmented">
            <button data-m="tutor" aria-pressed="${cfg.mode === "tutor"}">Tutor</button>
            <button data-m="exam" aria-pressed="${cfg.mode === "exam"}">Timed exam</button></div></div>
          <div class="grow"></div>
          <button class="btn primary lg" id="start" ${avail ? "" : "disabled"}>${icon("play")} Start ${Math.min(avail, cfg.count || avail)} questions</button>
        </div>
        <p class="xs faint" style="margin-top:12px">${cfg.mode === "tutor" ? "Tutor: see the answer and explanation right after each question." : "Timed exam: 72 seconds per question, answers revealed at the end. Essay questions are only in Tutor."}</p>
      </section>

      <section class="section">
        <div class="section-head"><h2 class="h2">Browse</h2>
          <div style="position:relative;width:min(320px,100%)"><input class="input" id="search" placeholder="Search questions or topics" value="${esc(search)}" style="padding-left:40px">
          <span style="position:absolute;left:12px;top:12px;color:var(--text-3)">${icon("search", 18)}</span></div></div>
        <div class="stack-sm" id="qlist">${list
          .slice(0, showN)
          .map((q) => qRow(q, smap[q.subjectId], dmap[q.docId]))
          .join("")}</div>
        ${list.length > showN ? `<button class="btn block" id="more" style="margin-top:12px">Show more (${list.length - showN})</button>` : ""}
      </section>`
      }
    </div>`;
    if (!questions.length) return;

    $("#fs", el).onchange = (e) => {
      cfg.subjectId = e.target.value;
      cfg.docId = "";
      draw();
    };
    $("#fd", el).onchange = (e) => {
      cfg.docId = e.target.value;
      draw();
    };
    $$("[data-f]", el).forEach((b) => (b.onclick = () => ((cfg.filter = b.dataset.f), draw())));
    $$("[data-n]", el).forEach((b) => (b.onclick = () => ((cfg.count = +b.dataset.n), draw())));
    $$("[data-m]", el).forEach((b) => (b.onclick = () => ((cfg.mode = b.dataset.m), draw())));
    $("#start", el).onclick = () => {
      session.qbankCfg = { ...cfg };
      session.quiz = { ...cfg };
      go("quiz");
    };
    const s = $("#search", el);
    s.oninput = () => {
      search = s.value;
      const pos = s.selectionStart;
      draw();
      const ns = $("#search", el);
      ns.focus();
      ns.setSelectionRange(pos, pos);
    };
    const more = $("#more", el);
    if (more) more.onclick = () => ((showN += 50), draw());
    $("#qlist", el).addEventListener("click", async (e) => {
      const row = e.target.closest("[data-qid]");
      if (!row) return;
      const q = questions.find((x) => x.id === row.dataset.qid);
      if (e.target.closest("[data-del]")) {
        if (await confirmDialog("Delete this question?", "It will be removed from the bank.")) {
          await db.del("questions", q.id);
          questions.splice(questions.indexOf(q), 1);
          draw();
        }
        return;
      }
      if (e.target.closest("[data-flag]")) {
        q.flagged = !q.flagged;
        await db.put("questions", q);
        draw();
        return;
      }
      const det = row.querySelector(".qdet");
      det.hidden = !det.hidden;
      if (q.fig && !det.hidden) pics.show(det.querySelector(".fig"), q, true);
    });
  }
  draw();
  return pics.close;
}

/** Marking points (ticked when `hits` is given) and the model answer. */
function essayKey(q, hits) {
  return `<div class="stack-sm" dir="auto">
    ${q.essay.points
      .map((p, k) =>
        hits
          ? `<label class="row small" style="gap:10px;align-items:flex-start;cursor:pointer;min-height:32px"><input type="checkbox" data-pt="${k}" ${hits[k] ? "checked" : ""} style="width:20px;height:20px;flex:none;accent-color:var(--success)"><span style="${hits[k] ? "" : "color:var(--text-2)"}">${esc(p)}</span></label>`
          : `<div class="small">• ${esc(p)}</div>`
      )
      .join("")}
    <div class="label" style="margin-top:8px">Model answer</div>
    <div class="small" style="white-space:pre-wrap;line-height:1.65">${esc(q.options[0].text)}</div></div>`;
}

function qRow(q, s, d) {
  const a = q.stats?.attempts || 0;
  return `<div class="card flat" data-qid="${q.id}" style="padding:16px;cursor:pointer">
    <div class="row" style="align-items:flex-start;gap:12px">
      <div class="grow">
        <div class="row wrap" style="gap:6px;margin-bottom:8px">${subjectBadge(s)}<span class="badge">${esc(q.topic || "General")}</span>${q.fig ? `<span class="badge">Practical</span>` : ""}${q.essay ? `<span class="badge">Essay</span>` : ""}
          <span class="badge ${q.difficulty === "hard" ? "red" : q.difficulty === "easy" ? "green" : "amber"}">${q.difficulty || "medium"}</span>
          ${a ? `<span class="badge ${q.stats.lastWrong ? "red" : "green"}">${q.stats.correct}/${a}</span>` : `<span class="badge">new</span>`}</div>
        <div class="small" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(q.stem)}</div>
      </div>
      <button class="icon-btn ${q.flagged ? "active" : ""}" data-flag aria-label="${q.flagged ? "Unflag" : "Flag"} question">${icon("flag", 18)}</button>
      <button class="icon-btn" data-del aria-label="Delete question">${icon("trash", 18)}</button>
    </div>
    <div class="qdet" hidden style="margin-top:12px">
      ${q.fig ? FIG : ""}
      <div class="small" style="white-space:pre-wrap;margin-bottom:10px">${esc(q.stem)}</div>
      ${q.essay ? essayKey(q) : q.options.map((o, i) => `<div class="small" style="padding:6px 0;${i === q.answerIndex ? "color:var(--success);font-weight:650" : "color:var(--text-2)"}">${L[i]}. ${esc(o.text)}</div>`).join("")}
      ${q.pearl ? `<div class="explain" style="margin-top:10px;padding:12px"><span class="small">${icon("lightbulb", 14, 'style="display:inline;vertical-align:-2px;color:var(--warning)"')} ${esc(q.pearl)}</span></div>` : ""}
      ${checkHtml(q)}
      <div class="xs faint" style="margin-top:8px">${esc(d?.name || "")} · p.${q.page}</div>
    </div>
  </div>`;
}

// ====================== QUIZ RUNNER ======================
export async function renderQuiz(el) {
  const cfg = session.quiz;
  if (!cfg) return go("qbank");
  const [{ map: smap }, { map: dmap }, all] = await Promise.all([subjectsMap(), docsMap(), db.all("questions")]);
  const qs = pick(all, cfg);
  if (!qs.length) {
    toast("No questions match those filters");
    return go("qbank");
  }
  const st = settings.get();
  const exam = cfg.mode === "exam";
  const answers = new Array(qs.length).fill(null); // index picked
  const revealed = new Array(qs.length).fill(false);
  const timeSpent = new Array(qs.length).fill(0);
  const struck = qs.map(() => new Set()); // UWorld-style crossed-out options
  let i = 0;
  let qStart = Date.now();
  const startedAt = Date.now();
  const limit = qs.length * 72;
  let timer;
  let finished = false;
  let run = 0; // correct answers in a row
  const pics = figureViewer();
  const typed = new Array(qs.length).fill(""); // practical: what was written (a wrong one scores as -1)
  const typing = []; // per question, so going back in an exam can't show a typed answer as a picked option
  let preferTyping = !!cfg.typing;
  const marks = []; // essays: { hits, feedback } per question

  function tick() {
    const left = limit - Math.floor((Date.now() - startedAt) / 1000);
    const t = $("#tleft", el);
    if (t) {
      t.textContent = `${Math.floor(Math.max(0, left) / 60)}:${String(Math.max(0, left) % 60).padStart(2, "0")}`;
      t.style.color = left < 60 ? "var(--danger)" : "";
    }
    if (left <= 0) finish();
  }
  if (exam) timer = setInterval(tick, 1000);

  function track() {
    timeSpent[i] += Math.min(180, (Date.now() - qStart) / 1000);
    qStart = Date.now();
  }

  function draw() {
    const q = qs[i];
    const a = answers[i];
    const show = !exam && revealed[i];
    const s = smap[q.subjectId];
    const write = !!q.fig && (typing[i] ??= preferTyping);
    el.innerHTML = `<div class="page"><div class="quiz">
      <div class="quiz-top">
        <button class="icon-btn" id="quit" aria-label="End quiz">${icon("x")}</button>
        <div class="grow">
          <div class="row between xs faint" style="margin-bottom:6px"><span class="tabular">Question ${i + 1} of ${qs.length}</span>
          ${exam ? `<span class="tabular" style="font-weight:700;font-size:.95rem" id="tleft"></span>` : `<span>${revealed.filter(Boolean).length ? pct(qs.filter((x, k) => revealed[k] && answers[k] === x.answerIndex).length, revealed.filter(Boolean).length) + "% correct" : ""}</span>`}</div>
          <div class="bar"><i style="width:${((i + (a !== null ? 1 : 0)) / qs.length) * 100}%"></i></div>
        </div>
        <button class="icon-btn ${q.flagged ? "active" : ""}" id="flag" aria-label="Flag question" aria-pressed="${!!q.flagged}">${icon("flag")}</button>
      </div>
      <div class="row wrap" style="gap:6px;margin-bottom:16px">${subjectBadge(s)}<span class="badge">${esc(q.topic || "General")}</span>
        <span class="badge ${q.difficulty === "hard" ? "red" : q.difficulty === "easy" ? "green" : "amber"}">${q.difficulty || "medium"}</span></div>
      ${q.fig ? FIG : ""}
      <div class="qstem">${esc(q.stem)}</div>
      ${
        q.essay ? essayHTML(q, show) : q.fig && !show
          ? `<div class="segmented" role="group" aria-label="How to answer" style="margin-top:16px;width:fit-content">
          <button data-w="" aria-pressed="${!write}">Choices</button><button data-w="1" aria-pressed="${write}">Write it</button></div>`
          : ""
      }
      ${
        q.essay ? "" : write && !show
          ? `<form class="row" id="writeForm" style="margin-top:20px;gap:10px">
          <input class="input grow" id="writeIn" aria-label="Your answer" placeholder="Type your answer" value="${esc(typed[i])}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">
          ${exam ? "" : `<button class="btn primary" type="submit">Check</button>`}</form>`
          : `<div class="options" role="radiogroup" aria-label="Answer options">
        ${q.options
          .map((o, k) => {
            let cls = "";
            if (show) {
              if (k === q.answerIndex) cls = "correct reveal-pop";
              else if (k === a) cls = "wrong reveal-shake";
              else cls = "dimmed";
            } else if (k === a) cls = "picked";
            const x = struck[i].has(k) && !show;
            return `<div class="option-row"><button class="option ${cls} ${x ? "struck" : ""}" data-o="${k}" role="radio" aria-checked="${k === a}" ${show ? "disabled" : ""}>
              <span class="key">${L[k]}</span><span class="grow">${esc(o.text)}
              ${show && (k === q.answerIndex || k === a) ? `<span class="opt-exp">${esc(o.explanation)}</span>` : ""}</span></button>
              ${show ? "" : `<button class="strike-btn" data-x="${k}" aria-pressed="${x}" aria-label="${x ? "Restore" : "Cross out"} option ${L[k]}">${icon(x ? "reset" : "x", 16)}</button>`}</div>`;
          })
          .join("")}
      </div>`
      }
      ${
        show && !q.essay
          ? `<div class="explain">
          <div class="row between"><b class="small">${a === q.answerIndex ? `<span style="color:var(--success)">${icon("check", 16, 'style="display:inline;vertical-align:-3px"')} Correct</span>` : `<span style="color:var(--danger)">${icon("x", 16, 'style="display:inline;vertical-align:-3px"')} Correct answer: ${L[q.answerIndex]}</span>`}</b>
          <span class="xs faint">${esc(dmap[q.docId]?.name || "")} · p.${q.page}</span></div>
          ${
            write
              ? `<div class="row wrap small" style="gap:10px;margin-top:10px"><span>You wrote: <b dir="auto">${esc(typed[i])}</b></span>
            ${a === q.answerIndex ? "" : `<button class="btn sm" id="override">My answer means the same</button>`}</div>`
              : ""
          }
          <details style="margin-top:12px"><summary class="small" style="cursor:pointer;color:var(--text-2);font-weight:600">Why the other options are wrong</summary>
            <div class="stack-sm" style="margin-top:10px">${q.options
              .map((o, k) => (k === q.answerIndex || k === a ? "" : `<div class="small"><b>${L[k]}.</b> <span class="muted">${esc(o.explanation)}</span></div>`))
              .join("")}</div></details>
          ${q.pearl ? `<div class="pearl">${icon("lightbulb", 14, 'style="display:inline;vertical-align:-2px;color:var(--warning)"')} <b>Pearl:</b> ${esc(q.pearl)}</div>` : ""}
          ${checkHtml(q)}
          <div class="row wrap" style="margin-top:14px;gap:8px">
            ${q.fig ? `<button class="btn ghost sm" id="badFig">${icon("trash", 14)} Wrong mark? Delete</button>` : ""}
          </div>
          <div id="moreOut" class="small" style="margin-top:10px;line-height:1.65"></div>
        </div>`
          : ""
      }
      <div class="quiz-nav">
        ${exam ? `<button class="btn" id="prev" ${i === 0 ? "disabled" : ""}>${icon("left", 16)} Prev</button>` : ""}
        <div class="qdots grow" aria-hidden="true">${qs
          .map((x, k) => {
            const c = exam ? (answers[k] !== null ? "a" : "") : revealed[k] ? (answers[k] === x.answerIndex ? "c" : "w") : "";
            return `<i class="${c} ${k === i ? "now" : ""}"></i>`;
          })
          .join("")}</div>
        ${
          exam
            ? i === qs.length - 1
              ? `<button class="btn primary" id="submit">Submit</button>`
              : `<button class="btn primary" id="next">Next ${icon("right", 16)}</button>`
            : show
              ? `<button class="btn primary lg" id="next">${i === qs.length - 1 ? "See results" : "Next"} ${icon("right", 16)}</button>`
              : write || q.essay
                ? ""
                : `<span class="xs faint">Tap an answer · ✕ crosses out · keys <kbd>1</kbd>–<kbd>5</kbd></span>`
        }
      </div>
    </div></div>`;
    if (exam) tick();
    if (q.fig) pics.show($(".fig", el), q, show);
    if (q.essay) bindEssay(q);
    $$("[data-w]", el).forEach(
      (b) =>
        (b.onclick = () => {
          if (typing[i] === !!b.dataset.w) return;
          typing[i] = preferTyping = !!b.dataset.w;
          answers[i] = null;
          typed[i] = "";
          draw();
        })
    );
    const wf = $("#writeForm", el);
    if (wf) {
      const inp = $("#writeIn", el);
      const grade = () => (gradeTyped(q, typed[i]) ? q.answerIndex : -1);
      inp.focus({ preventScroll: true });
      inp.oninput = () => {
        typed[i] = inp.value;
        if (exam) answers[i] = typed[i].trim() ? grade() : null;
      };
      wf.onsubmit = (e) => {
        e.preventDefault();
        if (!typed[i].trim()) return;
        if (!exam) choose(grade());
        else if (i < qs.length - 1) next();
      };
    }
    const ov = $("#override", el);
    if (ov)
      ov.onclick = async () => {
        answers[i] = q.answerIndex;
        q.accept = [...(q.accept || []), typed[i].trim()]; // accepted from now on
        q.stats.correct++;
        q.stats.lastWrong = false;
        draw();
        await db.put("questions", q);
        await logActivity({ type: "mcq", subjectId: q.subjectId, count: 0, correct: 1 });
      };
    const bf = $("#badFig", el);
    if (bf)
      bf.onclick = async () => {
        if (!(await confirmDialog("Delete this question?", "It will be removed from the bank."))) return;
        await db.del("questions", q.id);
        next();
      };

    $$("[data-o]", el).forEach((b) => {
      b.onclick = () => (b.classList.contains("struck") ? toggleStrike(+b.dataset.o) : choose(+b.dataset.o));
      b.oncontextmenu = (e) => {
        e.preventDefault();
        toggleStrike(+b.dataset.o);
      };
    });
    $$("[data-x]", el).forEach((b) => (b.onclick = () => toggleStrike(+b.dataset.x)));
    $("#quit", el).onclick = async () => {
      if (answers.some((x) => x !== null) && !(await confirmDialog("End this quiz?", "Answers so far are saved to your stats.", { danger: false, ok: "End quiz" }))) return;
      finish();
    };
    $("#flag", el).onclick = async () => {
      q.flagged = !q.flagged;
      await db.put("questions", q);
      toast(q.flagged ? "Flagged for later" : "Flag removed");
      draw();
    };
    const nx = $("#next", el);
    if (nx) nx.onclick = next;
    const pv = $("#prev", el);
    if (pv) pv.onclick = () => (track(), i--, draw());
    const sb = $("#submit", el);
    if (sb)
      sb.onclick = async () => {
        const blank = answers.filter((x) => x === null).length;
        if (blank && !(await confirmDialog("Submit exam?", `${plural(blank, "question")} unanswered.`, { danger: false, ok: "Submit" }))) return;
        finish();
      };
  }

  function essayHTML(q, show) {
    if (!show)
      return `<form id="essayForm" class="stack-sm" style="margin-top:20px">
        <textarea class="textarea" id="essayIn" rows="9" dir="auto" aria-label="Your answer" placeholder="Write your answer in English or Arabic" style="width:100%">${esc(typed[i])}</textarea>
        <div class="row wrap" style="gap:10px"><button class="btn primary" type="submit">Mark my answer</button><button class="btn ghost" type="button" id="essayShow">Show the answer</button></div></form>`;
    const m = marks[i];
    const { got, of, pass } = essayScore(m.hits);
    return `<div class="explain" style="margin-top:20px">
      <div class="row between"><b style="color:var(--${pass ? "success" : "danger"})">${got} of ${of} points</b><span class="xs faint">${esc(dmap[q.docId]?.name || "")} · p.${q.page}</span></div>
      ${m.feedback ? `<p class="small" dir="auto" style="margin-top:8px;line-height:1.65">${esc(m.feedback)}</p>` : ""}
      <p class="xs faint" style="margin:10px 0 6px">Tick a point if you covered it, untick it if you didn't.</p>
      ${essayKey(q, m.hits)}
      ${typed[i].trim() ? `<details open style="margin-top:12px"><summary class="small" style="cursor:pointer;color:var(--text-2);font-weight:600">What you wrote</summary><div class="small" dir="auto" style="white-space:pre-wrap;margin-top:8px;line-height:1.65">${esc(typed[i])}</div></details>` : ""}
      ${q.pearl ? `<div class="pearl">${icon("lightbulb", 14, 'style="display:inline;vertical-align:-2px;color:var(--warning)"')} <b>Pearl:</b> ${esc(q.pearl)}</div>` : ""}
      <div class="row wrap" style="margin-top:14px;gap:8px">
</div>
      <div id="moreOut" class="small" style="margin-top:10px;line-height:1.65"></div></div>`;
  }

  function bindEssay(q) {
    const at = i;
    const reveal = (mark) => {
      if (finished || revealed[at]) return;
      marks[at] = mark;
      choose(essayScore(mark.hits).pass ? 0 : -1);
    };
    const form = $("#essayForm", el);
    if (form) {
      const inp = $("#essayIn", el);
      inp.oninput = () => (typed[at] = inp.value);
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!typed[at].trim()) return toast("Write your answer first");
        const btns = $$("button", form);
        btns.forEach((b) => (b.disabled = true));
        inp.readOnly = true;
        btns[0].textContent = "Marking…";
        try {
          reveal(await markEssay(q, typed[at]));
        } catch (err) {
          if (finished) return;
          toast(err.message, "error", 6000);
          reveal({ hits: toHits(q.essay.points), feedback: "This couldn't be marked automatically. Compare your answer with the points and tick the ones you covered." });
        }
      };
      $("#essayShow", el).onclick = () => reveal({ hits: toHits(q.essay.points), feedback: "" });
    }
    $$("[data-pt]", el).forEach(
      (c) =>
        (c.onchange = async () => {
          const { hits } = marks[at];
          const was = essayScore(hits).pass;
          hits[+c.dataset.pt] = c.checked;
          const now = essayScore(hits).pass;
          answers[at] = now ? 0 : -1;
          const d = now - was;
          if (d) {
            q.stats.correct += d;
            q.stats.lastWrong = !now;
          }
          draw();
          $(".explain", el).style.animation = "none"; // no fade-in again on every tick
          if (!d) return;
          await db.put("questions", q);
          await logActivity({ type: "mcq", subjectId: q.subjectId, count: 0, correct: d });
        })
    );
  }

  function toggleStrike(k) {
    if (finished || (!exam && revealed[i])) return;
    const set = struck[i];
    set.has(k) ? set.delete(k) : set.add(k);
    if (set.has(k) && answers[i] === k) answers[i] = null;
    haptic(5);
    draw();
  }

  async function choose(k) {
    if (finished) return;
    const q = qs[i];
    if (!exam && revealed[i]) return;
    answers[i] = k;
    haptic(8);
    if (!exam) {
      revealed[i] = true;
      track();
      await record(q, k === q.answerIndex, timeSpent[i]);
      haptic(k === q.answerIndex ? 12 : [20, 40, 20]);
      run = k === q.answerIndex ? run + 1 : 0;
      if (run && run % 5 === 0) {
        confetti({ y: 0.4, count: 110 });
        banner(german() ? "TOR!" : "Streak!", `${run} correct in a row`);
      }
    }
    draw();
  }

  function next() {
    track();
    if (i < qs.length - 1) {
      i++;
      draw();
      $("#main").scrollTop = 0;
    } else finish();
  }

  async function record(q, ok, secs) {
    q.stats = q.stats || { attempts: 0, correct: 0 };
    q.stats.attempts++;
    if (ok) q.stats.correct++;
    q.stats.lastWrong = !ok;
    q.stats.lastAt = Date.now();
    await db.put("questions", q);
    await logActivity({ type: "mcq", subjectId: q.subjectId, count: 1, correct: ok ? 1 : 0, seconds: Math.round(secs) });
  }

  async function finish() {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    cfg.typing = preferTyping; // Retry keeps the same way of answering
    track();
    if (exam) for (let k = 0; k < qs.length; k++) if (answers[k] !== null) await record(qs[k], answers[k] === qs[k].answerIndex, timeSpent[k]);
    const done = qs.map((q, k) => ({ q, a: answers[k], t: typed[k] })).filter((x, k) => (exam ? true : revealed[k]));
    results(done);
  }

  function results(done) {
    const right = done.filter((x) => x.a === x.q.answerIndex).length;
    const score = pct(right, done.length);
    const secs = Math.round((Date.now() - startedAt) / 1000);
    const byTopic = {};
    done.forEach(({ q, a }) => {
      const t = (byTopic[q.topic || "General"] ||= { a: 0, c: 0 });
      t.a++;
      if (a === q.answerIndex) t.c++;
    });
    const wrong = done.filter((x) => x.a !== x.q.answerIndex);
    const verdict = german()
      ? score >= 85
        ? "Wunderbar!"
        : score >= 70
          ? "Sehr gut."
          : score >= 50
            ? "Weiter so."
            : "Kopf hoch — now you know what to review."
      : score >= 85
        ? "Excellent."
        : score >= 70
          ? "Solid work."
          : score >= 50
            ? "Getting there."
            : "Good — now you know what to review.";
    if (score >= 85 && done.length >= 5) setTimeout(() => confetti(), 300);
    el.innerHTML = `<div class="page"><div class="quiz">
      <div class="card card-hero pad-lg" style="display:flex;gap:32px;align-items:center;flex-wrap:wrap">
        <div style="position:relative">${ring(score / 100, { size: 170, stroke: 14, color: score >= 70 ? "var(--success)" : score >= 50 ? "var(--warning)" : "var(--danger)" })}
          <div style="position:absolute;inset:0;display:grid;place-items:center"><div style="text-align:center"><div class="stat-value" style="font-size:2.4rem">${score}%</div><div class="xs faint">${right}/${done.length}</div></div></div></div>
        <div class="stack-sm grow">
          <div class="eyebrow">Quiz complete</div><h1 class="h1">${verdict}</h1>
          <p class="muted small">${fmtDuration(secs)} · ${done.length ? Math.round(secs / done.length) : 0}s per question</p>
          <div class="row wrap" style="margin-top:8px">
            ${wrong.length ? `<button class="btn primary" id="retry">${icon("reset", 16)} Retry ${wrong.length} wrong</button>` : ""}
            <a class="btn" href="#/qbank">Back to bank</a>
          </div>
        </div>
      </div>
      <section class="section"><h2 class="h2" style="margin-bottom:12px">By topic</h2>
        <div class="card stack">${Object.entries(byTopic)
          .sort((a, b) => a[1].c / a[1].a - b[1].c / b[1].a)
          .map(
            ([t, v]) => `<div class="stack-sm" style="gap:6px"><div class="row between small"><b>${esc(t)}</b><span class="faint tabular">${v.c}/${v.a}</span></div>
            <div class="bar"><i style="width:${pct(v.c, v.a)}%;background:${pct(v.c, v.a) >= 70 ? "var(--success)" : pct(v.c, v.a) >= 50 ? "var(--warning)" : "var(--danger)"}"></i></div></div>`
          )
          .join("")}</div></section>
      ${
        wrong.length
          ? `<section class="section"><h2 class="h2" style="margin-bottom:12px">Review mistakes</h2><div class="stack">${wrong
              .map(
                ({ q, a, t }) => `<div class="card">${q.fig ? FIG : ""}<div class="small" style="white-space:pre-wrap;margin-bottom:12px">${esc(q.stem)}</div>
                ${a !== null ? `<div class="small" style="color:var(--danger);margin-bottom:4px">${icon("x", 14, 'style="display:inline;vertical-align:-2px"')} You: ${a < 0 ? esc(t.trim() || "no answer") : `${L[a]}. ${esc(q.options[a].text)}`}</div>` : `<div class="small faint">Not answered</div>`}
                <div class="small" style="color:var(--success);font-weight:600">${icon("check", 14, 'style="display:inline;vertical-align:-2px"')} ${q.essay ? "" : `${L[q.answerIndex]}. `}${esc(q.options[q.answerIndex].text)}</div>
                <p class="small muted" style="margin-top:8px">${esc(q.options[q.answerIndex].explanation)}</p>
                ${q.pearl ? `<div class="pearl explain" style="padding:10px 12px;margin-top:10px;background:var(--warning-soft);border-left:3px solid var(--warning)"><span class="small">${esc(q.pearl)}</span></div>` : ""}${checkHtml(q)}</div>`
              )
              .join("")}</div></section>`
          : ""
      }
    </div></div>`;
    // one after the other: a page-sized canvas each is heavy for an iPad all at once
    (async () => {
      const figs = $$(".fig", el);
      for (const [k, { q }] of wrong.filter((x) => x.q.fig).entries()) await pics.show(figs[k], q, true);
    })();
    const r = $("#retry", el);
    if (r)
      r.onclick = () => {
        session.quiz = { ...cfg, ids: wrong.map((x) => x.q.id), count: 0 };
        go("quiz/" + Date.now()); // fresh route run so listeners are cleaned up
      };
  }

  const onKey = (e) => {
    if (finished || e.target.matches("input,textarea,select")) return;
    const n = "12345".indexOf(e.key) >= 0 ? +e.key - 1 : "abcde".indexOf(e.key.toLowerCase());
    if (n >= 0 && n < qs[i].options.length) typing[i] || qs[i].essay || choose(n);
    else if (e.key === "Enter" || e.key === "ArrowRight") {
      if (exam || revealed[i]) next();
    } else if (e.key === "ArrowLeft" && exam && i > 0) {
      track();
      i--;
      draw();
    }
  };
  document.addEventListener("keydown", onKey);
  draw();
  return () => {
    clearInterval(timer);
    pics.close();
    document.removeEventListener("keydown", onKey);
  };
}
