// Browser tests with Playwright. The Gemini answer is faked here so the test is the same every time.
// Run with: node tests/ui.test.js   (needs playwright or playwright-core, and Chromium or Microsoft Edge)
let pw;
try { pw = require("playwright"); } catch { pw = require("playwright-core"); }
const { chromium } = pw;
const http = require("http");
const path = require("path");
const fs = require("fs");
const assert = require("assert");

const ROOT = path.join(__dirname, "..");
const PDF = path.join(__dirname, "sample-notes.pdf");
const FAKE_KEY = "AIza" + "x".repeat(35); // not a real key

// One card and one MCQ match the notes; one card has an invented dose (6 g) and a made-up quote.
const FAKE = {
  flashcards: [
    { front: "What class of drug is paracetamol?", back: "An analgesic and antipyretic", topic: "Paracetamol", page: 1, quote: "Paracetamol is an analgesic and antipyretic." },
    { front: "Max daily dose for adults?", back: "6 g per day", topic: "Paracetamol", page: 1, quote: "The maximum dose is 6 g per day." },
  ],
  mcqs: [
    {
      stem: "Paracetamol is a...",
      options: [
        { text: "Antibiotic", explanation: "No." },
        { text: "Analgesic", explanation: "Yes, the notes say so." },
        { text: "Antacid", explanation: "No." },
        { text: "Diuretic", explanation: "No." },
      ],
      answerIndex: 1, topic: "Paracetamol", page: 1, difficulty: "easy", quote: "Paracetamol is an analgesic and antipyretic.",
    },
  ],
};

// A small web server, because the app uses JavaScript modules (they do not load from file://).
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const URL = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: "msedge" }));
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  await page.route("**/generativelanguage.googleapis.com/**", (route) => {
    const kind = Object.keys(route.request().postDataJSON().generationConfig.responseSchema.properties)[0];
    route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ [kind]: FAKE[kind] || [] }) }] } }] } });
  });
  const results = [];
  const test = async (name, fn) => {
    try { await fn(); results.push("PASS  " + name); }
    catch (e) { results.push("FAIL  " + name + "\n      " + e.message.split("\n")[0]); await page.screenshot({ path: path.join(__dirname, "fail.png") }); }
  };
  const lastToast = async () => { await page.waitForSelector(".toast"); const t = await page.locator(".toast").last().textContent(); await page.evaluate(() => document.querySelectorAll(".toast").forEach((x) => x.remove())); return t; };

  await page.goto(URL);

  await test("Welcome screen opens the app, then asks for the AI key", async () => {
    await page.click(".intro-go");
    await page.waitForSelector(".setup-sheet", { timeout: 8000 });
  });
  await test("A wrong key is refused with a message", async () => {
    await page.click(".setup-sheet summary");
    await page.fill("#setupIn", "hello");
    await page.click("#setupGo");
    assert.match(await page.textContent("#setupMsg"), /doesn't look like/);
  });
  await test("The key is saved on this device only", async () => {
    await page.fill("#setupIn", FAKE_KEY);
    await page.click("#setupGo");
    await page.waitForSelector(".setup-sheet", { state: "detached" });
    assert.match(await page.evaluate(() => localStorage.getItem("pharmacard.settings")), /AIza/);
  });
  await test("Warning 'For study only, ask a pharmacist' is on every screen", async () => {
    for (const view of ["today", "library", "qbank", "cards", "settings"]) {
      await page.goto(URL + "#/" + view);
      await page.waitForFunction((v) => location.hash === "#/" + v && document.querySelector(".study-only"), view);
      assert.match(await page.textContent(".study-only"), /For study only, ask a pharmacist/);
    }
  });
  await test("Make a subject", async () => {
    await page.goto(URL + "#/library");
    await page.click('[data-preset="Pharmacology"]');
    await page.click("#addPresets");
    await page.click(".subject-card");
    await page.waitForSelector("#file", { state: "attached" });
  });
  await test("Wrong file type (.docx) shows a message", async () => {
    await page.setInputFiles("#file", { name: "notes.docx", mimeType: "application/octet-stream", buffer: Buffer.from("xx") });
    assert.match(await lastToast(), /not supported/);
  });
  await test("Empty file shows a message", async () => {
    await page.setInputFiles("#file", { name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
    assert.match(await lastToast(), /empty/);
  });
  await test("Broken PDF shows a message", async () => {
    await page.setInputFiles("#file", { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") });
    assert.match(await lastToast(), /Couldn't read/);
  });
  await test("A PDF of study notes loads (needs internet for pdf.js)", async () => {
    await page.setInputFiles("#file", PDF);
    await page.waitForSelector(".doc-row[href^='#/doc/']", { timeout: 15000 });
  });
  await test("Generate makes MCQs and flashcards", async () => {
    await page.click(".doc-row[href^='#/doc/']");
    await page.waitForSelector("#gen:not([disabled])", { timeout: 15000 });
    await page.click("#gen");
    await page.waitForSelector("text=/Done/", { timeout: 15000 });
  });
  await test("Flashcard backs show the check: one passes, the invented 6 g dose is flagged", async () => {
    await page.goto(URL + "#/review");
    const texts = [];
    for (let i = 0; i < 2; i++) {
      await page.waitForSelector(".fc-face.back .acc", { state: "attached" });
      texts.push(await page.locator(".fc-face.back").first().textContent());
      await page.keyboard.press("Space"); // flip
      await page.waitForTimeout(300);
      await page.keyboard.press("3"); // "Good", next card
      await page.waitForTimeout(500);
    }
    const t = texts.join(" | ");
    assert.match(t, /Found in your notes/);
    assert.match(t, /"6g" is not in your notes/);
    assert.match(t, /quoted is not in your notes/);
  });
  await test("MCQ: answer it and see the check", async () => {
    await page.goto(URL + "#/qbank");
    await page.click("#start");
    await page.click(".option:has-text('Analgesic')");
    await page.waitForSelector(".acc.ok", { timeout: 4000 });
    assert.match(await page.textContent(".acc.ok"), /Found in your notes/);
  });
  await test("Opening the app a second time still works", async () => {
    await page.goto(URL + "#/library");
    await page.reload();
    await page.waitForSelector(".subject-card");
  });

  await page.screenshot({ path: path.join(__dirname, "screenshot.png") });
  await browser.close();
  server.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FAIL"))) process.exit(1);
})();
