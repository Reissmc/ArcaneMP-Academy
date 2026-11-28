// academy-herbology: makes the game's own greenhouse potting tables shared, server-owned plots.
const DATA = "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-herbology/data/plots.json";
const ADMINS = ["reiss1892"];
const AUTO_PATH = /Greenhouse/i;
const TAG = "[academy-herbology]";
let fs = null, db = { auto: true, plots: {}, ignored: {} }, dirty = false;

const isAdmin = (p) => ADMINS.includes(String(p.nickname || "").toLowerCase());
const sizeOf = (dbId) => /large/i.test(dbId) ? "Large_Plant" : /medium/i.test(dbId) ? "Medium_Plant" : "Small_Plant";
const say = (p, t) => { try { p.sendChat("[Herbology] " + t); } catch (e) {} };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const live = (s) => s && s !== "None";

function save() {
  if (!fs) return;
  try {
    for (const s of Herbology.list()) {
      const r = db.plots[s.uid]; if (!r) continue;
      r.plantId = s.plantId || ""; r.fertilizerId = s.fertilizerId || ""; r.state = s.state; r.progress = s.progress; r.gardenerId = s.gardenerId;
    }
    fs.mkdirSync(DATA.replace(/\/[^/]+$/, ""), { recursive: true });
    fs.writeFileSync(DATA + ".tmp", JSON.stringify(db, null, 1));
    fs.renameSync(DATA + ".tmp", DATA);
    dirty = false;
  } catch (e) { console.log(TAG + " save failed " + e); }
}

function placeRec(r) {
  const opts = r.map ? { map: r.map } : undefined;
  const uid = Herbology.place(r.size, r.x, r.y, r.z, opts);
  if (!uid) { console.log(TAG + " place failed " + JSON.stringify(r)); return 0; }
  if (live(r.plantId)) {
    Herbology.plant(uid, r.plantId, r.gardenerId || 0);
    if (live(r.fertilizerId)) Herbology.fertilize(uid, r.fertilizerId);
    if (typeof r.state === "number" && r.state > 0) Herbology.setGrowth(uid, r.state, r.progress || 0);
  }
  return uid;
}

(async () => {
  try { fs = await import("node:fs"); } catch (e) { console.log(TAG + " no fs " + e); }
  try { if (fs && fs.existsSync(DATA)) db = Object.assign(db, JSON.parse(fs.readFileSync(DATA, "utf8"))); } catch (e) { console.log(TAG + " load failed " + e); }
  let n = 0; for (const k of Object.keys(db.plots)) if (placeRec(db.plots[k])) n++;
  console.log(TAG + " restored " + n + " plots, auto=" + db.auto);
  setInterval(() => save(), 60000);
})();

// Clients report greenhouse pots near them that the server doesn't own yet.
const lastSeen = new Map();
Events.onClient("academy:herb:seen", (player, p) => {
  if (!db.auto || !p || !Array.isArray(p.plots)) return;
  const now = Date.now(); if (now - (lastSeen.get(player.id) || 0) < 2000) return; lastSeen.set(player.id, now);
  let map; try { map = player.location()?.areaId; } catch (e) {}
  for (const q of p.plots.slice(0, 24)) {
    if (!q || ![q.x, q.y, q.z].every(Number.isFinite) || !AUTO_PATH.test(String(q.path || ""))) continue;
    if (dist(q, player.position) > 6000) continue;
    const want = Herbology.uidAt(q.x, q.y, q.z);
    if (db.plots[want] || db.ignored[want]) continue;
    if (q.plotUid && want !== q.plotUid) console.log(TAG + " uid mismatch game=" + q.plotUid + " server=" + want);
    const r = { size: sizeOf(String(q.dbId || "")), x: q.x, y: q.y, z: q.z, map: map || "", gardener: "" };
    const uid = placeRec(r);
    if (uid) { db.plots[uid] = r; dirty = true; console.log(TAG + " registered " + r.size + " " + uid + " (" + player.nickname + " nearby)"); }
  }
  if (dirty) save();
});

// What the player did at a pot in their own game; make it real for everyone.
Events.onClient("academy:herb:input", (player, p) => {
  if (!p || !Number.isFinite(p.plotUid)) return;
  const uid = p.plotUid, s = Herbology.get(uid), r = db.plots[uid];
  if (!s || !r) { console.log(TAG + " " + player.nickname + " " + p.action + " on unowned plot " + uid); return; }
  let ok = false;
  if (p.action === "plant") {
    if (!live(p.plantId)) return;
    ok = Herbology.plant(uid, p.plantId, player.id || 0);
    if (ok) { r.gardener = player.nickname; }
  } else if (p.action === "fertilize") {
    ok = Herbology.fertilize(uid, live(p.fertilizerId) ? p.fertilizerId : undefined);
  } else if (p.action === "harvest") {
    ok = Herbology.harvest(uid, p.state === 4);
  } else if (p.action === "destroy") {
    if (!live(s.plantId)) return;
    if (r.gardener === player.nickname || isAdmin(player)) { ok = Herbology.clear(uid); r.gardener = ""; }
    else { Herbology.setGrowth(uid, s.state, s.progress); say(player, "That plant belongs to " + (r.gardener || "someone else") + "."); }
  }
  console.log(TAG + " " + player.nickname + " " + p.action + " " + (p.plantId || "") + " plot " + uid + " -> " + ok);
  save();
});

function nearest(player) {
  let best = null, bd = 1e12;
  for (const s of Herbology.list()) { const d = dist(s, player.position); if (d < bd) { bd = d; best = s; } }
  return best && bd < 1500 ? best : null;
}

function catalogIds(word) {
  let defs = []; try { defs = InventoryCatalog.list() || []; } catch (e) {}
  const re = new RegExp(word || "seed", "i");
  return defs.map((d) => (typeof d === "string" ? d : d.itemId || d.id || "")).filter((id) => id && re.test(id)).sort();
}

Events.on("chatCommand", (player, message, command, args) => {
  const c = String(command).toLowerCase();
  if (c !== "herbpot" && c !== "herbseed" && c !== "herbseeds") return;
  if (!isAdmin(player)) return say(player, "Staff only.");
  if (c === "herbseeds") { const ids = catalogIds(args[0]); return say(player, ids.length ? ids.join(", ").slice(0, 400) : "No catalog items match."); }
  if (c === "herbseed") {
    const [who, item, n] = args; if (!who || !item) return say(player, "Use /herbseed <player> <itemId> [count]");
    const t = PlayerManager.getAll().find((x) => String(x.nickname).toLowerCase() === who.toLowerCase());
    if (!t) return say(player, "No player " + who);
    return t.inventory.give(item, Math.max(1, Math.min(99, parseInt(n) || 1)), {}, (err) => say(player, err ? "Failed: " + err.code : "Gave " + item + " to " + t.nickname));
  }
  const sub = String(args[0] || "").toLowerCase(), s = nearest(player);
  if (sub === "list") {
    const all = Herbology.list(); const grown = all.filter((x) => x.state === 2).length, growing = all.filter((x) => x.state === 1 || x.state === 4).length;
    return say(player, all.length + " pots owned (" + growing + " growing, " + grown + " ready). Auto-register: " + (db.auto ? "on" : "off"));
  }
  if (sub === "auto") { db.auto = args[1] !== "off"; save(); return say(player, "Auto-register greenhouse pots: " + (db.auto ? "on" : "off")); }
  if (sub === "reset") { db.ignored = {}; save(); return say(player, "Un-ignored all removed pots."); }
  if (!s) return say(player, "Stand next to a pot. Commands: /herbpot list | info | grow | clear | remove | auto on|off | reset, /herbseeds [word], /herbseed <player> <item> [n]");
  if (sub === "grow") { Herbology.setGrowth(s.uid, 2, 1); save(); return say(player, "Pot " + s.uid + " is now ready to harvest."); }
  if (sub === "clear") { Herbology.clear(s.uid); if (db.plots[s.uid]) db.plots[s.uid].gardener = ""; save(); return say(player, "Pot " + s.uid + " emptied."); }
  if (sub === "remove") { Herbology.remove(s.uid); delete db.plots[s.uid]; db.ignored[s.uid] = 1; save(); return say(player, "Pot " + s.uid + " is no longer shared."); }
  const r = db.plots[s.uid] || {};
  return say(player, "Pot " + s.uid + " " + s.plotSize + ": " + (s.plantId || "empty") + ", state " + s.state + ", " + Math.round((s.progress || 0) * 100) + "%" + (r.gardener ? ", planted by " + r.gardener : ""));
});
