import { db, uid, settings, logActivity, dayKey } from "../db.js";
import { icon, esc, toast, $, $$, modal, confirmDialog, emptyState, subjectBadge, plural, haptic, fmtDuration, rich, german, confetti } from "../ui.js";
import { schedule, preview, fmtInterval, State, newCardState, isMature } from "../fsrs.js";
import { subjectsMap, docsMap, checkHtml } from "./common.js";
import { go } from "../app.js";

export async function render(el, [subjectId = "", docId = ""]) {
  const [{ list: subjects, map: smap }, { map: dmap }, cards] = await Promise.all([subjectsMap(), docsMap(), db.all("cards")]);
  const now = Date.now();
  const st = settings.get();
  const newToday = cards.filter((c) => c.introduced === dayKey()).length;
  const newLeft = Math.max(0, st.newCardsPerDay - newToday);
  let search = "";
  let scope = { subjectId, docId };
  let showN = 40;

  const stats = (list) => {
    const active = list.filter((c) => !c.suspended);
    const due = active.filter((c) => c.srs.state !== State.New && c.srs.due <= now).length;
    const fresh = active.filter((c) => c.srs.state === State.New).length;
    return { due, fresh, total: list.length, mature: list.filter(isMature).length };
  };

  function draw() {
    const all = stats(cards);
    const scoped = cards.filter((c) => (!scope.subjectId || c.subjectId === scope.subjectId) && (!scope.docId || c.docId === scope.docId));
    const list = scoped.filter((c) => !search || (c.front + " " + c.back + " " + (c.topic || "")).toLowerCase().includes(search.toLowerCase()));

    el.innerHTML = `<div class="page">
      <header class="page-head">
        <div><div class="eyebrow">Practice · FSRS spaced repetition</div><h1 class="h1" style="margin-top:6px">Flashcards</h1>
        <p class="small faint" style="margin-top:6px">${all.total} cards · ${all.mature} mature · ${newLeft} new left today</p></div>
        <div class="actions"><button class="btn" id="add">${icon("plus", 16)} New card</button>
        <a class="btn primary" href="#/review" ${all.due + Math.min(all.fresh, newLeft) ? "" : 'aria-disabled="true" style="opacity:.45;pointer-events:none"'}>${icon("play", 16)} Review all · ${all.due + Math.min(all.fresh, newLeft)}</a></div>
      </header>
      ${
        !cards.length
          ? `<div class="card">${emptyState("cards", "No flashcards yet", "Generate cards from a lecture PDF, or add your own. Reviews are scheduled with FSRS — the same algorithm modern Anki uses.", `<a class="btn primary" href="#/library">${icon("library")} Go to Library</a>`)}</div>`
          : `
      ${forecastHTML(cards)}
      <div class="grid grid-auto" style="margin-top:16px">${subjects
        .map((s) => {
          const x = stats(cards.filter((c) => c.subjectId === s.id));
          if (!x.total) return "";
          const n = x.due + Math.min(x.fresh, newLeft);
          return `<div class="card subject-card" style="--c:${s.color};min-height:150px">
            <div class="row between"><div class="subject-glyph">${icon(s.glyph || "library", 22)}</div>
            <button class="btn sm ${n ? "primary" : ""}" data-rev="${s.id}" ${n ? "" : "disabled"}>${n ? `Study ${n}` : "Done"}</button></div>
            <div><div class="h3">${esc(s.name)}</div>
            <div class="row wrap" style="gap:6px;margin-top:8px"><span class="badge teal">${x.due} due</span><span class="badge blue">${x.fresh} new</span><span class="badge">${x.mature}/${x.total} mature</span></div></div>
          </div>`;
        })
        .join("")}</div>

      <section class="section">
        <div class="section-head"><h2 class="h2">Browse</h2>
          <div class="row" style="gap:8px">
            <select class="select" id="bs" style="width:auto"><option value="">All subjects</option>${subjects.map((s) => `<option value="${s.id}" ${s.id === scope.subjectId ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
            <input class="input" id="search" placeholder="Search" value="${esc(search)}" style="width:200px">
          </div></div>
        <div class="stack-sm" id="clist">${list
          .slice(0, showN)
          .map(
            (c) => `<div class="card flat" data-cid="${c.id}" style="padding:14px 16px;${c.suspended ? "opacity:.5" : ""}">
            <div class="row" style="align-items:flex-start">
              <div class="grow"><div class="row wrap" style="gap:6px;margin-bottom:6px">${subjectBadge(smap[c.subjectId])}${c.topic ? `<span class="badge">${esc(c.topic)}</span>` : ""}
                <span class="badge ${c.srs.state === State.New ? "blue" : isMature(c) ? "green" : "teal"}">${c.srs.state === State.New ? "new" : "due " + relDue(c.srs.due)}</span>${c.suspended ? '<span class="badge amber">suspended</span>' : ""}</div>
              <div class="small" style="font-weight:600">${esc(c.front)}</div>
              <div class="small muted" style="margin-top:4px;white-space:pre-wrap">${esc(c.back)}</div>
              ${c.docId && dmap[c.docId] ? `<div class="xs faint" style="margin-top:6px">${esc(dmap[c.docId].name)} · p.${c.page}</div>` : ""}</div>
              <button class="icon-btn" data-edit aria-label="Edit card">${icon("edit", 17)}</button>
              <button class="icon-btn" data-sus aria-label="${c.suspended ? "Unsuspend" : "Suspend"} card">${icon(c.suspended ? "play" : "pause", 17)}</button>
              <button class="icon-btn" data-del aria-label="Delete card">${icon("trash", 17)}</button>
            </div></div>`
          )
          .join("")}</div>
        ${list.length > showN ? `<button class="btn block" id="more" style="margin-top:12px">Show more (${list.length - showN})</button>` : ""}
      </section>`
      }
    </div>`;

    $("#add", el).onclick = async () => {
      if (await cardForm(null, subjects, scope.subjectId)) render(el, [scope.subjectId]);
    };
    if (!cards.length) return;
    $$("[data-rev]", el).forEach((b) => (b.onclick = () => go("review/" + b.dataset.rev)));
    $("#bs", el).onchange = (e) => ((scope = { subjectId: e.target.value, docId: "" }), draw());
    const s = $("#search", el);
    s.oninput = () => {
      search = s.value;
      draw();
      const ns = $("#search", el);
      ns.focus();
      ns.setSelectionRange(search.length, search.length);
    };
    const more = $("#more", el);
    if (more) more.onclick = () => ((showN += 60), draw());
    $("#clist", el).addEventListener("click", async (e) => {
      const row = e.target.closest("[data-cid]");
      if (!row) return;
      const c = cards.find((x) => x.id === row.dataset.cid);
      if (e.target.closest("[data-del]")) {
        if (await confirmDialog("Delete card?", "Its review history is lost too.")) {
          await db.del("cards", c.id);
          cards.splice(cards.indexOf(c), 1);
          draw();
        }
      } else if (e.target.closest("[data-sus]")) {
        c.suspended = !c.suspended;
        await db.put("cards", c);
        draw();
      } else if (e.target.closest("[data-edit]")) {
        const r = await cardForm(c, subjects);
        if (r) Object.assign(c, r), draw();
      }
    });
  }
  draw();
}

function forecastHTML(cards) {
  const day0 = new Date().setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, () => 0);
  for (const c of cards) {
    if (c.suspended || c.srs.state === State.New) continue;
    const i = Math.max(0, Math.floor((c.srs.due - day0) / 86400000));
    if (i < 14) days[i]++;
  }
  const max = Math.max(1, ...days);
  const total = days.reduce((a, b) => a + b, 0);
  const label = (i) => (i === 0 ? "Today" : new Date(day0 + i * 86400000).toLocaleDateString("en-GB", { weekday: "narrow" }));
  return `<section class="card"><div class="section-head" style="margin-bottom:12px"><h3 class="h3">Review forecast</h3><span class="xs faint">${total} reviews · next 14 days</span></div>
    <div class="forecast" role="img" aria-label="Reviews due per day for the next 14 days">${days
      .map((n, i) => `<div class="fb" title="${n} due"><span>${n || ""}</span><i style="height:${(n / max) * 80}%"></i><span>${label(i)}</span></div>`)
      .join("")}</div></section>`;
}

function relDue(ts) {
  const d = ts - Date.now();
  if (d <= 0) return "now";
  return "in " + fmtInterval(d);
}

async function cardForm(card, subjects, defaultSubject = "") {
  if (!subjects.length) {
    toast("Create a subject in the Library first", "error");
    return null;
  }
  return modal({
    title: card ? "Edit card" : "New card",
    body: `<div class="stack">
      <div class="field"><label for="cs">Subject</label><select class="select" id="cs">${subjects
        .map((s) => `<option value="${s.id}" ${s.id === (card?.subjectId || defaultSubject) ? "selected" : ""}>${esc(s.name)}</option>`)
        .join("")}</select></div>
      <div class="field"><label for="cf">Front</label><textarea class="textarea" id="cf" placeholder="Question">${esc(card?.front || "")}</textarea></div>
      <div class="field"><label for="cb">Back</label><textarea class="textarea" id="cb" placeholder="Answer">${esc(card?.back || "")}</textarea></div>
      <div class="field"><label for="ct">Topic <span class="faint">(optional)</span></label><input class="input" id="ct" value="${esc(card?.topic || "")}"></div>
    </div>`,
    actions: [
      { label: "Cancel", kind: "ghost", value: () => null },
      {
        label: "Save",
        kind: "primary",
        value: async (root) => {
          const front = root.querySelector("#cf").value.trim();
          const back = root.querySelector("#cb").value.trim();
          if (!front || !back) {
            toast("Front and back are both needed", "error");
            return false;
          }
          const obj = {
            ...(card || { id: uid(), docId: null, page: null, createdAt: Date.now(), srs: newCardState(), suspended: false }),
            subjectId: root.querySelector("#cs").value,
            front,
            back,
            topic: root.querySelector("#ct").value.trim(),
          };
          await db.put("cards", obj);
          toast("Card saved", "success");
          return obj;
        },
      },
    ],
  });
}

// ====================== REVIEW SESSION ======================
export async function renderReview(el, [subjectId = ""]) {
  const st = settings.get();
  const [{ map: smap }, { map: dmap }, allCards] = await Promise.all([subjectsMap(), docsMap(), db.all("cards")]);
  const today = dayKey();
  const now = Date.now();
  const pool = allCards.filter((c) => !c.suspended && (!subjectId || c.subjectId === subjectId));
  const newToday = allCards.filter((c) => c.introduced === today).length;
  const newCap = Math.max(0, st.newCardsPerDay - newToday);

  const learning = pool.filter((c) => (c.srs.state === State.Learning || c.srs.state === State.Relearning) && c.srs.due <= now + 20 * 60000);
  const reviews = pool.filter((c) => c.srs.state === State.Review && c.srs.due <= now).sort((a, b) => a.srs.due - b.srs.due);
  const fresh = pool
    .filter((c) => c.srs.state === State.New)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, newCap);

  // interleave: new cards spread across reviews
  let queue = [...learning.sort((a, b) => a.srs.due - b.srs.due)];
  const ratio = reviews.length && fresh.length ? Math.max(1, Math.floor(reviews.length / fresh.length)) : 1;
  let ri = 0,
    fi = 0;
  while (ri < reviews.length || fi < fresh.length) {
    for (let k = 0; k < ratio && ri < reviews.length; k++) queue.push(reviews[ri++]);
    if (fi < fresh.length) queue.push(fresh[fi++]);
  }

  const total = queue.length;
  if (!total) {
    el.innerHTML = `<div class="page"><div class="card pad-lg">${emptyState("check", "All caught up", "No cards due right now. Come back later — or generate more from a lecture.", `<a class="btn primary" href="#/cards">Back to flashcards</a>`)}</div></div>`;
    return;
  }

  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let reviewed = 0;
  let flipped = false;
  let shownAt = Date.now();
  const started = Date.now();
  let busy = false;

  const kindOf = (c) => (c.srs.state === State.New ? ["New", "blue"] : c.srs.state === State.Review ? ["Review", "teal"] : ["Learning", "amber"]);

  function current() {
    if (!queue.length) return null;
    // learning card whose due passed jumps to front
    const t = Date.now();
    const idx = queue.findIndex((c) => (c.srs.state === State.Learning || c.srs.state === State.Relearning) && c.srs.due <= t);
    if (idx > 0) queue.unshift(queue.splice(idx, 1)[0]);
    return queue[0];
  }

  function draw() {
    const c = current();
    if (!c) return finish();
    const [kind, kcol] = kindOf(c);
    const pv = preview(c.srs, Date.now(), st.retention);
    const remaining = {
      n: queue.filter((x) => x.srs.state === State.New).length,
      l: queue.filter((x) => x.srs.state === State.Learning || x.srs.state === State.Relearning).length,
      r: queue.filter((x) => x.srs.state === State.Review).length,
    };
    el.innerHTML = `<div class="page">
      <div class="quiz-top" style="max-width:760px;margin:0 auto 24px">
        <a class="icon-btn" href="#/cards" aria-label="End review">${icon("x")}</a>
        <div class="grow"><div class="row between xs faint" style="margin-bottom:6px"><span class="tabular">${reviewed} done</span>
          <span class="tabular"><span style="color:var(--info)">${remaining.n}</span> · <span style="color:var(--warning)">${remaining.l}</span> · <span style="color:var(--primary)">${remaining.r}</span></span></div>
          <div class="bar"><i style="width:${(reviewed / (reviewed + queue.length)) * 100}%"></i></div></div>
      </div>
      <div class="fc-stage ${flipped ? "" : "fc-enter"}">
        <div class="fc ${flipped ? "flipped" : ""}" id="fc" role="button" tabindex="0" aria-label="${flipped ? "Answer shown" : "Tap to show answer"}">
          <div class="fc-face front">
            <div class="fc-meta">${subjectBadge(smap[c.subjectId])}<span class="badge ${kcol}">${kind}</span></div>
            <div class="fc-text">${esc(c.front)}</div>
            <div class="xs faint" style="position:absolute;bottom:20px">Tap or press <kbd>Space</kbd> to reveal</div>
          </div>
          <div class="fc-face back">
            <div class="fc-meta"><span class="xs faint">${esc(c.topic || "")}</span><span class="xs faint">${c.docId && dmap[c.docId] ? esc(dmap[c.docId].name) + " · p." + c.page : ""}</span></div>
            <div class="xs faint" style="max-width:560px">${esc(c.front)}</div>
            <div style="width:48px;height:2px;background:var(--border-strong);border-radius:2px"></div>
            <div class="fc-text" style="text-align:left">${rich(c.back)}</div>
            ${checkHtml(c)}
          </div>
        </div>
      </div>
      ${
        flipped
          ? `<div class="grades">
          <button class="grade again" data-g="1">Again<small>${fmtInterval(pv[1])}</small></button>
          <button class="grade hard" data-g="2">Hard<small>${fmtInterval(pv[2])}</small></button>
          <button class="grade good" data-g="3">Good<small>${fmtInterval(pv[3])}</small></button>
          <button class="grade easy" data-g="4">Easy<small>${fmtInterval(pv[4])}</small></button></div>
          <p class="xs faint" style="text-align:center;margin-top:12px">Keys <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></p>`
          : `<div style="max-width:760px;margin:24px auto 0"><button class="btn primary lg block" id="show">Show answer</button></div>`
      }
    </div>`;
    $("#fc", el).onclick = flip;
    const sh = $("#show", el);
    if (sh) sh.onclick = flip;
    $$("[data-g]", el).forEach((b) => (b.onclick = () => grade(+b.dataset.g)));
    if (!flipped) shownAt = Date.now();
  }

  function flip() {
    if (flipped) return;
    flipped = true;
    haptic(6);
    const fc = $("#fc", el);
    fc.classList.add("flipped");
    setTimeout(draw, 300);
  }

  async function grade(g) {
    if (busy || !flipped) return;
    busy = true;
    const c = queue.shift();
    const wasNew = c.srs.state === State.New;
    c.srs = schedule(c.srs, g, Date.now(), st.retention);
    if (wasNew) c.introduced = today;
    await db.put("cards", c);
    await logActivity({ type: "card", subjectId: c.subjectId, count: 1, correct: g > 1 ? 1 : 0, seconds: Math.round(Math.min(90, (Date.now() - shownAt) / 1000)) });
    counts[g]++;
    reviewed++;
    // still learning and due within 20 min → keep in this session
    if (c.srs.due - Date.now() < 20 * 60000) {
      const pos = Math.min(queue.length, Math.max(2, g === 1 ? 3 : 6));
      queue.splice(pos, 0, c);
    }
    haptic(g === 1 ? 15 : 8);
    flipped = false;
    busy = false;
    draw();
  }

  function finish() {
    if (reviewed >= 10) setTimeout(() => confetti({ count: 90 }), 250);
    const secs = Math.round((Date.now() - started) / 1000);
    el.innerHTML = `<div class="page"><div class="card card-hero pad-lg" style="max-width:640px;margin:40px auto;text-align:center">
      <div class="empty-icon" style="margin:0 auto 16px;width:72px;height:72px;border-radius:24px;background:var(--success-soft);color:var(--success);display:grid;place-items:center">${icon("award", 34)}</div>
      <h1 class="h1">${german() ? "Feierabend!" : "Session complete"}</h1>
      <p class="muted" style="margin-top:8px">${plural(reviewed, "review")} in ${fmtDuration(secs)}</p>
      <div class="grid grid-4" style="margin-top:24px;gap:8px">
        <div class="card flat" style="padding:12px"><div class="stat-value" style="color:var(--danger);font-size:1.4rem">${counts[1]}</div><div class="xs faint">Again</div></div>
        <div class="card flat" style="padding:12px"><div class="stat-value" style="color:var(--warning);font-size:1.4rem">${counts[2]}</div><div class="xs faint">Hard</div></div>
        <div class="card flat" style="padding:12px"><div class="stat-value" style="color:var(--success);font-size:1.4rem">${counts[3]}</div><div class="xs faint">Good</div></div>
        <div class="card flat" style="padding:12px"><div class="stat-value" style="color:var(--info);font-size:1.4rem">${counts[4]}</div><div class="xs faint">Easy</div></div>
      </div>
      <div class="row" style="justify-content:center;margin-top:24px"><a class="btn primary" href="#/today">Back to Today</a><a class="btn" href="#/qbank">Do some MCQs</a></div>
    </div></div>`;
  }

  const onKey = (e) => {
    if (e.target.matches("input,textarea,select")) return;
    if ((e.key === " " || e.key === "Enter") && !flipped) {
      e.preventDefault();
      flip();
    } else if (flipped && "1234".includes(e.key)) grade(+e.key);
    else if (flipped && e.key === " ") {
      e.preventDefault();
      grade(3);
    }
  };
  document.addEventListener("keydown", onKey);
  draw();
  return () => document.removeEventListener("keydown", onKey);
}
