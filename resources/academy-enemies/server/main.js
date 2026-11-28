// academy-enemies: makes hostile enemies tougher. toughness = how much less damage they take (3 = a third),
// strength = how much harder they hit (2 = double). Settings in data/enemies.json; staff can also use /enemies.
"use strict";
const fs = require("fs"), path = require("path");
const FILE = path.join(__dirname, "..", "data", "enemies.json");
const UI_DATA = path.join(__dirname, "..", "..", "academy-ui", "data");
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } };
const cfg = Object.assign({ toughness: 3, strength: 2 }, readJson(FILE, {}));
const save = () => { try { fs.writeFileSync(FILE, JSON.stringify(cfg, null, 1)); } catch (e) { console.error("[academy-enemies] save failed:", e.message); } };
const key = (n) => String(n || "").trim().toLowerCase();
function isStaff(p) {
    const k = key(p.nickname);
    if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function setDial(n, prop, value) {
    const fn = "set" + prop[0].toUpperCase() + prop.slice(1);
    try { if (typeof n[fn] === "function") { n[fn](value); return true; } } catch (_) {}
    try { n[prop] = value; return Math.abs(n[prop] - value) < 1e-6; } catch (_) { return false; }
}
let warned = false;
function tune() {
    let npcs = []; try { npcs = NPCManager.getAll() || []; } catch (_) { return; }
    const taken = 1 / Math.max(0.1, cfg.toughness), given = Math.max(0.1, cfg.strength);
    for (const n of npcs) {
        try {
            if (!n.alive || n.disposition !== "hostile") continue;
            let ok = true;
            if (Math.abs(n.damageTakenMultiplier - taken) > 1e-6) ok = setDial(n, "damageTakenMultiplier", taken) && ok;
            if (Math.abs(n.damageGivenMultiplier - given) > 1e-6) ok = setDial(n, "damageGivenMultiplier", given) && ok;
            if (!ok && !warned) { warned = true; console.log("[academy-enemies] The server refused to change enemy " + n.enemyId + "'s multipliers."); }
        } catch (_) {}
    }
}
setInterval(tune, 2000);
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "enemies") return;
    const say = (t) => { try { player.sendChat("[Enemies] " + t); } catch (_) {} };
    const a = String(message || "").trim().split(/\s+/).slice(1), sub = key(a[0]), n = Number(a[1]);
    if (sub && !isStaff(player)) { say("Only staff can change enemies."); return; }
    if (sub === "toughness" || sub === "strength") {
        if (!(n >= 0.25 && n <= 10)) { say("Use a number from 0.25 to 10, e.g. /enemies " + sub + " 2"); return; }
        cfg[sub] = n; save(); tune();
    } else if (sub === "reset") { cfg.toughness = 1; cfg.strength = 1; save(); tune(); }
    else if (sub) { say("Use /enemies, /enemies toughness N, /enemies strength N or /enemies reset"); return; }
    say("Toughness " + cfg.toughness + " (enemies take " + Math.round(100 / cfg.toughness) + "% damage), strength " + cfg.strength + " (they hit " + Math.round(cfg.strength * 100) + "% as hard).");
});
console.log("[academy-enemies] Ready: toughness " + cfg.toughness + ", strength " + cfg.strength);
