// academy-teleport: staff teleports. /tp <name>, /bring <name>, /send <name> <name>, /back
// Names: account name or part of a character's name. Also used by the admin menu (academy:tp:* events).
"use strict";
const fs = require("fs"), path = require("path");
const RES = path.join(__dirname, "..", "..");
const UI_DATA = path.join(RES, "academy-ui", "data"), CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const key = (n) => String(n || "").trim().toLowerCase();
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } };
const say = (p, t) => { try { p.sendChat("[Teleport] " + t); } catch (_) {} };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
function isStaff(p) {
    const k = key(p.nickname);
    if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function charName(p) { const c = readJson(path.join(CHAR_DIR, key(p.nickname).replace(/[^a-z0-9_-]/g, "") + ".json"), {}) || {}; return ((c.first || "") + " " + (c.last || "")).trim(); }
function find(q) {
    q = key(q); if (!q) return null;
    const all = online();
    return all.find(p => key(p.nickname) === q) || all.find(p => key(charName(p)) === q)
        || all.find(p => key(p.nickname).startsWith(q)) || all.find(p => key(charName(p)).split(" ").some(w => w.startsWith(q))) || null;
}
const label = (p) => { const n = charName(p); return n ? n + " (" + p.nickname + ")" : p.nickname; };
function where(p) { try { const q = p.position; return q && Number.isFinite(q.x) ? { x: q.x, y: q.y, z: q.z } : null; } catch (_) { return null; } }
let method = null, logged = false;
function moveTo(p, pos) {
    if (!logged) { logged = true; try { const k = new Set(); let o = p; while (o && o !== Object.prototype) { Object.getOwnPropertyNames(o).forEach(x => k.add(x)); o = Object.getPrototypeOf(o); } console.log("[academy-teleport] player has: " + [...k].filter(x => /pos|tele|spawn|loc|move|world/i.test(x)).join(", ")); } catch (_) {} }
    const tries = { teleport: () => p.teleport(pos.x, pos.y, pos.z), setPosition: () => p.setPosition(pos), position: () => { p.position = pos; } };
    const order = method ? [method, ...Object.keys(tries).filter(m => m !== method)] : Object.keys(tries);
    for (const m of order) {
        if (m !== "position" && typeof p[m] !== "function") continue;
        try { tries[m](); if (method !== m) { method = m; console.log("[academy-teleport] using player." + m); } return true; } catch (e) { console.log("[academy-teleport] " + m + " failed: " + e.message); }
    }
    return false;
}
const backs = new Map();   // player id -> position before their last teleport
function teleport(who, to, by) {
    const dest = where(to), from = where(who);
    if (!dest) { if (by) say(by, "Couldn't find where " + label(to) + " is."); return false; }
    const pos = { x: dest.x + 120, y: dest.y, z: dest.z + 20 };   // beside them, not inside them
    try { const vw = to.virtualWorld; if (vw !== undefined && who.virtualWorld !== vw && typeof who.setVirtualWorld === "function") who.setVirtualWorld(vw); } catch (_) {}   // same copy of the world as them
    if (!moveTo(who, pos)) { if (by) say(by, "The server wouldn't move " + label(who) + " (see the log)."); return false; }
    if (from) backs.set(who.id, from);
    console.log("[academy-teleport] " + (by ? by.nickname : "?") + ": " + who.nickname + " -> " + to.nickname);
    return true;
}
function handle(player, cmd, args) {
    if (!isStaff(player)) { say(player, "Only staff can teleport."); return; }
    if (cmd === "tp") {
        const t = find(args[0]); if (!t) { say(player, "No one online called \"" + (args[0] || "") + "\"."); return; }
        if (t === player) { say(player, "You're already there."); return; }
        if (teleport(player, t, player)) say(player, "Teleported to " + label(t) + ". /back to return.");
    } else if (cmd === "bring") {
        const t = find(args[0]); if (!t) { say(player, "No one online called \"" + (args[0] || "") + "\"."); return; }
        if (t === player) { say(player, "You can't bring yourself."); return; }
        if (teleport(t, player, player)) { say(player, "Brought " + label(t) + " to you. /back " + t.nickname + " sends them back."); say(t, "A member of staff brought you to them."); }
    } else if (cmd === "send") {
        const a = find(args[0]), b = find(args[1]);
        if (!a || !b) { say(player, "Use /send <who> <to whom> (both online)."); return; }
        if (teleport(a, b, player)) { say(player, "Sent " + label(a) + " to " + label(b) + "."); say(a, "A member of staff moved you to " + label(b) + "."); }
    } else if (cmd === "back") {
        const t = args[0] ? find(args[0]) : player; if (!t) { say(player, "No one online called \"" + args[0] + "\"."); return; }
        const pos = backs.get(t.id); if (!pos) { say(player, (t === player ? "You haven't" : label(t) + " hasn't") + " been teleported."); return; }
        if (moveTo(t, pos)) { backs.delete(t.id); say(player, t === player ? "Back where you were." : label(t) + " is back where they were."); if (t !== player) say(t, "A member of staff returned you to where you were."); }
    }
}
Events.on("chatCommand", (player, message, command) => {
    const cmd = key(command); if (!["tp", "bring", "send", "back"].includes(cmd)) return;
    handle(player, cmd, String(message || "").trim().split(/\s+/).slice(1));
});
// For the admin menu: Events.emitServer("academy:tp", { action: "tp"|"bring"|"back", name })
Events.onClient("academy:tp", (player, raw) => {
    let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; }
    if (d && ["tp", "bring", "back", "send"].includes(d.action)) handle(player, d.action, [d.name, d.to].filter(Boolean));
});
Events.on("playerDisconnect", (p) => backs.delete(p.id));
console.log("[academy-teleport] Ready: /tp /bring /send /back");

// CLEARINV_V1: staff - /clearinv <name> confirm (keeps worn clothes) | /clearinv <name> all confirm | /restoreinv <name>
const INV_BACKUPS = path.join(__dirname, "..", "data", "inventory-backups");
Events.on("chatCommand", (player, message, command) => {
    const cmd = key(command); if (cmd !== "clearinv" && cmd !== "restoreinv") return;
    if (!isStaff(player)) { say(player, "Only staff can do that."); return; }
    const a = String(message || "").trim().split(/\s+/).filter(Boolean); if (a.length && key(a[0].replace(/^\//, "")) === cmd) a.shift();
    const t = find(a[0]); if (!t) { say(player, "No one online called \"" + (a[0] || "") + "\". They need to be online."); return; }
    const file = path.join(INV_BACKUPS, key(t.nickname) + ".json");
    if (cmd === "restoreinv") {
        let rows; try { rows = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { say(player, "No backup for " + label(t) + "."); return; }
        try { t.inventory.replace(rows, (e) => say(player, e ? "Restore failed (" + (e.code || e.message) + ")." : label(t) + "'s inventory is back as it was.")); } catch (e) { say(player, "Restore failed."); }
        return;
    }
    const all = a.map(key).includes("all");
    if (!a.map(key).includes("confirm")) { say(player, "This empties " + label(t) + "'s whole bag" + (all ? " including what they're wearing" : " (worn clothes kept)") + ". Type /clearinv " + t.nickname + (all ? " all" : "") + " confirm"); return; }
    let rows = []; try { rows = t.inventory.list() || []; } catch (e) { say(player, "Couldn't read their inventory."); return; }
    try { fs.mkdirSync(INV_BACKUPS, { recursive: true }); fs.writeFileSync(file, JSON.stringify(rows)); } catch (e) { say(player, "Couldn't save a backup - nothing removed."); return; }
    const keep = all ? [] : rows.filter(r => r.kind === "gear" && r.equipped);
    try {
        t.inventory.replace(keep, (e) => {
            if (e) { say(player, "Couldn't clear it (" + (e.code || e.message) + ")."); return; }
            console.log("[academy-teleport] " + player.nickname + " cleared " + t.nickname + "'s inventory (" + (rows.length - keep.length) + " stacks removed, backup saved)");
            say(player, "Cleared " + label(t) + "'s inventory: " + (rows.length - keep.length) + " stacks removed" + (keep.length ? ", " + keep.length + " worn piece(s) kept" : "") + ". /restoreinv " + t.nickname + " undoes it.");
        });
    } catch (e) { say(player, "Couldn't clear it."); }
});

// ===== ADMIN_TP_V1: Teleport tab in the Admin Menu + /tpc X Y Z + /pos =====
function tpCoords(player, x, y, z) {
    x = Number(x); y = Number(y); z = Number(z);
    if (![x, y, z].every(Number.isFinite) || [x, y, z].some(v => Math.abs(v) > 5000000)) { say(player, "Those coordinates aren't valid. Use /tpc X Y Z"); return; }
    const from = where(player);
    if (!moveTo(player, { x, y, z })) { say(player, "The server wouldn't move you (see the log)."); return; }
    if (from) backs.set(player.id, from);
    console.log("[academy-teleport] " + player.nickname + " -> coords " + Math.round(x) + " " + Math.round(y) + " " + Math.round(z));
    say(player, "Teleported to " + Math.round(x) + ", " + Math.round(y) + ", " + Math.round(z) + ". /back to return.");
}
function tpWhere(player) {
    const p = where(player);
    say(player, p ? "You are at X " + p.x.toFixed(1) + "  Y " + p.y.toFixed(1) + "  Z " + p.z.toFixed(1) : "Couldn't read your position.");
}
Events.on("chatCommand", (player, message, command) => {
    const cmd = key(command); if (cmd !== "tpc" && cmd !== "pos") return;
    if (!isStaff(player)) { say(player, "Only staff can do that."); return; }
    const a = String(message || "").trim().split(/[\s,]+/).filter(Boolean);
    if (a.length && key(a[0].replace(/^\//, "")) === cmd) a.shift();
    if (cmd === "pos") tpWhere(player); else tpCoords(player, a[0], a[1], a[2]);
});
Events.onClient("academy:tp:admin", (player, raw) => {
    let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; }
    d = d || {};
    if (!isStaff(player)) { say(player, "Only staff can teleport."); return; }
    const act = String(d.action || "");
    if (act === "coords") tpCoords(player, d.x, d.y, d.z);
    else if (act === "whereami") tpWhere(player);
    else if (["tp", "bring", "back", "send"].includes(act)) handle(player, act, [String(d.name || "").slice(0, 64), String(d.to || "").slice(0, 64)].filter(Boolean));
});
console.log("[academy-teleport] Admin Menu teleport tab ready (+ /tpc /pos)");

// ===== NOCLIP_V1: staff noclip (/noclip and the Admin Menu button) =====
const noclipOn = new Set();
function setNoclip(player, on) {
    if (on && !isStaff(player)) { say(player, "Only staff can use noclip."); return; }
    try { player.emit("academy:noclip:set", JSON.stringify({ on: !!on })); }
    catch (e) { console.log("[academy-teleport] noclip emit failed: " + e.message); say(player, "Couldn't reach your game."); return; }
    if (on) noclipOn.add(player.id); else noclipOn.delete(player.id);
    console.log("[academy-teleport] " + player.nickname + " noclip " + (on ? "ON" : "OFF"));
    say(player, on ? "Noclip ON. W/A/S/D fly where you look, Space up, Ctrl down, Shift fast, Alt slow. /noclip again to land."
                   : "Noclip OFF. You've been put down on the ground below you.");
}
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "noclip") return;
    setNoclip(player, !noclipOn.has(player.id));
});
Events.onClient("academy:noclip:toggle", (player) => setNoclip(player, !noclipOn.has(player.id)));
Events.on("playerDisconnect", (p) => noclipOn.delete(p.id));
console.log("[academy-teleport] Noclip ready (/noclip)");
