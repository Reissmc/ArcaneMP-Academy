// academy-detention: the Detention Panel (F5) and detention in the Slytherin dungeon.
// Staff commands: /setdetention (stand in the detention room), /prefect <player> [on|off], /prefects
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-detention/server";
const DATA = path.join(HERE, "..", "data");
const FILES = {
    state: path.join(DATA, "state.json"),       // { spot, prefects: [], active: {nick: {...}}, log: [] }
};
const PERMISSIONS_FILE = path.join(HERE, "../../academy-ui/data/permissions.json");
const CHARACTERS_DIR = path.join(HERE, "../../academy-characters/server/data");

const SETTINGS = {
    prefectMaxMinutes: 15,
    staffMaxMinutes: 120,
    durations: [5, 10, 15, 20, 30, 45, 60, 90, 120],  // real minutes offered in the panel
    leashCm: 1500,                            // pulled back if they get further than 15 m from the spot
    dungeonFastTravel: "FT_HW_SlytherinCommonRoom",
    logSize: 60,
};

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; } }
const state = Object.assign({ spot: null, prefects: [], active: {}, log: [] }, readJson(FILES.state, {}));
let dirty = false;
function save() { dirty = true; }
setInterval(() => {
    if (!dirty) return;
    dirty = false;
    try {
        fs.mkdirSync(DATA, { recursive: true });
        fs.writeFileSync(FILES.state + ".tmp", JSON.stringify(state, null, 1));
        fs.renameSync(FILES.state + ".tmp", FILES.state);
    } catch (error) { console.error("[academy-detention] Save failed:", error.message); }
}, 3000);

const key = (n) => String(n || "").trim().toLowerCase();
const who = (p) => key(p.nickname);
const roleOf = (nick) => (readJson(PERMISSIONS_FILE, {}) || {})[key(nick)] || "student";
const isStaffNick = (nick) => ["admin", "headprofessor", "professor"].includes(roleOf(nick));
const isPrefectNick = (nick) => state.prefects.includes(key(nick));
// Detention Panel access: anyone with one of these roles in the Admin Menu, plus prefects set with /prefect.
const PANEL_ROLES = ["Prefect", "Head Boy", "Head Girl", "Professor", "Head Professor", "Deputy Headmaster", "Headmaster", "Headmistress", "Admin", "Gamemaster"];
function panelRoles(nick) {
    const fs = require("fs"), path = require("path"), k = String(nick || "").trim().toLowerCase();
    const ui = path.join(__dirname, "..", "..", "academy-ui", "data");
    const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ui, f), "utf8")) || {}; } catch (_) { return {}; } };
    const e = rd("roles.json")[k]; const list = e && Array.isArray(e.roles) ? e.roles.slice() : [];
    const legacy = String(rd("permissions.json")[k] || "").toLowerCase();
    if (legacy === "admin") list.push("Admin");
    if (legacy === "professor" || legacy === "headprofessor") list.push("Professor");
    return list;
}
const canUse = (p) => isStaffNick(p.nickname) || isPrefectNick(p.nickname) || panelRoles(p.nickname).some(r => PANEL_ROLES.includes(r));
function say(player, text) { try { player.sendChat("[Detention] " + text); } catch (_) {} }
function send(player, ev, data) { try { player.emit(ev, JSON.stringify(data)); } catch (_) {} }
function online() { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } }
function findOnline(name) { const k = key(name); return online().find(p => key(p.nickname) === k) || null; }

function character(nick) {
    const safe = key(nick).replace(/[^a-z0-9_-]/g, "");
    const c = readJson(path.join(CHARACTERS_DIR, safe + ".json"), null);
    if (!c) return { name: nick, house: null };
    const name = [c.first, c.last].map(x => String(x || "").trim()).filter(Boolean).join(" ") || nick;
    const house = c.sorting && c.sorting.ceremonyCompleted ? c.sorting.house : null;
    return { name, house };
}
function posOf(player) {
    const p = player.position;
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
    let areaId = "Overland";
    try { const loc = player.location(); if (loc && loc.areaId) areaId = loc.areaId; } catch (_) {}
    let yaw = 0;
    try { const e = player.rotation && player.rotation.toEuler && player.rotation.toEuler(); if (e && Number.isFinite(e.z)) yaw = e.z * 180 / Math.PI; } catch (_) {}
    return { x: p.x, y: p.y, z: p.z, yaw, areaId };
}
function addLog(entry) {
    state.log.unshift(Object.assign({ at: new Date().toISOString() }, entry));
    state.log = state.log.slice(0, SETTINGS.logSize);
    save();
}

// ---------- moving people ----------
function sendToSpot(player) {
    const spot = state.spot;
    if (!spot) return false;
    let areaId = null;
    try { const loc = player.location(); areaId = loc && loc.areaId; } catch (_) {}
    if (areaId && spot.areaId && areaId !== spot.areaId) {
        try { player.fastTravel(SETTINGS.dungeonFastTravel); } catch (_) {}
        return true; // the leash loop teleports them once they've loaded
    }
    try { player.teleport(spot.x, spot.y, spot.z, { yaw: spot.yaw || 0 }); return true; } catch (error) {
        console.error("[academy-detention] Teleport failed:", error.message);
        return false;
    }
}
function returnFrom(player, d) {
    const back = d && d.returnTo;
    try { player.setFastTravelEnabled(true); } catch (_) {}
    if (back && Number.isFinite(back.x)) {
        let areaId = null;
        try { const loc = player.location(); areaId = loc && loc.areaId; } catch (_) {}
        if (!back.areaId || !areaId || back.areaId === areaId) {
            try { player.teleport(back.x, back.y, back.z, { yaw: back.yaw || 0 }); } catch (_) {}
        }
    }
}

function remainingMs(d) { return Math.max(0, d.endsAt - Date.now()); }
function pushStatus(player) {
    const d = state.active[who(player)];
    if (!d) { send(player, "academy:detention:status", { active: false }); return; }
    send(player, "academy:detention:status", { active: true, remainingMs: remainingMs(d), reason: d.reason, by: d.byName });
}

function startDetention(byPlayer, target, minutes, reason) {
    const k = who(target);
    const c = character(target.nickname);
    const by = character(byPlayer.nickname);
    const existing = state.active[k];
    state.active[k] = {
        nick: target.nickname, name: c.name,
        reason, minutes,
        by: byPlayer.nickname, byName: by.name,
        startedAt: Date.now(), endsAt: Date.now() + minutes * 60000,
        returnTo: existing ? existing.returnTo : posOf(target),
    };
    save();
    addLog({ type: "detention", target: c.name, targetNick: target.nickname, by: by.name, minutes, reason });
    try { target.setFastTravelEnabled(false); } catch (_) {}
    sendToSpot(target);
    pushStatus(target);
    say(target, by.name + " has given you " + minutes + " minutes of detention: " + reason);
    console.log("[academy-detention] " + byPlayer.nickname + " detained " + target.nickname + " for " + minutes + "m: " + reason);
}

function endDetention(nick, releasedBy) {
    const k = key(nick);
    const d = state.active[k];
    if (!d) return false;
    delete state.active[k];
    save();
    addLog({ type: releasedBy ? "released" : "served", target: d.name, targetNick: d.nick, by: releasedBy ? character(releasedBy.nickname).name : null });
    const p = findOnline(nick);
    if (p) {
        returnFrom(p, d);
        pushStatus(p);
        say(p, releasedBy ? "You've been released from detention." : "Your detention is over. You may go.");
    } else {
        // They're offline: let them out next time they join.
        state.pendingRelease = state.pendingRelease || {};
        state.pendingRelease[k] = d.returnTo || null;
        save();
    }
    return true;
}

// Countdown, leash and expiry. Time only counts down while the detainee is online.
let lastTick = Date.now();
setInterval(() => {
    const now = Date.now(), dt = now - lastTick;
    lastTick = now;
    const players = online();
    for (const k of Object.keys(state.active)) {
        const d = state.active[k];
        const p = players.find(x => who(x) === k);
        if (!p) { d.endsAt += dt; continue; } // paused while offline
        if (now >= d.endsAt) { endDetention(d.nick, null); continue; }
        const spot = state.spot, pos = posOf(p);
        if (spot && pos) {
            const far = pos.areaId !== spot.areaId ||
                Math.hypot(pos.x - spot.x, pos.y - spot.y, pos.z - spot.z) > SETTINGS.leashCm;
            if (far && (!d.lastPull || now - d.lastPull > 4000)) {
                d.lastPull = now;
                sendToSpot(p);
                if (d.warned !== true) { d.warned = true; say(p, "You can't leave detention until your time is up."); }
            }
        }
    }
    if (Object.keys(state.active).length) save();
}, 2000);

Events.on("loadingFinished", (player) => {
    const k = who(player);
    if (state.pendingRelease && k in state.pendingRelease) {
        const back = state.pendingRelease[k];
        delete state.pendingRelease[k];
        save();
        returnFrom(player, { returnTo: back });
        say(player, "Your detention ended while you were away.");
    }
    if (state.active[k]) {
        try { player.setFastTravelEnabled(false); } catch (_) {}
        setTimeout(() => { if (state.active[k]) sendToSpot(player); }, 1500);
    }
    pushStatus(player);
});

// ---------- the panel ----------
function panelData(viewer) {
    const staff = isStaffNick(viewer.nickname);
    const players = online().filter(p => p.id !== viewer.id).map(p => {
        const c = character(p.nickname);
        const r = roleOf(p.nickname);
        return {
            nick: p.nickname, name: c.name, house: c.house,
            role: isStaffNick(p.nickname) ? r : (isPrefectNick(p.nickname) ? "prefect" : "student"),
            detained: !!state.active[key(p.nickname)],
            protected: isStaffNick(p.nickname) || (!staff && isPrefectNick(p.nickname)),
        };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const active = Object.values(state.active).map(d => ({
        nick: d.nick, name: d.name, reason: d.reason, byName: d.byName, minutes: d.minutes,
        remainingMs: remainingMs(d), online: !!findOnline(d.nick),
    }));
    const me = character(viewer.nickname);
    return {
        me: { name: me.name, role: staff ? roleOf(viewer.nickname) : "prefect", staff },
        spotSet: !!state.spot,
        maxMinutes: staff ? SETTINGS.staffMaxMinutes : SETTINGS.prefectMaxMinutes,
        durations: SETTINGS.durations.filter(m => m <= (staff ? SETTINGS.staffMaxMinutes : SETTINGS.prefectMaxMinutes)),
        players, active, log: state.log.slice(0, 30),
    };
}

Events.onClient("academy:detention:panel", (player) => {
    if (!canUse(player)) { send(player, "academy:detention:denied", {}); say(player, "Only prefects, professors and staff can open the Detention Panel."); return; }
    send(player, "academy:detention:data", panelData(player));
});

Events.onClient("academy:detention:assign", (player, data) => {
    data = data || {};
    if (!canUse(player)) return;
    const fail = (m) => send(player, "academy:detention:result", { ok: false, message: m });
    if (!state.spot) return fail("No detention room set yet. A staff member must stand in it and type /setdetention.");
    const target = findOnline(data.nick);
    if (!target) return fail("That player isn't online.");
    if (target.id === player.id) return fail("You can't give yourself detention.");
    const staff = isStaffNick(player.nickname);
    if (isStaffNick(target.nickname)) return fail("You can't give staff detention.");
    if (!staff && isPrefectNick(target.nickname)) return fail("Only staff can give a prefect detention.");
    const max = staff ? SETTINGS.staffMaxMinutes : SETTINGS.prefectMaxMinutes;
    const minutes = Math.round(Number(data.minutes));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > max) return fail("Choose between 1 and " + max + " minutes.");
    const reason = String(data.reason || "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (reason.length < 3) return fail("Please give a reason.");
    startDetention(player, target, minutes, reason);
    send(player, "academy:detention:result", { ok: true, message: character(target.nickname).name + " has been sent to detention." });
    send(player, "academy:detention:data", panelData(player));
});

Events.onClient("academy:detention:release", (player, data) => {
    data = data || {};
    if (!canUse(player)) return;
    const d = state.active[key(data.nick)];
    if (!d) return;
    if (!isStaffNick(player.nickname) && key(d.by) !== who(player)) {
        send(player, "academy:detention:result", { ok: false, message: "Only staff, or the prefect who set it, can release this detention." });
        return;
    }
    endDetention(d.nick, player);
    send(player, "academy:detention:result", { ok: true, message: d.name + " has been released." });
    send(player, "academy:detention:data", panelData(player));
});

Events.onClient("academy:detention:status:request", (player) => pushStatus(player));

// ---------- staff commands ----------
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["setdetention", "prefect", "prefects"].includes(cmd)) return;
    if (!isStaffNick(player.nickname)) { say(player, "Only staff can use /" + cmd + "."); return; }
    const args = String(message || "").trim().split(/\s+/).slice(1);
    if (cmd === "setdetention") {
        const pos = posOf(player);
        if (!pos) { say(player, "Couldn't read your position. Try again."); return; }
        state.spot = pos; save();
        say(player, "Detention room set to where you're standing.");
        return;
    }
    if (cmd === "prefects") {
        say(player, state.prefects.length ? "Prefects: " + state.prefects.map(n => character(n).name + " (" + n + ")").join(", ") : "No prefects yet. Use /prefect <player>.");
        return;
    }
    const nick = args[0];
    if (!nick) { say(player, "Usage: /prefect <player> [on|off]"); return; }
    const k = key(findOnline(nick) ? findOnline(nick).nickname : nick);
    const turnOn = args[1] ? !/^(off|no|remove|0)$/i.test(args[1]) : !state.prefects.includes(k);
    state.prefects = state.prefects.filter(n => n !== k);
    if (turnOn) state.prefects.push(k);
    save();
    say(player, character(k).name + (turnOn ? " is now a prefect." : " is no longer a prefect."));
    const t = findOnline(k);
    if (t) say(t, turnOn ? "You've been made a prefect. Press F5 to open the Detention Panel." : "You're no longer a prefect.");
});

console.log("[academy-detention] Loaded: " + state.prefects.length + " prefects, " + Object.keys(state.active).length + " active detentions, room " + (state.spot ? "set" : "NOT set (/setdetention)") + ".");

// ===== DETENTION ROOM DOOR =====
// Unlocked normally (no Alohomora needed); locked shut while anyone is serving detention.
// Staff: stand next to the door and type /setdetentiondoor. Staff can still open it with Alohomora.
let doorApplied = null;
function applyDetentionDoor(force) {
    const d = state.door;
    if (!d || !d.selector) return;
    const want = Object.keys(state.active).length > 0 ? "locked" : "open";
    if (!force && want === doorApplied) return;
    try {
        if (want === "locked") Doors.set(d.selector, { locked: true, open: false, lockLevel: null });
        else Doors.set(d.selector, { locked: false, open: null, lockLevel: null });
        doorApplied = want;
        console.log("[academy-detention] Detention door " + want + ".");
    } catch (error) { console.error("[academy-detention] Door error:", error.message); }
}
setInterval(() => applyDetentionDoor(false), 2000);
setTimeout(() => applyDetentionDoor(true), 3000);

Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (cmd !== "setdetentiondoor" && cmd !== "cleardetentiondoor") return;
    if (!isStaffNick(player.nickname)) { say(player, "Only staff can use /" + cmd + "."); return; }
    if (cmd === "cleardetentiondoor") {
        if (state.door && state.door.selector) { try { Doors.clear(state.door.selector); } catch (_) {} }
        state.door = null; doorApplied = null; save();
        say(player, "Detention door released back to the game.");
        return;
    }
    say(player, "Looking for the nearest door…");
    try { player.emit("academy:detention:finddoor", "{}"); } catch (_) {}
});

Events.onClient("academy:detention:door", (player, data) => {
    if (!isStaffNick(player.nickname)) return;
    const doors = Array.isArray(data && data.doors) ? data.doors : [];
    const door = doors[0];
    if (!door) { say(player, "No door found within 6 m. Stand right next to the detention room door and try again."); return; }
    const selector = String(door.id || door.path || door.name || "");
    if (!selector) { say(player, "That door has no usable name."); return; }
    if (state.door && state.door.selector && state.door.selector !== selector) { try { Doors.clear(state.door.selector); } catch (_) {} }
    state.door = { selector, name: String(door.name || "") };
    save();
    doorApplied = null;
    applyDetentionDoor(true);
    say(player, "Detention door set (" + (door.name || selector) + ", " + door.dist + " cm away). It's unlocked now and will lock whenever someone is in detention.");
    console.log("[academy-detention] Door set: " + selector);
});

// Staff can still let themselves in with Alohomora; it locks again 10 seconds later.
Events.on("doorUnlockRequest", (player, door) => {
    if (!state.door || !door) return;
    const sel = state.door.selector;
    if (door.selector !== sel && door.id !== sel) return;
    if (!isStaffNick(player.nickname)) { say(player, "The detention room is locked."); return; }
    try { Doors.allowUnlock(player, door.selector); } catch (_) {}
    setTimeout(() => applyDetentionDoor(true), 10000);
});
// ===== HOUSE POINTS =====
// Prefects and staff award or take points from the Detention Panel. Totals: data/housepoints.json
// Staff: /housepoints (standings), /addpoints <house> <amount> [reason], /resetpoints confirm
const HP_FILE = path.join(DATA, "housepoints.json");
const HP_HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
const HP_SETTINGS = { prefectMax: 10, staffMax: 50, prefectCooldownMs: 15000, logSize: 80 };
const hp = Object.assign({ totals: { Gryffindor: 0, Hufflepuff: 0, Ravenclaw: 0, Slytherin: 0 }, log: [], since: new Date().toISOString() }, readJson(HP_FILE, {}));
let hpDirty = false;
const hpLast = new Map();
setInterval(() => {
    if (!hpDirty) return;
    hpDirty = false;
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(HP_FILE + ".tmp", JSON.stringify(hp, null, 1)); fs.renameSync(HP_FILE + ".tmp", HP_FILE); }
    catch (error) { console.error("[academy-detention] House points save failed:", error.message); }
}, 3000);

function hpStandings() {
    return HP_HOUSES.map(h => ({ house: h, points: Number(hp.totals[h]) || 0 })).sort((a, b) => b.points - a.points);
}
function hpApply(house, amount, entry) {
    hp.totals[house] = (Number(hp.totals[house]) || 0) + amount;
    hp.log.unshift(Object.assign({ at: new Date().toISOString(), house, amount }, entry));
    hp.log = hp.log.slice(0, HP_SETTINGS.logSize);
    hpDirty = true;
    try { Events.emit("academy:housepoints:changed", JSON.stringify(hpStandings())); } catch (_) {}
}

Events.onClient("academy:detention:points", (player, data) => {
    data = data || {};
    if (!canUse(player)) return;
    const fail = (m) => send(player, "academy:detention:result", { ok: false, message: m });
    const staff = isStaffNick(player.nickname);
    const target = findOnline(data.nick);
    if (!target) return fail("That player isn't online.");
    if (target.id === player.id) return fail("You can't award points to yourself.");
    const c = character(target.nickname);
    if (!c.house || !HP_HOUSES.includes(c.house)) return fail(c.name + " hasn't been sorted into a house yet.");
    const max = staff ? HP_SETTINGS.staffMax : HP_SETTINGS.prefectMax;
    const amount = Math.round(Number(data.amount));
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > max) return fail("Choose between 1 and " + max + " points.");
    const reason = String(data.reason || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (reason.length < 3) return fail("Please give a reason.");
    if (!staff && Date.now() - (hpLast.get(player.id) || 0) < HP_SETTINGS.prefectCooldownMs) return fail("Wait a few seconds before changing points again.");
    hpLast.set(player.id, Date.now());
    const by = character(player.nickname).name;
    hpApply(c.house, amount, { target: c.name, targetNick: target.nickname, by, byNick: player.nickname, reason });
    addLog({ type: "points", target: c.name, by, amount, house: c.house, reason });
    const words = (amount > 0 ? amount + " points to " : Math.abs(amount) + " points from ") + c.house;
    try { target.sendChat("[House Points] " + by + (amount > 0 ? " awarded " : " took ") + words + " because of you: " + reason); } catch (_) {}
    send(player, "academy:detention:result", { ok: true, message: (amount > 0 ? "Awarded " : "Took ") + words + "." });
    send(player, "academy:detention:data", panelData(player));
    console.log("[academy-detention] " + player.nickname + " " + (amount > 0 ? "+" : "") + amount + " " + c.house + " (" + target.nickname + "): " + reason);
});

// Add house points to the panel's data.
const panelDataWithoutPoints = panelData;
panelData = function (viewer) {
    const d = panelDataWithoutPoints(viewer);
    const staff = isStaffNick(viewer.nickname);
    const max = staff ? HP_SETTINGS.staffMax : HP_SETTINGS.prefectMax;
    d.housePoints = {
        standings: hpStandings(),
        amounts: staff ? [5, 10, 20, 50] : [1, 5, 10],
        max,
    };
    return d;
};

Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["housepoints", "addpoints", "resetpoints"].includes(cmd)) return;
    const args = String(message || "").trim().split(/\s+/).slice(1);
    if (cmd === "housepoints") {
        say(player, "House Cup: " + hpStandings().map(s => s.house + " " + s.points).join(" · "));
        return;
    }
    if (!isStaffNick(player.nickname)) { say(player, "Only staff can use /" + cmd + "."); return; }
    if (cmd === "resetpoints") {
        if (args[0] !== "confirm") { say(player, "This sets every house back to 0. Type /resetpoints confirm to do it."); return; }
        hp.totals = { Gryffindor: 0, Hufflepuff: 0, Ravenclaw: 0, Slytherin: 0 };
        hp.log = []; hp.since = new Date().toISOString(); hpDirty = true;
        say(player, "House points reset for a new term.");
        return;
    }
    const house = HP_HOUSES.find(h => h.toLowerCase().startsWith(String(args[0] || "").toLowerCase()) && args[0]);
    const amount = parseInt(args[1], 10);
    if (!house || !Number.isFinite(amount) || amount === 0) { say(player, "Usage: /addpoints <house> <amount> [reason]  (use a minus number to take points)"); return; }
    const reason = args.slice(2).join(" ").trim() || "Staff adjustment";
    const by = character(player.nickname).name;
    hpApply(house, amount, { target: null, by, byNick: player.nickname, reason });
    addLog({ type: "points", target: house, by, amount, house, reason });
    say(player, (amount > 0 ? "Added " : "Removed ") + Math.abs(amount) + " points " + (amount > 0 ? "to " : "from ") + house + ".");
});

// ===== HOUSE POINTS IN THE PROFESSOR PANEL (F7) =====
function hpPanelData() {
    const students = online().map(p => { const c = character(p.nickname); return { nick: p.nickname, name: c.name, house: c.house }; })
        .filter(s => s.house && HP_HOUSES.includes(s.house)).sort((a, b) => a.name.localeCompare(b.name));
    return { standings: hpStandings(), log: hp.log.slice(0, 30), students, max: HP_SETTINGS.staffMax, since: hp.since };
}
Events.onClient("academy:housepoints:request", (player) => {
    if (!isStaffNick(player.nickname)) return;
    send(player, "academy:housepoints:data", hpPanelData());
});
Events.onClient("academy:housepoints:award", (player, data) => {
    if (!isStaffNick(player.nickname)) return;
    if (typeof data === "string") { try { data = JSON.parse(data); } catch (_) { data = {}; } }
    data = data || {};
    const notice = (m) => send(player, "academy:notice", { message: m });
    const amount = Math.round(Number(data.amount));
    if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > HP_SETTINGS.staffMax) return notice("Choose between 1 and " + HP_SETTINGS.staffMax + " points.");
    const reason = String(data.reason || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (reason.length < 3) return notice("Please give a reason.");
    let house = HP_HOUSES.includes(data.house) ? data.house : null, target = null, c = null;
    if (data.nick) {
        target = findOnline(data.nick);
        c = character(data.nick);
        if (!c.house || !HP_HOUSES.includes(c.house)) return notice(c.name + " hasn't been sorted into a house yet.");
        house = c.house;
    }
    if (!house) return notice("Choose a house or a student.");
    const by = character(player.nickname).name;
    hpApply(house, amount, { target: c ? c.name : null, targetNick: c ? data.nick : null, by, byNick: player.nickname, reason });
    addLog({ type: "points", target: c ? c.name : house, by, amount, house, reason });
    const words = (amount > 0 ? amount + " points to " : Math.abs(amount) + " points from ") + house;
    if (target) { try { target.sendChat("[House Points] " + by + (amount > 0 ? " awarded " : " took ") + words + " because of you: " + reason); } catch (_) {} }
    notice((amount > 0 ? "Awarded " : "Took ") + words + ".");
    send(player, "academy:housepoints:data", hpPanelData());
    console.log("[academy-detention] F7 " + player.nickname + " " + (amount > 0 ? "+" : "") + amount + " " + house + (c ? " (" + data.nick + ")" : "") + ": " + reason);
});


// ===== INCARCEROUS_V1: the detention spell =====
// Staff and prefects cast Incarcerous from the spell wheel at a student: ropes bind them where they stand,
// and the caster picks 5-120 minutes (prefects up to their own limit) and a reason.
const INC = { range: 2500, maxBindMs: 90000, quickReasons: ["Out of bounds after curfew", "Disrupting a lesson", "Duelling in the corridors", "Disrespecting a professor", "Breaking school rules", "Bullying another student"] };
const incBinds = new Map();   // target nick -> { by, byId, until }
let incFx = undefined;
function incFxPath() {
    if (incFx !== undefined) return incFx;
    let list = []; try { list = Fx.catalog() || []; } catch (_) {}
    const text = (e) => [e.name, e.category, e.path].join(" ");
    const hit = [/incarcer|rope|bind|bound|entangl/i, /petrif|arresto|stun|levioso/i, /impact|hit|spark/i].map(re => list.find(e => re.test(text(e)))).find(Boolean);
    incFx = hit ? hit.path : null;
    return incFx;
}
let incSeq = 0, incBolt = undefined;
function incBoltPath() {
    if (incBolt !== undefined) return incBolt;
    let list = []; try { list = Fx.catalog() || []; } catch (_) {}
    const text = (e) => [e.name, e.category, e.path].join(" ");
    const hit = [/bolt|projectile|beam|trail|missile/i, /spark|glow|magic/i].map(re => list.find(e => re.test(text(e)))).find(Boolean);
    incBolt = hit ? hit.path : null; return incBolt;
}
// a streak of light from the caster's wand to the student
function incStreak(caster, target) {
    const p = incBoltPath(); if (!p) return;
    let a, b; try { a = caster.position; b = target.position; } catch (_) { return; }
    let map; try { map = caster.location().areaId; } catch (_) {}
    for (let i = 1; i <= 7; i++) setTimeout(() => {
        const t = i / 7;
        try { const fx = Fx.create("academy-detention:incbolt:" + (++incSeq), p, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + 40 + (b.z - a.z) * t, scale: 0.6, ttl: 1.2 });
            if (fx && fx.setVirtualWorld && map) fx.setVirtualWorld(caster.virtualWorld || 0, map); } catch (_) {}
    }, i * 45);
}
function incPlayFx(target) {
    const p = incFxPath(); if (!p) return;
    try { const pos = target.position; const fx = Fx.create("academy-detention:incarc:" + (++incSeq), p, { x: pos.x, y: pos.y, z: pos.z + 20, scale: 1.2, ttl: 5 });
        let map; try { map = target.location().areaId; } catch (_) {}
        if (fx && fx.setVirtualWorld && map) fx.setVirtualWorld(target.virtualWorld || 0, map); } catch (_) {}
}
function incNear(player, text) {
    for (const o of online()) { try { const a = o.position, b = player.position; if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= 2500) o.emit("academy:chat:local", text); } catch (_) {} }
}
// three glowing rings around the frozen student, seen by everyone
function incRings(target, on) {
    const d = JSON.stringify({ entity: target.id, on: !!on });
    for (const o of online()) { try { o.emit("academy:incarcerous:rings", d); } catch (_) {} }
}
function incRelease(nick, msg) {
    const k = key(nick), b = incBinds.get(k); if (!b) return;
    incBinds.delete(k);
    const t = findOnline(k); if (t) { incRings(t, false); send(t, "academy:incarcerous:free", {}); if (msg) say(t, msg); }
}
function incMax(p) { return isStaffNick(p.nickname) ? 120 : SETTINGS.prefectMaxMinutes; }
// ---- INCSPELL_V1: Incarcerous is a real spell on the spell wheel (staff + prefects only) ----
let INC_SPELL = null;                       // { id, lock } once defined
const INC_BASES = ["Stupefy", "Glacius", "Levioso", "Depulso"];
(function incDefine() {
    if (typeof Spells === "undefined" || !Spells.define) { console.log("[academy-detention] this server has no Spells.define - using the chat incantation instead"); return; }
    try { if (Spells.get && Spells.get("Incarcerous")) Spells.remove("Incarcerous"); } catch (_) {}
    for (const base of INC_BASES) {
        try {
            const info = Spells.define({ id: "Incarcerous", base, name: "Incarcerous",
                description: "Conjures ropes that bind a student where they stand, so a member of staff or a prefect can send them to detention.",
                incantation: "none", stats: { damage: 0, objectDamage: 0, cooldown: 4, range: 2500 } });
            INC_SPELL = { id: (info && info.id) || "Incarcerous", lock: (info && info.lock) || "Spell_Incarcerous", base };
            console.log("[academy-detention] Incarcerous spell defined (looks like " + base + ")"); break;
        } catch (e) { console.log("[academy-detention] Incarcerous with base " + base + " failed: " + (e && e.message || e)); }
    }
})();
// tell each player's spell wheel whether they may have it (hogwarts-rp applies it with its own spell policy)
const incGranted = new Map();   // player id -> "nick|yes/no"
function incSyncSpell(p, force) {
    if (!INC_SPELL) return;
    let ok = false; try { ok = !!canUse(p); } catch (_) {}
    const tag = (p.nickname || "") + "|" + ok;
    if (!force && incGranted.get(p.id) === tag) return;
    incGranted.set(p.id, tag);
    try { p.emit("academy:spells:extra", JSON.stringify({ from: "incarcerous", grant: ok ? [INC_SPELL.lock] : [], revoke: ok ? [] : [INC_SPELL.lock] })); } catch (_) {}
}
let incTick = 0;
setInterval(() => { incTick++; for (const p of online()) incSyncSpell(p, incTick % 12 === 0); }, 5000);
Events.onClient("academy:spells:extra:ask", (player) => incSyncSpell(player, true));
const incLastCast = new Map();
function incTrigger(player) {
    if (!canUse(player)) return;
    if (Date.now() - (incLastCast.get(player.id) || 0) < 1500) return;
    incLastCast.set(player.id, Date.now());
    if (!state.spot) { say(player, "No detention room set yet. A staff member must stand in it and type /setdetention."); return; }
    send(player, "academy:incarcerous:aim", {});
}
const incIsMine = (spell) => { const t = typeof spell === "string" ? spell : [spell && spell.id, spell && spell.name, spell && spell.path].join(" "); return /incarcerous/i.test(String(t || "")); };
Events.on("playerSpellCast", (player, spell) => { try { if (incIsMine(spell)) setTimeout(() => incTrigger(player), 250); } catch (_) {} });
Events.onClient("academy:incarcerous:fired", (player) => setTimeout(() => incTrigger(player), 250));
// backup only if the spell could not be made: say the word in chat
const INC_WORD = /\bincarc[ae]r[ou]+s\b|\bincararus\b/i;
Events.on("chatMessage", (player, message) => { if (!INC_SPELL && INC_WORD.test(String(message || ""))) incTrigger(player); });
const incLastResolve = new Map();
Events.onClient("academy:incarcerous:cast", (player, raw) => {
    if (!canUse(player)) return;
    if (Date.now() - (incLastResolve.get(player.id) || 0) < 1200) return;
    incLastResolve.set(player.id, Date.now());
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) { return; }
    const R = Math.PI / 180, s = { x: +d.x, y: +d.y, z: +d.z }, pi = +d.pitch * R, ya = +d.yaw * R;
    if (![s.x, s.y, s.z, pi, ya].every(Number.isFinite)) return;
    const f = { x: Math.cos(pi) * Math.cos(ya), y: Math.cos(pi) * Math.sin(ya), z: Math.sin(pi) };
    let best = null, bestScore = 1e9;
    for (const o of online()) {
        if (o.id === player.id) continue;
        let p; try { p = o.position; } catch (_) { continue; }
        const v = { x: p.x - s.x, y: p.y - s.y, z: p.z - s.z }, along = v.x * f.x + v.y * f.y + v.z * f.z;
        if (along < 50 || along > INC.range) continue;
        const off = Math.hypot(v.x - f.x * along, v.y - f.y * along, v.z - f.z * along);
        if (off > 140 + along * 0.06) continue;
        const score = off + along * 0.05;
        if (score < bestScore) { bestScore = score; best = o; }
    }
    if (!best) { say(player, "The ropes fly past and hit nothing. Aim straight at the student and cast again."); return; }
    const staff = isStaffNick(player.nickname);
    if (isStaffNick(best.nickname)) { say(player, "The ropes dissolve before they reach a member of staff."); return; }
    if (!staff && isPrefectNick(best.nickname)) { say(player, "Only staff can bind a prefect."); return; }
    if (state.active[key(best.nickname)]) { say(player, character(best.nickname).name + " is already in detention."); return; }
    const me = character(player.nickname), them = character(best.nickname);
    incBinds.set(key(best.nickname), { by: me.name, byId: player.id, until: Date.now() + INC.maxBindMs });
    incStreak(player, best);
    setTimeout(() => incPlayFx(best), 380);
    send(best, "academy:incarcerous:bound", { by: me.name });
    incRings(best, true);
    incNear(player, "* " + me.name + " casts Incarcerous! Ropes lash around " + them.name + ".");
    const max = incMax(player);
    send(player, "academy:incarcerous:open", { nick: best.nickname, name: them.name, house: them.house || "", max, min: 5,
        presets: [5, 10, 15, 30, 45, 60, 90, 120].filter(m => m <= max), reasons: INC.quickReasons });
});
Events.onClient("academy:incarcerous:send", (player, raw) => {
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) { return; }
    d = d || {};
    const fail = (m) => send(player, "academy:incarcerous:result", { ok: false, message: m });
    if (!canUse(player)) return;
    const k = key(d.nick), b = incBinds.get(k);
    if (!b || b.byId !== player.id) return fail("The ropes have already fallen away. Cast again.");
    const target = findOnline(k); if (!target) { incBinds.delete(k); return fail("They're no longer here."); }
    const max = incMax(player), minutes = Math.round(Number(d.minutes));
    if (!Number.isFinite(minutes) || minutes < 5 || minutes > max) return fail("Choose between 5 and " + max + " minutes.");
    const reason = String(d.reason || "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (reason.length < 3) return fail("Please give a reason.");
    incBinds.delete(k); incRings(target, false); send(target, "academy:incarcerous:free", {});
    startDetention(player, target, minutes, reason);
    incNear(player, "* " + character(player.nickname).name + " sends " + character(target.nickname).name + " to detention for " + minutes + " minutes.");
    send(player, "academy:incarcerous:result", { ok: true, message: character(target.nickname).name + " has been sent to detention for " + minutes + " minutes." });
});
Events.onClient("academy:incarcerous:cancel", (player, raw) => {
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) {}
    const k = key(d && d.nick), b = incBinds.get(k);
    if (b && b.byId === player.id) { incRelease(k, "The ropes loosen and fall away."); incNear(player, "* The ropes around " + character(k).name + " fall away."); }
});
setInterval(() => {
    for (const [k, b] of incBinds) {
        const caster = online().find(p => p.id === b.byId);
        if (Date.now() > b.until || !caster) incRelease(k, "The ropes loosen and fall away.");
    }
}, 2000);
console.log("[academy-detention] Incarcerous ready.");
// ===== /INCARCEROUS_V1 =====
