// academy-clock: the school clock. CLOCK6X_V1
// The in-game clock runs 6x faster than real time: every timetable period is 3 in-game hours and lasts exactly 30 real minutes,
// and a whole in-game day takes 4 real hours.
// The clock is pinned to real time (an "anchor"), so it never drifts, every player sees the same time, and after a restart
// or downtime it carries on exactly where the timetable says it should be.
// Staff: /clock shows the time; /clock set 06:00 moves the clock (the timetable follows from there).
"use strict";
const fs = require("fs"), path = require("path");
const RATE = 0.1;                          // in-game minutes per real second (6x real time)
const FILE = path.join(__dirname, "..", "data", "clock.json");
const RES = path.join(__dirname, "..", "..");
const readJson = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } };
const pad = (n) => String(n).padStart(2, "0");

function addDays(base, n) {
    const d = new Date(0); d.setUTCFullYear(Number(base.year) || 0, (Number(base.month) || 1) - 1, (Number(base.day) || 1) + n);
    return { day: d.getUTCDate(), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
}
let anchor = null;   // { ms, total (in-game minutes since base date 00:00), base: {day,month,year} }
function saveAnchor() {
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify({ anchor, savedAt: new Date().toISOString() })); fs.renameSync(FILE + ".tmp", FILE); }
    catch (e) { console.error("[academy-clock] Could not save clock:", e.message); }
}
function target() {
    const total = anchor.total + (Date.now() - anchor.ms) / 1000 * RATE;
    const days = Math.floor(total / 1440), m = total - days * 1440;
    return Object.assign({ minutes: m, hour: Math.floor(m / 60), minute: Math.floor(m % 60), second: Math.floor((m * 60) % 60) }, addDays(anchor.base, days));
}
function apply(force) {
    const t = target();
    const now = (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0) + (Number(World.second) || 0) / 60;
    let drift = Math.abs(now - t.minutes); drift = Math.min(drift, 1440 - drift);
    try { if (force || Number(World.day) !== t.day || Number(World.month) !== t.month) World.setDate(t.day, t.month, t.year); } catch (_) {}
    if (force || drift > 0.5) { try { World.setTime(t.hour, t.minute, t.second); } catch (e) { console.error("[academy-clock] setTime:", e.message); } }
}

// start up: use the saved anchor, or turn the old saved time into one
(function start() {
    const saved = readJson(FILE, null);
    if (saved && saved.anchor && Number.isFinite(saved.anchor.ms)) anchor = saved.anchor;
    else {
        const h = saved && Number.isFinite(saved.hour) ? saved.hour : (Number(World.hour) || 6);
        const mi = saved && Number.isFinite(saved.minute) ? saved.minute : (Number(World.minute) || 0);
        const base = saved && Number.isFinite(saved.day) ? { day: saved.day, month: saved.month, year: Number(saved.year) || 0 } : { day: Number(World.day) || 1, month: Number(World.month) || 9, year: Number(World.year) || 0 };
        anchor = { ms: Date.now(), total: h * 60 + mi, base };
        saveAnchor();
    }
    try { World.setTimeScale(RATE); } catch (e) { console.error("[academy-clock] setTimeScale:", e.message); }
    apply(true);
    const t = target();
    console.log("[academy-clock] 6x school clock: " + pad(t.hour) + ":" + pad(t.minute) + " on " + t.day + "/" + t.month + " (every period lasts 30 real minutes).");
})();
setInterval(() => { try { if (Math.abs(Number(World.timeScale) - RATE) > 1e-6) World.setTimeScale(RATE); } catch (_) {} apply(false); }, 15000);

// staff command
function isStaff(player) {
    const k = String(player.nickname || "").trim().toLowerCase();
    for (const f of [path.join(RES, "academy-ui", "data", "permissions.json"), path.join(RES, "academy-management", "data", "permissions.json")]) if ((readJson(f, {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(RES, "academy-ui", "data", "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(Admin|Gamemaster|Headmaster|Deputy Headmaster)$/i.test(r)));
}
Events.on("chatCommand", (player, message, command) => {
    if (String(command || "").toLowerCase() !== "clock") return;
    const say = (t) => { try { player.sendChat("[Clock] " + t); } catch (_) {} };
    const a = String(message || "").trim().split(/\s+/).slice(1);
    const t = target();
    if (String(a[0] || "").toLowerCase() === "set") {
        if (!isStaff(player)) return say("Only staff can move the clock.");
        const m = /^(\d{1,2}):(\d{2})$/.exec(a[1] || "");
        if (!m || +m[1] > 23 || +m[2] > 59) return say("Use /clock set 06:00");
        anchor = { ms: Date.now(), total: +m[1] * 60 + +m[2], base: { day: t.day, month: t.month, year: t.year } };
        saveAnchor(); apply(true);
        console.log("[academy-clock] " + player.nickname + " set the clock to " + a[1]);
        return say("Clock set to " + a[1] + ". Every period lasts 30 real minutes from here.");
    }
    say("It's " + pad(t.hour) + ":" + pad(t.minute) + " on " + t.day + "/" + t.month + ". The clock runs 6x real time: each period lasts 30 real minutes.");
});
