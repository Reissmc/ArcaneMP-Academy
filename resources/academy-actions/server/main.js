// academy-actions: the Left Alt action wheel. Introductions, inspecting people, activities, and staff tools.
"use strict";
const fs = require("fs");
const path = require("path");
const RES = path.join(__dirname, "..", "..");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const HEIGHT_FILE = path.join(RES, "academy-height", "data", "heights.json");
const OWNER = "reiss1892";
const NEAR_CM = 600;          // who counts as "nearby" for introductions and inspecting

const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const findOnline = (n) => online().find(p => key(p.nickname) === key(n)) || null;
function dist(a, b) { try { const p = a.position, q = b.position; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); } catch (_) { return Infinity; } }
function sameWorld(a, b) { try { return (a.virtualWorld || 0) === (b.virtualWorld || 0); } catch (_) { return true; } }

function rolesOf(nick) {
    const k = key(nick);
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    const list = e && Array.isArray(e.roles) ? e.roles.slice() : [];
    const legacy = (readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k];
    if (legacy === "admin") list.push("Admin");
    if (legacy === "professor" || legacy === "headprofessor") list.push("Professor");
    return list;
}
function isStaff(player) {
    if (key(player.nickname) === OWNER) return true;
    return rolesOf(player.nickname).some(r => r === "Admin" || r === "Gamemaster");
}
function charOf(nick) { return readJson(path.join(CHAR_DIR, fileKey(nick) + ".json"), null) || {}; }
function charId(nick) { const m = readJson(path.join(CHAR_DIR, "alts", fileKey(nick), "meta.json"), {}) || {}; return key(nick) + "#" + (Number(m.active) || 1); }
function knows(viewer, subject) {
    const db = readJson(path.join(CHAR_DIR, "intros.json"), {}) || {};
    const row = db[charId(viewer)]; return !!(row && row[charId(subject)]);
}
const seeAll = new Set();
const fullName = (c, nick) => c.first ? (c.first + " " + (c.last || "")).trim() : nick;
const house = (c) => (c.sorting && c.sorting.ceremonyCompleted && c.sorting.house) || (c.sorting && c.sorting.house) || "";
function heightWord(nick) {
    const c = charOf(nick);
    let r = Number(c.heightRoll);
    if (!r) { const h = readJson(HEIGHT_FILE, {}) || {}; const m = readJson(path.join(CHAR_DIR, "alts", fileKey(nick), "meta.json"), {}) || {}; r = Number(h[key(nick) + "#" + (Number(m.active) || 1)]); }
    if (!r) return "";
    return ["", "very short", "short", "short", "a little short", "of average height", "of average height", "a little tall", "tall", "tall", "very tall"][Math.max(1, Math.min(10, Math.round(r)))];
}

const ACTIVITIES = [
    { id: "kite", label: "Fly a kite" }, { id: "fireworks", label: "Fireworks" }, { id: "snitch", label: "Snitch" },
    { id: "cards", label: "Card tricks" }, { id: "livingbook", label: "Living book" }, { id: "raincloud", label: "Rain cloud" },
    { id: "band", label: "One-man band" }, { id: "howler", label: "Open a Howler" }
];

function context(player) {
    const staff = isStaff(player);
    const near = online().filter(o => o.id !== player.id && sameWorld(o, player) && dist(o, player) <= NEAR_CM)
        .map(o => {
            const c = charOf(o.nickname);
            const known = profSee(player) || knows(player.nickname, o.nickname);
            return { account: key(o.nickname), name: known ? fullName(c, o.nickname) : "Stranger", known, house: house(c), metres: Math.round(dist(o, player) / 10) / 10, knowsMe: knows(o.nickname, player.nickname) };
        })
        .sort((a, b) => a.metres - b.metres);
    return { near, staff, seeAll: seeAll.has(key(player.nickname)), activities: ACTIVITIES };
}
const send = (p, ev, d) => { try { p.emit(ev, JSON.stringify(d)); } catch (_) {} };
const notice = (p, t, ok) => send(p, "academy:actions:result", { ok: ok !== false, message: t });

Events.onClient("academy:actions:open", (player) => send(player, "academy:actions:context", context(player)));

Events.onClient("academy:actions:do", (player, raw) => {
    const d = parse(raw), action = String(d.action || "");
    const target = d.target ? findOnline(d.target) : null;
    const inReach = target && target.id !== player.id && sameWorld(target, player) && dist(target, player) <= NEAR_CM;
    switch (action) {
        case "introduce": {
            if (!inReach) return notice(player, "Stand closer to them first.", false);
            Events.emit("academy:intro:do", player.nickname, JSON.stringify([key(target.nickname)]));
            return notice(player, "You introduced yourself.");
        }
        case "introduce-all": {
            const list = online().filter(o => o.id !== player.id && sameWorld(o, player) && dist(o, player) <= NEAR_CM).map(o => key(o.nickname));
            if (!list.length) return notice(player, "There's no one close enough.", false);
            Events.emit("academy:intro:do", player.nickname, JSON.stringify(list));
            return notice(player, "You introduced yourself to " + list.length + (list.length === 1 ? " person." : " people."));
        }
        case "inspect": {
            if (!inReach) return notice(player, "Stand closer to them first.", false);
            const c = charOf(target.nickname);
            const known = profSee(player) || knows(player.nickname, target.nickname);
            const lines = [];
            const h = house(c); if (h) lines.push("Wears " + h + " colours.");
            const hw = heightWord(target.nickname); if (hw) lines.push("They are " + hw + ".");
            const roles = rolesOf(target.nickname);
            const year = roles.find(r => /^Year \d$/.test(r));
            if (roles.includes("Professor")) lines.push("Dressed as a member of staff.");
            else if (roles.some(r => /Auror/.test(r))) lines.push("Carries themselves like an Auror.");
            else if (year) { const n = Number(year.slice(-1)); lines.push("Looks to be a " + n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th") + "-year student."); }
            try { if (typeof target.getActivity === "function" && target.getActivity()) lines.push("They're busy with something."); } catch (_) {}
            if (known && c.occupation) lines.push("Occupation: " + c.occupation + ".");
            send(player, "academy:actions:inspect", { name: known ? fullName(c, target.nickname) : "A stranger", known, lines, staffAccount: isStaff(player) ? key(target.nickname) : "" });
            send(target, "academy:actions:result", { ok: true, message: "Someone is looking you over." });
            return;
        }
        case "activity": {
            const a = ACTIVITIES.find(x => x.id === d.value);
            if (!a) return;
            try { player.startActivity(a.id); } catch (_) { return notice(player, "You can't do that right now.", false); }
            return;
        }
        case "stop": { try { player.finishActivity(); } catch (_) {} return; }
    }
    // ---- staff ----
    if (!isStaff(player)) return notice(player, "Staff only.", false);
    switch (action) {
        case "seeall": {
            const on = !seeAll.has(key(player.nickname));
            if (on) seeAll.add(key(player.nickname)); else seeAll.delete(key(player.nickname));
            Events.emit("academy:intro:seeall", player.nickname, on);
            return notice(player, on ? "You can see everyone's name." : "Back to only the names you've learned.");
        }
        case "goto": {
            if (!target) return notice(player, "They're not online.", false);
            const p = target.position; try { player.teleport(p.x + 80, p.y, p.z, { snapToGround: true }); } catch (_) { return notice(player, "Couldn't reach them (different area?).", false); }
            return notice(player, "Taken to " + fullName(charOf(target.nickname), target.nickname) + ".");
        }
        case "bring": {
            if (!target) return notice(player, "They're not online.", false);
            const p = player.position; try { target.teleport(p.x + 80, p.y, p.z, { snapToGround: true }); } catch (_) { return notice(player, "Couldn't bring them (different area?).", false); }
            return notice(player, "Brought them to you.");
        }
        case "revive": {
            if (!target) return notice(player, "They're not online.", false);
            let ok = false; try { ok = target.endKneel(); } catch (_) {} if (!ok) { try { ok = target.revive({ health: "max" }); } catch (_) {} }
            return notice(player, ok ? "They're back on their feet." : "They aren't down.", ok);
        }
    }
});
Events.on("playerDisconnect", (p) => seeAll.delete(key(p.nickname)));
Events.onClient("academy:actions:key", (p, raw) => { const d = parse(raw); console.log("[academy-actions] " + p.nickname + " opened the wheel via " + d.src); });
Events.on("chatCommand", (p, m, cmd) => { if (["wheel", "actions"].includes(key(cmd))) { try { p.emit("academy:actions:toggle", "{}"); } catch (_) {} } });
console.log("[academy-actions] Ready (Left Alt, F7 or /wheel).");

// ===== WHO ARE YOU LOOKING AT? (hold-Alt list) =====
function lookTarget(player, cam) {
    const others = online().filter(o => o.id !== player.id && sameWorld(o, player) && dist(o, player) <= NEAR_CM);
    const r = cam && cam.rotation, p = cam && cam.position;
    if (r && p && isFinite(r.pitch) && isFinite(r.yaw)) {
        const rad = Math.PI / 180, cp = Math.cos(r.pitch * rad);
        const f = { x: cp * Math.cos(r.yaw * rad), y: cp * Math.sin(r.yaw * rad), z: Math.sin(r.pitch * rad) };
        let best = null, bestScore = Infinity;
        for (const o of others) {
            const q = o.position; const v = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
            const along = v.x * f.x + v.y * f.y + v.z * f.z; if (along <= 0) continue;
            const off = Math.sqrt(Math.max(0, v.x * v.x + v.y * v.y + v.z * v.z - along * along));
            if (off > 90 + along * 0.08) continue;                 // within roughly a body-width of the aim line
            const score = off + along * 0.05;
            if (score < bestScore) { bestScore = score; best = o; }
        }
        if (best) return best;
    }
    const close = others.filter(o => dist(o, player) <= 200).sort((a, b) => dist(a, player) - dist(b, player));
    return close[0] || null;
}
Events.onClient("academy:actions:target", (player, raw) => {
    const cam = parse(raw);
    const t = lookTarget(player, cam);
    let target = null;
    if (t) {
        const c = charOf(t.nickname);
        const known = profSee(player) || knows(player.nickname, t.nickname);
        target = { account: key(t.nickname), name: known ? fullName(c, t.nickname) : "Stranger", known, house: house(c), knowsMe: knows(t.nickname, player.nickname) };
    }
    const nearCount = online().filter(o => o.id !== player.id && sameWorld(o, player) && dist(o, player) <= NEAR_CM).length;
    send(player, "academy:actions:list", { target, nearCount, staff: isStaff(player), seeAll: seeAll.has(key(player.nickname)), activities: ACTIVITIES });
});

// ===== PROFSEE_V1: only Professors / Deputy Headmaster / Headmaster (of the character being played) see every name =====
var __profRolesCache = { t: 0, db: {} };
function profSee(p) {
    try {
        const now = Date.now();
        if (now - __profRolesCache.t > 5000) __profRolesCache = { t: now, db: readJson("/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-ui/data/roles.json", {}) || {} };
        const e = __profRolesCache.db[String(p.nickname || "").trim().toLowerCase()];
        const roles = (e && Array.isArray(e.roles)) ? e.roles : [];
        return roles.some(r => /^(professor|deputy headmaster|headmaster)$/i.test(r) || / professor$/i.test(r));
    } catch (_) { return false; }
}
