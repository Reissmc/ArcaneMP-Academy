"use strict";
// academy-apparition (server)
// Saved locations (max 10 per character), server-side permission ("learned"), group Apparition, effects.
// Data: academy-ui/data/apparition.json  { players: { "<account>#<character id>": { allowed, locations: [...] } } }
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "..", "academy-ui", "data");
const STORE_FILE = path.join(DATA_DIR, "apparition.json");
const CHAR_DIR = path.join(__dirname, "..", "..", "academy-characters", "server", "data");
const ADMIN_OWNER = "reiss1892";
const MAX_LOCATIONS = 10;
const NAME_MAX = 24;
const STAFF_ALWAYS_ALLOWED = false;   // true = Admins/Gamemasters/Headmasters can Apparate without being switched on
const GROUP_NEEDS_PERMISSION = true;  // true = only players who can Apparate are invited to travel along

// ---------- helpers ----------
const key = v => String(v || "").trim().toLowerCase();
const clean = v => key(v).replace(/[^a-z0-9_-]/g, "");
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } };
const say = (p, t) => { try { p.sendChat(t); } catch (_) {} };
const emit = (p, name, data) => { try { p.emit(name, JSON.stringify(data)); } catch (_) {} };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };

function parsePayload(raw) {
    if (typeof raw === "string") {
        try { return JSON.parse(raw); } catch (_) { return {}; }
    }
    return raw && typeof raw === "object" ? raw : {};
}

function writeJson(file, value) {
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, file);
}

// ---------- store ----------
let store = null;
try {
    if (fs.existsSync(STORE_FILE)) {
        try { store = JSON.parse(fs.readFileSync(STORE_FILE, "utf8")); }
        catch (e) {
            const bad = STORE_FILE + ".corrupt-" + Date.now();
            try { fs.copyFileSync(STORE_FILE, bad); } catch (_) {}
            console.error("[academy-apparition] apparition.json could not be read; copy kept at " + bad);
        }
    }
} catch (_) {}
if (!store || typeof store !== "object" || !store.players || typeof store.players !== "object") store = { version: 1, players: {} };

function saveStore() {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); writeJson(STORE_FILE, store); return true; }
    catch (e) { console.error("[academy-apparition] save error:", e); return false; }
}

// One entry per CHARACTER (like roles and spells), so a second character starts fresh.
function characterKey(player) {
    const acct = clean(player && player.nickname);
    if (!acct) return null;
    const c = readJson(path.join(CHAR_DIR, acct + ".json"), null);
    if (c && c.first !== undefined) {
        const name = (String(c.first || "") + " " + String(c.last || "")).trim() || "Unnamed";
        return acct + "#" + String(c.createdAt || name.toLowerCase());
    }
    return acct;
}

function entryFor(player, create) {
    const k = characterKey(player);
    if (!k) return null;
    let e = store.players[k];
    if (!e && create) e = store.players[k] = { allowed: false, locations: [] };
    if (e && !Array.isArray(e.locations)) e.locations = [];
    return e || null;
}

// ---------- permission (checked on the server for every action) ----------
function isStaff(player) {
    const k = key(player && player.nickname);
    if (!k) return false;
    if (k === ADMIN_OWNER) return true;
    if ((readJson(path.join(DATA_DIR, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(DATA_DIR, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster" || r === "Headmaster"));
}

function storedAllowed(player) {
    const e = entryFor(player, false);
    return !!(e && e.allowed === true);
}

function canApparate(player) {
    if (STAFF_ALWAYS_ALLOWED && isStaff(player)) return true;
    return storedAllowed(player);
}

// ---------- client state ----------
function sendState(player) {
    const e = entryFor(player, false);
    emit(player, "academy:apparition:state", {
        learned: canApparate(player),
        max: MAX_LOCATIONS,
        locations: (e ? e.locations : []).map(l => ({ id: l.id, name: l.name }))
    });
}

function result(player, ok, message, extra) {
    emit(player, "academy:apparition:result", Object.assign({ ok: !!ok, message: String(message || "") }, extra || {}));
}

const lastAct = new Map();
function cooldown(player, name, ms) {
    const k = player.id + ":" + name, now = Date.now();
    if (now - (lastAct.get(k) || 0) < ms) return false;
    lastAct.set(k, now);
    return true;
}

function cleanName(v) {
    return String(v || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

function newId() {
    return "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ---------- positions / moving ----------
function validPosition(player) {
    const p = player && player.position;
    if (!p) return null;
    const x = Number(p.x), y = Number(p.y), z = Number(p.z);
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
}

function isNearby(a, b) {
    const p1 = validPosition(a), p2 = validPosition(b);
    if (!p1 || !p2) return false;
    const dx = p1.x - p2.x, dy = p1.y - p2.y, dz = p1.z - p2.z;
    return dx * dx + dy * dy + dz * dz <= GROUP_APPARITION_RADIUS * GROUP_APPARITION_RADIUS;
}

// Same approach as academy-teleport (finds out which way this server moves a player).
let moveMethod = null;
function moveTo(p, pos) {
    const tries = {
        teleport: () => p.teleport(pos.x, pos.y, pos.z),
        setPosition: () => p.setPosition(pos),
        position: () => { p.position = pos; }
    };
    const order = moveMethod ? [moveMethod, ...Object.keys(tries).filter(m => m !== moveMethod)] : Object.keys(tries);
    for (const m of order) {
        if (m !== "position" && typeof p[m] !== "function") continue;
        try {
            tries[m]();
            if (moveMethod !== m) { moveMethod = m; console.log("[academy-apparition] moving players with player." + m); }
            return true;
        } catch (e) { console.log("[academy-apparition] " + m + " failed: " + e.message); }
    }
    return false;
}

function slotOffset(slot) {
    if (!slot) return { x: 0, y: 0 };
    const a = slot * 2.399963, r = 120 + Math.floor((slot - 1) / 6) * 80;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

// ---------- effects ----------
const APPARITION_OUT = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const APPARITION_IN = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const APPARITION_SOUND_OUT = "spell_apparate_out";
const APPARITION_SOUND_IN = "spell_apparate_in";
const APPARITION_HEAR_RANGE = 4000;   // 40 m
const hiddenForApparition = new Map();

const pendingArrivals = new Map();
const pendingDepartures = new Map();

// Group Apparition invitations
const GROUP_APPARITION_RADIUS = 1000; // 10 metres in centimetre-based world coordinates
const GROUP_INVITATION_TIMEOUT = 20000;
const groupInvitations = new Map(); // invitee player ID -> invitation
const groupSessions = new Map();    // leader player ID -> session

function apparitionWorld(player) {
    let map;
    try { const loc = player.location(); map = loc && loc.areaId ? loc.areaId : undefined; } catch (_) {}
    const vw = Number.isFinite(player.virtualWorld) ? player.virtualWorld : 0;
    return { vw, map };
}

function setApparitionHidden(player, hidden) {
    try { player.setVisible(!hidden); } catch (_) {}
    clearTimeout(hiddenForApparition.get(player.id));
    hiddenForApparition.delete(player.id);
    if (hidden) {
        hiddenForApparition.set(player.id, setTimeout(() => {
            hiddenForApparition.delete(player.id);
            try { player.setVisible(true); } catch (_) {}
        }, 15000));
    }
}

function sendApparitionFx(player, path_, position, phase) {
    phase = phase === "out" ? "out" : "in";
    if (!position || !Number.isFinite(Number(position.x)) ||
        !Number.isFinite(Number(position.y)) || !Number.isFinite(Number(position.z))) {
        console.log("[academy-apparition] Invalid FX position for " + player.nickname);
        if (phase === "in") setApparitionHidden(player, false);
        return false;
    }
    const x = Number(position.x), y = Number(position.y), z = Number(position.z);
    const { vw, map } = apparitionWorld(player);
    try { player.emit("academy:apparition:fx", JSON.stringify({ path: path_, x, y, z, scale: 1, phase: phase === "out" ? "out-local" : phase })); } catch (_) {}
    if (phase === "in") setApparitionHidden(player, false);
    try {
        const fx = Fx.create("apparition:" + player.id + ":" + phase + ":" + Date.now(), path_, { x, y, z, ttl: 6 });
        if (fx && typeof fx.setVirtualWorld === "function") fx.setVirtualWorld(vw, map);
    } catch (error) {
        console.error("[academy-apparition] FX error:", error.message);
    }
    try {
        const opts = { range: APPARITION_HEAR_RANGE, virtualWorld: vw };
        if (map) opts.map = map;
        Audio.playSoundAt(phase === "out" ? APPARITION_SOUND_OUT : APPARITION_SOUND_IN, x, y, z, opts);
    } catch (error) {
        console.error("[academy-apparition] Sound error:", error.message);
    }
    if (phase === "out") {
        setTimeout(() => {
            if (pendingDepartures.has(player.id) || pendingArrivals.has(player.id)) setApparitionHidden(player, true);
        }, 700);
    }
    return true;
}

// ---------- travel ----------
const busy = p => pendingDepartures.has(p.id) || pendingArrivals.has(p.id) || groupSessions.has(p.id);

function startDeparture(member, dest, slot) {
    if (!member || pendingDepartures.has(member.id) || pendingArrivals.has(member.id)) return;
    pendingDepartures.set(member.id, { dest, slot: slot || 0 });
    if (!sendApparitionFx(member, APPARITION_OUT, member.position, "out")) {
        say(member, "The Apparition effect failed. Attempting travel anyway.");
        beginPendingApparition(member);
        return;
    }
    say(member, "Apparating to " + dest.label + "...");
    setTimeout(() => beginPendingApparition(member), 1200);
}

function beginPendingApparition(player) {
    const pending = pendingDepartures.get(player.id);
    if (!pending) return;
    pendingDepartures.delete(player.id);
    const d = pending.dest, off = slotOffset(pending.slot);
    const pos = { x: d.x + off.x, y: d.y + off.y, z: d.z + 10 };
    try {
        if (Number.isFinite(d.vw) && player.virtualWorld !== d.vw && typeof player.setVirtualWorld === "function") player.setVirtualWorld(d.vw);
        if (!moveTo(player, pos)) {
            setApparitionHidden(player, false);
            say(player, "Apparition failed. You stay where you are.");
            return;
        }
        pendingArrivals.set(player.id, true);
        console.log("[academy-apparition] " + player.nickname + " apparated to " + d.label);
        setTimeout(() => {
            pendingArrivals.delete(player.id);
            sendApparitionFx(player, APPARITION_IN, pos, "in");
        }, 900);
    } catch (error) {
        setApparitionHidden(player, false);
        say(player, "Apparition failed: " + error.message);
        console.error("[academy-apparition] Travel error:", error);
    }
}

function finishGroupSession(session) {
    if (!session || session.launched) return;
    session.launched = true;
    clearTimeout(session.timer);
    groupSessions.delete(session.leader.id);

    const present = online();
    const members = [session.leader, ...session.accepted.values()]
        .filter(m => present.some(p => p.id === m.id))
        .filter(m => m === session.leader || !GROUP_NEEDS_PERMISSION || canApparate(m));

    for (const invitee of session.invitees.values()) {
        groupInvitations.delete(invitee.id);
        emit(invitee, "academy:apparition:invite-closed", {});
    }

    if (members.length > 1) say(session.leader, "Group Apparition: " + (members.length - 1) + " player(s) accepted. Departing for " + session.dest.label + ".");
    members.forEach((m, i) => startDeparture(m, session.dest, i));
}

function cancelGroupSession(leaderId) {
    const session = groupSessions.get(leaderId);
    if (!session) return;
    clearTimeout(session.timer);
    groupSessions.delete(leaderId);
    for (const invitee of session.invitees.values()) {
        groupInvitations.delete(invitee.id);
        emit(invitee, "academy:apparition:invite-closed", {});
        say(invitee, "The Group Apparition invitation was cancelled.");
    }
}

// ---------- client events (every one checks permission on the server) ----------
Events.onClient("academy:apparition:request-state", player => {
    sendState(player);
});

Events.onClient("academy:apparition:save", (player, raw) => {
    if (!cooldown(player, "save", 600)) return;
    if (!canApparate(player)) { sendState(player); result(player, false, "You haven\u2019t learned to Apparate yet."); return; }
    if (busy(player)) { result(player, false, "You can\u2019t do that while Apparating."); return; }
    const d = parsePayload(raw);
    const name = cleanName(d.name);
    if (!name) { result(player, false, "Give the location a name first."); return; }
    const e = entryFor(player, true);
    if (!e) { result(player, false, "Could not save. Tell a member of staff."); return; }
    if (e.locations.length >= MAX_LOCATIONS) { result(player, false, "You have no room for more locations."); return; }
    if (e.locations.some(l => key(l.name) === key(name))) { result(player, false, "You already have a location with that name."); return; }
    const pos = validPosition(player);
    if (!pos) { result(player, false, "Couldn\u2019t read your position. Try again."); return; }
    const w = apparitionWorld(player);
    const loc = { id: newId(), name, x: pos.x, y: pos.y, z: pos.z, vw: w.vw, map: w.map || null, savedAt: new Date().toISOString() };
    e.locations.push(loc);
    if (!saveStore()) { e.locations.pop(); result(player, false, "Could not save. Tell a member of staff."); return; }
    sendState(player);
    result(player, true, "Saved \u201c" + name + "\u201d.", { saved: true });
    console.log("[academy-apparition] " + player.nickname + " saved \"" + name + "\"");
});

Events.onClient("academy:apparition:delete", (player, raw) => {
    if (!cooldown(player, "delete", 400)) return;
    if (!canApparate(player)) { sendState(player); result(player, false, "You haven\u2019t learned to Apparate yet."); return; }
    const d = parsePayload(raw);
    const e = entryFor(player, false);
    const i = e ? e.locations.findIndex(l => l.id === String(d.id || "")) : -1;
    if (i < 0) { sendState(player); result(player, false, "That location no longer exists."); return; }
    const removed = e.locations.splice(i, 1)[0];
    if (!saveStore()) { e.locations.splice(i, 0, removed); result(player, false, "Could not delete. Tell a member of staff."); return; }
    sendState(player);
    result(player, true, "Location deleted.");
    console.log("[academy-apparition] " + player.nickname + " deleted \"" + removed.name + "\"");
});

Events.onClient("academy:apparition:travel", (player, raw) => {
    if (!cooldown(player, "travel", 800)) return;
    if (!canApparate(player)) { say(player, "You haven\u2019t learned to Apparate yet."); return; }
    if (busy(player)) return;
    const d = parsePayload(raw);
    const e = entryFor(player, false);
    const loc = e ? e.locations.find(l => l.id === String(d.id || "")) : null;
    if (!loc || !Number.isFinite(Number(loc.x)) || !Number.isFinite(Number(loc.y)) || !Number.isFinite(Number(loc.z))) {
        say(player, "That Apparition destination is unavailable.");
        return;
    }
    const dest = { x: Number(loc.x), y: Number(loc.y), z: Number(loc.z), vw: Number.isFinite(Number(loc.vw)) ? Number(loc.vw) : 0, label: String(loc.name) };

    let nearby = [];
    try {
        nearby = online().filter(target =>
            target.id !== player.id &&
            !busy(target) &&
            !groupInvitations.has(target.id) &&
            (!GROUP_NEEDS_PERMISSION || canApparate(target)) &&
            isNearby(player, target)
        );
    } catch (error) {
        console.error("[academy-apparition] Nearby-player lookup failed:", error);
    }

    if (nearby.length === 0) { startDeparture(player, dest, 0); return; }

    const session = { leader: player, dest, invitees: new Map(), accepted: new Map(), responded: new Set(), launched: false, timer: null };
    groupSessions.set(player.id, session);
    say(player, "Inviting " + nearby.length + " nearby player(s) to Apparate with you. Waiting up to 20 seconds.");

    for (const target of nearby) {
        session.invitees.set(target.id, target);
        groupInvitations.set(target.id, { leaderId: player.id, expiresAt: Date.now() + GROUP_INVITATION_TIMEOUT });
        emit(target, "academy:apparition:invite", {
            leader: String(player.nickname || "A nearby wizard"),
            destination: dest.label,
            expiresIn: GROUP_INVITATION_TIMEOUT
        });
    }
    session.timer = setTimeout(() => finishGroupSession(session), GROUP_INVITATION_TIMEOUT);
});

Events.onClient("academy:apparition:invite-response", (player, raw) => {
    const data = parsePayload(raw);
    const invitation = groupInvitations.get(player.id);
    if (!invitation) return;

    const session = groupSessions.get(invitation.leaderId);
    if (!session || session.launched || Date.now() > invitation.expiresAt || session.responded.has(player.id)) {
        groupInvitations.delete(player.id);
        emit(player, "academy:apparition:invite-closed", {});
        return;
    }

    session.responded.add(player.id);
    groupInvitations.delete(player.id);

    if (data.accept === true && (!GROUP_NEEDS_PERMISSION || canApparate(player))) {
        session.accepted.set(player.id, player);
        say(player, "You accepted the Group Apparition invitation.");
        say(session.leader, player.nickname + " accepted.");
    } else {
        say(player, "You declined the Group Apparition invitation.");
        say(session.leader, player.nickname + " declined.");
    }

    emit(player, "academy:apparition:invite-closed", {});
    if (session.responded.size >= session.invitees.size) finishGroupSession(session);
});

Events.onClient("academy:apparition:fx-result", (player, res) => {
    console.log("[academy-apparition] Client FX result from " + player.nickname + ": " + JSON.stringify(res));
});

// ---------- admin: switch Apparition on/off for a player ----------
function setAllowed(target, allowed, by) {
    const e = entryFor(target, true);
    if (!e) return false;
    const before = e.allowed === true;
    e.allowed = !!allowed;
    e.updatedBy = by;
    e.updatedAt = new Date().toISOString();
    if (!saveStore()) { e.allowed = before; return false; }
    sendState(target);
    console.log("[academy-apparition] " + by + " set Apparition " + (allowed ? "ON" : "OFF") + " for " + target.nickname);
    return true;
}

function findOnline(q) {
    q = key(q);
    if (!q) return null;
    const all = online();
    const full = p => {
        const c = readJson(path.join(CHAR_DIR, clean(p.nickname) + ".json"), {}) || {};
        return key((c.first || "") + " " + (c.last || ""));
    };
    return all.find(p => key(p.nickname) === q) || all.find(p => full(p) === q)
        || all.find(p => key(p.nickname).startsWith(q)) || all.find(p => full(p).split(" ").some(w => w && w.startsWith(q))) || null;
}

Events.onClient("academy:apparition:admin-list", player => {
    if (!isStaff(player)) return;
    const players = {};
    for (const p of online()) players[key(p.nickname)] = storedAllowed(p);
    emit(player, "academy:apparition:admin-state", { players });
});

Events.onClient("academy:apparition:admin-set", (player, raw) => {
    const reply = (ok, message, extra) => emit(player, "academy:apparition:admin-result", Object.assign({ ok, message }, extra || {}));
    if (!isStaff(player)) { reply(false, "You don\u2019t have access to this."); return; }
    const d = parsePayload(raw);
    const target = online().find(p => key(p.nickname) === key(d.account));
    if (!target) { reply(false, "That player isn\u2019t connected any more."); return; }
    const want = d.allowed === true;
    if (!setAllowed(target, want, key(player.nickname))) { reply(false, "Could not save. Check the server log."); return; }
    reply(true, (want ? "Apparition enabled for " : "Apparition disabled for ") + target.nickname + ".", { account: key(target.nickname), allowed: want });
    say(target, want ? "You have been taught to Apparate. Press Z to open the Apparition menu." : "Your ability to Apparate has been withdrawn.");
});

Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "apparition") return;
    if (!isStaff(player)) { say(player, "Only staff can use /apparition."); return; }
    const a = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (a.length && key(a[0].replace(/^\//, "")) === "apparition") a.shift();
    const sub = key(a[0]);
    if (sub !== "allow" && sub !== "deny" && sub !== "status") { say(player, "Use /apparition allow <name>, /apparition deny <name> or /apparition status <name>."); return; }
    const target = findOnline(a.slice(1).join(" "));
    if (!target) { say(player, "No one online called \"" + a.slice(1).join(" ") + "\"."); return; }
    if (sub === "status") { say(player, target.nickname + ": Apparition is " + (storedAllowed(target) ? "ON" : "OFF") + "."); return; }
    if (setAllowed(target, sub === "allow", key(player.nickname))) {
        say(player, "Apparition " + (sub === "allow" ? "enabled" : "disabled") + " for " + target.nickname + ".");
        say(target, sub === "allow" ? "You have been taught to Apparate. Press Z to open the Apparition menu." : "Your ability to Apparate has been withdrawn.");
    } else say(player, "Could not save. Check the server log.");
});

// ---------- cleanup ----------
Events.on("playerDisconnect", player => {
    pendingArrivals.delete(player.id);
    pendingDepartures.delete(player.id);
    clearTimeout(hiddenForApparition.get(player.id));
    hiddenForApparition.delete(player.id);
    for (const k of Array.from(lastAct.keys())) if (k.startsWith(player.id + ":")) lastAct.delete(k);

    const invitation = groupInvitations.get(player.id);
    if (invitation) {
        const session = groupSessions.get(invitation.leaderId);
        groupInvitations.delete(player.id);
        if (session && !session.launched) {
            session.responded.add(player.id);
            if (session.responded.size >= session.invitees.size) finishGroupSession(session);
        }
    }
    cancelGroupSession(player.id);
});

console.log("[academy-apparition] Server resource loaded (saved locations, max " + MAX_LOCATIONS + " per character).");
