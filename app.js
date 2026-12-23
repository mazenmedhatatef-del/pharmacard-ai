// PharmaCard AI: the whole app logic. check.js holds the accuracy check.

const MAX_CHARS = 30000; // about 15 pages of notes; more is cut so the AI request stays small
const MODELS = ["gemini-2.5-flash", "gemini-flash-lite-latest"]; // if the first is busy or out of quota, try the next

const $ = (id) => document.getElementById(id);

// ---------- Welcome screen and menu ----------
if (localStorage.getItem("pharmacard.started")) $("intro").classList.add("gone"); // seen it before: skip the welcome screen
$("begin").onclick = () => {
  localStorage.setItem("pharmacard.started", "yes");
  $("intro").classList.add("gone"); // fades out (see .intro.gone in style.css)
  if (!localStorage.getItem("pharmacard.key")) showView("key");
};

// Show one page (notes, cards, quiz or key) and hide the others
function showView(name) {
  for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== "view-" + name;
  for (const item of document.querySelectorAll(".nav-item")) item.classList.toggle("active", item.dataset.view === name);
  window.scrollTo(0, 0);
}
for (const item of document.querySelectorAll(".nav-item")) item.onclick = () => showView(item.dataset.view);

// ---------- Step 0: the key lives only in this browser (localStorage) ----------
// A private link ending in #key=YOUR_KEY saves the key once, then removes it from the address bar.
if (location.hash.startsWith("#key=")) {
  localStorage.setItem("pharmacard.key", decodeURIComponent(location.hash.slice(5)).trim());
  history.replaceState(null, "", location.pathname);
}
$("key").value = localStorage.getItem("pharmacard.key") || "";
$("keyStatus").textContent = $("key").value ? "Key saved." : "";
$("saveKey").onclick = () => {
  localStorage.setItem("pharmacard.key", $("key").value.trim());
  $("keyStatus").textContent = "Key saved.";
  showView("notes");
};

// ---------- Feature 1: upload study notes ----------
$("file").onchange = async () => {
  const file = $("file").files[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  try {
    let text;
    if (name.endsWith(".pdf")) text = await readPdf(file);
    else if (name.endsWith(".txt") || name.endsWith(".md")) text = await file.text();
    else return showNotesMessage("This file type is not supported. Please upload a .txt or .pdf file.", true);
    $("notes").value = text;
    checkNotes();
  } catch (e) {
    showNotesMessage("Could not read this file. Is it a real .pdf or .txt file?", true);
  }
};
$("notes").oninput = checkNotes;

// Read the text of every page of a PDF with pdf.js
async function readPdf(file) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((item) => item.str).join(" ") + "\n";
  }
  return text;
}

// Returns the notes if they are usable, or null after showing why not.
function checkNotes() {
  let text = $("notes").value.trim();
  if (!text) return showNotesMessage("The file or text is empty. Please upload notes that contain text.", true);
  if (text.length < 100) return showNotesMessage("These notes are too short to make questions from. Add at least a few sentences.", true);
  if (text.length > MAX_CHARS) {
    text = text.slice(0, MAX_CHARS);
    showNotesMessage("Your notes are long, so only the first " + MAX_CHARS + " characters will be used.", false);
  } else {
    showNotesMessage("Notes ready: " + text.length + " characters.", false);
  }
  return text;
}

function showNotesMessage(message, isError) {
  $("notesStatus").textContent = message;
  $("notesStatus").className = isError ? "error" : "";
  return null;
}

// ---------- Feature 2: AI makes flashcards and MCQs ----------
$("generate").onclick = async () => {
  const notes = checkNotes();
  if (!notes) return;
  const key = localStorage.getItem("pharmacard.key");
  if (!key) return setGenStatus("Please save your Gemini key first (Gemini key in the menu).", true);

  $("generate").disabled = true;
  setGenStatus("Making flashcards... (this can take up to a minute)", false);
  try {
    const cards = await askGemini(key, cardsPrompt(notes), CARD_SCHEMA);
    showCards(notes, cards);
    setGenStatus("Making MCQs...", false);
    const mcqs = await askGemini(key, mcqPrompt(notes), MCQ_SCHEMA);
    showQuiz(notes, mcqs);
    setGenStatus("Done. Read the accuracy check on every card and question.", false);
    showView("cards");
  } catch (e) {
    setGenStatus(e.message, true);
  }
  $("generate").disabled = false;
};

function setGenStatus(message, isError) {
  $("genStatus").textContent = message;
  $("genStatus").className = isError ? "error" : "";
}

// The rules we give the AI. "quote" lets feature 3 check every answer against the notes.
const RULES =
  "Use ONLY facts written in the notes below. Do not add any dose, side effect or fact that is not in the notes. " +
  'For every item, "quote" must be one sentence copied word for word from the notes that proves the answer.';

function cardsPrompt(notes) {
  return "You help a Pharmacy student revise. Make 10 flashcards from these study notes. " + RULES + "\n\nNOTES:\n" + notes;
}
function mcqPrompt(notes) {
  return "You help a Pharmacy student revise. Make 5 multiple-choice questions with 4 options each from these study notes. " +
    '"answer" is the index (0 to 3) of the correct option. ' + RULES + "\n\nNOTES:\n" + notes;
}

// JSON shapes we ask Gemini to answer in
const CARD_SCHEMA = {
  type: "array",
  items: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" }, quote: { type: "string" } },
    required: ["question", "answer", "quote"] },
};
const MCQ_SCHEMA = {
  type: "array",
  items: { type: "object", properties: { question: { type: "string" }, options: { type: "array", items: { type: "string" } },
    answer: { type: "integer" }, quote: { type: "string" } }, required: ["question", "options", "answer", "quote"] },
};

async function askGemini(key, prompt, schema) {
  let lastError = "";
  for (const model of MODELS) {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
      }),
    });
    if (response.ok) {
      const data = await response.json();
      return JSON.parse(data.candidates[0].content.parts[0].text);
    }
    if (response.status === 400 || response.status === 403) throw new Error("Your Gemini key was refused. Check that you pasted it correctly.");
    lastError = "The AI is busy or out of free requests for today (error " + response.status + "). Try again later.";
  }
  throw new Error(lastError);
}

// ---------- Show the results, each with Feature 3: the accuracy check ----------
function checkHtml(notes, quote, answer) {
  const problems = checkItem(notes, quote, answer);
  if (problems.length === 0) return '<p class="ok">✔ Found in your notes: "' + escapeHtml(quote) + '"</p>';
  return problems.map((p) => '<p class="bad">⚠ ' + escapeHtml(p) + "</p>").join("") +
    '<p class="bad">Check your notes or ask a professional.</p>';
}

function showCards(notes, cards) {
  $("cards").innerHTML = "";
  for (const card of cards) {
    const div = document.createElement("div");
    div.className = "card";
    // front = question, back = answer + accuracy check; CSS turns the card over when it has the class "open"
    div.innerHTML = '<div class="card-inner"><div class="face front">' + escapeHtml(card.question) +
      '</div><div class="face back answer"><p>' + escapeHtml(card.answer) + "</p>" +
      checkHtml(notes, card.quote, card.answer) + "</div></div>";
    div.onclick = () => div.classList.toggle("open");
    $("cards").appendChild(div);
  }
}

let currentQuiz = [];
function showQuiz(notes, mcqs) {
  currentQuiz = mcqs;
  $("quiz").innerHTML = mcqs.map((q, i) =>
    '<div class="question" id="q' + i + '"><p><strong>' + (i + 1) + ". " + escapeHtml(q.question) + "</strong></p>" +
    q.options.map((option, j) =>
      '<label><input type="radio" name="q' + i + '" value="' + j + '"> ' + escapeHtml(option) + "</label>").join("") +
    '<div class="check" hidden>' + checkHtml(notes, q.quote, q.options[q.answer]) + "</div></div>"
  ).join("");
  $("submitQuiz").hidden = false;
  $("score").textContent = "";
}

$("submitQuiz").onclick = () => {
  let score = 0;
  currentQuiz.forEach((q, i) => {
    const chosen = document.querySelector('input[name="q' + i + '"]:checked');
    const right = chosen && Number(chosen.value) === q.answer;
    if (right) score++;
    $("q" + i).className = "question " + (right ? "right" : "wrong");
    $("q" + i).querySelector(".check").hidden = false; // show the accuracy check after answering
    if (!right) $("q" + i).querySelector(".check").insertAdjacentHTML("afterbegin",
      "<p>Correct answer: " + escapeHtml(q.options[q.answer]) + "</p>");
  });
  $("score").textContent = "Your score: " + score + " / " + currentQuiz.length;
  window.scrollTo(0, 0);
  $("submitQuiz").hidden = true;
};

// Stops text from the notes or the AI being run as HTML
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
