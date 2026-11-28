// academy-aurorflight v2: Aurors take to the sky as a streak of white smoke.
//   Take off  -> an Apparition-style burst and crack, and they vanish into smoke.
//   In flight -> a dense cloud wraps them, and a trail of smoke hangs in the air behind them, fading away.
//   Landing   -> another burst and crack, and they step out of the smoke.
// Only players with an Auror role get it. The server checks, against the roles in the F6 Admin Menu.

// ===================== CONFIGURATION =====================
const ALLOWED_ROLES = ["Auror", "Head Auror", "Head of Auror Office"];
const HIDE_BODY_WHILE_FLYING = true;     // only the smoke is seen, like the films

// The cloud that wraps them
const CORE_SCALE = 1;                    // size of each puff
const CORE_LAYERS = 1;                   // copies stacked for thickness (1-8)
const CORE_SPREAD = 0;                  // how far apart the layers sit, in cm
const CORE_HEIGHT = 60;                  // how high on the body, in cm
const BROOM_LENGTH = 260;                // the cloud is stretched nose-to-tail over this length, in cm, to hide the whole broom

// The trail left in the air behind them
const TRAIL = true;
const TRAIL_EVERY_MS = 600000;              // how often a puff is left behind (smaller = denser trail)
const TRAIL_MIN_MOVE = 120;              // only leave a puff after moving this far, in cm (none while hovering)
const TRAIL_LIFETIME = 2.5;              // seconds each puff hangs in the air
const TRAIL_SCALE = 4;                   // size of each trail puff
const TRAIL_MAX_PUFFS = 24;              // most puffs alive per Auror at once

// Take off / landing
const BURSTS = true;
const BURST_FX = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const SOUND_TAKEOFF = "spell_apparate_out";
const SOUND_LANDING = "spell_apparate_in";
const SOUND_RANGE = 3000;                // how far the crack is heard, in cm
const VANISH_DELAY_MS = 350;             // vanish into the smoke this long after the burst

// Smoke effects to choose from in game with /aurorfx (the first is the default until you pick one).
const CANDIDATES = [
    "/Game/VFX/Niagara/AmbientFX/Outdoor/VFX_NS_ChimneySmoke.VFX_NS_ChimneySmoke",
    "/Game/VFX/Niagara/AmbientFX/VFX_NS_IncenseSmokeHeavy_Potion_RisingPIM.VFX_NS_IncenseSmokeHeavy_Potion_RisingPIM",
    "/Game/VFX/Kits/Hogsmeade/VFX_NS_Zonko_MysteryCanSmoke.VFX_NS_Zonko_MysteryCanSmoke",
    "/Game/VFX/Enemies/Spider/SpiderDeath/VFX_NS_Spider_Death_Smoke.VFX_NS_Spider_Death_Smoke",
];
// =========================================================

const fs = require("fs");
const path = require("path");
const UI_DATA = path.join(__dirname, "..", "..", "academy-ui", "data");
const ROLES_FILE = path.join(UI_DATA, "roles.json");
const PERMISSIONS_FILE = path.join(UI_DATA, "permissions.json");
const CHOICE_FILE = path.join(__dirname, "..", "data", "choice.json");

const acct = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); }
const say = (p, t) => { try { p.sendChat("[Auror Flight] " + t); } catch (_) {} };
const short = (p) => String(p).split("/").pop().split(".")[0];

let choice = readJson(CHOICE_FILE, {}) || {};
let candidates = CANDIDATES.concat((choice.extra || []).filter(x => !CANDIDATES.includes(x)));
const currentPath = () => candidates[Math.min(Math.max(0, Number(choice.index) || 0), candidates.length - 1)];

function isAuror(player) {
    const entry = (readJson(ROLES_FILE, {}) || {})[acct(player.nickname)];
    const roles = entry && Array.isArray(entry.roles) ? entry.roles : [];
    return roles.some(r => ALLOWED_ROLES.includes(r));
}

function where(player) {
    let vw = 0, map;
    try { vw = player.virtualWorld; } catch (_) {}
    try { const l = player.location(); map = l ? l.areaId : undefined; } catch (_) {}
    return { vw, map };
}
function pos(player) {
    try { const p = player.position; if (p && Number.isFinite(p.x)) return { x: p.x, y: p.y, z: p.z }; } catch (_) {}
    return null;
}
function placeFx(key, fxPath, at, opts, player) {
    try {
        const fx = Fx.create(key, fxPath, Object.assign({ x: at.x, y: at.y, z: at.z }, opts));
        if (fx) { const w = where(player); try { fx.setVirtualWorld(w.vw, w.map); } catch (_) {} }
        return fx;
    } catch (error) { console.error("[academy-aurorflight] FX failed:", error.message || error); return null; }
}

function burst(player, sound) {
    if (!BURSTS) return;
    const at = pos(player);
    if (!at) return;
    placeFx("aurorflight:burst:" + player.id + ":" + Date.now(), BURST_FX, at, { ttl: 5 }, player);
    try { const w = where(player); const o = { range: SOUND_RANGE, virtualWorld: w.vw }; if (w.map) o.map = w.map; Audio.playSoundAt(sound, at.x, at.y, at.z, o); } catch (_) {}
}

const flying = new Map();   // player.id -> state

function setHidden(player, s, hide) {
    if (!HIDE_BODY_WHILE_FLYING) return;
    try { player.setVisible(!hide); s.hidden = hide; } catch (_) {}
    try { player.emit("academy:aurorflight:self", JSON.stringify({ hidden: hide })); } catch (_) {}
}

function startCore(player, s) {
    stopCore(s);
    const layers = Math.max(1, Math.min(8, Math.round(CORE_LAYERS)));
    for (let i = 0; i < layers; i++) {
        const a = (i / layers) * Math.PI * 2, r = layers > 1 ? CORE_SPREAD : 0;
        const key = "aurorflight:core:" + player.id + ":" + i;
        try {
            const fx = Fx.create(key, currentPath(), { scale: CORE_SCALE, drawDistance: 0 });
            if (!fx) continue;
            const w = where(player); try { fx.setVirtualWorld(w.vw, w.map); } catch (_) {}
            const t = layers > 1 ? i / (layers - 1) - 0.5 : 0;   // -0.5 (tail) .. 0.5 (nose)
            fx.attachTo(player, { x: t * BROOM_LENGTH, y: Math.sin(a) * r, z: CORE_HEIGHT + Math.cos(a) * r * 0.6 });
            s.core.push({ fx, key });
        } catch (error) { console.error("[academy-aurorflight] Smoke failed:", error.message || error); }
    }
}
function stopCore(s) {
    for (const { fx, key } of s.core) {
        try { if (fx && typeof fx.destroy === "function") fx.destroy(); else if (typeof Fx.destroy === "function") Fx.destroy(key); } catch (_) {}
    }
    s.core = [];
}

function trailTick(player, s) {
    if (!TRAIL || player.connected === false) return;
    const at = pos(player);
    if (!at) return;
    if (s.last) {
        const dx = at.x - s.last.x, dy = at.y - s.last.y, dz = at.z - s.last.z;
        if (dx * dx + dy * dy + dz * dz < TRAIL_MIN_MOVE * TRAIL_MIN_MOVE) return;
    }
    s.last = at;
    // Reusing a small ring of keys replaces the oldest puff, so there's never more than TRAIL_MAX_PUFFS each.
    s.puff = (s.puff + 1) % TRAIL_MAX_PUFFS;
    placeFx("aurorflight:trail:" + player.id + ":" + s.puff, currentPath(), { x: at.x, y: at.y, z: at.z + CORE_HEIGHT },
        { scale: TRAIL_SCALE, ttl: TRAIL_LIFETIME }, player);
}

function takeOff(player) {
    land(player, true);
    const s = { player, core: [], hidden: false, puff: 0, last: null, timers: [] };
    flying.set(player.id, s);
    burst(player, SOUND_TAKEOFF);
    startCore(player, s);
    s.timers.push(setTimeout(() => { if (flying.get(player.id) === s) setHidden(player, s, true); }, BURSTS ? VANISH_DELAY_MS : 0));
    if (TRAIL) s.timers.push(setInterval(() => trailTick(player, s), Math.max(60, TRAIL_EVERY_MS)));
}

function land(player, quiet) {
    const s = flying.get(player.id);
    if (!s) return;
    flying.delete(player.id);
    s.timers.forEach(t => { clearTimeout(t); clearInterval(t); });
    stopCore(s);
    if (player.connected === false) return;
    if (!quiet) burst(player, SOUND_LANDING);
    if (s.hidden) setHidden(player, s, false);
}

Events.onClient("academy:aurorflight:state", (player, data) => {
    const on = !!(data && data.flying);
    if (on && isAuror(player)) { if (!flying.has(player.id)) takeOff(player); }
    else land(player);
});

// Role taken away mid-flight: drop the smoke.
Events.on("academy:roles:changed", (account) => {
    for (const s of Array.from(flying.values())) if (acct(s.player.nickname) === acct(account) && !isAuror(s.player)) land(s.player);
});
Events.on("playerDisconnect", (player) => { const s = flying.get(player.id); if (s) { s.timers.forEach(t => { clearTimeout(t); clearInterval(t); }); stopCore(s); flying.delete(player.id); } });

// Staff: /aurorfx  list | <number> | scan
Events.on("chatCommand", (player, message, command) => {
    if (acct(command) !== "aurorfx") return;
    if ((readJson(PERMISSIONS_FILE, {}) || {})[acct(player.nickname)] !== "admin") { say(player, "Admins only."); return; }
    const arg = acct(String(message || "").trim().split(/\s+/)[1]);
    if (arg === "scan") {
        let found = [];
        try { found = (Fx.catalog() || []).map(x => typeof x === "string" ? x : (x && (x.path || x.name)) || "").filter(s => /smoke|mist|fog|wisp|vapou?r|cloud/i.test(s)); } catch (e) { say(player, "Scan failed: " + e); return; }
        const extra = found.filter(x => !candidates.includes(x));
        candidates = candidates.concat(extra);
        choice.extra = candidates.filter(x => !CANDIDATES.includes(x));
        writeJson(CHOICE_FILE, choice);
        say(player, "Found " + found.length + " smoke-like effects, " + extra.length + " new. " + candidates.length + " to choose from: /aurorfx list");
        return;
    }
    if (arg && /^\d+$/.test(arg)) {
        const n = Number(arg);
        if (n < 1 || n > candidates.length) { say(player, "Pick 1 to " + candidates.length + "."); return; }
        choice.index = n - 1; writeJson(CHOICE_FILE, choice);
        for (const s of Array.from(flying.values())) startCore(s.player, s);   // swap the cloud on anyone flying now
        say(player, "Now using #" + n + ": " + short(currentPath()) + ". Get on a broom to see it.");
        return;
    }
    const cur = candidates.indexOf(currentPath());
    candidates.forEach((c, i) => say(player, (i === cur ? "> " : "  ") + (i + 1) + ". " + short(c)));
    say(player, "Type /aurorfx <number> to switch, /aurorfx scan to look for more.");
});

console.log("[academy-aurorflight] v2 loaded. Smoke: " + short(currentPath()) + ", for " + ALLOWED_ROLES.join(" / ") + ".");
