// academy-crest: tells each player's HUD which house they belong to, so it shows their crest and colours.
"use strict";
const fs = require("fs");
const path = require("path");
const CHAR_DIR = path.join(__dirname, "..", "..", "academy-characters", "server", "data");
const key = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
const last = new Map();
function houseOf(p) {
    try { const c = JSON.parse(fs.readFileSync(path.join(CHAR_DIR, key(p.nickname) + ".json"), "utf8")) || {}; return (c.sorting && c.sorting.house) || ""; } catch (_) { return ""; }
}
function send(p, force) {
    const h = houseOf(p);
    if (!force && last.get(p.id) === h) return;
    last.set(p.id, h);
    try { p.emit("academy:house", JSON.stringify({ house: h })); } catch (_) {}
}
Events.onClient("academy:house:request", (p) => send(p, true));
Events.on("loadingFinished", (p) => setTimeout(() => send(p, true), 3000));
Events.on("playerDisconnect", (p) => last.delete(p.id));
setInterval(() => { try { for (const p of PlayerManager.getAll() || []) send(p, false); } catch (_) {} }, 5000);   // picks up sorting and character swaps
console.log("[academy-crest] Ready.");
