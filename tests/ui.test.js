// Browser tests with Playwright. The Gemini answer is faked here so the test is the same every time.
// Run with: node tests/ui.test.js
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const assert = require("assert");

const NOTES = fs.readFileSync(path.join(__dirname, "sample-notes.txt"), "utf8");
const FAKE_CARDS = [
  { question: "What class of drug is paracetamol?", answer: "An analgesic and antipyretic", quote: "Paracetamol is an analgesic and antipyretic." },
  // This one has an invented dose and a made-up quote: the check must flag it.
  { question: "Max daily dose?", answer: "6 g per day", quote: "The maximum dose is 6 g per day." },
];
const FAKE_MCQS = [
  { question: "Paracetamol is a...", options: ["Antibiotic", "Analgesic", "Antacid", "Diuretic"], answer: 1, quote: "Paracetamol is an analgesic and antipyretic." },
];

(async () => {
  // Uses Playwright's own Chromium, or Microsoft Edge if that is not installed.
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: "msedge" }));
  const page = await browser.newPage();
  let calls = 0;
  await page.route("**/generativelanguage.googleapis.com/**", (route) => {
    const body = [FAKE_CARDS, FAKE_MCQS][calls++];
    route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] } });
  });
  await page.goto("file://" + path.join(__dirname, "..", "index.html"));
  // Reading a file takes a moment, so wait (up to 3 s) for the message to appear.
  const expectStatus = (text) => page.waitForFunction((t) => document.getElementById("notesStatus").textContent.includes(t), text, { timeout: 3000 });
  const results = [];
  const test = async (name, fn) => {
    try { await fn(); results.push("PASS  " + name); } catch (e) { results.push("FAIL  " + name + "\n      " + e.message); }
  };

  await test("Warning says 'for study only, ask a pharmacist' and 'ask a professional'", async () => {
    const text = await page.textContent(".warning");
    assert.match(text, /For study only, ask a pharmacist/);
    assert.match(text, /ask a professional/);
  });

  await test("Welcome screen opens the app, and asks for the key first", async () => {
    await page.click("#begin");
    assert.strictEqual(await page.isVisible("#key"), true);
    await page.click('[data-view="notes"]');
  });

  await test("Empty file shows a message", async () => {
    await page.setInputFiles("#file", { name: "empty.txt", mimeType: "text/plain", buffer: Buffer.from("") });
    await expectStatus("empty");
  });
  await test("Wrong file type (.docx) shows a message", async () => {
    await page.setInputFiles("#file", { name: "notes.docx", mimeType: "application/octet-stream", buffer: Buffer.from("xx") });
    await expectStatus("not supported");
  });
  await test("Very short notes show a message", async () => {
    await page.setInputFiles("#file", { name: "short.txt", mimeType: "text/plain", buffer: Buffer.from("Aspirin.") });
    await expectStatus("too short");
  });
  await test("Very large notes (100,000 characters) are cut with a message", async () => {
    await page.setInputFiles("#file", { name: "big.txt", mimeType: "text/plain", buffer: Buffer.from("a".repeat(100000)) });
    await expectStatus("only the first 30000");
  });
  await test("A .pdf file loads (needs internet for pdf.js)", async () => {
    const maker = await browser.newPage();
    await maker.setContent("<pre>" + NOTES + "</pre>");
    const pdf = await maker.pdf();
    await page.setInputFiles("#file", { name: "notes.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.waitForFunction(() => document.getElementById("notesStatus").textContent.startsWith("Notes ready"));
    assert.match(await page.inputValue("#notes"), /maximum dose for adults/);
  });
  await test("Generate without a key asks for the key", async () => {
    await page.setInputFiles("#file", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from(NOTES) });
    await page.click("#generate");
    assert.match(await page.textContent("#genStatus"), /key first/);
  });
  await test("A .txt file loads and flashcards are made", async () => {
    await page.click('[data-view="key"]');
    await page.fill("#key", "test-key-not-real");
    await page.click("#saveKey"); // goes back to the notes page
    await page.click("#generate");
    await page.waitForSelector(".card"); // the app moves to the flashcards page
    assert.strictEqual(await page.locator(".card").count(), 2);
  });
  await test("Accuracy check passes a card that matches the notes", async () => {
    assert.match(await page.locator(".card").nth(0).textContent(), /Found in your notes/);
  });
  await test("Tapping a card flips it", async () => {
    await page.locator(".card").nth(0).click();
    assert.match(await page.locator(".card").nth(0).getAttribute("class"), /open/);
  });
  await test("Accuracy check flags an invented dose (6 g) and an invented quote", async () => {
    const text = await page.locator(".card").nth(1).textContent();
    assert.match(text, /"6g" is not in your notes/);
    assert.match(text, /not in your notes/);
  });
  await test("MCQ score is shown", async () => {
    await page.click('[data-view="quiz"]');
    await page.check('input[name="q0"][value="1"]');
    await page.click("#submitQuiz");
    assert.strictEqual(await page.textContent("#score"), "Your score: 1 / 1");
  });

  await test("Opening the app a second time skips the welcome screen and still works", async () => {
    await page.reload();
    await page.click('[data-view="quiz"]');
    assert.strictEqual(await page.isVisible("#view-quiz"), true);
  });

  await page.screenshot({ path: path.join(__dirname, "screenshot.png"), fullPage: true });
  await browser.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FAIL"))) process.exit(1);
})();
