// academy-doors: every door unlocked for everyone - except while someone is serving detention, when it stands back
// so academy-detention's lock on the detention room holds. Problems are logged once per player.
"use strict";
const fs = require("fs"), path = require("path");
const DETENTION = path.join(__dirname, "..", "..", "academy-detention", "data", "state.json");
function detentionActive() {
    try { const s = JSON.parse(fs.readFileSync(DETENTION, "utf8")) || {}; return Object.keys(s.active || {}).length > 0; } catch (_) { return false; }
}
let hold = detentionActive();
const tell = (p) => { try { p.emit("academy:doors:hold", JSON.stringify({ hold })); } catch (_) {} };
const all = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
setInterval(() => {
    const now = detentionActive();
    if (now !== hold) { hold = now; console.log("[academy-doors] " + (hold ? "Detention in progress - doors left to the game" : "Detention over - all doors unlocked again")); for (const p of all()) tell(p); }
}, 2000);
Events.on("loadingFinished", (p) => setTimeout(() => tell(p), 2000));
Events.onClient("academy:doors:ask", (p) => tell(p));
Events.onClient("academy:doors:report", (player, raw) => { console.log("[academy-doors] " + player.nickname + ": " + String(typeof raw === "string" ? raw : JSON.stringify(raw)).slice(0, 1500)); });
console.log("[academy-doors] Ready: all doors unlocked (paused during detention)");
