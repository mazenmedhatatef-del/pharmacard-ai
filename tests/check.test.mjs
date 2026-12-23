// Run with: node tests/check.test.mjs
import assert from "assert";
import { checkItem } from "../js/check.js";

const notes = "Paracetamol is an analgesic and antipyretic.\nThe usual adult dose is 500 mg to 1 g every 4 to 6 hours.";

// Quote is in the notes (spaces and capitals do not matter), numbers are in the notes.
assert.deepStrictEqual(checkItem(notes, "the usual adult dose is 500 mg  to 1 g", "500 mg to 1 g"), []);
// Quote made up by the AI.
assert.strictEqual(checkItem(notes, "Paracetamol causes drowsiness.", "Drowsiness").length, 1);
// Invented dose: 650 is not in the notes.
assert.match(checkItem(notes, "The usual adult dose is 500 mg to 1 g", "650 mg")[0], /650/);
// Invented dose whose number appears elsewhere with another unit ("4 to 6 hours"): still flagged.
const notes2 = notes + "\nIt can be given every 4 to 6 hours.";
assert.match(checkItem(notes2, "The usual adult dose is 500 mg to 1 g", "6 g per day")[0], /6g/);
// "500mg" written without a space still matches "500 mg" in the notes.
assert.deepStrictEqual(checkItem(notes, "The usual adult dose is 500 mg to 1 g", "500mg"), []);
// No quote at all.
assert.strictEqual(checkItem(notes, "", "Analgesic").length, 1);

console.log("All accuracy-check tests passed");
