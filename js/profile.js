// Who the app is for: Pharmacy students (CS100x project PharmaCard AI).
// Built from our earlier app BigNotes, which used this file for several people; here there is one profile.

export const PROFILE = {
  id: "pharmacy",
  ns: "pharmacard", // every saved item starts with "pharmacard." in this browser
  name: "Pharmacist", // the student can put their own name in Settings
  title: "PharmaCard AI",
  field: "pharmacy",
  german: false,
  student: "Pharmacy student",
  tagline: "Your notes, <b>checked</b>.",
  casesLabel: "Cases", // not used: the app has no cases (the project allows 3 features only)
  chips: ["Notes → MCQs", "Flashcards", "Accuracy check"],
  footer: "For study only, ask a pharmacist",
  theme: "ocean",
  lines: [
    "For study only, ask a pharmacist.",
    "Check every dose against your notes.",
    "Ten questions a day beat a hundred the night before.",
    "Know the drug: class, use, main side effect.",
    "A warning sign on a card means: open your notes.",
  ],
};

/** Namespaced storage key, e.g. key("settings") → "pharmacard.settings" */
export const key = (k) => `${PROFILE.ns}.${k}`;
// BigNotes had other fields (physio, school, dental, business); they are all off here.
export const isPhysio = false;
export const isSchool = false;
export const isDental = false;
export const isBusiness = false;
export const CENTER = "";
