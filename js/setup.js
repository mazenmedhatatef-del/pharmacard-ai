// "One last step" card: shown when the app has no Gemini key yet — e.g. the Home Screen
// icon on iPad, which iOS gives separate storage from Safari.
import { settings } from "./db.js";
import { icon, toast } from "./ui.js";

/** Pull a Gemini key out of anything: the full setup link, or the bare key. */
export function extractKey(text) {
  const m = String(text || "").match(/AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_.-]{20,}/);
  return m ? m[0] : null;
}

export function needsSetup() {
  return !settings.get().apiKey;
}

export function showSetup() {
  if (document.querySelector(".setup-sheet")) return;
  const el = document.createElement("div");
  el.className = "modal-backdrop setup-sheet";
  el.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="setupTitle" style="text-align:center">
      <div class="intro-mark" style="opacity:1;transform:none;margin:0 auto 16px">${icon("sparkles", 26)}</div>
      <h2 class="h2" id="setupTitle">One last step</h2>
      <p class="muted small" style="margin:8px auto 20px;max-width:380px">Copy the <b>setup link</b> you were sent, then tap the button. It turns on the AI that writes your questions.</p>
      <button class="btn primary lg block" id="pasteSetup">${icon("key", 18)} Paste setup link</button>
      <details style="margin-top:16px;text-align:left"><summary class="small faint" style="cursor:pointer">Paste it manually</summary>
        <div class="row" style="margin-top:10px"><input class="input grow" id="setupIn" placeholder="Paste the link or key here" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn" id="setupGo">Save</button></div></details>
      <p class="small" id="setupMsg" style="margin-top:12px;min-height:1.4em;color:var(--danger)"></p>
      <button class="btn ghost sm" id="setupLater">Later</button>
    </div>`;
  document.body.appendChild(el);

  const msg = el.querySelector("#setupMsg");
  const save = (text) => {
    const key = extractKey(text);
    if (!key) {
      msg.textContent = "That doesn't look like the setup link. Copy the whole link and try again.";
      return;
    }
    settings.set({ apiKey: key });
    el.remove();
    toast("AI is set up on this device. You're ready to go", "success", 4000);
  };
  el.querySelector("#pasteSetup").onclick = async () => {
    try {
      save(await navigator.clipboard.readText());
    } catch {
      msg.textContent = "Couldn't read the clipboard. Use \"Paste it manually\" below.";
      el.querySelector("details").open = true;
      el.querySelector("#setupIn").focus();
    }
  };
  el.querySelector("#setupGo").onclick = () => save(el.querySelector("#setupIn").value);
  el.querySelector("#setupIn").onkeydown = (e) => e.key === "Enter" && save(e.target.value);
  el.querySelector("#setupLater").onclick = () => el.remove();
}
