// academy-floo: the Floo Network. Players travel only from a Floo Flame, to flames they have lit.
const fs = require("fs");
const path = require("path");
const DATA = typeof __dirname === "string" ? path.join(__dirname, "..", "data")
    : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-floo/data";
const LIT_FILE = path.join(DATA, "lit.json");      // { nickname: [flame ids] }
const NAMES_FILE = path.join(DATA, "flames.json");  // { id: { title, position } } learnt from players' maps

const SETTINGS = {
    flameOnly: true,        // true = the map screen can't fast travel; you must use a Floo Flame
    allFlames: false,       // true = every flame anyone has found is open to everyone
    cooldownMs: 8000,
    nearFlameCm: 450,
};

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; } }
function writeJson(file, data) {
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(data, null, 1)); fs.renameSync(file + ".tmp", file); }
    catch (error) { console.error("[academy-floo] Save failed:", error.message); }
}

const lit = readJson(LIT_FILE, {});
const flames = readJson(NAMES_FILE, {});
const lastTrip = new Map();
const pending = new Map();
let dirtyLit = false, dirtyNames = false;
setInterval(() => {
    if (dirtyLit) { dirtyLit = false; writeJson(LIT_FILE, lit); }
    if (dirtyNames) { dirtyNames = false; writeJson(NAMES_FILE, flames); }
}, 5000);

const who = (player) => String(player.nickname || "").trim().toLowerCase();
const send = (player, ev, data) => { try { player.emit(ev, JSON.stringify(data)); } catch (_) {} };
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9_]{2,80}$/.test(id);

function prettyName(id) {
    const known = flames[id] && flames[id].title;
    if (known) return known;
    return id.replace(/^FT_/i, "").replace(/^(HW|HM|HOG|OL)_/i, "").replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
}
function region(id) {
    if (/^FT_(HW|HOG)/i.test(id) || /hogwarts/i.test(id)) return "Hogwarts Castle";
    if (/^FT_(HM|HOGSMEADE)/i.test(id) || /hogsmeade/i.test(id)) return "Hogsmeade";
    return "The Highlands";
}

function addLit(player, ids) {
    const key = who(player);
    if (!key) return;
    const set = new Set(lit[key] || []);
    const before = set.size;
    for (const id of ids) if (validId(id)) set.add(id);
    if (set.size !== before) { lit[key] = [...set]; dirtyLit = true; }
}

function destinations(player) {
    const set = new Set(lit[who(player)] || []);
    try { for (const id of player.getFastTravelUnlocked() || []) if (validId(id)) set.add(id); } catch (_) {}
    if (SETTINGS.allFlames) for (const id of Object.keys(flames)) set.add(id);
    return [...set];
}

function nearFlame(player, id) {
    const f = flames[id];
    if (!f || !f.position) return true; // position not learnt yet: trust the client's map
    const p = player.position;
    if (!p) return false;
    return Math.hypot(p.x - f.position.x, p.y - f.position.y, p.z - f.position.z) <= SETTINGS.nearFlameCm;
}

Events.on("playerFastTravelUnlocked", (player, unlock) => {
    if (unlock && validId(unlock.destinationId)) addLit(player, [unlock.destinationId]);
});

Events.on("loadingFinished", (player) => {
    try {
        const saved = lit[who(player)] || [];
        if (saved.length && player.connected) player.setFastTravelUnlocked(saved);
    } catch (error) { console.error("[academy-floo] Relight failed:", error.message); }
});

if (SETTINGS.flameOnly) {
    Events.on("playerFastTravelRequest", (player, request) => {
        const id = request && request.destinationId;
        if (pending.get(player.id) === id) return; // our own trip
        try { player.sendChat("The Floo Network only works from a Floo Flame. Walk up to one and press F."); } catch (_) {}
        return false;
    });
}

Events.onClient("academy:floo:open", (player, data) => {
    if (flooCurfewBlocked(player)) return;
    data = data || {};
    // Learn flame names and positions from the player's map.
    if (Array.isArray(data.icons)) {
        for (const i of data.icons.slice(0, 300)) {
            if (!i || !validId(i.id) || !i.position) continue;
            const pos = { x: Number(i.position.x), y: Number(i.position.y), z: Number(i.position.z) };
            if (![pos.x, pos.y, pos.z].every(Number.isFinite)) continue;
            const title = typeof i.title === "string" ? i.title.slice(0, 60) : null;
            const cur = flames[i.id];
            if (!cur || (title && cur.title !== title) || !cur.position) {
                flames[i.id] = { title: title || (cur && cur.title) || null, position: cur && cur.position ? cur.position : pos };
                dirtyNames = true;
            }
            if (i.state === "fast_travel_unlocked") addLit(player, [i.id]);
        }
    }
    const here = validId(data.at) ? data.at : null;
    if (here) addLit(player, [here]);
    const list = destinations(player).map(id => ({ id, title: prettyName(id), region: region(id) }))
        .sort((a, b) => a.region.localeCompare(b.region) || a.title.localeCompare(b.title));
    send(player, "academy:floo:list", { here, hereTitle: here ? prettyName(here) : null, destinations: list });
});

Events.onClient("academy:floo:travel", (player, data) => {
    if (flooCurfewBlocked(player)) return;
    data = data || {};
    const to = data.to, from = data.from;
    const fail = (message) => send(player, "academy:floo:result", { ok: false, message });
    if (!validId(to) || !validId(from)) return fail("Unknown destination.");
    if (to === from) return fail("You're already here.");
    if (!destinations(player).includes(to)) return fail("You haven't lit that Floo Flame yet.");
    if (!nearFlame(player, from)) return fail("Step closer to the Floo Flame.");
    const now = Date.now();
    if (now - (lastTrip.get(player.id) || 0) < SETTINGS.cooldownMs) return fail("The flames are still settling. Try again in a moment.");
    lastTrip.set(player.id, now);
    pending.set(player.id, to);
    setTimeout(() => { if (pending.get(player.id) === to) pending.delete(player.id); }, 15000);
    let id = 0;
    try { id = player.fastTravel(to); } catch (error) { console.error("[academy-floo] fastTravel:", error.message); }
    if (!id) { pending.delete(player.id); return fail("The Floo Network doesn't know that destination."); }
    send(player, "academy:floo:result", { ok: true, to, title: prettyName(to) });
    console.log("[academy-floo] " + player.nickname + " flooed " + from + " -> " + to);
});

Events.on("playerFastTravelComplete", (player, requestId, status) => {
    if (status && status !== 0 && status !== 1) {
        pending.delete(player.id);
        try { player.sendChat("The Floo Network couldn't take you there. Try again."); } catch (_) {}
    }
});

Events.on("playerDisconnect", (player) => { lastTrip.delete(player.id); pending.delete(player.id); });

console.log("[academy-floo] Floo Network loaded: " + Object.keys(flames).length + " known flames.");

// ===== SECOND CHARACTERS: each character keeps its own lit Floo Flames =====
Events.on("academy:alt:switch", (nick, from, to) => {
    const k = String(nick || "").trim().toLowerCase();
    if (!k) return;
    lit[k + "#slot" + from] = lit[k] || [];
    lit[k] = lit[k + "#slot" + to] || [];
    delete lit[k + "#slot" + to];
    dirtyLit = true;
});


// ===== FLOO CLOSED DURING CURFEW (set by academy-trace: /floo on|off, /trace hours) =====
function flooCurfewBlocked(player) {
    try {
        const fs = require("fs"), path = require("path");
        const res = path.join(__dirname, "..", "..");
        const rd = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch (_) { return {}; } };
        const cfg = Object.assign({ enabled: true, start: 21, end: 6, flooClosure: true }, rd(path.join(res, "academy-trace", "data", "trace.json")));
        if (cfg.enabled === false || !cfg.flooClosure) return false;
        const h = Number(World.hour);
        const night = cfg.start > cfg.end ? (h >= cfg.start || h < cfg.end) : (h >= cfg.start && h < cfg.end);
        if (!night) return false;
        const k = String(player.nickname || "").trim().toLowerCase();
        if (k === "reiss1892") return false;
        const e = rd(path.join(res, "academy-ui", "data", "roles.json"))[k];
        if (e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster")) return false;
        if (String(rd(path.join(res, "academy-ui", "data", "permissions.json"))[k] || "").toLowerCase() === "admin") return false;
        try { player.sendChat("[Floo] The Floo Network is closed until morning."); } catch (_) {}
        return true;
    } catch (_) { return false; }
}
