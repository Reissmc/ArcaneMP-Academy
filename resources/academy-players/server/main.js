// academy-players: the P player list. Shows everyone online with house, character name, level,
// role, staff rank, playtime and whether they're active or away. Also tracks playtime.
"use strict";
const fs = require("fs");
const path = require("path");
const RES = path.join(__dirname, "..", "..");
const DATA = path.join(__dirname, "..", "data");
const PLAYTIME_FILE = path.join(DATA, "playtime.json");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const UI_DATA = path.join(RES, "academy-ui", "data");
const XP_FILE = path.join(RES, "academy-xp", "data", "xp.json");
const YEARS_FILE = path.join(RES, "academy-menu", "data", "years.json");
const DETENTION_STATE = path.join(RES, "academy-detention", "data", "state.json");
const OWNER = "reiss1892";
const AWAY_MS = 5 * 60 * 1000;
const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-players] save failed:", e.message); } }
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };

// ---------- playtime (minutes per account) ----------
const playtime = readJson(PLAYTIME_FILE, {}) || {};
const minuteTimer = setInterval(() => {
    const all = online();
    if (!all.length) return;
    for (const p of all) { const k = key(p.nickname); if (k) playtime[k] = (playtime[k] || 0) + 1; }
    writeJson(PLAYTIME_FILE, playtime);
}, 60000);

// ---------- active / away ----------
const motion = new Map();   // player id -> { x, y, z, since }
const moveTimer = setInterval(() => {
    const now = Date.now();
    for (const p of online()) {
        let q = null; try { q = p.position; } catch (_) {}
        if (!q) continue;
        const m = motion.get(p.id);
        if (!m || Math.hypot(q.x - m.x, q.y - m.y, q.z - m.z) > 60) motion.set(p.id, { x: q.x, y: q.y, z: q.z, since: now });
    }
}, 10000);
Events.on("playerDisconnect", (p) => { try { motion.delete(p.id); } catch (_) {} });

// ---------- roles, levels, years ----------
let cache = { at: 0 };
function shared() {
    if (Date.now() - cache.at < 4000) return cache;
    cache = {
        at: Date.now(),
        roles: readJson(path.join(UI_DATA, "roles.json"), {}) || {},
        perms: readJson(path.join(UI_DATA, "permissions.json"), {}) || {},
        prefects: ((readJson(DETENTION_STATE, {}) || {}).prefects || []).map(key),
        xp: readJson(XP_FILE, {}) || {},
        years: readJson(YEARS_FILE, {}) || {},
    };
    return cache;
}
function rolesOf(k) {
    const d = shared();
    const e = d.roles[k]; const list = e && Array.isArray(e.roles) ? e.roles.slice() : [];
    const legacy = String(d.perms[k] || "").toLowerCase();
    if (legacy === "admin") list.push("Admin");
    if (legacy === "professor") list.push("Professor");
    if (legacy === "headprofessor") list.push("Head Professor");
    if (d.prefects.includes(k)) list.push("Prefect");
    return list;
}
const xpForLevel = (level) => 50 + (level - 1) * 25;   // same curve as academy-xp
function levelOf(k) {
    let left = Math.max(0, Math.floor(((shared().xp[k] || {}).xp) || 0)), level = 1;
    while (level < 30 && left >= xpForLevel(level)) { left -= xpForLevel(level); level++; }
    return level;
}
const HOH_ROLES = { "Head of Gryffindor": "Gryffindor", "Head of Hufflepuff": "Hufflepuff", "Head of Ravenclaw": "Ravenclaw", "Head of Slytherin": "Slytherin" };
const FACULTY_ROLES = ["Headmaster", "Headmistress", "Deputy Headmaster", "Head Professor", "Professor", "Head of House"];
function headOfHouse(roles) { const r = roles.find(x => Object.prototype.hasOwnProperty.call(HOH_ROLES, x)); return r ? HOH_ROLES[r] : null; }
const TITLES = ["Headmaster", "Headmistress", "Deputy Headmaster", "Head Professor", "Head of House", "Professor",
    "Head of Auror Office", "Head Auror", "Auror", "Head Boy", "Head Girl", "Prefect", "Graduate"];
const STUDENT_TITLES = ["Head Boy", "Head Girl", "Prefect"];
function roleText(k, roles) {
    let year = 0;
    for (const r of roles) { const m = /^year\s*(\d)/i.exec(r); if (m) year = Math.max(year, Number(m[1])); }
    if (!year) { const y = Number(shared().years[k]); year = y >= 1 && y <= 7 ? y : 1; }
    const eff = headOfHouse(roles) ? roles.concat(["Head of House"]) : roles;
    const title = TITLES.find(t => eff.includes(t));
    if (!title) return "Student - Year " + year;
    if (STUDENT_TITLES.includes(title)) return title + " - Year " + year;
    return title;
}
function rankOf(k, roles) {
    if (k === OWNER) return "Owner";
    if (roles.includes("Admin")) return "Admin";
    if (roles.includes("Gamemaster")) return "Gamemaster";
    return "Player";
}
function houseOf(p, save) {
    let h = ""; try { h = String(p.house || ""); } catch (_) {}
    if (!HOUSES.includes(h)) h = String((save.sorting && save.sorting.house) || save.house || "");
    h = h.charAt(0).toUpperCase() + h.slice(1).toLowerCase();
    return HOUSES.includes(h) ? h : "Unsorted";
}

function listFor(viewer) {
    const now = Date.now(), me = key(viewer.nickname);
    const counts = { Gryffindor: 0, Hufflepuff: 0, Ravenclaw: 0, Slytherin: 0, Unsorted: 0 };
    const rows = online().slice().sort((a, b) => (a.id || 0) - (b.id || 0)).map(p => {
        const k = key(p.nickname);
        const save = readJson(path.join(CHAR_DIR, k.replace(/[^a-z0-9_-]/g, "") + ".json"), null) || {};
        const roles = rolesOf(k);
        const house = houseOf(p, save);
        counts[house]++;
        const m = motion.get(p.id);
        return {
            name: save.first ? (save.first + " " + (save.last || "")).trim() : String(p.nickname),
            account: String(p.nickname),
            house,
            headOf: headOfHouse(roles),
            faculty: roles.some(r => FACULTY_ROLES.includes(r)) || !!headOfHouse(roles),
            level: levelOf(k),
            role: roleText(k, roles),
            rank: rankOf(k, roles),
            minutes: playtime[k] || 0,
            away: !!(m && now - m.since > AWAY_MS),
            me: k === me,
        };
    });
    return { rows, counts, total: rows.length };
}

Events.onClient("academy:players:request", (player) => {
    try { player.emit("academy:players:data", JSON.stringify(listFor(player))); }
    catch (e) { console.error("[academy-players] list error:", e); }
});
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() !== "players") return;
    try { player.emit("academy:players:toggle", "{}"); } catch (_) {}
});
Events.on("resourceStop", (name) => { if (name === "academy-players") { clearInterval(minuteTimer); clearInterval(moveTimer); writeJson(PLAYTIME_FILE, playtime); } });
console.log("[academy-players] Player list ready (P). Tracking playtime.");
