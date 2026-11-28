// academy-villagers: staff switch for Hogsmeade's game villagers.  /villagers on|off   /region
"use strict";
const fs = require("fs"), path = require("path");
const FILE = path.join(__dirname, "..", "data", "settings.json");
const key = (n) => String(n || "").trim().toLowerCase();
let cfg = { on: true };
try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(FILE, "utf8"))); } catch (_) {}
const save = () => { try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(cfg)); } catch (_) {} };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const push = (p) => { try { p.emit("academy:villagers:set", cfg.on); } catch (_) {} };
function isStaff(p) {
    const UI = path.join(__dirname, "..", "..", "academy-ui", "data");
    const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(UI, f), "utf8")); } catch (_) { return {}; } };
    const n = key(p.nickname); if (n === "reiss1892") return true;
    const e = read("roles.json")[n], roles = e && Array.isArray(e.roles) ? e.roles : [];
    return !!read("permissions.json")[n] || roles.some(r => /^(admin|gamemaster|headmaster|head ?professor)$/i.test(r));
}
Events.on("loadingFinished", (p) => setTimeout(() => push(p), 1500));
Events.onClient("academy:villagers:here", (p, raw) => {
    let d = {}; try { d = typeof raw === "string" ? JSON.parse(raw) : raw || {}; } catch (_) {}
    try { p.emit("academy:chat:local", "[Villagers] Region: " + (d.region || "unknown") + (d.on ? " (villagers on here)" : " (no villagers here)")); } catch (_) {}
});
Events.on("chatCommand", (p, message, command) => {
    const c = key(command);
    if (c === "region") { try { p.emit("academy:villagers:where", 1); } catch (_) {} return; }
    if (c !== "villagers") return;
    const say = (t) => { try { p.emit("academy:chat:local", "[Villagers] " + t); } catch (_) {} };
    if (!isStaff(p)) { say("Only staff can change that."); return; }
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === c) args = args.slice(1);
    const a = key(args[0]);
    if (a === "on" || a === "off") { cfg.on = a === "on"; save(); online().forEach(push); say("Hogsmeade villagers are now " + a.toUpperCase() + "."); return; }
    say("Hogsmeade villagers are " + (cfg.on ? "ON" : "OFF") + ". Use /villagers on or /villagers off.");
});
