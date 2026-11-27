// academy-xp: levels 1-30. Earn XP every minute you spend in the Great Hall,
// your common room, or at a lesson while it's running.
// Everyone: /xp   Staff: /givexp <name> <amount>, /setlevel <name> <1-30>
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-xp/server";
const XP_FILE = path.join(HERE, "..", "data", "xp.json");
const UI_DATA = path.join(HERE, "../../academy-ui/data");
const LESSONS_FILE = path.join(UI_DATA, "lessons.json");
const PERMISSIONS_FILE = path.join(UI_DATA, "permissions.json");

const SETTINGS = {
    maxLevel: 30,
    xpPerTick: 5,          // XP given each tick in a qualifying place
    tickMs: 60000,         // one tick per real minute
    lessonRangeCm: 2500,   // within 25 m of the lesson's professor counts as attending
};
// XP needed to go from level L to L+1. Level 1->2 = 50, 2->3 = 75, ... 29->30 = 750 (11,600 XP in total).
const xpForLevel = (level) => 50 + (level - 1) * 25;

const PLACES = [
    { name: "the Great Hall", test: (r) => /greathall/i.test(r) },
    { name: "your common room", test: (r) => /common_?room/i.test(r) },
];

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; } }
const store = readJson(XP_FILE, {});
let dirty = false;
setInterval(() => {
    if (!dirty) return;
    dirty = false;
    try {
        fs.mkdirSync(path.dirname(XP_FILE), { recursive: true });
        fs.writeFileSync(XP_FILE + ".tmp", JSON.stringify(store, null, 1));
        fs.renameSync(XP_FILE + ".tmp", XP_FILE);
    } catch (error) { console.error("[academy-xp] Save failed:", error.message); }
}, 10000);

const key = (name) => String(name || "").trim().toLowerCase();
const who = (player) => key(player.nickname);
const role = (player) => (readJson(PERMISSIONS_FILE, {}) || {})[who(player)] || "student";
function say(player, text) { try { player.sendChat("[Levels] " + text); } catch (_) {} }
const isStaff = (player) => ["admin", "headprofessor", "professor"].includes(role(player));

function progress(totalXp) {
    let level = 1, left = Math.max(0, Math.floor(totalXp || 0));
    while (level < SETTINGS.maxLevel && left >= xpForLevel(level)) { left -= xpForLevel(level); level++; }
    const need = level >= SETTINGS.maxLevel ? 0 : xpForLevel(level);
    return { level, xp: level >= SETTINGS.maxLevel ? 0 : left, need, max: level >= SETTINGS.maxLevel };
}
function totalForLevel(level) { let t = 0; for (let l = 1; l < level; l++) t += xpForLevel(l); return t; }
const maxTotal = totalForLevel(SETTINGS.maxLevel);

function send(player, extra) {
    const entry = store[who(player)] || { xp: 0 };
    const p = progress(entry.xp);
    try {
        player.emit("academy:xp", JSON.stringify(Object.assign({
            level: p.level, xp: p.xp, need: p.need, max: p.max, maxLevel: SETTINGS.maxLevel,
            percentage: p.max ? 100 : Math.round(p.xp / p.need * 1000) / 10,
        }, extra || {})));
    } catch (_) {}
}

function addXp(player, amount, reason) {
    const k = who(player);
    if (!k) return;
    const entry = store[k] || (store[k] = { xp: 0 });
    const before = progress(entry.xp).level;
    entry.xp = Math.max(0, Math.min(maxTotal, (entry.xp || 0) + amount));
    dirty = true;
    const after = progress(entry.xp).level;
    send(player, { gained: amount, reason: reason || null, levelUp: after > before ? after : null });
    if (after > before) {
        say(player, "Level up! You are now level " + after + (after >= SETTINGS.maxLevel ? " (max level)." : "."));
        console.log("[academy-xp] " + player.nickname + " reached level " + after);
    }
}

// --- lessons running now (same clock and weekday rules as the schedule) ---
function gameMinutes() { return (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0); }
function weekday() {
    const y = Number(World.year) || 1892, m = Math.max(1, Number(World.month) || 1), d = Math.max(1, Number(World.day) || 1);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function activeLessons() {
    const lessons = readJson(LESSONS_FILE, []);
    if (!Array.isArray(lessons)) return [];
    const now = gameMinutes(), day = weekday();
    return lessons.filter(l => Array.isArray(l.days) && l.days.includes(day) &&
        now >= Number(l.startMinute) && now < Number(l.startMinute) + Number(l.duration));
}
function roomWords(room) { return String(room || "").toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !["classroom", "class", "room", "tower", "hall"].includes(w)); }

function earningPlace(player, lessonsNow, online) {
    let region = "";
    try { const loc = player.location(); region = String((loc && (loc.regionId || loc.region)) || ""); } catch (_) {}
    for (const place of PLACES) if (region && place.test(region)) return place.name;
    const p = player.position;
    for (const lesson of lessonsNow) {
        const words = roomWords(lesson.room);
        if (region && words.some(w => region.toLowerCase().includes(w))) return lesson.subject + " lesson";
        const prof = online.find(o => key(o.nickname) === key(lesson.professorAccount));
        if (prof && p && prof.position) {
            if (prof.id === player.id) return "teaching " + lesson.subject;
            const d = Math.hypot(p.x - prof.position.x, p.y - prof.position.y, p.z - prof.position.z);
            if (d <= SETTINGS.lessonRangeCm) return lesson.subject + " lesson";
        }
    }
    return null;
}

setInterval(() => {
    let online = [];
    try { online = PlayerManager.getAll() || []; } catch (_) { return; }
    const lessonsNow = activeLessons();
    for (const player of online) {
        try {
            if (!player || player.connected === false) continue;
            const place = earningPlace(player, lessonsNow, online);
            if (place) addXp(player, SETTINGS.xpPerTick, place);
        } catch (error) { console.error("[academy-xp] Tick error:", error.message); }
    }
}, SETTINGS.tickMs);

Events.on("loadingFinished", (player) => send(player));
Events.onClient("academy:xp:request", (player) => send(player));

function findOnline(name) {
    const k = key(name);
    try { return (PlayerManager.getAll() || []).find(p => key(p.nickname) === k) || null; } catch (_) { return null; }
}

Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["xp", "level", "givexp", "setlevel"].includes(cmd)) return;
    const args = String(message || "").trim().split(/\s+/).slice(1);
    if (cmd === "xp" || cmd === "level") {
        const p = progress((store[who(player)] || {}).xp || 0);
        let where = null;
        try { where = earningPlace(player, activeLessons(), PlayerManager.getAll() || []); } catch (_) {}
        let region = "";
        try { const loc = player.location(); region = String((loc && (loc.regionId || loc.region)) || "unknown"); } catch (_) {}
        say(player, "Level " + p.level + (p.max ? " (max)" : " - " + p.xp + "/" + p.need + " XP") +
            (where ? ". Earning XP: " + where + "." : ". Not earning XP here.") + (isStaff(player) ? " [region: " + region + "]" : ""));
        return;
    }
    if (!isStaff(player)) { say(player, "Only staff can use /" + cmd + "."); return; }
    const target = findOnline(args[0]);
    const n = parseInt(args[1], 10);
    if (!target || !Number.isFinite(n)) { say(player, "Usage: /" + cmd + " <player> <" + (cmd === "givexp" ? "amount" : "1-" + SETTINGS.maxLevel) + ">"); return; }
    if (cmd === "givexp") {
        addXp(target, n, "staff");
        say(player, "Gave " + n + " XP to " + target.nickname + ".");
    } else {
        const lvl = Math.max(1, Math.min(SETTINGS.maxLevel, n));
        const k = who(target);
        store[k] = { xp: totalForLevel(lvl) };
        dirty = true;
        send(target, { levelUp: lvl });
        say(player, "Set " + target.nickname + " to level " + lvl + ".");
    }
});

console.log("[academy-xp] Levels loaded for " + Object.keys(store).length + " players (max level " + SETTINGS.maxLevel + ").");

// ===== SECOND CHARACTERS: each character keeps its own XP =====
Events.on("academy:alt:switch", (nick, from, to) => {
    const k = key(nick);
    if (!k) return;
    store[k + "#slot" + from] = store[k] || { xp: 0 };
    store[k] = store[k + "#slot" + to] || { xp: 0 };
    delete store[k + "#slot" + to];
    dirty = true;
    const p = findOnline(nick);
    if (p) send(p);
});
