// academy-trace: after curfew, students who aren't prefects carry the Trace.
// Prefects, professors and staff see every traced student on their map and minimap until morning.
// Students inside a safe area (common rooms, dormitories) are not traced.
"use strict";
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const CFG_FILE = path.join(DATA, "trace.json");
const RES = path.join(__dirname, "..", "..");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const DETENTION_STATE = path.join(RES, "academy-detention", "data", "state.json");
const OWNER = "reiss1892";

const WATCHER_ROLES = ["Prefect", "Head Boy", "Head Girl", "Professor", "Head Professor", "Deputy Headmaster", "Headmaster", "Headmistress", "Admin", "Gamemaster"];
const FREE_ROLES = ["Graduate", "Auror", "Head Auror", "Head of Auror Office"].concat(WATCHER_ROLES);   // never traced

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-trace] save failed:", e.message); } }
const cfg = Object.assign({ enabled: true, start: 21, end: 6, safe: [] }, readJson(CFG_FILE, {}) || {});
const save = () => writeJson(CFG_FILE, cfg);
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const say = (p, t) => { try { p.sendChat("[Trace] " + t); } catch (_) { try { p.sendChat("[Trace] " + t); } catch (_) {} } };

let rolesCache = { at: 0, roles: {}, perms: {}, prefects: [] };
function roleData() {
    if (Date.now() - rolesCache.at < 5000) return rolesCache;
    rolesCache = {
        at: Date.now(),
        roles: readJson(path.join(UI_DATA, "roles.json"), {}) || {},
        perms: readJson(path.join(UI_DATA, "permissions.json"), {}) || {},
        prefects: ((readJson(DETENTION_STATE, {}) || {}).prefects || []).map(key)
    };
    return rolesCache;
}
function rolesOf(nick) {
    const d = roleData(), k = key(nick);
    const e = d.roles[k]; const list = e && Array.isArray(e.roles) ? e.roles.slice() : [];
    const legacy = String(d.perms[k] || "").toLowerCase();
    if (legacy === "admin") list.push("Admin");
    if (legacy === "professor" || legacy === "headprofessor") list.push("Professor");
    if (d.prefects.includes(k)) list.push("Prefect");
    if (k === OWNER) list.push("Admin");
    return list;
}
const isWatcher = (p) => rolesOf(p.nickname).some(r => WATCHER_ROLES.includes(r));
const isStaff = (p) => rolesOf(p.nickname).some(r => r === "Admin" || r === "Gamemaster");
function isTraceable(p) {
    const r = rolesOf(p.nickname);
    if (r.some(x => FREE_ROLES.includes(x))) return false;
    return true;    // Year 1-7, or a student with no role yet
}
function curfewNow() {
    let h = 12; try { h = Number(World.hour); } catch (_) {}
    return cfg.start > cfg.end ? (h >= cfg.start || h < cfg.end) : (h >= cfg.start && h < cfg.end);
}
function safeAt(p) {
    let q = null; try { q = p.position; } catch (_) {}
    if (!q) return null;
    return cfg.safe.find(z => Math.hypot(q.x - z.x, q.y - z.y, q.z - z.z) <= z.r) || null;
}
function charName(nick) {
    const c = readJson(path.join(CHAR_DIR, key(nick).replace(/[^a-z0-9_-]/g, "") + ".json"), null) || {};
    return c.first ? (c.first + " " + (c.last || "")).trim() : nick;
}

const traced = new Map();     // player id -> { name }
let lastSig = new Map();      // watcher id -> signature
function tick() {
    const all = online();
    const night = cfg.enabled && curfewNow();
    const now = new Map();
    if (night) for (const p of all) {
        let world = 0; try { world = p.virtualWorld || 0; } catch (_) {}
        if (world !== 0 || !isTraceable(p) || safeAt(p)) continue;
        now.set(p.id, p);
    }
    // tell students when the Trace settles on them or lifts
    for (const [id, p] of now) if (!traced.has(id)) {
        traced.set(id, { name: charName(p.nickname) });
        say(p, "You feel the Trace settle on you. The prefects and staff can see where you are until morning - get back to your common room.");
        try { p.emit("academy:trace:self", JSON.stringify({ on: true })); } catch (_) {}
    }
    for (const id of Array.from(traced.keys())) if (!now.has(id)) {
        traced.delete(id);
        const p = all.find(x => x.id === id);
        if (p) { say(p, "The Trace lifts."); try { p.emit("academy:trace:self", JSON.stringify({ on: false })); } catch (_) {} }
    }
    // send watchers the positions
    const list = [];
    for (const [id, p] of now) { let q = null; try { q = p.position; } catch (_) {} if (q) list.push({ id, x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z), name: traced.get(id).name }); }
    for (const w of all) {
        const payload = isWatcher(w) ? list.filter(e => e.id !== w.id) : [];
        const sig = JSON.stringify(payload);
        if (lastSig.get(w.id) === sig) continue;
        lastSig.set(w.id, sig);
        try { w.emit("academy:trace:list", sig); } catch (_) {}
    }
}
const timer = setInterval(tick, 2000);
Events.on("playerDisconnect", (p) => { traced.delete(p.id); lastSig.delete(p.id); });

Events.on("chatCommand", (player, message, command, args) => {
    if (key(command) !== "trace") return;
    const a = (args || []).map(String), sub = key(a[0]);
    if (!sub || sub === "list") {
        if (!isWatcher(player)) { say(player, curfewNow() ? "It's after curfew." : "Curfew isn't in effect."); return; }
        const names = Array.from(traced.values()).map(t => t.name);
        say(player, (curfewNow() ? "Curfew is in effect. " : "Curfew isn't in effect. ") + (names.length ? "Traced: " + names.join(", ") : "No one is traced."));
        if (isStaff(player)) say(player, "/trace on|off | /trace hours <start> <end> | /trace safe add <name> <metres> | /trace safe remove <name> | /trace safe list");
        return;
    }
    if (!isStaff(player)) { say(player, "Only staff can change the Trace."); return; }
    if (sub === "on" || sub === "off") { cfg.enabled = sub === "on"; save(); tick(); say(player, "The Trace is " + (cfg.enabled ? "on." : "off.")); return; }
    if (sub === "hours") {
        const s = +a[1], e = +a[2];
        if (!(s >= 0 && s < 24 && e >= 0 && e < 24)) { say(player, "/trace hours 21 6  (curfew from 21:00 to 06:00)"); return; }
        cfg.start = s; cfg.end = e; save(); tick(); say(player, `Curfew trace runs from ${s}:00 to ${e}:00.`); return;
    }
    if (sub === "safe") {
        const op = key(a[1]);
        if (op === "add") {
            const name = a[2], m = +a[3];
            if (!name || !(m > 0)) { say(player, "/trace safe add <name> <radius in metres> - stand in the middle of the room"); return; }
            const q = player.position;
            cfg.safe = cfg.safe.filter(z => key(z.name) !== key(name));
            cfg.safe.push({ name, x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z), r: Math.round(m * 100) });
            save(); tick(); say(player, `"${name}" is now a safe area (${m} m). Students inside it aren't traced.`); return;
        }
        if (op === "remove") { const n = cfg.safe.length; cfg.safe = cfg.safe.filter(z => key(z.name) !== key(a[2])); save(); say(player, n !== cfg.safe.length ? `Removed "${a[2]}".` : "No safe area by that name."); return; }
        say(player, cfg.safe.length ? "Safe areas: " + cfg.safe.map(z => `${z.name} (${z.r / 100} m)`).join(", ") : "No safe areas yet.");
        const z = safeAt(player); if (z) say(player, `You're inside "${z.name}".`);
        return;
    }
    say(player, "/trace | /trace on|off | /trace hours <start> <end> | /trace safe add|remove|list");
});
Events.on("resourceStop", (name) => { if (name === "academy-trace") clearInterval(timer); });
console.log(`[academy-trace] Ready. Curfew trace ${cfg.start}:00-${cfg.end}:00, ${cfg.safe.length} safe area(s).`);

// ===== FLOO NETWORK CLOSES AT CURFEW =====
// From curfew until morning nobody can fast travel by Floo, except Admins and Gamemasters.
// Staff: /floo on|off switches the night-time closure on or off.
if (cfg.flooClosure === undefined) cfg.flooClosure = true;
let flooWasClosed = null;
const flooOpenFor = new Map();   // player id -> last state we set
function flooClosedNow() { return !!(cfg.enabled !== false && cfg.flooClosure && curfewNow()); }
function flooTick() {
    const closed = flooClosedNow();
    for (const p of online()) {
        const allow = !closed || isStaff(p);
        if (flooOpenFor.get(p.id) === allow) continue;
        try { p.setFastTravelEnabled(allow); flooOpenFor.set(p.id, allow); } catch (_) {}
    }
    if (flooWasClosed !== null && closed !== flooWasClosed) {
        for (const p of online()) say(p, closed ? "The Floo Network has closed for the night. It reopens in the morning." : "The Floo Network is open again.");
    }
    flooWasClosed = closed;
}
const flooTimer = setInterval(flooTick, 2000);
Events.on("playerFastTravelRequest", (player) => {
    if (flooClosedNow() && !isStaff(player)) { say(player, "The Floo Network is closed until morning."); return false; }
});
Events.on("playerDisconnect", (p) => flooOpenFor.delete(p.id));
Events.on("chatCommand", (player, message, command, args) => {
    if (key(command) !== "floo") return;
    const sub = key((args || [])[0]);
    if (sub !== "on" && sub !== "off") { say(player, "The Floo Network is " + (flooClosedNow() ? "closed for the night." : "open.") + (isStaff(player) ? " Staff: /floo on|off turns the curfew closure on or off." : "")); return; }
    if (!isStaff(player)) { say(player, "Only staff can change that."); return; }
    cfg.flooClosure = sub === "on"; save(); flooTick();
    say(player, cfg.flooClosure ? "The Floo Network will close during curfew." : "The Floo Network stays open during curfew.");
});
Events.on("resourceStop", (name) => {
    if (name !== "academy-trace") return;
    clearInterval(flooTimer);
    for (const p of online()) { try { p.setFastTravelEnabled(true); } catch (_) {} }
});
console.log("[academy-trace] Floo Network closes during curfew: " + (cfg.flooClosure ? "yes" : "no"));
