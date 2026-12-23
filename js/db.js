// Tiny promise wrapper around IndexedDB. Everything lives on the iPad — no server.

import { PROFILE, key } from "./profile.js";

const DB_NAME = PROFILE.ns; // "bignotes" for Hazim (original), "bignotes-lara" for Lara
const DB_VERSION = 2;
export const STORES = ["subjects", "docs", "blobs", "questions", "cards", "cases", "notes", "log"];

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const mk = (name, indexes = []) => {
        if (db.objectStoreNames.contains(name)) return;
        const s = db.createObjectStore(name, { keyPath: "id" });
        indexes.forEach((i) => s.createIndex(i, i));
      };
      mk("subjects");
      mk("docs", ["subjectId"]);
      mk("blobs");
      mk("questions", ["docId", "subjectId"]);
      mk("cards", ["docId", "subjectId"]);
      mk("cases", ["docId", "subjectId"]);
      mk("log", ["day"]);
      mk("notes", ["docId", "subjectId"]);
    };
    req.onsuccess = () => {
      const d = req.result;
      // let upgrades/deletes from another tab proceed instead of hanging
      d.onversionchange = () => {
        d.close();
        dbPromise = null;
      };
      resolve(d);
    };
    req.onblocked = () => console.warn("BigNotes DB upgrade waiting for another tab to close");
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function tx(store, mode = "readonly") {
  const db = await open();
  return db.transaction(store, mode).objectStore(store);
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const db = {
  async all(store) {
    return wrap((await tx(store)).getAll());
  },
  async get(store, id) {
    return wrap((await tx(store)).get(id));
  },
  async by(store, index, value) {
    return wrap((await tx(store)).index(index).getAll(value));
  },
  async put(store, obj) {
    await wrap((await tx(store, "readwrite")).put(obj));
    emit(store);
    return obj;
  },
  async putMany(store, list) {
    const d = await open();
    await new Promise((res, rej) => {
      const t = d.transaction(store, "readwrite");
      const s = t.objectStore(store);
      list.forEach((o) => s.put(o));
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    emit(store);
    return list;
  },
  async del(store, id) {
    await wrap((await tx(store, "readwrite")).delete(id));
    emit(store);
  },
  async delMany(store, ids) {
    const d = await open();
    await new Promise((res, rej) => {
      const t = d.transaction(store, "readwrite");
      const s = t.objectStore(store);
      ids.forEach((id) => s.delete(id));
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
    emit(store);
  },
  async count(store) {
    return wrap((await tx(store)).count());
  },
  async clear(store) {
    await wrap((await tx(store, "readwrite")).clear());
    emit(store);
  },
};

// Cascade delete helpers
export async function deleteDoc(docId) {
  for (const s of ["questions", "cards", "cases", "notes"]) {
    const items = await db.by(s, "docId", docId);
    await db.delMany(s, items.map((i) => i.id));
  }
  await db.del("blobs", docId);
  await db.del("docs", docId);
}
export async function deleteSubject(subjectId) {
  const docs = await db.by("docs", "subjectId", subjectId);
  for (const d of docs) await deleteDoc(d.id);
  for (const s of ["questions", "cards", "cases", "notes"]) {
    const items = await db.by(s, "subjectId", subjectId);
    await db.delMany(s, items.map((i) => i.id));
  }
  await db.del("subjects", subjectId);
}

// ---------- Activity log (powers streaks, heatmap, stats) ----------
export const dayKey = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export async function logActivity({ type, subjectId = null, count = 1, correct = 0, seconds = 0 }) {
  await db.put("log", { id: uid(), day: dayKey(), ts: Date.now(), type, subjectId, count, correct, seconds });
}

// ---------- Change events so views can refresh ----------
const listeners = new Set();
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit(store) {
  listeners.forEach((fn) => fn(store));
}

// ---------- Settings (small, sync) ----------
import { DEFAULT_API_KEY, DEFAULT_MODEL } from "./config.js";

const SKEY = key("settings");
const defaults = {
  name: PROFILE.name,
  apiKey: "",
  model: DEFAULT_MODEL,
  theme: PROFILE.theme || "auto",
  themeAnim: "circle",
  german: PROFILE.german,
  dailyGoal: 100,
  newCardsPerDay: 30,
  retention: 0.9,
  focusMin: 25,
  breakMin: 5,
  explainLang: "en",
};
export const settings = {
  get() {
    try {
      const s = { ...defaults, ...JSON.parse(localStorage.getItem(SKEY) || "{}") };
      // own key from Settings wins; otherwise the built-in one
      return { ...s, ownKey: !!s.apiKey, apiKey: s.apiKey || DEFAULT_API_KEY };
    } catch {
      return { ...defaults };
    }
  },
  set(patch) {
    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem(SKEY) || "{}");
    } catch {}
    const next = { ...stored, ...patch };
    localStorage.setItem(SKEY, JSON.stringify(next));
    return next;
  },
};

// ---------- Backup ----------
export async function exportAll({ includePdfs = false } = {}) {
  const out = { app: "pharmacard", version: 1, exportedAt: new Date().toISOString(), data: {} };
  for (const s of STORES) {
    if (s === "blobs" && !includePdfs) continue;
    const rows = await db.all(s);
    if (s === "blobs") {
      out.data.blobs = await Promise.all(
        rows.map(async (r) => ({ id: r.id, type: r.blob.type, b64: await blobToBase64(r.blob) }))
      );
    } else out.data[s] = rows;
  }
  return out;
}
export async function importAll(json) {
  if (json?.app !== "pharmacard") throw new Error("This file is not a PharmaCard backup.");
  for (const [s, rows] of Object.entries(json.data)) {
    if (!STORES.includes(s)) continue;
    if (s === "blobs") {
      await db.putMany(
        "blobs",
        rows.map((r) => ({ id: r.id, blob: base64ToBlob(r.b64, r.type) }))
      );
    } else await db.putMany(s, rows);
  }
}

export function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}
function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
