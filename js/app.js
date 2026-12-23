import { db, settings, onChange } from "./db.js";
import { icon, $, esc, toast } from "./ui.js";
import { isDue } from "./fsrs.js";
import { PROFILE } from "./profile.js";

// The menu: the doctor's 3 features (1 upload notes, 2 MCQs + flashcards, 3 the accuracy check is shown on every item)
const NAV = [
  { group: "Study" },
  { path: "today", label: "Today", icon: "home" },
  { path: "library", label: "My notes", short: "Notes", icon: "library" },
  { group: "Practice" },
  { path: "qbank", label: "MCQs", short: "MCQs", icon: "questions", badge: "q" },
  { path: "cards", label: "Flashcards", short: "Cards", icon: "cards", badge: "due" },
  { group: "Tools" },
  { path: "settings", label: "Settings", icon: "settings" },
];
const TABS = ["today", "library", "qbank", "cards", "settings"];

const ROUTES = {
  today: () => import("./views/today.js"),
  library: () => import("./views/library.js"),
  subject: () => import("./views/library.js").then((m) => ({ render: m.renderSubject })),
  doc: () => import("./views/doc.js"),
  qbank: () => import("./views/qbank.js"),
  quiz: () => import("./views/qbank.js").then((m) => ({ render: m.renderQuiz })),
  cards: () => import("./views/cards.js"),
  review: () => import("./views/cards.js").then((m) => ({ render: m.renderReview })),
  settings: () => import("./views/settings.js"),
};

// Transient state passed between routes (e.g. quiz config)
export const session = {};

export function go(path) {
  location.hash = "#/" + path;
}

function parse() {
  const h = location.hash.replace(/^#\/?/, "") || "today";
  const [route, ...rest] = h.split("/");
  return { route: ROUTES[route] ? route : "today", params: rest.map(decodeURIComponent) };
}

async function badges() {
  const now = Date.now();
  const cards = await db.all("cards");
  const due = cards.filter((c) => isDue(c, now) && c.srs.state !== 0).length;
  const fresh = cards.filter((c) => c.srs.state === 0).length;
  const newCap = settings.get().newCardsPerDay;
  return { due: due + Math.min(fresh, newCap), q: 0 };
}

async function renderNav(active) {
  const b = await badges();
  const activeTop = { subject: "library", doc: "library", quiz: "qbank", review: "cards", case: "cases" }[active] || active;
  $("#nav").innerHTML = NAV.map((n) =>
    n.group
      ? `<div class="nav-label">${n.group}</div>`
      : `<a class="nav-item" href="#/${n.path}" ${n.path === activeTop ? 'aria-current="page"' : ""}>
          ${icon(n.icon)}<span>${n.label}</span>
          ${n.badge === "due" && b.due ? `<span class="badge teal">${b.due}</span>` : ""}</a>`
  ).join("");
  $("#tabbar").innerHTML = TABS.map((p) => {
    const n = NAV.find((x) => x.path === p);
    return `<a class="tab" href="#/${p}" ${p === activeTop ? 'aria-current="page"' : ""}>${icon(n.icon, 22)}<span>${n.short || n.label}</span></a>`;
  }).join("");
}

let cleanup = null;
let token = 0;
async function router() {
  const { route, params } = parse();
  const my = ++token;
  if (typeof cleanup === "function") {
    try {
      cleanup();
    } catch {}
  }
  cleanup = null;
  renderNav(route);
  const main = $("#main");
  try {
    const mod = await ROUTES[route]();
    if (my !== token) return;
    main.scrollTop = 0;
    main.dataset.fresh = "1"; // page-in animation only on route change, not on re-draws
    setTimeout(() => my === token && delete main.dataset.fresh, 600);
    // each route renders into its own host, so a slow older route can't overwrite a newer one
    const host = document.createElement("div");
    // The doctor's rule for health apps: the warning is on every screen.
    const warning = document.createElement("p");
    warning.className = "study-only";
    warning.innerHTML = "<b>For study only, ask a pharmacist.</b> The AI can be wrong: check every drug fact and dose against your notes. Not medical advice.";
    main.replaceChildren(warning, host);
    const c = await mod.render(host, params);
    if (my === token) cleanup = c;
    else if (typeof c === "function") c();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="page"><div class="callout warn">${icon("alert")}<div><b>Something went wrong.</b><br>${esc(e.message)}</div></div></div>`;
  }
}

export const THEME_BG = {
  rain: "#f6f4f1", smile: "#f3fbf9", ocean: "#021024", "ocean-light": "#eef7ff", scrubs: "#05080b", munich: "#f6f6f8", salad: "#f3ead8", executive: "#0b1526" };
export function applyTheme() {
  const legacy = { dark: "ocean", light: "ocean-light" };
  const t = legacy[settings.get().theme] || settings.get().theme || "auto";
  // Auto: Ocean Light by day, Midnight Scrubs by night (follows the device appearance)
  const actual = t === "auto" ? (matchMedia("(prefers-color-scheme: light)").matches ? "ocean-light" : "scrubs") : t;
  document.documentElement.dataset.theme = actual;
  document.querySelector('meta[name="theme-color"]').content = THEME_BG[actual] || "#021024";
}

export const THEME_ANIMS = [
  ["circle", "Ripple", "Circle grows from where you tap"],
  ["fade", "Crossfade", "Soft dissolve"],
  ["wipe", "Curtain", "Diagonal sweep"],
  ["blur", "Dream", "Blur & scale morph"],
  ["flip", "Kickoff", "3D page turn"],
  ["none", "Instant", "No animation"],
];

/** Switch theme with a smooth, choosable animation (View Transitions API; colour-fade fallback). */
export function setTheme(theme, origin, animOverride) {
  if (theme) settings.set({ theme });
  const anim = animOverride || settings.get().themeAnim || "circle";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  if (origin) {
    const r = origin.getBoundingClientRect ? origin.getBoundingClientRect() : { left: origin.x, top: origin.y, width: 0, height: 0 };
    root.style.setProperty("--vt-x", `${r.left + r.width / 2}px`);
    root.style.setProperty("--vt-y", `${r.top + r.height / 2}px`);
  } else {
    root.style.setProperty("--vt-x", "50vw");
    root.style.setProperty("--vt-y", "50vh");
  }
  if (anim === "none" || reduce) return applyTheme();
  if (document.startViewTransition) {
    root.dataset.vt = anim;
    const t = document.startViewTransition(() => applyTheme());
    t.finished.finally(() => delete root.dataset.vt);
    return t.finished;
  }
  // fallback: tween colours
  root.classList.add("theme-tween");
  applyTheme();
  setTimeout(() => root.classList.remove("theme-tween"), 650);
}

window.addEventListener("hashchange", router);
let navTimer;
onChange((store) => {
  if (store === "cards") {
    clearTimeout(navTimer);
    navTimer = setTimeout(() => renderNav(parse().route), 300);
  }
});
matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => setTheme(null, null, "fade"));

// Surgena (display font) — files listed in assets/fonts/fonts.json. Body text stays Sora.
async function loadSurgena() {
  try {
    const res = await fetch("assets/fonts/fonts.json");
    if (!res.ok) return;
    const { family = "Surgena", files = [] } = await res.json();
    const type = { woff2: "woff2", otf: "opentype", ttf: "truetype", woff: "woff" };
    const css = files
      .map((f) => {
        const ext = f.file.split(".").pop().toLowerCase();
        return `@font-face{font-family:"${family}";font-weight:${f.weight || 400};font-style:${f.style || "normal"};font-display:swap;src:url("assets/fonts/${f.file}") format("${type[ext] || ext}")}`;
      })
      .join("");
    const st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
  } catch {}
}

// One-time setup link: https://…/#setup=<GeminiKey>
// The part after # never leaves the device, so the key isn't in the public code or server logs.
function takeSetupKey() {
  // #setup=<key>  or  #setup=<key>&name=Ahmed  (one link per person → own quota + own greeting)
  const m = location.hash.match(/^#setup=([A-Za-z0-9_.-]{20,})(?:&name=([^&]{1,40}))?/);
  if (!m) return false;
  const patch = { apiKey: m[1] };
  if (m[2]) {
    try {
      patch.name = decodeURIComponent(m[2]).replace(/[<>"]/g, "").trim() || undefined;
    } catch {}
  }
  settings.set(patch);
  history.replaceState(null, "", location.pathname + location.search + "#/today");
  document.querySelector(".setup-sheet")?.remove();
  setTimeout(() => toast("AI is set up on this device — you're ready to go", "success", 4000), 600);
  return true;
}
takeSetupKey();
// the link may also be opened in a tab that's already on the app (hash-only change, no reload)
window.addEventListener("hashchange", () => takeSetupKey() && router());

applyTheme();
loadSurgena();
if (PROFILE.title) document.title = PROFILE.title;
const ready = Promise.resolve();
ready.then(router);
import("./intro.js")
  .then((m) => m.runIntro())
  .catch(() => {})
  .then(() => import("./setup.js"))
  .then((m) => {
    if (m.needsSetup()) setTimeout(m.showSetup, 500);
  })
  .catch(() => {});

// Ask the browser to keep our data (important on Safari)
navigator.storage?.persist?.().catch(() => {});
