// Cinematic launch: full intro the first time, then a short greeting.
// Profiles with a personal message (e.g. Lara ← Ahmed) get a letter that unfolds
// after the intro, and the message greets her every time she opens the app.
import { settings } from "./db.js";
import { icon, esc, greetingText, dailyLine } from "./ui.js";
import { PROFILE, key, CENTER, isBusiness } from "./profile.js";

const SEEN = key("introSeen");
const LAST = key("greetDay");
const MSG_SESSION = key("msgShown");
const today = () => new Date().toDateString();
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const ECG = isBusiness ? "M0 122 L70 104 L120 112 L190 80 L240 94 L310 60 L360 76 L430 42 L480 54 L600 14" : "M0 70 H150 L170 70 L182 52 L194 70 H232 L246 70 L258 14 L272 122 L286 46 L298 70 H340 L362 70 Q380 40 398 70 H600";
const HEART = "M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.6 4.5c2 0 3.4 1.1 4.4 2.6 1-1.5 2.4-2.6 4.4-2.6 3.6 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z";
const ARROW = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>`;

function shell(inner, cls = "") {
  const el = document.createElement("div");
  el.className = `intro ${cls}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Welcome to PharmaCard AI");
  el.innerHTML = `<div class="intro-bg" aria-hidden="true">
      <i class="orb o1"></i><i class="orb o2"></i><i class="orb o3"></i>
      ${Array.from({ length: 14 }, (_, k) => `<i class="cell" style="--x:${(k * 37) % 100}%;--d:${6 + (k % 5) * 1.7}s;--s:${6 + (k % 4) * 5}px;--delay:${-(k * 0.9)}s"></i>`).join("")}
    </div>${inner}`;
  return el;
}

function letters(word, start = 0) {
  return [...word].map((c, k) => `<span style="--i:${k + start}">${esc(c)}</span>`).join("");
}

let fontLoaded = false;
function loadLetterFont() {
  if (fontLoaded) return;
  fontLoaded = true;
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=Great+Vibes&family=Playfair+Display:ital,wght@0,400;0,500;0,800;0,900;1,400;1,500&display=swap";
  document.head.appendChild(l);
}

/** Romantic scene: drifting petals + warm bokeh. */
function romanceBG() {
  const petals = Array.from({ length: 16 }, (_, k) => {
    const x = (k * 61) % 100;
    const d = 9 + (k % 5) * 2.2;
    const s = 10 + (k % 4) * 4;
    return `<i class="petal" style="--x:${x}%;--d:${d}s;--s:${s}px;--delay:${-(k * 1.3).toFixed(1)}s;--r:${(k * 47) % 360}deg"></i>`;
  }).join("");
  const bokeh = Array.from({ length: 10 }, (_, k) =>
    `<i class="bokeh" style="--x:${(k * 37 + 7) % 100}%;--y:${(k * 53 + 11) % 100}%;--s:${40 + (k % 4) * 30}px;--d:${7 + (k % 3) * 3}s;--delay:${-(k * 0.8).toFixed(1)}s"></i>`
  ).join("");
  return `<div class="romance-bg" aria-hidden="true">${bokeh}${petals}</div>`;
}

/** Deckled (hand-torn) paper edge as a clip-path; seeded so it's the same every time. */
function deckle(seed = 7) {
  let x = seed;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const j = (max) => (rnd() * max).toFixed(1);
  const pts = [];
  for (let t = 0; t <= 100; t += 2.5) pts.push(`${t}% ${j(5)}px`);
  for (let t = 2.5; t <= 100; t += 2.5) pts.push(`calc(100% - ${j(5)}px) ${t}%`);
  for (let t = 97.5; t >= 0; t -= 2.5) pts.push(`${t}% calc(100% - ${j(5)}px)`);
  for (let t = 97.5; t > 0; t -= 2.5) pts.push(`${j(5)}px ${t}%`);
  return `polygon(${pts.join(",")})`;
}

// Ornamental flourish: curls on both ends with a small heart in the middle.
const FLOURISH = `<svg class="flourish" viewBox="0 0 240 28" aria-hidden="true">
  <path pathLength="100" d="M6 16 C16 4 30 4 33 12 C36 20 24 24 21 17 C18 10 34 8 62 14 C80 18 92 14 104 14"/>
  <path pathLength="100" d="M234 16 C224 4 210 4 207 12 C204 20 216 24 219 17 C222 10 206 8 178 14 C160 18 148 14 136 14"/>
  <path class="fl-heart" pathLength="100" d="M120 22 C112 16 108 12 111 8.5 C113.5 5.5 117.5 6.5 120 10 C122.5 6.5 126.5 5.5 129 8.5 C132 12 128 16 120 22 Z"/>
</svg>`;
const DIVIDER = `<svg class="letter-divider" viewBox="0 0 200 14" aria-hidden="true">
  <path pathLength="100" d="M4 7 H84 M116 7 H196"/>
  <path pathLength="100" d="M100 1.5 L105.5 7 L100 12.5 L94.5 7 Z"/>
</svg>`;

/** The letter card. `quick` = the every-open version (no envelope, faster typing). */
function letterHTML({ quick = false } = {}) {
  const env = quick
    ? ""
    : `<div class="envelope" aria-hidden="true">
        <div class="env-back"></div><div class="env-peek"></div><div class="env-front"><span class="env-to">For ${esc(PROFILE.name)}</span></div>
        <div class="env-flap"></div>
        <div class="wax-seal"><i class="half l"></i><i class="half r"></i><span>${esc(PROFILE.from[0])}</span></div>
      </div>`;
  return `<div class="letter-scene ${quick ? "quick" : "full"}">
      ${romanceBG()}
      ${env}
      <div class="letter-wrap">
      <article class="letter" style="clip-path:${deckle(quick ? 11 : 7)}" aria-label="A message from ${esc(PROFILE.from)}">
        <div class="letter-salute">For ${esc(PROFILE.name)},</div>
        ${FLOURISH}
        <p class="letter-text"><span class="ink" aria-hidden="true">${inkHTML(PROFILE.message)}</span><i class="quill" aria-hidden="true"></i><span class="sr-only">${esc(PROFILE.message)}</span></p>
        ${DIVIDER}
        <div class="letter-closing">Always yours,</div>
        <div class="letter-sign"><span class="sig">${esc(PROFILE.from)}</span>
          <svg class="letter-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg>
          <span class="sparks" aria-hidden="true">${"<i></i>".repeat(8)}</span></div>
        <div class="seal-stamp" aria-hidden="true"><span>${esc(PROFILE.from[0])}</span></div>
        <i class="sheen" aria-hidden="true"></i>
      </article>
      </div>
      <button class="intro-go letter-go">${quick ? "Let's study" : "Start studying"} ${ARROW}</button>
    </div>`;
}

/** Words stay unbreakable; each character is its own span so it can "ink" in. */
function inkHTML(text) {
  return text
    .split(" ")
    .map((w) => `<span class="w">${[...w].map((c) => `<span class="c">${esc(c)}</span>`).join("")}</span>`)
    .join(" ");
}

/**
 * Writes the message like wet ink: each character rises out of a soft blur in a
 * lighter "fresh ink" tone that settles into the final colour, while a small warm
 * quill-glow travels with the pen. Natural rhythm: pauses at commas, between words.
 * Tap the letter to finish instantly.
 */
function typeMessage(scene, { delay = 0, speed = 34 } = {}) {
  const chars = [...scene.querySelectorAll(".letter-text .c")];
  const box = scene.querySelector(".letter-text");
  const quill = scene.querySelector(".quill");
  const letter = scene.querySelector(".letter");
  let i = 0;
  let timer;
  let finished = false;
  const moveQuill = (el) => {
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    quill.style.transform = `translate(${r.right - b.left}px, ${r.top - b.top + r.height * 0.62}px)`;
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    chars.forEach((c) => c.classList.add("on"));
    scene.classList.add("typed-done");
  };
  const tick = () => {
    if (finished) return;
    const el = chars[i];
    el.classList.add("on");
    if (i === 0) scene.classList.add("writing");
    moveQuill(el);
    i++;
    if (i >= chars.length) return setTimeout(finish, 350);
    const ch = el.textContent;
    const nextStartsWord = chars[i].parentNode !== el.parentNode;
    let pause = speed * (0.75 + Math.random() * 0.5);
    if (nextStartsWord) pause += speed * 1.4;
    if (ch === ",") pause += 300;
    if (ch === "." || ch === "!") pause += 450;
    timer = setTimeout(tick, pause);
  };
  if (reduced()) finish();
  else timer = setTimeout(tick, delay);
  letter.addEventListener("click", finish);
  return finish;
}

/** press → light blooms from the button → app focuses in behind it */
function launch(el, btn, resolve) {
  if (el.classList.contains("launching")) return;
  const r = btn.getBoundingClientRect();
  el.style.setProperty("--cx", `${r.left + r.width / 2}px`);
  el.style.setProperty("--cy", `${r.top + r.height / 2}px`);
  const flash = document.createElement("div");
  flash.className = "intro-flash";
  el.appendChild(flash);
  el.classList.add("launching");
  try {
    navigator.vibrate?.(12);
  } catch {}
  setTimeout(() => {
    document.documentElement.classList.add("app-enter");
    el.classList.add("dissolve");
  }, 720);
  setTimeout(() => {
    el.remove();
    resolve();
  }, 1300);
  setTimeout(() => document.documentElement.classList.remove("app-enter"), 2100);
}

/** First launch — the "wow" moment. */
function fullIntro(name) {
  if (PROFILE.message) loadLetterFont();
  return new Promise((resolve) => {
    const el = shell(`
      <div class="intro-stage">
        <svg class="intro-ecg" viewBox="0 0 600 140" aria-hidden="true">
          <defs><linearGradient id="ecgG" x1="0" x2="1"><stop offset="0" stop-color="#5483b3" stop-opacity="0"/><stop offset=".35" stop-color="#7da0ca"/><stop offset=".6" stop-color="#c1e8ff"/><stop offset="1" stop-color="#5483b3" stop-opacity="0"/></linearGradient></defs>
          <path class="ecg-glow" d="${ECG}"/><path class="ecg-line" d="${ECG}"/>
          <circle class="ecg-dot" r="5"><animateMotion dur="2.2s" begin="0.2s" fill="freeze" path="${ECG}" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .25 1"/></circle>
        </svg>
        <div class="intro-brand"><span class="intro-mark" aria-hidden="true">${icon("pulse", 30, 'style="stroke-width:2.4"')}</span>
          <span class="intro-word">${letters("pharmacard")}<i class="intro-dot"></i></span></div>
        <h1 class="intro-hi">${PROFILE.demo ? `<span class="hi-wave">Welcome to</span> <span class="hi-name">${esc(CENTER || "BigNotes")}</span>` : `<span class="hi-wave">Hi,</span> <span class="hi-name">${esc(name)}</span>`}<span class="hi-period">.</span></h1>
        <p class="intro-sub">Your Pharmacy notes become MCQs &amp; flashcards.<br>${PROFILE.tagline}</p>
        <div class="intro-feats" aria-hidden="true">${PROFILE.chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>
        <button class="intro-go">Let's begin ${ARROW}</button>
      </div>
      <div class="intro-powered">For study only, ask a pharmacist</div>`);
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("play"));
    const go = el.querySelector(".intro-go");
    const markSeen = () => {
      localStorage.setItem(SEEN, "1");
      localStorage.setItem(LAST, today());
      sessionStorage.setItem(MSG_SESSION, "1");
    };

    const toLetter = () => {
      if (el.classList.contains("to-letter")) return;
      markSeen();
      el.classList.add("to-letter", "romance");
      setTimeout(() => {
        el.insertAdjacentHTML("beforeend", letterHTML());
        const scene = el.querySelector(".letter-scene");
        // envelope rises → seal breaks → flap opens → letter slides out and unfolds → typing
        requestAnimationFrame(() => scene.classList.add("env-in"));
        setTimeout(() => scene.classList.add("seal-break"), 1100);
        setTimeout(() => scene.classList.add("flap-open"), 1600);
        setTimeout(() => scene.classList.add("letter-out"), 2300);
        typeMessage(scene, { delay: 3300, speed: 27 });
        const btn = el.querySelector(".letter-go");
        btn.onclick = () => launch(el, btn, resolve);
      }, 550);
    };
    const done = () => {
      if (PROFILE.message) return toLetter();
      markSeen();
      launch(el, go, resolve);
    };
    go.onclick = done;
    setTimeout(() => go.focus({ preventScroll: true }), 3600);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      const lb = el.querySelector(".letter-go");
      if (lb) launch(el, lb, resolve);
      else done();
    });
  });
}

/** Every open (once per session) for profiles with a personal message. */
function messageGreeting(name) {
  loadLetterFont();
  return new Promise((resolve) => {
    const el = shell(`
      <div class="msg-hi"><span>${esc(greetingText())},</span> <b class="hi-name">${esc(name)}</b></div>
      ${letterHTML({ quick: true })}
      <div class="intro-powered">For study only, ask a pharmacist</div>`, "is-message romance");
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("play"));
    sessionStorage.setItem(MSG_SESSION, "1");
    localStorage.setItem(LAST, today());
    const scene = el.querySelector(".letter-scene");
    requestAnimationFrame(() => scene.classList.add("letter-out"));
    typeMessage(scene, { delay: 800, speed: 15 });
    const btn = el.querySelector(".letter-go");
    btn.onclick = () => launch(el, btn, resolve);
    el.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === "Escape") && launch(el, btn, resolve));
  });
}

/** Once a day — 2 s heartbeat greeting, tap to skip. */
function dailyGreeting(name) {
  return new Promise((resolve) => {
    const el = shell(`
      <div class="intro-stage short">
        <svg class="intro-ecg" viewBox="0 0 600 140" aria-hidden="true">
          <defs><linearGradient id="ecgG" x1="0" x2="1"><stop offset="0" stop-color="#5483b3" stop-opacity="0"/><stop offset=".5" stop-color="#c1e8ff"/><stop offset="1" stop-color="#5483b3" stop-opacity="0"/></linearGradient></defs>
          <path class="ecg-glow" d="${ECG}"/><path class="ecg-line" d="${ECG}"/></svg>
        <h1 class="intro-hi"><span class="hi-wave">${esc(greetingText())},</span> <span class="hi-name">${esc(name)}</span></h1>
        <p class="intro-sub">${esc(dailyLine())}</p>
      </div>
      <div class="intro-powered">For study only, ask a pharmacist</div>`, "is-short");
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("play"));
    let gone = false;
    const done = () => {
      if (gone) return;
      gone = true;
      localStorage.setItem(LAST, today());
      el.classList.add("fade-out");
      setTimeout(() => {
        el.remove();
        resolve();
      }, 450);
    };
    el.addEventListener("click", done);
    setTimeout(done, 2300);
  });
}

export function runIntro({ force = false, message = false } = {}) {
  const s = settings.get();
  const name = (s.name || PROFILE.name).trim();
  if (message && PROFILE.message) return messageGreeting(name);
  if (reduced() && !force) {
    localStorage.setItem(SEEN, "1");
    if (PROFILE.message && !sessionStorage.getItem(MSG_SESSION)) return messageGreeting(name);
    return Promise.resolve();
  }
  // demo: the full show on every new visit, so each teacher sees it
  const DEMO_SESSION = key("demoIntro");
  if (PROFILE.demo && !sessionStorage.getItem(DEMO_SESSION)) {
    sessionStorage.setItem(DEMO_SESSION, "1");
    return fullIntro(name);
  }
  if (force || !localStorage.getItem(SEEN)) return fullIntro(name);
  if (PROFILE.message && !sessionStorage.getItem(MSG_SESSION)) return messageGreeting(name);
  if (s.dailyGreeting !== false && localStorage.getItem(LAST) !== today()) return dailyGreeting(name);
  return Promise.resolve();
}

export const hasMessage = !!PROFILE.message;
