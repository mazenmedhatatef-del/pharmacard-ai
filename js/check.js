// Feature 3: accuracy check against the notes. No AI here: plain text matching,
// so the result does not depend on the AI being honest.

// Make text easy to compare: lower case, one space between words.
function clean(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

// All amounts (number + unit) in a text, e.g. "Give 500 mg twice, max 4 g" -> ["500mg", "4g"].
// The unit matters: "6 hours" in the notes must not make an invented "6 g" look correct.
function amountsIn(text) {
  return clean(text).replace(/(\d)\s+(?=[a-zµ%])/g, "$1").match(/\d+(\.\d+)?[a-zµ%]*/g) || [];
}

// Check one card or question. "answer" is the text the student must learn.
// Returns a list of problems. An empty list means the check passed.
function checkItem(notes, quote, answer) {
  const problems = [];
  const n = clean(notes);
  if (!clean(quote)) {
    problems.push("The AI gave no sentence from your notes.");
  } else if (!n.includes(clean(quote))) {
    problems.push("The sentence the AI quoted is not in your notes.");
  }
  // A number (dose, mg, days, %) in the answer that is not in the notes may be invented.
  // shortcut: "6 hrs" vs "6 hours" in the notes is flagged too; the student then checks it by hand.
  const notesAmounts = amountsIn(notes);
  for (const amount of amountsIn(answer)) {
    if (!notesAmounts.includes(amount)) {
      problems.push('The amount "' + amount + '" is not in your notes. It may be an invented dose.');
    }
  }
  return problems;
}

// The question (MCQ stem) can invent a dose too, e.g. "a patient took 20 grams".
// Only amounts with a dose unit count here: ages and times ("55-year-old", "2 days") are normal in a question.
// Wrong options are not checked: they may hold amounts that are not in the notes on purpose.
const DOSE = /^\d+(\.\d+)?(mg|mcg|µg|g|grams?|kg|ml|l|iu|units?|mmol|%)$/;
function checkQuestion(notes, question) {
  const notesAmounts = amountsIn(notes);
  return amountsIn(question)
    .filter((amount) => DOSE.test(amount) && !notesAmounts.includes(amount))
    .map((amount) => 'The question says "' + amount + '", which is not in your notes. It may be an invented dose.');
}

export { checkItem, checkQuestion, clean, amountsIn };
