// academy-aurorflight v3 (client): Auror Smoke flight. Own movement. The only Broom call is a read-only "is a broom mounted" check.
const HOLDER = "aurorsmoke";
const USE_INPUT_LOCK = false;   // set true only if the character walks around while you fly
const PITCH_SIGN = 1;           // set -1 if looking up makes you go down
const YAW_OFFSET = 0;           // degrees; set 90 / -90 / 180 if W flies sideways or backwards
const KEYS = {
    fwd: ["w"], back: ["s"], left: ["a"], right: ["d"],
    up: ["space", "spacebar"],
    down: ["leftcontrol", "ctrl", "control", "lctrl", "c"],
    boost: ["shift", "leftshift", "lshift"]
};
const MODES = ["args", "vec", "obj"];   // ways of calling setPosition; auto-switches if one doesn't work

let cfg = { key: "n", canUse: false, move: { speed: 2200, boost: 2.2, accel: 3.5, brake: 5.5, protect: 4 } };
let on = false, timer = null, protect = null, gotCfg = false;
let bound = false, boundKey = null;
let pos = null, vel = { x: 0, y: 0, z: 0 }, lastT = 0, drift = 0, failed = 0, modeIdx = 0, loggedView = false;
const saved = {};

const num = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;
const parse = (raw) => { try { return typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch (_) { return {}; } };
const diag = (t) => { try { Events.emitServer("academy:aurorsmoke:diag", { text: String(t) }); } catch (_) {} };
const notify = (t) => { try { Game.notify(t); } catch (_) {} };
const down = (names) => { for (const n of names) { try { if (Key.isDown(n)) return true; } catch (_) {} } return false; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function readPos() {
    let p; try { p = LocalPlayer.getPosition(); } catch (_) { return null; }
    if (Array.isArray(p)) return { x: +p[0], y: +p[1], z: +p[2] };
    if (p && Number.isFinite(+p.x)) return { x: +p.x, y: +p.y, z: +p.z };
    return null;
}
function writePos(q) {
    const m = MODES[modeIdx];
    if (m === "args") LocalPlayer.setPosition(q.x, q.y, q.z);
    else if (m === "vec") LocalPlayer.setPosition(new Vector3(q.x, q.y, q.z));
    else LocalPlayer.setPosition({ x: q.x, y: q.y, z: q.z });
}
function readView() {
    let r; try { r = LocalPlayer.getControlRotation(); } catch (_) { return null; }
    let pitch = 0, yaw = 0, kind = "";
    if (Array.isArray(r)) { pitch = +r[0]; yaw = +r[1]; kind = "array"; }
    else if (r && Number.isFinite(+r.yaw)) { yaw = +r.yaw; pitch = num(r.pitch, 0); kind = "yaw/pitch"; }
    else if (r && Number.isFinite(+r.w)) {
        const x = +r.x, y = +r.y, z = +r.z, w = +r.w;
        yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * 180 / Math.PI;
        pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x)))) * 180 / Math.PI; kind = "quaternion";
    }
    else if (r && Number.isFinite(+r.x)) { pitch = +r.x; yaw = +r.y; kind = "x/y/z"; }
    else return null;
    if (!loggedView) { loggedView = true; diag("camera format: " + kind + " sample " + JSON.stringify(r)); }
    return { yaw: (yaw + YAW_OFFSET) * Math.PI / 180, pitch: PITCH_SIGN * pitch * Math.PI / 180 };
}

function tick() {
    if (!on) return;
    const now = Date.now();
    let dt = (now - lastT) / 1000; lastT = now;
    dt = Math.min(Math.max(dt, 0.001), 0.05);

    let mounted = false; try { mounted = !!Broom.mounted(); } catch (_) {}
    if (mounted) { stopLocal(); notifyServerOff("broom mounted"); notify("Auror Smoke ended: you mounted a broom."); return; }

    const v = readView(); if (!v) return;
    const actual = readPos();
    if (!pos) pos = actual;
    if (!pos) return;
    if (actual) {
        const d = dist(actual, pos);
        if (d > 3000) { pos = actual; drift = 0; }
        else if (d > 400) drift++;
        else drift = 0;
        if (drift >= 10) {
            drift = 0; failed++;
            if (failed >= MODES.length) { diag("setPosition did not move the player in any mode; giving up"); stopLocal(); notifyServerOff("movement unsupported"); return; }
            modeIdx = (modeIdx + 1) % MODES.length; pos = actual;
            diag("position mode switched to " + MODES[modeIdx]);
            return;
        }
    }

    const f = (down(KEYS.fwd) ? 1 : 0) - (down(KEYS.back) ? 1 : 0);
    const r = (down(KEYS.right) ? 1 : 0) - (down(KEYS.left) ? 1 : 0);
    const u = (down(KEYS.up) ? 1 : 0) - (down(KEYS.down) ? 1 : 0);
    const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw);
    let dx = f * cp * cy - r * sy, dy = f * cp * sy + r * cy, dz = f * sp + u;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1) { dx /= len; dy /= len; dz /= len; }
    const m = cfg.move, top = m.speed * (down(KEYS.boost) ? m.boost : 1);
    const has = len > 0.01, k = 1 - Math.exp(-(has ? m.accel : m.brake) * dt);
    vel.x += (dx * top - vel.x) * k; vel.y += (dy * top - vel.y) * k; vel.z += (dz * top - vel.z) * k;
    if (!has && Math.hypot(vel.x, vel.y, vel.z) < 8) vel = { x: 0, y: 0, z: 0 };
    pos = { x: pos.x + vel.x * dt, y: pos.y + vel.y * dt, z: pos.z + vel.z * dt };
    try { writePos(pos); } catch (e) { diag("setPosition error: " + e); stopLocal(); notifyServerOff("movement error"); }
}

function beginLocal() {
    if (on) return;
    on = true; pos = readPos(); vel = { x: 0, y: 0, z: 0 }; lastT = Date.now(); drift = 0; failed = 0;
    if (protect) { clearInterval(protect); protect = null; }
    try { LocalPlayer.suspendGravity(HOLDER); } catch (e) { diag("suspendGravity: " + e); }
    try { saved.jump = LocalPlayer.isJumpEnabled(); LocalPlayer.setJumpEnabled(false); } catch (_) {}
    try { saved.sprint = LocalPlayer.isSprintEnabled(); LocalPlayer.setSprintEnabled(false); } catch (_) {}
    if (USE_INPUT_LOCK) { try { LocalPlayer.stopPlayerInput(HOLDER); } catch (_) {} }
    try { LocalPlayer.setVisibility(false); } catch (_) {}
    try { LocalPlayer.clearVelocity(); } catch (_) {}
    timer = setInterval(tick, 16);
    notify("Auror Smoke: ON");
    diag("flight started, position mode " + MODES[modeIdx]);
}
function stopLocal() {
    if (!on) return;
    on = false;
    if (timer) { clearInterval(timer); timer = null; }
    try { LocalPlayer.restoreGravity(HOLDER); } catch (_) {}
    if (USE_INPUT_LOCK) { try { LocalPlayer.restorePlayerInput(HOLDER); } catch (_) {} }
    try { if (saved.jump !== false) LocalPlayer.setJumpEnabled(true); } catch (_) {}
    try { if (saved.sprint !== false) LocalPlayer.setSprintEnabled(true); } catch (_) {}
    try { LocalPlayer.setVisibility(true); } catch (_) {}
    try { LocalPlayer.clearVelocity(); } catch (_) {}
    const until = Date.now() + Math.max(0, num(cfg.move.protect, 4)) * 1000;
    protect = setInterval(() => {
        try { LocalPlayer.resetFall(); } catch (_) {}
        if (Date.now() > until) { clearInterval(protect); protect = null; }
    }, 100);
    notify("Auror Smoke: OFF");
}
function notifyServerOff(reason) { try { Events.emitServer("academy:aurorsmoke:toggle", { on: false, reason: reason }); } catch (_) {} }

function onKey() {
    if (!on) {
        let mounted = false; try { mounted = !!Broom.mounted(); } catch (_) {}
        if (mounted) { notify("Dismount your broom first."); return; }
    }
    try { Events.emitServer("academy:aurorsmoke:toggle", { on: !on }); } catch (_) {}
}
function bindKey() {
    if (!cfg.canUse) return;
    if (bound && boundKey === cfg.key) return;
    if (bound) { try { Key.unbind(boundKey); } catch (_) {} bound = false; }
    try { Key.bind(cfg.key, onKey); bound = true; boundKey = cfg.key; diag("Auror Smoke key bound: " + String(cfg.key).toUpperCase()); }
    catch (e) { diag("Key.bind failed: " + e); }
}

Events.on("academy:aurorsmoke:config", (raw) => {
    const d = parse(raw); gotCfg = true;
    if (d.key) cfg.key = String(d.key);
    if (d.move) cfg.move = Object.assign(cfg.move, d.move);
    cfg.canUse = !!d.canUse;
    bindKey();
    if (!cfg.canUse && on) stopLocal();
});
Events.on("academy:aurorsmoke:state", (raw) => {
    const d = parse(raw);
    if (d.move) cfg.move = Object.assign(cfg.move, d.move);
    if (d.on) beginLocal(); else stopLocal();
});

const helloTimer = setInterval(() => {
    if (gotCfg) { clearInterval(helloTimer); return; }
    try { Events.emitServer("academy:aurorsmoke:hello", {}); } catch (_) {}
}, 3000);
