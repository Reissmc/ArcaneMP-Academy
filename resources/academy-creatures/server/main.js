// academy-creatures: magical creatures living in the world.
// Staff stand somewhere and type:
//   /creature add <Species> [count] [roam metres]   a herd that lives and roams here (e.g. /creature add Mooncalf 4 15)
//   /creature list                                   every species you can use
//   /creature herds                                  the herds and where they are
//   /creature remove                                 removes the nearest herd (within 40 m)
//   /creature catch on|off                           whether players may catch them with a Nab-Sack (default off)
// Herds come back after a restart, and a creature that is lost (caught, killed) returns after 5 minutes.
"use strict";
const fs = require("fs"), path = require("path");
const RES = path.join(__dirname, "..", ".."), FILE = path.join(__dirname, "..", "data", "herds.json");
const UI_DATA = path.join(RES, "academy-ui", "data");
const key = (n) => String(n || "").trim().toLowerCase();
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } };
const cfg = Object.assign({ herds: [], catchable: false }, readJson(FILE, {}) || {});
const save = () => { try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(cfg, null, 1)); fs.renameSync(FILE + ".tmp", FILE); } catch (e) { console.error("[academy-creatures] save failed:", e.message); } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const say = (p, t) => { try { p.sendChat("[Creatures] " + t); } catch (_) {} };
function isStaff(player) {
    const k = key(player.nickname);
    if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(Admin|Gamemaster|Headmaster|Deputy Headmaster|Professor)$/i.test(r) || /Professor$/i.test(r)));
}
let SPECIES = [];
try { SPECIES = (Beast.catalog() || []).map(s => s.id); } catch (e) { console.error("[academy-creatures] Beast.catalog failed:", e.message); }
const findSpecies = (s) => SPECIES.find(x => key(x) === key(s)) || SPECIES.find(x => key(x).startsWith(key(s))) || null;

// live state: herd id -> [{ beast, lostAt }]
const live = new Map();
const alive = (b) => { if (!b) return false; try { if (typeof BeastManager !== "undefined" && BeastManager.getAll) return BeastManager.getAll().some(x => x.id === b.id); } catch (_) {} try { return !!b.position; } catch (_) { return false; } };
const rnd = (h, r) => { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r; return { x: h.x + Math.cos(a) * d, y: h.y + Math.sin(a) * d, z: h.z }; };
function spawnOne(h) {
    const p = rnd(h, Math.min(h.radius, 300));
    try {
        const b = Beast.create(h.species, { x: p.x, y: p.y, z: p.z + 30, yaw: Math.random() * 360 });
        try { b.capturable = !!cfg.catchable; } catch (_) {}
        try { b.stop("wander"); } catch (_) {}
        return b;
    } catch (e) { console.error("[academy-creatures] couldn't spawn " + h.species + ": " + e.message); return null; }
}
function roam(h, b) {
    if (!alive(b)) return;
    try { if (b.rider || (b.beastSeat && b.beastSeat())) return; } catch (_) {}
    const p = rnd(h, h.radius);
    try { b.moveTo(p.x, p.y, p.z, { gait: "walk", then: "wander" }); } catch (_) { try { b.moveTo(p.x, p.y, p.z); } catch (_) {} }
}
function tick() {
    if (!online().length) return;               // creatures need a player's game to run them
    const now = Date.now();
    for (const h of cfg.herds) {
        let slots = live.get(h.id); if (!slots) { slots = []; live.set(h.id, slots); }
        while (slots.length < h.count) slots.push({ beast: null, lostAt: 0, next: 0 });
        while (slots.length > h.count) { const s = slots.pop(); try { s.beast && s.beast.destroy(); } catch (_) {} }
        for (const s of slots) {
            if (s.beast && !alive(s.beast)) { s.beast = null; s.lostAt = now; }
            if (!s.beast) { if (!s.lostAt || now - s.lostAt > 5 * 60 * 1000 || s.first !== false) { s.beast = spawnOne(h); s.first = false; s.lostAt = s.beast ? 0 : now; s.next = now + 20000 + Math.random() * 40000; } continue; }
            if (now > s.next) { s.next = now + 45000 + Math.random() * 75000; roam(h, s.beast); }
        }
    }
}
setInterval(tick, 5000);
function despawnHerd(id) { for (const s of live.get(id) || []) { try { s.beast && s.beast.destroy(); } catch (_) {} } live.delete(id); }
Events.on("resourceStop", (name) => { if (name === "academy-creatures") for (const id of [...live.keys()]) despawnHerd(id); });

Events.on("chatCommand", (player, message, command) => {
    if (!["creature", "creatures"].includes(key(command))) return;
    if (!isStaff(player)) { say(player, "Only staff can place creatures."); return; }
    const a = String(message || "").trim().split(/\s+/).slice(1), sub = key(a[0]);
    let pos = null; try { pos = player.position; } catch (_) {}
    if (sub === "list") { say(player, "Species: " + SPECIES.filter(s => !/Offspring$/.test(s)).join(", ") + ". Add 'Offspring' for a young one, e.g. MooncalfOffspring."); return; }
    if (sub === "add") {
        const sp = findSpecies(a[1] || ""); if (!sp) { say(player, "Unknown creature. Type /creature list to see them."); return; }
        const count = Math.max(1, Math.min(8, parseInt(a[2] || "3", 10) || 3)), radius = Math.max(3, Math.min(60, parseInt(a[3] || "15", 10) || 15)) * 100;
        if (!pos) { say(player, "Couldn't read your position."); return; }
        const h = { id: "h" + Date.now().toString(36), species: sp, count, radius, x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z) };
        cfg.herds.push(h); save(); tick();
        say(player, "A herd of " + count + " " + sp + " now lives here, roaming " + radius / 100 + " m. /creature remove takes it away.");
        console.log("[academy-creatures] " + player.nickname + " added " + count + " " + sp + " at " + h.x + "," + h.y + "," + h.z);
        return;
    }
    if (sub === "herds") {
        if (!cfg.herds.length) { say(player, "No herds yet. Try /creature add Mooncalf 4"); return; }
        for (const h of cfg.herds) { const d = pos ? Math.round(Math.hypot(h.x - pos.x, h.y - pos.y) / 100) : "?"; say(player, h.count + " " + h.species + " - " + d + " m away"); }
        return;
    }
    if (sub === "remove") {
        if (!pos) return;
        let best = null, bd = 4000;
        for (const h of cfg.herds) { const d = Math.hypot(h.x - pos.x, h.y - pos.y); if (d < bd) { bd = d; best = h; } }
        if (!best) { say(player, "No herd within 40 m."); return; }
        despawnHerd(best.id); cfg.herds = cfg.herds.filter(h => h !== best); save();
        say(player, "Removed the " + best.species + " herd."); return;
    }
    if (sub === "catch") {
        cfg.catchable = key(a[1]) === "on"; save();
        for (const slots of live.values()) for (const s of slots) { try { s.beast && (s.beast.capturable = cfg.catchable); } catch (_) {} }
        say(player, cfg.catchable ? "Players can now catch creatures with a Nab-Sack (they return after 5 minutes)." : "Creatures can no longer be caught."); return;
    }
    say(player, "/creature add <Species> [count] [roam metres], /creature list, /creature herds, /creature remove, /creature catch on|off");
});
console.log("[academy-creatures] Ready: " + cfg.herds.length + " herds, " + SPECIES.length + " species.");
