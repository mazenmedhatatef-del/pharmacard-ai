import { settings, exportAll, importAll, db, STORES } from "../db.js";
import { icon, esc, toast, $, confirmDialog } from "../ui.js";
import { listModels } from "../ai.js";
import { PROFILE } from "../profile.js";
import { setTheme, THEME_ANIMS } from "../app.js";

export async function render(el) {
  const st = settings.get();
  let models = JSON.parse(localStorage.getItem("pharmacard.models") || "[]");
  let usage = "";
  try {
    const e = await navigator.storage?.estimate?.();
    if (e) usage = `${(e.usage / 1048576).toFixed(0)} MB used`;
  } catch {}

  const draw = () => {
    const s = settings.get();
    const opts = models.length ? models : [{ id: s.model, label: s.model }];
    if (!opts.find((m) => m.id === s.model)) opts.unshift({ id: s.model, label: s.model });
    el.innerHTML = `<div class="page" style="max-width:820px">
      <header class="page-head"><div><div class="eyebrow">Tools</div><h1 class="h1" style="margin-top:6px">Settings</h1></div></header>

      <section class="card pad-lg stack">
        <div class="row" style="gap:12px"><div class="stat-icon" style="background:var(--primary-soft);color:var(--primary);margin:0">${icon("sparkles")}</div>
          <div><h2 class="h3">AI generator · Google Gemini (free)</h2><p class="small faint">Turns your PDFs into questions. Your key is stored only on this device.</p></div></div>
        ${
          s.apiKey
            ? ""
            : `<div class="callout">${icon("info")}<div><b>Get a free key in 1 minute:</b>
          <ol style="margin:6px 0 0;padding-left:1.2em" class="small">
            <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--primary);font-weight:600">aistudio.google.com/apikey</a> and sign in with any Google account.</li>
            <li>Tap <b>Create API key</b>, then copy it.</li>
            <li>Paste it below and tap <b>Save &amp; test</b>.</li></ol>
          <div class="xs faint" style="margin-top:6px">Free tier has per-minute and daily limits — plenty for a few lectures a day. The app waits automatically when you hit them.</div></div></div>`
        }
        <div class="field"><label for="key">API key</label>
          <div class="row"><input class="input grow mono" id="key" type="password" autocomplete="off" spellcheck="false" value="${s.ownKey ? esc(s.apiKey) : ""}" placeholder="AIza…">
          <button class="btn primary" id="test">Save &amp; test</button></div>
          <span class="help" id="keyMsg">${s.apiKey ? "Key saved on this device." : ""}</span></div>
        <div class="field"><label for="model">Model</label>
          <select class="select" id="model">${opts.map((m) => `<option value="${esc(m.id)}" ${m.id === s.model ? "selected" : ""}>${esc(m.label)} (${esc(m.id)})</option>`).join("")}</select>
          <span class="help">"Flash" models are fast and free. If you hit limits often, try a "Flash-Lite" model.</span></div>
      </section>

      <section class="card pad-lg stack" style="margin-top:16px">
        <h2 class="h3">You</h2>
        <div class="grid grid-2">
          <div class="field"><label for="name">Name</label><input class="input" id="name" value="${esc(s.name)}"></div>
          <div class="field"><label for="goal">Daily goal (cards + questions)</label><input class="input tabular" id="goal" type="number" inputmode="numeric" min="10" step="10" value="${s.dailyGoal}"></div>
        </div>
        <div class="stack-sm"><div class="label">Appearance</div>
          <div class="theme-picker" role="group" aria-label="Theme">${[
            ...(PROFILE.pet ? [[PROFILE.theme, PROFILE.pet.name, PROFILE.pet.desc, ...PROFILE.pet.swatch]] : []),
            ...(PROFILE.themeOption ? [[PROFILE.theme, ...PROFILE.themeOption]] : []),
            ["auto", "Auto", "Light by day · Scrubs at night", "linear-gradient(135deg,#eef7ff 50%,#05080b 50%)", "#3fe0cb"],
            ["ocean-light", "Ocean Light", "Daytime", "linear-gradient(160deg,#ffffff,#c1e8ff)", "#052659"],
            ["scrubs", "Midnight Scrubs", "OLED black · teal", "linear-gradient(160deg,#0f161d,#000)", "#3fe0cb"],
            ["ocean", "Ocean", "Navy", "linear-gradient(160deg,#052659,#021024)", "#c1e8ff"],
          ]
            .map(
              ([k, l, d, bg, ac]) => `<button class="theme-opt" data-theme="${k}" aria-pressed="${(s.theme === "dark" ? "ocean" : s.theme === "light" ? "ocean-light" : s.theme) === k}">
              <span class="theme-swatch" style="background:${bg}"><i style="background:${ac}"></i></span>
              <span><b>${l}</b><small>${d}</small></span></button>`
            )
            .join("")}</div></div>
        <div class="stack-sm"><div class="label">Theme switch animation</div>
          <p class="xs faint">Tap one to preview it.</p>
          <div class="anim-picker" role="group" aria-label="Theme switch animation">${THEME_ANIMS.map(
            ([k, l, d]) => `<button class="anim-opt" data-anim="${k}" aria-pressed="${(s.themeAnim || "circle") === k}"><b>${l}</b><small>${d}</small></button>`
          ).join("")}</div></div>
        <div class="row between"><div><div class="label">Deutsch touches</div><div class="xs faint">"Guten Abend", "Tor!" streaks, "Wunderbar" results</div></div>
          <label class="switch"><input type="checkbox" id="german" ${s.german !== false ? "checked" : ""} aria-label="German touches"><span></span></label></div>
      </section>

      <section class="card pad-lg stack" style="margin-top:16px">
        <h2 class="h3">Flashcards & focus</h2>
        <div class="grid grid-2">
          <div class="field"><label for="newpd">New cards per day</label><input class="input tabular" id="newpd" type="number" inputmode="numeric" min="0" value="${s.newCardsPerDay}">
            <span class="help">20–40 is a sustainable pace during term.</span></div>
          <div class="field"><label for="ret">Target retention</label><select class="select" id="ret">${[0.85, 0.9, 0.93, 0.95]
            .map((r) => `<option value="${r}" ${r === s.retention ? "selected" : ""}>${Math.round(r * 100)}%${r === 0.9 ? " (recommended)" : r >= 0.95 ? " (exam cram)" : ""}</option>`)
            .join("")}</select><span class="help">Higher = more reviews, better recall.</span></div>
          <div class="field"><label for="fmin">Focus minutes</label><input class="input tabular" id="fmin" type="number" inputmode="numeric" min="5" max="120" value="${s.focusMin}"></div>
          <div class="field"><label for="bmin">Break minutes</label><input class="input tabular" id="bmin" type="number" inputmode="numeric" min="1" max="60" value="${s.breakMin}"></div>
        </div>
      </section>

      <section class="card pad-lg" style="margin-top:16px">
        <div class="row between wrap">
          <div><h2 class="h3">Welcome intro</h2><p class="small faint">The launch animation · a short greeting once a day.</p></div>
          <div class="row"><label class="switch"><input type="checkbox" id="dailyGreet" ${s.dailyGreeting !== false ? "checked" : ""} aria-label="Daily greeting"><span></span></label>
          <button class="btn" id="replayIntro">${icon("play", 16)} Replay intro</button>${PROFILE.message ? `<button class="btn primary" id="readMsg">${icon("heart", 16)} Message from ${esc(PROFILE.from)}</button>` : ""}</div>
        </div>
      </section>

      ${PROFILE.demo ? `<section class="card pad-lg" style="margin-top:16px">
        <div class="row between wrap">
          <div><h2 class="h3">Demo</h2><p class="small faint">Showing it to the next teacher? Reset clears everything tried here and reloads the two sample lessons.</p></div>
          <button class="btn primary" id="resetDemo">${icon("reset", 16)} Reset demo</button>
        </div>
      </section>` : ""}

      <section class="card pad-lg stack" style="margin-top:16px">
        <h2 class="h3">Backup</h2>
        <p class="small faint">Everything lives on this device${usage ? ` (${usage})` : ""}. Export a backup now and then — or to move to another device.</p>
        <div class="row wrap">
          <button class="btn" id="exp">${icon("download", 16)} Export (no PDFs)</button>
          <button class="btn" id="expAll">${icon("download", 16)} Export with PDFs</button>
          <label class="btn" for="imp">${icon("upload", 16)} Import backup</label><input type="file" id="imp" accept="application/json,.json" class="sr-only">
        </div>
        <div class="divider"></div>
        <button class="btn danger sm" id="wipe" style="align-self:flex-start">${icon("trash", 14)} Erase all data</button>
      </section>
      <p class="xs faint" style="text-align:center;margin-top:24px">PharmaCard AI · ${PROFILE.footer} · v1.0 · built on BigNotes by <b style="font-family:var(--font-display);color:var(--text);letter-spacing:.04em">Manzarlo</b></p>
    </div>`;

    const num = (id, key, min = 0) =>
      ($("#" + id, el).onchange = (e) => {
        settings.set({ [key]: Math.max(min, parseInt(e.target.value) || min) });
        toast("Saved", "success", 1200);
      });
    num("goal", "dailyGoal", 10);
    num("newpd", "newCardsPerDay", 0);
    num("fmin", "focusMin", 5);
    num("bmin", "breakMin", 1);
    $("#ret", el).onchange = (e) => settings.set({ retention: parseFloat(e.target.value) });
    $("#name", el).onchange = (e) => settings.set({ name: e.target.value.trim() });
    $("#model", el).onchange = (e) => {
      settings.set({ model: e.target.value });
      toast("Model updated", "success", 1200);
    };
    el.querySelectorAll(".theme-opt").forEach(
      (b) =>
        (b.onclick = () => {
          el.querySelectorAll(".theme-opt").forEach((x) => x.setAttribute("aria-pressed", x === b));
          setTheme(b.dataset.theme, b);
        })
    );
    el.querySelectorAll(".anim-opt").forEach(
      (b) =>
        (b.onclick = async () => {
          settings.set({ themeAnim: b.dataset.anim });
          el.querySelectorAll(".anim-opt").forEach((x) => x.setAttribute("aria-pressed", x === b));
          if (b.dataset.anim === "none") return;
          // live preview: switch to a contrasting theme and back
          const original = settings.get().theme;
          const isLight = ["ocean-light", "munich", "salad"].includes(document.documentElement.dataset.theme);
          await setTheme(isLight ? "scrubs" : "ocean-light", b);
          await new Promise((r) => setTimeout(r, 650));
          await setTheme(original, b);
        })
    );
    $("#german", el).onchange = (e) => {
      settings.set({ german: e.target.checked });
      toast(e.target.checked ? "Wunderbar! Deutsch touches on." : "German touches off", "success", 1600);
    };
    $("#test", el).onclick = async () => {
      const raw = $("#key", el).value.trim();
      // accept the whole setup link as well as the bare key
      const key = (raw.match(/AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_.-]{20,}/) || [raw])[0];
      const msg = $("#keyMsg", el);
      if (!key) {
        settings.set({ apiKey: "" });
        msg.textContent = "Key removed.";
        return;
      }
      msg.textContent = "Testing…";
      try {
        const list = await listModels(key);
        settings.set({ apiKey: key });
        models = list.sort((a, b) => score(b.id) - score(a.id));
        localStorage.setItem("pharmacard.models", JSON.stringify(models));
        if (!models.find((m) => m.id === settings.get().model) && models[0]) settings.set({ model: models[0].id });
        toast("Key works — you're ready to generate", "success");
        draw();
      } catch (e) {
        msg.innerHTML = `<span style="color:var(--danger)">${esc(e.message)}</span>`;
      }
    };
    const rd = $("#resetDemo", el);
    if (rd) rd.onclick = async () => {
      rd.disabled = true;
      await (await import("../demo.js")).resetDemo();
      location.hash = "#/today";
      location.reload();
    };
    $("#replayIntro", el).onclick = () => import("../intro.js").then((m) => m.runIntro({ force: true }));
    const rm = $("#readMsg", el);
    if (rm) rm.onclick = () => import("../intro.js").then((m) => m.runIntro({ message: true }));
    $("#dailyGreet", el).onchange = (e) => settings.set({ dailyGreeting: e.target.checked });
    $("#exp", el).onclick = () => doExport(false);
    $("#expAll", el).onclick = () => doExport(true);
    $("#imp", el).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        await importAll(JSON.parse(await f.text()));
        toast("Backup restored", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    };
    $("#wipe", el).onclick = async () => {
      if (!(await confirmDialog("Erase everything?", "All subjects, PDFs, questions, cards, cases and stats on this device will be permanently deleted. Export a backup first if you might want them."))) return;
      for (const s of STORES) await db.clear(s);
      toast("All data erased");
      location.hash = "#/today";
    };
  };
  draw();
}

// prefer current flash models first
function score(id) {
  let s = 0;
  if (/flash/.test(id)) s += 10;
  if (/lite/.test(id)) s -= 2;
  if (/preview|exp/.test(id)) s -= 4;
  const v = parseFloat((id.match(/gemini-(\d+(\.\d+)?)/) || [])[1] || 0);
  return s + v;
}

async function doExport(withPdfs) {
  toast("Preparing backup…");
  const data = await exportAll({ includePdfs: withPdfs });
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const name = `pharmacard-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: "application/json" });
  // iPad: share sheet → Save to Files
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "PharmaCard backup" });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
