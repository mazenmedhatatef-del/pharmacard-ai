import { db, settings, dayKey } from "../db.js";
import { PROFILE, CENTER, isBusiness } from "../profile.js";
import { icon, esc, ring, pct, daysUntil, fmtDuration, plural, greetingText, dailyLine, confetti, banner, german, $ } from "../ui.js";
import { setTheme } from "../app.js";
import { isDue, State, isMature } from "../fsrs.js";
import { subjectsMap, activity, streak, heatmapHTML } from "./common.js";

export async function render(el) {
  const st = settings.get();
  const [{ list: subjects }, cards, questions, cases, docs, act] = await Promise.all([
    subjectsMap(),
    db.all("cards"),
    db.all("questions"),
    db.all("cases"),
    db.all("docs"),
    activity(),
  ]);
  const now = Date.now();
  const dueReview = cards.filter((c) => c.srs.state !== State.New && isDue(c, now)).length;
  const newAvail = Math.min(cards.filter((c) => c.srs.state === State.New).length, st.newCardsPerDay);
  const today = act.byDay[dayKey()] || { items: 0, seconds: 0, mcq: 0, mcqCorrect: 0, cards: 0 };
  const strk = streak(act.byDay);
  const goal = st.dailyGoal || 100;
  const unseenQ = questions.filter((q) => !q.stats?.attempts).length;
  const wrongQ = questions.filter((q) => q.stats?.lastWrong).length;

  // Next best action
  let hero;
  if (!docs.length) {
    hero = {
      eyebrow: "Let's set you up",
      title: "Drop in your first <em>notes</em>",
      text: "Upload your Pharmacy notes as a PDF. PharmaCard AI turns them into MCQs and flashcards, and checks every answer against your notes.",
      cta: `<a class="btn primary lg" href="#/library">${icon("upload")} Upload a PDF</a>`,
    };
  } else if (dueReview + newAvail > 0) {
    hero = {
      eyebrow: "Up next",
      title: `${dueReview + newAvail} cards are <em>ready</em>`,
      text: `${plural(dueReview, "review")} due and ${plural(newAvail, "new card")} for today. Short sessions every day beat long ones.`,
      cta: `<a class="btn primary lg" href="#/review">${icon("play")} Start review</a>
            ${wrongQ ? `<a class="btn lg" href="#/qbank">Fix ${wrongQ} wrong answers</a>` : ""}`,
    };
  } else if (wrongQ || unseenQ) {
    hero = {
      eyebrow: "Up next",
      title: wrongQ ? `Fix your <em>weak spots</em>` : `${unseenQ} questions <em>waiting</em>`,
      text: wrongQ
        ? `${plural(wrongQ, "question")} you got wrong last time. Re-doing them is the fastest way to lock it in.`
        : "You're caught up on cards. Hit the question bank while it's fresh.",
      cta: `<a class="btn primary lg" href="#/qbank">${icon("questions")} Practice now</a>`,
    };
  } else {
    hero = {
      eyebrow: "All caught up",
      title: "Nothing due. <em>Nice.</em>",
      text: "Generate more material from a lecture, or run a focus session on new content.",
      cta: `<a class="btn primary lg" href="#/library">${icon("sparkles")} Generate more</a>`,
    };
  }

  // Exams
  const exams = subjects
    .filter((s) => s.examDate && daysUntil(s.examDate) >= 0)
    .sort((a, b) => new Date(a.examDate) - new Date(b.examDate))
    .slice(0, 4);

  // Mastery per subject
  const mastery = subjects.map((s) => {
    const qs = questions.filter((q) => q.subjectId === s.id);
    const att = qs.reduce((a, q) => a + (q.stats?.attempts || 0), 0);
    const cor = qs.reduce((a, q) => a + (q.stats?.correct || 0), 0);
    const cs = cards.filter((c) => c.subjectId === s.id);
    const mature = cs.filter(isMature).length;
    return { s, acc: pct(cor, att), att, cards: cs.length, mature, qs: qs.length };
  });

  // Weak topics
  const topics = {};
  for (const q of questions) {
    if (!q.stats?.attempts) continue;
    const k = (q.topic || "General").trim();
    const t = (topics[k] ||= { a: 0, c: 0, subjectId: q.subjectId });
    t.a += q.stats.attempts;
    t.c += q.stats.correct;
  }
  const weak = Object.entries(topics)
    .filter(([, t]) => t.a >= 2)
    .map(([k, t]) => ({ k, acc: pct(t.c, t.a), a: t.a }))
    .sort((a, b) => a.acc - b.acc)
    .slice(0, 5);

  const dateStr = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  el.innerHTML = `<div class="page">
    <header class="page-head">
      <div>
        <div class="eyebrow">${esc(dateStr)}</div>
        <h1 class="display" style="margin-top:6px">${greetingText()}, <em>${esc(st.name || (isBusiness ? "Boss" : "Doctor"))}</em></h1>
        <p class="daily-line">${esc(dailyLine())}</p>
      </div>
      <div class="actions">
        <span class="badge amber" style="min-height:36px;padding:0 14px;font-size:.85rem">${icon("flame", 16)} ${strk}-day streak</span>
        <button class="icon-btn" id="themeToggle" aria-label="Switch light or dark">${icon(["ocean-light", "munich", "salad"].includes(document.documentElement.dataset.theme) ? "moon" : "sun")}</button>
        <a class="icon-btn" href="#/settings" aria-label="Settings">${icon("settings")}</a>
      </div>
    </header>
    ${PROFILE.demo ? demoBanner() : ""}

    <div class="grid grid-hero">
      <section class="card card-hero pad-lg" style="display:flex;flex-direction:column;justify-content:space-between;gap:24px;min-height:260px">
        ${PROFILE.pet ? `<button class="rain-pet" id="rainPet" aria-label="${esc(PROFILE.pet.name)}, tap to say hi">
          <span class="rain-bubble" id="rainSay">${esc(PROFILE.pet.lines[new Date().getDate() % PROFILE.pet.lines.length])}</span>
          <img src="${PROFILE.pet.photo}" alt="" width="96" height="96" decoding="async" fetchpriority="high"><i class="rain-paw" aria-hidden="true"></i></button>` : ""}
        <div class="stack-sm">
          <div class="eyebrow" style="color:var(--primary)">${hero.eyebrow}</div>
          <h2 class="h1">${hero.title}</h2>
          <p class="muted" style="max-width:520px">${hero.text}</p>
        </div>
        <div class="row wrap">${hero.cta}</div>
      </section>

      <section class="card pad-lg goal-card">
        <div style="position:relative;flex:none">
          ${ring(today.items / goal, { size: 132, stroke: 12 })}
          <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center">
            <div><div class="stat-value">${today.items}</div><div class="xs faint">of ${goal}</div></div>
          </div>
        </div>
        <div class="stack-sm">
          <div class="eyebrow">Daily goal</div>
          <div class="h3">${today.items >= goal ? "Goal smashed." : `${goal - today.items} to go`}</div>
          <p class="small muted">${today.cards} cards · ${today.mcq} questions${today.mcq ? ` · ${pct(today.mcqCorrect, today.mcq)}% correct` : ""}</p>
          <p class="small faint">${icon("clock", 14, 'style="display:inline;vertical-align:-2px"')} ${fmtDuration(today.seconds)} studied today</p>
        </div>
      </section>
    </div>

    <div class="grid grid-3" style="margin-top:16px">
      ${stat("cards", "var(--primary)", "var(--primary-soft)", dueReview + newAvail, "Cards due today")}
      ${stat("questions", "var(--info)", "var(--info-soft)", questions.length, "Questions in bank")}
      ${stat("target", "var(--success)", "var(--success-soft)", overallAcc(questions) + "%", "Overall accuracy")}
    </div>

    <div class="grid grid-hero" style="margin-top:16px">
      <section class="card">
        <div class="section-head"><h3 class="h3">Consistency</h3><span class="xs faint">last 22 weeks</span></div>
        <div style="overflow-x:auto;padding-bottom:4px">${heatmapHTML(act.byDay)}</div>
        <div class="row xs faint" style="margin-top:12px;gap:6px">Less
          <span class="heatmap" style="grid-template-rows:1fr;grid-auto-flow:column"><i></i><i data-l="1"></i><i data-l="2"></i><i data-l="3"></i><i data-l="4"></i></span> More</div>
      </section>
      <section class="card">
        <div class="section-head"><h3 class="h3">Exams</h3><a class="btn ghost sm" href="#/library">Edit</a></div>
        ${
          exams.length
            ? `<div class="list">${exams
                .map((s) => {
                  const d = daysUntil(s.examDate);
                  // exam pace: unseen questions + not-yet-learned cards spread over the days left
                  const left =
                    questions.filter((q) => q.subjectId === s.id && !q.stats?.attempts).length +
                    cards.filter((c) => c.subjectId === s.id && c.srs.state === State.New && !c.suspended).length;
                  const perDay = Math.ceil(left / Math.max(1, d));
                  return `<div class="list-item" style="padding:12px 0">
                  <span class="dot" style="background:${s.color}"></span>
                  <div class="grow"><div style="font-weight:600">${esc(s.name)}</div>
                  <div class="xs faint">${new Date(s.examDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${left ? ` · pace <b style="color:var(--text-2)">${perDay}/day</b> to cover ${left} new items` : " · all material seen"}</div></div>
                  <div style="text-align:right"><div class="stat-value" style="font-size:1.4rem;color:${d <= 7 ? "var(--danger)" : d <= 21 ? "var(--warning)" : "var(--text)"}">${d}</div><div class="xs faint">days</div></div></div>`;
                })
                .join("")}</div>`
            : `<p class="small faint">Add exam dates to your subjects to see a countdown here.</p>`
        }
      </section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="section-head"><h3 class="h3">Subject mastery</h3></div>
        ${
          mastery.length
            ? `<div class="stack">${mastery
                .map(
                  (m) => `<a href="#/subject/${m.s.id}" class="stack-sm" style="gap:6px">
                <div class="row between small"><span class="row" style="gap:8px"><span class="dot" style="background:${m.s.color}"></span><b>${esc(m.s.name)}</b></span>
                <span class="faint tabular">${m.att ? m.acc + "% · " : ""}${m.mature}/${m.cards} mature</span></div>
                <div class="bar"><i style="width:${m.cards ? pct(m.mature, m.cards) : m.acc}%;background:${m.s.color}"></i></div></a>`
                )
                .join("")}</div>`
            : `<p class="small faint">Create subjects in the Library to track mastery.</p>`
        }
      </section>
      <section class="card">
        <div class="section-head"><h3 class="h3">Weakest topics</h3><a class="btn ghost sm" href="#/qbank">Practice</a></div>
        ${
          weak.length
            ? `<div class="list">${weak
                .map(
                  (w) => `<div class="list-item" style="padding:10px 0;min-height:0">
                <div class="grow small" style="font-weight:550">${esc(w.k)}</div>
                <span class="badge ${w.acc < 50 ? "red" : w.acc < 75 ? "amber" : "green"}">${w.acc}%</span></div>`
                )
                .join("")}</div>`
            : `<p class="small faint">Answer a few questions and your weak topics will show up here.</p>`
        }
      </section>
    </div>
  </div>`;

  // quick light/dark switch with the chosen animation
  $("#themeToggle", el).onclick = async (e) => {
    const light = ["ocean-light", "munich", "salad"].includes(document.documentElement.dataset.theme);
    const btn = e.currentTarget;
    await setTheme(light ? "scrubs" : "ocean-light", btn);
    btn.innerHTML = icon(light ? "sun" : "moon");
  };

  // daily goal reached → celebrate once per day
  const key = PROFILE.ns + ".goalCelebrated";
  if (today.items >= goal && localStorage.getItem(key) !== dayKey()) {
    localStorage.setItem(key, dayKey());
    setTimeout(() => {
      confetti({ y: 0.3 });
      banner(german() ? "Meister!" : "Goal!", `Daily goal done · ${today.items} items`);
    }, 500);
  }
  const pet = el.querySelector("#rainPet");
  if (pet) {
    let n = new Date().getDate();
    let hideT;
    const talk = (ms) => {
      pet.classList.add("talk");
      clearTimeout(hideT);
      hideT = setTimeout(() => pet.classList.remove("talk"), ms);
    };
    setTimeout(() => talk(4500), 500);
    pet.onclick = () => {
      talk(3800);
      n++;
      const say = el.querySelector("#rainSay");
      say.classList.remove("pop");
      void say.offsetWidth;
      say.textContent = PROFILE.pet.lines[n % PROFILE.pet.lines.length];
      say.classList.add("pop");
      pet.classList.remove("purr");
      void pet.offsetWidth;
      pet.classList.add("purr");
      for (let k = 0; k < 6; k++) {
        const h = document.createElement("i");
        h.className = "rain-heart";
        h.style.setProperty("--dx", `${(k - 2.5) * 14 + (Math.random() * 10 - 5)}px`);
        h.style.setProperty("--d", `${0.9 + Math.random() * 0.6}s`);
        h.style.animationDelay = `${k * 60}ms`;
        pet.appendChild(h);
        setTimeout(() => h.remove(), 1800);
      }
      try {
        navigator.vibrate?.(8);
      } catch {}
    };
  }
}

function stat(ic, color, bg, value, label) {
  return `<div class="card stat"><div class="stat-icon" style="background:${bg};color:${color}">${icon(ic)}</div>
    <div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
}
function overallAcc(qs) {
  let a = 0,
    c = 0;
  qs.forEach((q) => {
    a += q.stats?.attempts || 0;
    c += q.stats?.correct || 0;
  });
  return pct(c, a);
}

function demoBanner() {
  const wa = PROFILE.contact?.whatsapp;
  const msg = encodeURIComponent(`Hi Manzarlo, I saw the BigNotes demo${CENTER ? ` for ${CENTER}` : ""} and I'd like it for my students.`);
  return `<section class="demo-banner card">
    <div class="demo-glow" aria-hidden="true"></div>
    <div class="grow stack-sm">
      <div class="row wrap" style="gap:8px"><span class="demo-live"><i></i> Live demo</span>${CENTER ? `<span class="badge">Prepared for ${esc(CENTER)}</span>` : ""}</div>
      <h2 class="h2">Your PDFs → exam practice, <em>in seconds</em>.</h2>
      <p class="small muted" style="max-width:640px">Two sample lessons are loaded: <b>Physics</b> in English and <b>Biology</b> in Arabic. Students upload your lesson PDFs and the AI writes bubble-sheet MCQs with explanations, flashcards that repeat at the right time, step-by-step problems and a revision sheet.</p>
    </div>
    <div class="demo-actions">
      <a class="btn primary" href="#/qbank">${icon("play", 16)} Try the sample quiz</a>
      <a class="btn" href="#/library">${icon("library", 16)} See the lessons</a>
      ${wa ? `<a class="btn" href="https://wa.me/${encodeURIComponent(wa)}?text=${msg}" target="_blank" rel="noopener">${icon("heart", 16)} Get this for your center</a>` : ""}
    </div>
  </section>`;
}
