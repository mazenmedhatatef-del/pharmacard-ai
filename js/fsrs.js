// FSRS-4.5 spaced repetition scheduler (the algorithm modern Anki uses).
// Grades: 1 Again · 2 Hard · 3 Good · 4 Easy

const W = [
  0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975,
  2.2042, 0.2407, 2.9466, 0.5034, 0.6567,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const MAX_IVL = 3650;

export const State = { New: 0, Learning: 1, Review: 2, Relearning: 3 };

export function newCardState() {
  return { state: State.New, due: Date.now(), stability: 0, difficulty: 0, reps: 0, lapses: 0, last: 0 };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const retrievability = (elapsedDays, s) => Math.pow(1 + (FACTOR * elapsedDays) / s, DECAY);
const initS = (g) => Math.max(W[g - 1], 0.1);
const initD = (g) => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
const nextD = (d, g) => {
  const dd = d - W[6] * (g - 3);
  return clamp(W[7] * initD(4) + (1 - W[7]) * dd, 1, 10);
};
const recallS = (d, s, r, g) =>
  s *
  (Math.exp(W[8]) *
    (11 - d) *
    Math.pow(s, -W[9]) *
    (Math.exp(W[10] * (1 - r)) - 1) *
    (g === 2 ? W[15] : 1) *
    (g === 4 ? W[16] : 1) +
    1);
const forgetS = (d, s, r) =>
  Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));

function ivlDays(s, retention) {
  const i = (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return clamp(Math.round(i), 1, MAX_IVL);
}

/** Returns the next scheduling state for a card given a grade. Pure. */
export function schedule(card, grade, now = Date.now(), retention = 0.9) {
  const c = { ...card };
  const elapsed = c.last ? Math.max(0, (now - c.last) / DAY) : 0;
  c.reps += 1;
  c.last = now;

  if (c.state === State.New) {
    c.stability = initS(grade);
    c.difficulty = initD(grade);
    if (grade === 1) return { ...c, state: State.Learning, due: now + 1 * MIN };
    if (grade === 2) return { ...c, state: State.Learning, due: now + 5 * MIN };
    if (grade === 3) return { ...c, state: State.Learning, due: now + 10 * MIN };
    return { ...c, state: State.Review, due: now + ivlDays(c.stability, retention) * DAY };
  }

  if (c.state === State.Learning || c.state === State.Relearning) {
    c.difficulty = nextD(c.difficulty, grade);
    // short-term stability update (FSRS-5 style)
    c.stability = Math.max(0.1, c.stability * Math.exp(W[17] * (grade - 3 + W[18])));
    if (grade === 1) return { ...c, due: now + 1 * MIN };
    if (grade === 2) return { ...c, due: now + 6 * MIN };
    const good = ivlDays(c.stability, retention);
    const days = grade === 4 ? Math.max(good + 1, ivlDays(c.stability * 1.3, retention)) : good;
    return { ...c, state: State.Review, due: now + days * DAY };
  }

  // Review
  const r = retrievability(elapsed, c.stability);
  c.difficulty = nextD(c.difficulty, grade);
  if (grade === 1) {
    c.lapses += 1;
    c.stability = forgetS(c.difficulty, c.stability, r);
    return { ...c, state: State.Relearning, due: now + 10 * MIN };
  }
  c.stability = recallS(c.difficulty, card.stability, r, grade);
  return { ...c, due: now + ivlDays(c.stability, retention) * DAY };
}

/** Preview the interval each grade would produce — shown on the buttons. */
export function preview(card, now = Date.now(), retention = 0.9) {
  const out = {};
  let prev = 0;
  for (const g of [1, 2, 3, 4]) {
    let due = schedule(card, g, now, retention).due;
    // keep Hard < Good < Easy for review cards
    if (card.state === State.Review && g > 1 && due <= prev) due = prev + DAY;
    prev = due;
    out[g] = due - now;
  }
  return out;
}

export function fmtInterval(ms) {
  const m = Math.round(ms / MIN);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(ms / DAY);
  if (d < 30) return `${d}d`;
  const mo = d / 30;
  if (mo < 12) return `${mo.toFixed(mo < 3 ? 1 : 0)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

export const isDue = (card, now = Date.now()) => (card.srs?.due ?? 0) <= now;
export const isNew = (card) => (card.srs?.state ?? 0) === State.New;
export const isMature = (card) => (card.srs?.stability ?? 0) >= 21;
