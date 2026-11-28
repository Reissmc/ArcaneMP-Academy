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

// HERB_PROBE_V1 (temporary)
(function(){
  function d(o){ if(!o) return "undefined"; const s=new Set(); let p=o; while(p&&p!==Object.prototype){ Object.getOwnPropertyNames(p).forEach(k=>s.add(k)); p=Object.getPrototypeOf(p);} return [...s].map(k=>{try{const v=o[k];return typeof v==="function"?k+"("+v.length+")":k+":"+typeof v;}catch(e){return k;}}).join(", "); }
  try { console.log("[HERBPROBE] server Herbology = " + d(typeof Herbology!=="undefined"?Herbology:null)); } catch(e){ console.log("[HERBPROBE] err "+e); }
  Events.onClient("herb:probe", (player, p) => {
    const t = JSON.stringify(p).slice(0, 900);
    console.log("[HERBPROBE] " + player.nickname + " " + t);
    try { Chat.sendToPlayer(player, "[herb] " + t.slice(0, 300)); } catch(e){}
  });
})();

// HERB_PROBE_V2 (temporary)
Events.on("chatCommand", (player, message, command, args) => {
  if (String(command).toLowerCase() !== "herbprobe") return;
  const out = [], P = player.position, s = (v) => { try { return JSON.stringify(v); } catch (e) { return String(v); } };
  const t = (label, fn) => { try { const r = fn(); out.push(label + " = " + s(r).slice(0, 400)); return r; } catch (e) { out.push(label + " ERR " + e); } };
  out.push("pos = " + s(P));
  t("list()", () => Herbology.list());
  const u1 = t("uidAt(x,y,z)", () => Herbology.uidAt(P.x, P.y, P.z));
  t("uidAt({pos})", () => Herbology.uidAt(P));
  if (u1 != null) t("get(uid)", () => Herbology.get(u1));
  out.forEach((l) => console.log("[HERBPROBE] " + l));
  out.forEach((l) => player.sendChat("[herb] " + l.slice(0, 250)));
});

// HERB_PROBE_V3 (temporary)
Events.on("chatCommand", (player, message, command, args) => {
  if (String(command).toLowerCase() !== "herbprobe2") return;
  const P = player.position, out = [];
  const u = (x, y, z) => { try { return Herbology.uidAt(x, y, z); } catch (e) { return "ERR " + e; } };
  out.push("base " + u(P.x, P.y, P.z) + " +0.4x " + u(P.x + 0.4, P.y, P.z) + " +1x " + u(P.x + 1, P.y, P.z) + " +5x " + u(P.x + 5, P.y, P.z) + " +10x " + u(P.x + 10, P.y, P.z) + " +1z " + u(P.x, P.y, P.z + 1));
  ["place","uidAt","plant","harvest","setGrowth"].forEach((k) => { try { out.push(k + ": " + String(Herbology[k]).slice(0, 120)); } catch (e) {} });
  out.forEach((l) => { console.log("[HERBPROBE] " + l); player.sendChat("[herb] " + l.slice(0, 250)); });
  player.emit("herb:probe:client", JSON.stringify({}));
});

// HERB_PROBE_V4 (temporary)
Events.onClient("herb:probe:chunk", (player, p) => {
  console.log("[HERBDUMP] " + p.i + "/" + p.n + " " + p.t);
  if (p.i === p.n - 1) player.sendChat("[herb] dump done, " + p.n + " chunks");
});
Events.on("chatCommand", (player, message, command) => {
  if (String(command).toLowerCase() === "herbdump") player.emit("herb:probe:dump", JSON.stringify({}));
});
