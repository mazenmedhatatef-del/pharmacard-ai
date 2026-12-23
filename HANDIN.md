# CS100x final project: PharmaCard AI

> Parts marked **[FILL IN]** can only come from the team. Do not hand in with any [FILL IN] left.

## Team

| Name | Student ID | Lecture group | Lab group |
|---|---|---|---|
| Mazen Medhat (team leader) | [FILL IN] | LEC-E | LAB-A1 |
| Abdo [FILL IN full name] | [FILL IN] | [FILL IN] | [FILL IN] |

**App link:** https://mazenmedhatatef-del.github.io/pharmacard-ai/
**User guide:** README.md (in the same folder)

**Real user:** 2 Pharmacy students: [FILL IN names or "two first-year Pharmacy students", no private data]
**Problem in one sentence:** A Pharmacy student needs [FILL IN] because [FILL IN].

---

## Test cases and results

### A. Automatic tests (run on 23 Dec 2026, all passed)

`node check.test.js` (accuracy check) and `node tests/ui.test.js` (the app in a real browser, with a fake Gemini
answer so the result is the same every time).

| # | Test case | Expected result | Result |
|---|---|---|---|
| 1 | App shows the warning | Text contains "ask a professional" | PASS |
| 2 | Empty file | Message "The file or text is empty" | PASS |
| 3 | Wrong file type (.docx) | Message "This file type is not supported" | PASS |
| 4 | Very short notes ("Aspirin.") | Message "too short" | PASS |
| 5 | Very large notes (100,000 characters) | Cut to 30,000 with a message | PASS |
| 6 | PDF file | Text of the PDF appears in the box | PASS |
| 7 | Make cards with no key saved | Message asking for the key | PASS |
| 8 | Card whose answer is in the notes | ✔ Found in your notes | PASS |
| 9 | Card with an invented dose "6 g" and a made-up quote | ⚠ for both | FAIL first, PASS after fix (see defect 1) |
| 10 | Answer 1 MCQ correctly | "Your score: 1 / 1" | PASS |

### B. Tests with the real AI and a Pharmacy student (the plan's tests)

Run these with your own key and real lecture notes, and fill in what really happened.

| # | Test case and expected result | What happened (pass / fail) |
|---|---|---|
| 1 | Cards match the notes: a Pharmacy student checks 20 cards against the notes and the textbook | [FILL IN e.g. "18/20 correct, 2 wrong: ..."] |
| 2 | No invented doses or side effects: every dose in the cards is in the notes | [FILL IN] |
| 3 | Empty file: message | PASS (automatic test A2) [re-check by hand] |
| 4 | Own edge case: very large notes are cut with a message | PASS (A5) [re-check by hand] |
| 5 | Own edge case: wrong file type shows a message | PASS (A3) [re-check by hand] |

---

## Defect log (every time the AI was wrong)

| Date | What we asked | What the AI gave | What was wrong | How we fixed it |
|---|---|---|---|---|
| 23 Dec 2026 | Claude (AI coding assistant): write the accuracy check that warns about invented doses | Code that compared only the numbers in the answer with the numbers in the notes | An invented "6 g per day" passed, because the notes had a "6" in "every 4 to 6 hours". Found by our test #9 | Compare the number together with its unit ("6g" vs "6hours"). Test #9 now passes |
| [FILL IN] | [Gemini: make flashcards from our notes] | [FILL IN] | [FILL IN from test B1/B2] | [FILL IN] |
| [FILL IN] | | | | |

---

## Report outline (2-3 pages, write it in your own words: it goes through Turnitin)

1. **The problem and the user.** Who the 2 Pharmacy students are (no private data), what they said in the interview.
2. **What we built.** The 3 features, one flowchart (upload → check notes → Gemini → cards/MCQs → accuracy check → score).
3. **Where AI helped.** Gemini makes questions fast from any notes. The AI coding assistant wrote a first version of the code quickly.
4. **Where AI failed.** Real examples from the defect log: wrong or invented facts from Gemini (from test B1/B2), and the accuracy check bug (defect 1).
5. **How we checked the AI.** Every answer must come with a sentence from the notes; the app checks that sentence and every amount; a Pharmacy student checked 20 cards.
6. **Limits.** Scanned PDFs have no text. A correct answer written differently from the notes (e.g. "6 hrs" vs "6 hours") gets a warning. The check cannot catch a wrong fact that also appears in the notes. Free Gemini keys have a daily limit.
7. **What we learned.** [your own experience]

---

## AI-use form (draft: copy into the official form)

| Tool | What we used it for | How we checked it |
|---|---|---|
| Claude (Anthropic) | Wrote the app code (HTML, CSS, JavaScript), the automatic tests, the user guide and this hand-in template | Automatic tests were run; they found a bug that was fixed (defect 1). [FILL IN: how you reviewed the code yourselves] |
| Google Gemini (inside the app) | Makes the flashcards and MCQs from the notes | The accuracy check in the app, and a Pharmacy student checked 20 cards |
| [FILL IN any other AI tool you used] | | |

---

## One paragraph from each member (each writes their own)

**Mazen Medhat:** [FILL IN]

**Abdo:** [FILL IN]
