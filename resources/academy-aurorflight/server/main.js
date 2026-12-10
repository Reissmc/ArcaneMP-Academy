// academy-aurorflight v3: AUROR SMOKE. Standalone: no broom code. Own keybind, own movement (client), server-side permission.
const fs = require("fs");
const path = require("path");

const ALLOWED_ROLES = ["Auror", "Head Auror", "Head of Auror Office"];
const ROLES_FILE = path.join(__dirname, "..", "..", "academy-ui", "data", "roles.json");
const PERMISSIONS_FILE = path.join(__dirname, "..", "..", "academy-ui", "data", "permissions.json");
const CONFIG_FILE = path.join(__dirname, "..", "data", "config.json");

const DEFAULTS = {
    key: "n",                 // toggle key (change in game with /aurorsmoke key <letter>, applies on rejoin)
    speed: 2200,              // cm per second
    boost: 2.2,               // multiplier while holding Shift
    accel: 3.5,               // how fast speed builds up
    brake: 5.5,               // how fast you stop when you let go
    fallProtectSeconds: 4,    // no fall damage for this long after leaving the smoke
    hideBody: true,
    hideNametag: true,
    debug: true,              // prints what the client detected; turn off with /aurorsmoke debug off
    layers: [
        { fx: "/Game/VFX/Kits/Hogsmeade/VFX_NS_DistantSmoke_Black_XLG_Slow.VFX_NS_DistantSmoke_Black_XLG_Slow", scale: 0.12, x: 0, y: 0, z: 90 },
        { fx: "/Game/VFX/Enemies/Spider/SpiderDeath/VFX_NS_Spider_Death_Smoke.VFX_NS_Spider_Death_Smoke", scale: 1.5, x: 0, y: 0, z: 80 },
        { fx: "/Game/VFX/Kits/Hogsmeade/VFX_NS_Zonko_MysteryCanSmoke.VFX_NS_Zonko_MysteryCanSmoke", scale: 1.2, x: 0, y: 0, z: 70 }
    ],
    trail: { enabled: true, fx: "/Game/VFX/Kits/Hogsmeade/VFX_NS_DistantSmoke_Black_XLG_Slow.VFX_NS_DistantSmoke_Black_XLG_Slow", scale: 0.14, ttl: 3, everyMs: 150, minMove: 100, max: 20, z: 90 },
    burstOn: "/Game/VFX/Particles/Magic/Apparition/P_Disapparate.P_Disapparate",
    burstOff: "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In",
    soundOn: "spell_apparate_out",
    soundOff: "spell_apparate_in",
    soundRange: 3000,
    vanishDelayMs: 350
};

const acct = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2)); }
const say = (p, t) => { try { p.sendChat("[Auror Smoke] " + t); } catch (_) {} };
const short = (p) => String(p).split("/").pop().split(".")[0];

function merge(a, b) {
    const o = JSON.parse(JSON.stringify(a));
    for (const k of Object.keys(b || {})) {
        if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && o[k] && typeof o[k] === "object") Object.assign(o[k], b[k]);
        else o[k] = b[k];
    }
    return o;
}
let cfg = merge(DEFAULTS, readJson(CONFIG_FILE, {}));
const saveCfg = () => writeJson(CONFIG_FILE, cfg);
const moveCfg = () => ({ speed: cfg.speed, boost: cfg.boost, accel: cfg.accel, brake: cfg.brake, protect: cfg.fallProtectSeconds });

// ---- PERMISSION (server side only) ----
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
// SMOKECOLOR_V1: paint the smoke. The game's smoke effects take a colour through a "User." colour setting; we try the usual names.
const SMOKE_COLOR = { r: 1.6, g: 1.6, b: 1.6, a: 1 };   // white (above 1 = brighter); black would be 0,0,0
function paint(fx) { if (!fx || typeof fx.setColor !== "function") return; for (const n of ["User.Color", "User.SmokeColor", "User.Tint", "User.BaseColor"]) { try { fx.setColor(n, SMOKE_COLOR); } catch (_) {} } }

function placeFx(key, fxPath, at, opts, player) {
    try {
        const fx = Fx.create(key, fxPath, Object.assign({ x: at.x, y: at.y, z: at.z }, opts)); paint(fx);
        if (fx) { const w = where(player); try { fx.setVirtualWorld(w.vw, w.map); } catch (_) {} }
        return fx;
    } catch (error) { console.error("[academy-aurorflight] FX failed:", error.message || error); return null; }
}
function burst(player, fxPath, sound) {
    const at = pos(player);
    if (!at) return;
    placeFx("aurorsmoke:burst:" + player.id + ":" + Date.now(), fxPath, at, { ttl: 5 }, player);
    try { const w = where(player); const o = { range: cfg.soundRange, virtualWorld: w.vw }; if (w.map) o.map = w.map; Audio.playSoundAt(sound, at.x, at.y, at.z, o); } catch (_) {}
}

const active = new Map();   // player.id -> state
const lastToggle = new Map();

function setHidden(player, s, hide) {
    if (cfg.hideBody) { try { player.setVisible(!hide); s.hidden = hide; } catch (_) {} }
    if (cfg.hideNametag) { try { player.setNametagVisible(!hide); } catch (_) {} }
}
function startCore(player, s) {
    stopCore(s);
    (cfg.layers || []).forEach((L, i) => {
        try {
            const fx = Fx.create("aurorsmoke:core:" + player.id + ":" + i, L.fx, { scale: Number(L.scale) || 1, drawDistance: 0 });
            if (!fx) return;
            paint(fx);
            const w = where(player); try { fx.setVirtualWorld(w.vw, w.map); } catch (_) {}
            fx.attachTo(player, { x: Number(L.x) || 0, y: Number(L.y) || 0, z: Number(L.z) || 0 });
            s.core.push({ fx, key: "aurorsmoke:core:" + player.id + ":" + i });
        } catch (error) { console.error("[academy-aurorflight] Smoke layer failed:", error.message || error); }
    });
}
function stopCore(s) {
    for (const { fx, key } of s.core) {
        try { if (fx && typeof fx.destroy === "function") fx.destroy(); else if (typeof Fx.destroy === "function") Fx.destroy(key); } catch (_) {}
    }
    s.core = [];
}
function trailTick(player, s) {
    const T = cfg.trail;
    if (!T || !T.enabled || player.connected === false) return;
    const at = pos(player);
    if (!at) return;
    if (s.last) {
        const dx = at.x - s.last.x, dy = at.y - s.last.y, dz = at.z - s.last.z;
        if (dx * dx + dy * dy + dz * dz < T.minMove * T.minMove) return;
    }
    s.last = at;
    s.puff = (s.puff + 1) % Math.max(1, T.max);
    placeFx("aurorsmoke:trail:" + player.id + ":" + s.puff, T.fx, { x: at.x, y: at.y, z: at.z + (T.z || 0) }, { scale: T.scale, ttl: T.ttl }, player);
}

function activate(player) {
    if (active.has(player.id)) return;
    const s = { player, core: [], hidden: false, puff: 0, last: null, timers: [] };
    active.set(player.id, s);
    burst(player, cfg.burstOn, cfg.soundOn);
    startCore(player, s);
    s.timers.push(setTimeout(() => { if (active.get(player.id) === s) setHidden(player, s, true); }, cfg.vanishDelayMs));
    if (cfg.trail && cfg.trail.enabled) s.timers.push(setInterval(() => trailTick(player, s), Math.max(60, cfg.trail.everyMs)));
    try { player.emit("academy:aurorsmoke:state", JSON.stringify({ on: true, move: moveCfg() })); } catch (_) {}
    say(player, "You dissolve into smoke. Press " + String(cfg.key).toUpperCase() + " again to return. WASD + mouse to fly, Space up, Ctrl/C down, Shift boost.");
}
function deactivate(player, why) {
    const s = active.get(player.id);
    if (!s) return;
    active.delete(player.id);
    s.timers.forEach(t => { clearTimeout(t); clearInterval(t); });
    stopCore(s);
    if (player.connected === false) return;
    setHidden(player, s, false);
    burst(player, cfg.burstOff, cfg.soundOff);
    try { player.emit("academy:aurorsmoke:state", JSON.stringify({ on: false, move: moveCfg() })); } catch (_) {}
    say(player, why ? "Smoke ended: " + why : "You reform from the smoke.");
}

function sendConfig(player) {
    try { player.emit("academy:aurorsmoke:config", JSON.stringify({ key: cfg.key, canUse: isAuror(player), move: moveCfg() })); } catch (_) {}
}

Events.onClient("academy:aurorsmoke:hello", (player) => sendConfig(player));

Events.onClient("academy:aurorsmoke:toggle", (player, data) => {
    const now = Date.now();
    if (now - (lastToggle.get(player.id) || 0) < 700) return;
    lastToggle.set(player.id, now);
    const want = data && typeof data.on === "boolean" ? data.on : !active.has(player.id);
    if (want) {
        if (!isAuror(player)) {
            say(player, "Only Aurors can use Auror Smoke.");
            try { player.emit("academy:aurorsmoke:state", JSON.stringify({ on: false, move: moveCfg() })); } catch (_) {}
            return;
        }
        activate(player);
    } else {
        deactivate(player, data && data.reason ? String(data.reason).slice(0, 60) : "");
    }
});

Events.onClient("academy:aurorsmoke:diag", (player, data) => {
    const t = String((data && data.text) || "").slice(0, 200);
    console.log("[academy-aurorflight] diag " + player.nickname + ": " + t);
    if (cfg.debug) say(player, "(debug) " + t);
});

Events.on("academy:roles:changed", (account) => {
    try {
        for (const p of PlayerManager.getAll()) {
            if (acct(p.nickname) !== acct(account)) continue;
            sendConfig(p);
            if (active.has(p.id) && !isAuror(p)) deactivate(p, "role removed");
        }
    } catch (_) {}
});
Events.on("playerDisconnect", (player) => {
    const s = active.get(player.id);
    if (s) { s.timers.forEach(t => { clearTimeout(t); clearInterval(t); }); stopCore(s); active.delete(player.id); }
    lastToggle.delete(player.id);
});

// ---- Admin tuning: /aurorsmoke status | list | layer <n> <fxNumber|off> | scale <n> <value> | key <letter> | speed <n> | trail on|off | debug on|off | reset
function catalog() {
    try { return (Fx.catalog() || []).map(x => typeof x === "string" ? x : (x && (x.path || x.name)) || "").filter(s => /smoke|mist|fog|wisp|vapou?r|cloud|dark|black|shadow|apparat|ghost|death/i.test(s)); } catch (_) { return []; }
}
function applyAll() {
    for (const s of Array.from(active.values())) startCore(s.player, s);
    try { for (const p of PlayerManager.getAll()) sendConfig(p); } catch (_) {}
}
Events.on("chatCommand", (player, message, command) => {
    if (acct(command) !== "aurorsmoke") return;
    if ((readJson(PERMISSIONS_FILE, {}) || {})[acct(player.nickname)] !== "admin") { say(player, "Admins only."); return; }
    const parts = String(message || "").trim().split(/\s+/).slice(1);
    const sub = acct(parts[0]);
    if (sub === "list") {
        const c = catalog();
        c.slice(0, 40).forEach((x, i) => say(player, (i + 1) + ". " + short(x)));
        say(player, c.length + " effects found. Use /aurorsmoke layer <n> <number>");
    } else if (sub === "layer") {
        const n = Number(parts[1]), v = acct(parts[2]);
        if (!(n >= 1 && n <= 6)) { say(player, "Layer 1 to 6."); return; }
        if (v === "off") { cfg.layers.splice(n - 1, 1); }
        else {
            const c = catalog(), i = Number(v);
            if (!(i >= 1 && i <= c.length)) { say(player, "Pick 1 to " + c.length + " from /aurorsmoke list."); return; }
            while (cfg.layers.length < n) cfg.layers.push({ fx: c[0], scale: 1, x: 0, y: 0, z: 80 });
            cfg.layers[n - 1].fx = c[i - 1];
        }
        saveCfg(); applyAll(); say(player, "Layers: " + cfg.layers.map((L, i) => (i + 1) + "=" + short(L.fx) + " x" + L.scale).join(", "));
    } else if (sub === "scale") {
        const n = Number(parts[1]), v = Number(parts[2]);
        if (!cfg.layers[n - 1] || !(v > 0)) { say(player, "Usage: /aurorsmoke scale <layer> <number>"); return; }
        cfg.layers[n - 1].scale = v; saveCfg(); applyAll(); say(player, "Layer " + n + " scale " + v);
    } else if (sub === "key") {
        const k = acct(parts[1]);
        if (!/^[a-z0-9]$/.test(k)) { say(player, "Use a single letter or digit."); return; }
        cfg.key = k; saveCfg(); say(player, "Key is now " + k.toUpperCase() + ". Players get it the next time they join.");
    } else if (sub === "speed") {
        const v = Number(parts[1]);
        if (!(v >= 300 && v <= 8000)) { say(player, "Speed 300 to 8000."); return; }
        cfg.speed = v; saveCfg(); applyAll(); say(player, "Speed " + v);
    } else if (sub === "trail") {
        cfg.trail.enabled = acct(parts[1]) !== "off"; saveCfg(); say(player, "Trail " + (cfg.trail.enabled ? "on" : "off"));
    } else if (sub === "debug") {
        cfg.debug = acct(parts[1]) !== "off"; saveCfg(); say(player, "Debug " + (cfg.debug ? "on" : "off"));
    } else if (sub === "reset") {
        cfg = merge(DEFAULTS, {}); saveCfg(); applyAll(); say(player, "Back to defaults.");
    } else {
        say(player, "Key " + cfg.key.toUpperCase() + ", speed " + cfg.speed + ", trail " + (cfg.trail.enabled ? "on" : "off") + ", debug " + (cfg.debug ? "on" : "off"));
        cfg.layers.forEach((L, i) => say(player, (i + 1) + ". " + short(L.fx) + " x" + L.scale));
        say(player, "Commands: list, layer, scale, key, speed, trail, debug, reset");
    }
});

console.log("[academy-aurorflight] v3 (Auror Smoke) loaded. Key " + String(cfg.key).toUpperCase() + ", roles: " + ALLOWED_ROLES.join(" / ") + ".");

// v3.1: a character switch or /logout ends the smoke, and the key is re-checked for the new character.
Events.on("academy:alt:switch", (nick) => {
    try { for (const p of PlayerManager.getAll()) if (acct(p.nickname) === acct(nick) && active.has(p.id)) deactivate(p, "character switch"); } catch (_) {}
});
Events.on("chatCommand", (player, message, command) => {
    try { if (acct(command) === "logout" && active.has(player.id)) deactivate(player, "logout"); } catch (_) {}
});
Events.on("academy:player:entered", (nick) => {
    setTimeout(() => { try { for (const p of PlayerManager.getAll()) if (acct(p.nickname) === acct(nick)) sendConfig(p); } catch (_) {} }, 1500);
});
