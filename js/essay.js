// Essay questions live in the question bank as a question whose single "option" is the model
// answer, so stats, flags, retry and results work unchanged. q.essay.points is the marking scheme.

export const PASS = 0.6;

export function cleanEssay(e, pages) {
  const points = (Array.isArray(e?.points) ? e.points : []).map((p) => String(p).trim()).filter(Boolean);
  if (!e?.stem || !e.model || points.length < 2) return null;
  const { stem, model, topic, page, difficulty, pearl } = e;
  return { stem, topic, difficulty, pearl, page: pages.includes(page) ? page : pages[0], options: [{ text: model, explanation: "" }], answerIndex: 0, essay: { points } };
}

/** One true/false per point, whatever length the AI sent back. */
export const toHits = (points, covered) => points.map((_, k) => covered?.[k] === true);

export function essayScore(hits) {
  const got = hits.filter(Boolean).length;
  return { got, of: hits.length, pass: got / hits.length >= PASS };
}
