// academy-combat: PvP + PvE rules and an overhead health bar for every player.
"use strict";
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const CFG_FILE = path.join(DATA, "combat.json");
const UI_DATA = path.join(__dirname, "..", "..", "academy-ui", "data");
const OWNER = "reiss1892";

const DEFAULTS = {
    pvp: true,            // everyone can duel everyone
    pve: true,            // server-run enemy camps and roaming encounters
    curses: false,        // Unforgivables do nothing to players unless staff turn them on
    kneelSeconds: 60,     // seconds unconscious before "seeing the light" and waking in the hospital wing
    hospital: null,       // { x, y, z } set with /hospital here
    bar: true,            // overhead health bars on
    barOffset: 70,        // cm above the nametag point (house nameplate sits at 48-54)
    barGlyph: 0,          // see GLYPHS below; /hpbar glyph N to try another
    barSegments: 12,
    barFontSize: 14,
    barWhenFull: false,   // hide the bar on players at full health
    zones: []             // safe zones: { name, x, y, z, r }
};
const GLYPHS = ["|", "█", "■"];

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-combat] Save failed:", e.message); } }
const saved = readJson(CFG_FILE, {}) || {};
if (saved.downVersion !== 1) { saved.kneelSeconds = 60; saved.downVersion = 1; }
if (saved.barVersion !== 2) { for (const k of ["barOffset", "barGlyph", "barSegments", "barFontSize", "barWhenFull"]) delete saved[k]; saved.barVersion = 2; }
const cfg = Object.assign({}, DEFAULTS, saved);
if (!Array.isArray(cfg.zones)) cfg.zones = [];
const save = () => writeJson(CFG_FILE, cfg);
const say = (p, t) => { try { p.sendChat("[Combat] " + t); } catch (_) { try { p.sendChat("[Combat] " + t); } catch (_) {} } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const byId = (id) => online().find(p => p.id === id) || null;
const findOnline = (n) => { const k = key(n); return online().find(p => key(p.nickname) === k) || online().find(p => key(p.nickname).startsWith(k)) || null; };

function isStaff(player) {
    const k = key(player.nickname);
    if (k === OWNER) return true;
    const legacy = (readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k];
    if (legacy === "admin" || legacy === "headprofessor") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}

// ---------- rules ----------
function applyRules() {
    try {
        Pvp.configure({
            enabled: !!cfg.pvp,
            who: "everyone",
            defeat: "kneel",
            kneelSeconds: 0,   // the downed timer below stands players up
            curses: "on"   // AUROR_CURSES_V1: always on at game level; the policy below decides who they work for
        });
    } catch (e) { console.error("[academy-combat] Pvp.configure failed:", e.message); }
    try { World.setEncounterPolicy(cfg.pve ? "server" : "suppressed"); } catch (e) { console.error("[academy-combat] encounter policy failed:", e.message); }
    console.log(`[academy-combat] PvP ${cfg.pvp ? "ON" : "off"}, PvE ${cfg.pve ? "ON" : "off"}, curses ${cfg.curses ? "on" : "off"}, kneel ${cfg.kneelSeconds}s, ${cfg.zones.length} safe zone(s)`);
}
function zoneAt(pos) {
    if (!pos) return null;
    for (const z of cfg.zones) { if (Math.hypot(pos.x - z.x, pos.y - z.y, pos.z - z.z) <= z.r) return z; }
    return null;
}
// AUROR_CURSES_V1: Unforgivables work for Aurors and staff; for everyone only when /pvp curses on.
// CURSE_COOLDOWN_V1: after an Unforgivable lands, that caster's curses do nothing for CURSE_COOLDOWN_S seconds.
const CURSE_COOLDOWN_S = 30;
const lastCurse = new Map(), lastCurseNote = new Map();
function curseReady(player) {
    const id = player.id, now = Date.now(), last = lastCurse.get(id) || 0, left = Math.ceil((last + CURSE_COOLDOWN_S * 1000 - now) / 1000);
    if (left > 0) {
        if (now - (lastCurseNote.get(id) || 0) > 2000) { lastCurseNote.set(id, now); try { say(player, "Your curse isn't ready yet (" + left + "s)."); } catch (_) {} }
        return false;
    }
    lastCurse.set(id, now);
    return true;
}
const CURSE_RE = /AvadaKedavra|Avada_Kedavra|Crucio|Imperius|Imperio/i;
let curseKeysLogged = false;
function isCurseHit(hit) {
    for (const v of Object.values(hit || {})) if (typeof v === "string" && CURSE_RE.test(v)) {
        if (!curseKeysLogged) { curseKeysLogged = true; console.log("[academy-combat] curse hit fields: " + Object.keys(hit).join(",")); }
        return true;
    }
    return false;
}
function canCurse(player) {
    try { if (isStaff(player)) return true; } catch (_) {}
    try {
        const f = require("path").join(__dirname, "..", "..", "academy-menu", "data", "occupations.json");
        const occ = JSON.parse(require("fs").readFileSync(f, "utf8"))[String(player.nickname || "").trim().toLowerCase()];
        return /auror/i.test(typeof occ === "string" ? occ : (occ && (occ.name || occ.occupation)) || "");
    } catch (_) { return false; }
}
// CLASS_DUEL_V1: no dueling in or against a class whose professor has switched dueling off (state written by academy-classwork)
let classDuelBans = [], classDuelAt = 0;
const classDuelNote = new Map();
function classNoDuel(p) {
    if (!p || !p.position) return false;
    const now = Date.now();
    if (now - classDuelAt > 1500) {
        classDuelAt = now;
        classDuelBans = readJson(path.join(__dirname, "..", "..", "academy-classwork", "data", "duelstate.json"), []);
        if (!Array.isArray(classDuelBans)) classDuelBans = [];
    }
    if (!classDuelBans.length) return false;
    const me = key(p.nickname);
    for (const b of classDuelBans) {
        if (me === b.prof) return true;
        const prof = online().find(x => key(x.nickname) === b.prof);
        if (!prof || !prof.position) continue;
        const o = prof.position, q = p.position;
        if (Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z) <= (Number(b.radius) || 2500)) return true;
    }
    return false;
}
Pvp.setPolicy((hit) => {
    const a = byId(hit.casterId), v = byId(hit.victimId);
    if (!a || !v) return false;
    if (zoneAt(a.position) || zoneAt(v.position)) return false;   // no fighting in safe zones
    if (classNoDuel(a) || classNoDuel(v)) {   // CLASS_DUEL_V1
        const t = Date.now();
        if (t - (classDuelNote.get(a.id) || 0) > 3000) { classDuelNote.set(a.id, t); try { say(a, "Dueling is switched off in this class."); } catch (_) {} }
        return false;
    }
    if (!cfg.curses && isCurseHit(hit) && !canCurse(a)) return false;   // only Aurors (and staff) unless /pvp curses on
    if (isCurseHit(hit) && !curseReady(a)) return false;   // CURSE_COOLDOWN_V1
    return undefined;
});

// ---------- health bars ----------
const bars = new Map();   // player.id -> { label, text, downed }
const downed = new Set();
function barText(hp, max, isDown) {
    if (isDown) return "{b}{#E0483A}KNOCKED OUT{/b}";
    const n = Math.max(4, Math.min(40, cfg.barSegments | 0));
    const frac = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
    let full = Math.round(frac * n); if (hp > 0 && full === 0) full = 1;
    const col = frac > 0.6 ? "#7FC493" : frac > 0.3 ? "#E8C25A" : "#E0604F";
    const g = GLYPHS[cfg.barGlyph] || GLYPHS[0];
    return "{" + col + "}" + g.repeat(full) + "{#FFFFFF33}" + g.repeat(n - full);
}
function dropBar(id) { const b = bars.get(id); if (b) { try { b.label.destroy(); } catch (_) {} bars.delete(id); } }
function ensureBar(p) {
    let b = bars.get(p.id);
    if (b) return b;
    try {
        const label = TextLabel.create(0, 0, 0, "", {
            markup: true, attachTo: p, offset: { x: 0, y: 0, z: cfg.barOffset },
            fontSize: cfg.barFontSize, anchor: "bottom", style: "none",
            shadow: { offsetX: 0, offsetY: 1, blur: 2, color: "#000000CC" },
            drawDistance: 2000, fadeDistance: 1400, occlusion: true
        });
        b = { label, text: "" };
        bars.set(p.id, b);
    } catch (e) { return null; }
    return b;
}
function tickBars() {
    const seen = new Set();
    if (cfg.bar) for (const p of online()) {
        seen.add(p.id);
        let v = null; try { v = Pvp.getVitals(p.id); } catch (_) {}
        if (!v || !(v.max > 0) || (!cfg.barWhenFull && v.hp >= v.max && !downed.has(p.id))) { dropBar(p.id); continue; }
        const b = ensureBar(p); if (!b) continue;
        const t = barText(v.hp, v.max, downed.has(p.id));
        if (t !== b.text) { try { b.label.setText(t); b.text = t; } catch (_) { dropBar(p.id); } }
    }
    for (const id of Array.from(bars.keys())) if (!seen.has(id)) dropBar(id);
}
function rebuildBars() { for (const id of Array.from(bars.keys())) dropBar(id); tickBars(); }
const timer = setInterval(tickBars, 400);

// ---------- downed screen -> the light -> hospital wing ----------
const downTimers = new Map();   // player id -> { t1, t2, ending }
const diedPve = new Set();
const emitTo = (p, ev, d) => { try { p.emit(ev, JSON.stringify(d || {})); } catch (_) {} };
function clearDown(id) { const d = downTimers.get(id); if (d) { clearTimeout(d.t1); clearTimeout(d.t2); } downTimers.delete(id); }
function toHospital(p) {
    const h = cfg.hospital;
    if (!h) { say(p, "You wake up. (No hospital wing set - staff: /hospital here)"); return; }
    try { p.teleport(h.x, h.y, h.z, { snapToGround: true }); } catch (e) { console.warn("[academy-combat] hospital teleport failed:", e.message); }
}
function startDown(p) {
    clearDown(p.id);
    const secs = Math.max(5, Number(cfg.kneelSeconds) || 60);
    emitTo(p, "academy:downed:start", { seconds: secs });
    const d = { ending: false };
    d.t1 = setTimeout(() => {
        emitTo(p, "academy:downed:light", {});
        d.t2 = setTimeout(() => {
            d.ending = true;
            try { p.endKneel(); } catch (_) {}
            setTimeout(() => { toHospital(p); emitTo(p, "academy:downed:end", { hospital: true }); downTimers.delete(p.id); }, 700);
        }, 3500);
    }, secs * 1000);
    downTimers.set(p.id, d);
}
Events.on("playerDowned", (p) => { downed.add(p.id); tickBars(); startDown(p); });
Events.on("playerDownedEnd", (p) => {
    downed.delete(p.id); tickBars();
    const d = downTimers.get(p.id);
    if (d && !d.ending) { clearDown(p.id); emitTo(p, "academy:downed:end", { revived: true }); }   // someone revived them
    if (diedPve.has(p.id)) { diedPve.delete(p.id); setTimeout(() => toHospital(p), 1500); }        // back from a PvE death
});
Events.on("playerDied", (p) => { diedPve.add(p.id); });
Events.on("playerDisconnect", (p) => { downed.delete(p.id); dropBar(p.id); clearDown(p.id); diedPve.delete(p.id); });
Events.on("pvpDefeat", (victim, killer) => {
    try {
        const v = typeof victim === "object" ? victim : byId(victim);
        const k = typeof killer === "object" ? killer : byId(killer);
        if (v && k) { say(k, `You defeated ${v.nickname}.`); say(v, `You were defeated by ${k.nickname}.` + ""); }
    } catch (_) {}
});

// ---------- commands ----------
const HELP = "/pvp on|off | /pve on|off | /pvp curses on|off | /pvp kneel <secs> | /hospital here | /pvp safezone add <name> <metres> | remove <name> | list | /revive <name> | /hpbar on|off|offset <cm>|size <px>|glyph 0-2";
Events.on("chatCommand", (player, message, command, args) => {
    command = key(command);
    if (!["pvp", "pve", "revive", "hpbar", "combat", "hospital"].includes(command)) return;
    const a = (args || []).map(String);
    if (command === "combat" || (command === "pvp" && !a.length)) {
        say(player, `PvP ${cfg.pvp ? "ON" : "off"}, PvE ${cfg.pve ? "ON" : "off"}, curses ${cfg.curses ? "on" : "off"}, kneel ${cfg.kneelSeconds}s, safe zones: ${cfg.zones.map(z => z.name).join(", ") || "none"}`);
        if (isStaff(player)) say(player, HELP);
        return;
    }
    if (!isStaff(player)) { say(player, "Only staff can change combat settings."); return; }
    const sub = key(a[0]);
    if (command === "hospital") {
        if (sub !== "here") { say(player, cfg.hospital ? "Hospital wing is set. Stand in it and type /hospital here to move it." : "No hospital wing set. Stand in it and type /hospital here."); return; }
        const q = player.position; cfg.hospital = { x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z) }; save();
        say(player, "Hospital wing set here. Knocked-out players wake up on this spot."); return;
    }
    if (command === "revive") {
        const t = findOnline(a[0] || "");
        if (!t) { say(player, "Player not found."); return; }
        let ok = false; try { ok = t.endKneel(); } catch (_) {}
        if (!ok) { try { ok = t.revive({ health: "max" }); } catch (_) {} }
        say(player, ok ? `${t.nickname} is back on their feet.` : `${t.nickname} is not down.`);
        return;
    }
    if (command === "pve") {
        if (sub !== "on" && sub !== "off") { say(player, "/pve on|off"); return; }
        cfg.pve = sub === "on"; save(); applyRules(); say(player, `PvE ${cfg.pve ? "ON - enemy camps will spawn" : "off - enemies removed"}.`); return;
    }
    if (command === "hpbar") {
        if (sub === "on" || sub === "off") cfg.bar = sub === "on";
        else if (sub === "offset" && isFinite(+a[1])) cfg.barOffset = Math.max(-100, Math.min(300, +a[1]));
        else if (sub === "size" && isFinite(+a[1])) cfg.barFontSize = Math.max(6, Math.min(48, +a[1]));
        else if (sub === "full") cfg.barWhenFull = !cfg.barWhenFull;
        else if (sub === "glyph" && isFinite(+a[1])) cfg.barGlyph = Math.max(0, Math.min(GLYPHS.length - 1, +a[1] | 0));
        else if (sub === "segments" && isFinite(+a[1])) cfg.barSegments = Math.max(4, Math.min(40, +a[1] | 0));
        else { say(player, "/hpbar on|off|full|offset <cm>|size <px>|glyph 0-4|segments <n>"); return; }
        save(); rebuildBars(); say(player, `Health bars ${cfg.bar ? "on" : "off"}${cfg.barWhenFull ? " (always)" : " (only when hurt)"}, offset ${cfg.barOffset}, size ${cfg.barFontSize}, glyph ${cfg.barGlyph}.`); return;
    }
    // /pvp ...
    if (sub === "on" || sub === "off") { cfg.pvp = sub === "on"; save(); applyRules(); say(player, `PvP ${cfg.pvp ? "ON" : "off"}.`); return; }
    if (sub === "curses") { if (a[1] !== "on" && a[1] !== "off") { say(player, "/pvp curses on|off"); return; } cfg.curses = a[1] === "on"; save(); applyRules(); say(player, `Unforgivable curses ${cfg.curses ? "ON" : "off"} against players.`); return; }
    if (sub === "kneel") { const s = Math.max(5, Math.min(600, +a[1] | 0)); cfg.kneelSeconds = s; save(); say(player, `Knocked-out players wait ${s}s before waking in the hospital wing.`); return; }
    if (sub === "safezone" || sub === "zone") {
        const op = key(a[1]);
        if (op === "add") {
            const name = a[2], m = +a[3];
            if (!name || !(m > 0)) { say(player, "/pvp safezone add <name> <radius in metres>"); return; }
            const pos = player.position;
            cfg.zones = cfg.zones.filter(z => key(z.name) !== key(name));
            cfg.zones.push({ name, x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z), r: Math.round(m * 100) });
            save(); say(player, `Safe zone "${name}" set here, ${m} m radius.`); return;
        }
        if (op === "remove" || op === "del") { const n = cfg.zones.length; cfg.zones = cfg.zones.filter(z => key(z.name) !== key(a[2])); save(); say(player, n !== cfg.zones.length ? `Removed "${a[2]}".` : "No zone by that name."); return; }
        if (op === "list" || !op) { say(player, cfg.zones.length ? cfg.zones.map(z => `${z.name} (${z.r / 100} m)`).join(", ") : "No safe zones."); const z = zoneAt(player.position); if (z) say(player, `You are inside "${z.name}".`); return; }
    }
    say(player, HELP);
});

Events.on("resourceStop", (name) => {
    if (name !== "academy-combat") return;
    clearInterval(timer);
    try { Pvp.setPolicy(null); } catch (_) {}
    for (const id of Array.from(bars.keys())) dropBar(id);
    for (const id of Array.from(downTimers.keys())) clearDown(id);
});

applyRules();
console.log("[academy-combat] Ready");
