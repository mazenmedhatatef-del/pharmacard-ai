# PharmaCard AI: user guide

PharmaCard AI turns a Pharmacy student's study notes into flashcards and MCQs with Google Gemini, then checks every
answer against the notes. **For study only, ask a pharmacist. The AI can be wrong. For any real medical decision, ask a professional.**

App link: https://mazenmedhatatef-del.github.io/pharmacard-ai/

## What it does (3 features)

1. **Upload study notes**: a `.txt` or `.pdf` file, or paste the text.
2. **AI makes flashcards and MCQs**: 10 flashcards and 5 MCQs. Answer the MCQs and press *Check my answers* to get a score.
3. **Accuracy check against the notes**: under every card and question the app shows either
   - ✔ *Found in your notes* with the sentence from the notes that proves the answer, or
   - ⚠ a warning: the AI's sentence is not in the notes, or an amount (like "6 g") is not in the notes and may be an invented dose.

The check is plain text matching in `check.js`, not AI, so it does not depend on the AI being honest.

## How to use it

1. Get a free Gemini key at https://aistudio.google.com/apikey (sign in with Google, press *Create API key*).
2. Open the app and press **Let's begin**. Paste the key on the **Gemini key** page and press **Save key**. It is stored only in your browser.
3. On **1. My notes**, choose your notes file or paste the text.
4. Press **Make flashcards and MCQs** and wait up to a minute. The app opens **2. Flashcards** when it is done.
5. Tap a flashcard to flip it: the back shows the answer and its accuracy check.
6. Open **3. MCQ quiz**, answer, press **Check my answers**, and read your score and the check under each question.
7. Any ⚠ warning: look it up in your notes or textbook, or ask a professional.

## Messages you may see

| Message | What to do |
|---|---|
| The file or text is empty | The file has no text. A scanned PDF (photos of pages) has no text either: copy the text or use a .txt file. |
| This file type is not supported | Use a .txt or .pdf file. |
| Notes are too short | Add at least a few sentences. |
| Only the first 30000 characters will be used | Split long notes into parts. |
| Your Gemini key was refused | Paste the key again from AI Studio. |
| The AI is busy or out of free requests | Free keys have a daily limit. Try later. |

## Running it on a laptop (for the defence)

Needs internet (Gemini and the PDF reader come from the web). Either:
- open the app link above in Chrome or Edge, or
- copy this folder to the laptop and double-click `index.html`.

The key is saved per browser, so paste it once on the laptop before the defence.

## Files

| File | What it does |
|---|---|
| `index.html` | The page: the warning, the 3 steps, where cards and MCQs appear |
| `style.css` | Colours and layout |
| `app.js` | Feature 1 (reading the file), feature 2 (asking Gemini, showing cards, MCQ score) |
| `check.js` | Feature 3 (the accuracy check) |
| `check.test.js`, `tests/` | Automatic tests: `node check.test.js` and `node tests/ui.test.js` (needs Playwright) |
