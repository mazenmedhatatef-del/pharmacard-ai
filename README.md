# PharmaCard AI: user guide

PharmaCard AI turns a Pharmacy student's study notes into MCQs and flashcards with Google Gemini, then checks every
answer against the notes. **For study only, ask a pharmacist. The AI can be wrong. For any real medical decision, ask a professional.**

App link: https://mazenmedhatatef-del.github.io/pharmacard-ai/

It is built on the code of our earlier study app, BigNotes (same screens, themes and flashcard scheduling).
For this project we kept only the 3 features below and added the accuracy check.

## What it does (3 features)

1. **Upload study notes**: add a subject, then add your notes as a PDF with typed text.
2. **AI makes MCQs and flashcards**: open the notes and press **Generate** (Standard = 5 MCQs + 5 flashcards per page).
   Practise the MCQs in **MCQs** (you see your % correct and a score at the end) and the cards in **Flashcards**.
3. **Accuracy check against the notes**: on every MCQ answer and every flashcard back the app shows either
   - ✔ *Found in your notes* with the sentence from the notes that proves the answer, or
   - ⚠ a warning: the AI's sentence is not in the notes, or an amount (like "6 g") is not in the notes and may be an invented dose.

The check is plain text matching in `js/check.js`, not AI, so it does not depend on the AI being honest.
The warning "For study only, ask a pharmacist" is at the top of every screen.

## How to use it

1. Get a free Gemini key at https://aistudio.google.com/apikey (sign in with Google, press *Create API key*).
2. Open the app and press **Let's begin**. Paste the key in **One last step** and press **Save**
   (or later in **Settings**). It is stored only in this browser.
3. Go to **My notes**, pick a subject (for example Pharmacology), and add your notes PDF.
4. Open the notes, press **Generate**, and wait about half a minute.
5. **Flashcards**: press *Review*, tap the card to flip it. The back shows the answer and its check.
6. **MCQs**: press *Start*, answer, and read the explanation and the check under each question.
7. Any ⚠ warning: look it up in your notes or textbook, or ask a professional.

## Messages you may see

| Message | What to do |
|---|---|
| This file type is not supported | Save your notes as PDF. |
| The file is empty | Choose the right file. |
| No text found (too short or a scanned picture) | Use notes with typed text (at least a few sentences). |
| Couldn't read the file | The PDF is broken. Export it again. |
| That doesn't look like the setup link | Copy the whole key from AI Studio and paste again. |
| That API key isn't valid | Paste the key again in Settings. |
| Gemini is busy right now / Free-tier pause | Free keys have limits. The app waits by itself; or try later. |
| Network error | Check the internet connection. |

## Running it on a laptop (for the defence)

Needs internet (Gemini and the PDF reader come from the web). Either:
- open the app link above in Chrome or Edge (easiest), or
- copy this folder to the laptop, open a terminal in it and run `python -m http.server 8000`,
  then open http://localhost:8000 . (Double-clicking `index.html` does not work: the browser blocks the app's modules from files.)

The key and your notes are saved per browser, so paste the key and add the notes once on the laptop before the defence.

## Files

| File | What it does |
|---|---|
| `index.html`, `css/app.css` | The page and its look (from BigNotes) |
| `js/app.js` | The menu and moving between screens; puts the warning on every screen |
| `js/views/library.js` | Feature 1: subjects and uploading notes, with the error messages |
| `js/views/doc.js`, `js/ai.js` | Feature 2: reading the notes and asking Gemini for MCQs and flashcards |
| `js/views/qbank.js`, `js/views/cards.js` | Feature 2: the MCQ quiz with score, and the flashcards |
| `js/check.js` | Feature 3: the accuracy check |
| `js/db.js`, `js/fsrs.js`, `js/pdf.js`, `js/ui.js`, `js/intro.js`, `js/setup.js` | Saving on the device, card scheduling, reading PDFs, shared look, welcome screen, key setup |
| `tests/` | Automatic tests: `node tests/check.test.mjs` and `node tests/ui.test.js` (needs Playwright) |
