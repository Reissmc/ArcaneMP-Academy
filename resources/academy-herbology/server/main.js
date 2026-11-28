// academy-herbology v2: our own F-key planting/harvesting on any pot staff mark with /herbpot add.
const ROOT = "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-herbology/data/";
const DATA = ROOT + "plots.json", CFG = ROOT + "plants.json";
const ADMINS = ["reiss1892"];
const DEFAULT_MINUTES = 10, DEFAULT_YIELD = 2, REACH = 450;
const TAG = "[academy-herbology]";
let fs = null, db = { plots: {} }, cfg = { plants: {} };

const isAdmin = (p) => ADMINS.includes(String(p.nickname || "").toLowerCase());
const say = (p, t) => { try { p.sendChat("[Herbology] " + t); } catch (e) {} };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const pretty = (id) => String(id).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();

function writeJson(f, o) { if (!fs) return; try { fs.mkdirSync(ROOT, { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(o, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.log(TAG + " write failed " + e); } }
const save = () => writeJson(DATA, db);

function catalog() { let d = []; try { d = InventoryCatalog.list() || []; } catch (e) {} return d.map((x) => (typeof x === "string" ? x : x.itemId || x.id || "")).filter(Boolean); }

// Work out seed -> plant -> harvested item from the game's catalog; staff can edit plants.json.
function buildPlants() {
  const ids = catalog(), lower = ids.map((i) => i.toLowerCase());
  let added = 0;
  for (const seed of ids.filter((i) => /seed/i.test(i))) {
    if (cfg.plants[seed]) continue;
    const base = seed.replace(/[_ ]?seeds?$/i, "").replace(/^seeds?[_ ]?/i, "") || seed;
    const b = base.toLowerCase();
    const cands = ids.filter((i, k) => !/seed/i.test(i) && lower[k].startsWith(b)).sort((a, c) => a.length - c.length);
    cfg.plants[seed] = { name: pretty(base), plantId: base, harvest: cands[0] || base, yield: DEFAULT_YIELD, minutes: DEFAULT_MINUTES };
    added++;
  }
  if (added) writeJson(CFG, cfg);
  console.log(TAG + " plants: " + Object.entries(cfg.plants).map(([s, p]) => s + "->" + p.harvest).join(", "));
}

function view() {
  return Object.entries(db.plots).map(([uid, r]) => ({
    uid: Number(uid), x: r.x, y: r.y, z: r.z, plant: r.seed ? (cfg.plants[r.seed]?.name || pretty(r.seed)) : "",
    ready: !!r.ready, pct: r.seed ? Math.min(100, Math.floor(progress(r) * 100)) : 0, gardener: r.gardener || "",
  }));
}
const broadcast = () => { try { Events.emitAllClients("academy:herb:plots", { plots: view() }); } catch (e) {} };
function progress(r) { if (!r.seed) return 0; if (r.ready) return 1; const p = cfg.plants[r.seed] || {}; return Math.min(1, (Date.now() - (r.plantedAt || Date.now())) / ((p.minutes || DEFAULT_MINUTES) * 60000)); }

// The game's own plot only exists while something grows (for the growing plant model), so F on an
// empty pot never opens the game's potting screen; it is held below "Grown" so the game can't harvest it.
const hold = (r) => Math.min(0.99, progress(r));
function placeRec(r) {
  const key = Herbology.uidAt(r.x, r.y, r.z);
  if (!r.seed) { try { Herbology.remove(key); } catch (e) {} return key; }
  let uid = 0; try { uid = Herbology.place(r.size || "Large_Plant", r.x, r.y, r.z, r.map ? { map: r.map } : undefined); } catch (e) {}
  if (uid) { const p = cfg.plants[r.seed]; try { Herbology.plant(uid, p ? p.plantId : r.seed, 0); Herbology.setGrowth(uid, 1, hold(r)); } catch (e) {} }
  return uid || key;
}
const unplace = (uid) => { try { Herbology.remove(Number(uid)); } catch (e) {} };

// A plain pot model for pots added on bare ground (no game interaction of its own).
function woCatalog() { for (const fn of ["catalog", "models", "list", "meshes"]) { try { if (typeof WorldObject[fn] === "function") { const l = WorldObject[fn](); if (Array.isArray(l) && l.length) return l; } } catch (e) {} } return []; }
const woText = (e) => typeof e === "string" ? e : [e.name, e.path, e.model, e.id, e.category].filter((v) => v != null).join(" ");
const woModel = (e) => typeof e === "string" ? e : (e.path || e.model || e.id);
function potModel() {
  const m = String(cfg.potModel || "auto"); if (m === "none") return null;
  if (m !== "auto") return /^\d+$/.test(m) ? Number(m) : m;
  const l = woCatalog().filter((e) => /pot/i.test(woText(e)) && !/potion|spot|teapot|pothole|potter|potnr/i.test(woText(e)));
  const pref = l.find((e) => /(flower|plant|herb|planter|clay|terracotta).{0,12}pot|pot.{0,12}(plant|flower|herb)/i.test(woText(e))) || l[0];
  return pref ? woModel(pref) : null;
}
function spawnPot(uid, r) {
  const key = "academy-herbology:pot:" + uid; try { WorldObject.destroy(key); } catch (e) {}
  if (r.pot === false) return; const m = potModel(); if (m == null) return;
  try { const o = WorldObject.create(key, m, { x: r.x, y: r.y, z: r.z, yaw: r.yaw || 0, scale: cfg.potScale || 1, streamRange: 8000 });
    if (o && r.map && o.setVirtualWorld) o.setVirtualWorld(0, r.map); if (!o) console.log(TAG + " pot model refused " + m);
  } catch (e) { console.log(TAG + " pot spawn failed " + m + " " + e); }
}
const despawnPot = (uid) => { try { WorldObject.destroy("academy-herbology:pot:" + uid); } catch (e) {} };

(async () => {
  try { fs = await import("node:fs"); } catch (e) { console.log(TAG + " no fs " + e); }
  try { if (fs && fs.existsSync(CFG)) cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(CFG, "utf8"))); } catch (e) { console.log(TAG + " plants.json bad " + e); }
  try { if (fs && fs.existsSync(DATA)) { const d = JSON.parse(fs.readFileSync(DATA, "utf8")); db.plots = {}; for (const [k, r] of Object.entries(d.plots || {})) if (r.manual) db.plots[k] = r; } } catch (e) { console.log(TAG + " load failed " + e); }
  buildPlants();
  const fresh = {}; for (const r of Object.values(db.plots)) { const uid = placeRec(r); if (uid) { fresh[uid] = r; spawnPot(uid, r); } }
  console.log(TAG + " pot model: " + String(potModel())); db.plots = fresh;
  console.log(TAG + " v2 ready, " + Object.keys(db.plots).length + " pots");
  save(); broadcast();
})();

// Growth clock.
setInterval(() => {
  let changed = false;
  for (const [uid, r] of Object.entries(db.plots)) {
    if (!r.seed || r.ready) continue;
    const pr = progress(r);
    if (pr >= 1) { r.ready = true; changed = true; }
    try { Herbology.setGrowth(Number(uid), 1, hold(r)); } catch (e) {}
  }
  if (changed) save();
  broadcast();
}, 15000);

Events.onClient("academy:herb:sync", (player) => player.emit("academy:herb:plots", JSON.stringify({ plots: view() })));

Events.onClient("academy:herb:use", (player, p) => {
  const uid = Number(p && p.uid), r = db.plots[uid];
  if (!r || dist(r, player.position) > REACH) return;
  if (!r.seed) {
    const seeds = player.inventory.list().filter((row) => cfg.plants[row.itemId] && row.count > 0)
      .map((row) => ({ id: row.itemId, name: cfg.plants[row.itemId].name, count: row.count, minutes: cfg.plants[row.itemId].minutes || DEFAULT_MINUTES }));
    if (!seeds.length) return say(player, "You have no seeds. Buy some or ask a professor.");
    return player.emit("academy:herb:pick", JSON.stringify({ uid, seeds }));
  }
  const name = cfg.plants[r.seed]?.name || pretty(r.seed);
  if (!r.ready) return say(player, name + " is still growing (" + Math.floor(progress(r) * 100) + "%), planted by " + (r.gardener || "someone") + ".");
  if (r.gardener && r.gardener !== player.nickname && !isAdmin(player)) return say(player, "This " + name + " belongs to " + r.gardener + ".");
  const pl = cfg.plants[r.seed] || {}, item = pl.harvest || r.seed, n = pl.yield || DEFAULT_YIELD;
  player.inventory.give(item, n, {}, (err) => {
    if (err) { console.log(TAG + " harvest give " + item + " failed " + err.code); return say(player, "Couldn't harvest (" + err.code + "). Tell staff: item " + item); }
    unplace(uid);
    r.seed = ""; r.ready = false; r.gardener = ""; r.plantedAt = 0; save(); broadcast();
    say(player, "You harvested " + n + " " + pretty(item) + ".");
    console.log(TAG + " " + player.nickname + " harvested " + n + " " + item + " at " + uid);
  });
});

Events.onClient("academy:herb:plant", (player, p) => {
  const uid = Number(p && p.uid), r = db.plots[uid], seed = String(p && p.seed || "");
  if (!r || r.seed || !cfg.plants[seed] || dist(r, player.position) > REACH) return;
  if (!player.inventory.has(seed, 1)) return say(player, "You don't have that seed any more.");
  ((done) => done(null))((err) => { // seeds are permanent unlocks in this game: planting never uses them up
    if (err) return say(player, "Couldn't use the seed (" + err.code + ").");
    if (r.seed) return say(player, "Someone planted there first.");
    r.seed = seed; r.ready = false; r.gardener = player.nickname; r.plantedAt = Date.now();
    const ok = placeRec(r) !== Herbology.uidAt(r.x, r.y, r.z) ? "moved" : Herbology.get(uid) ? "yes" : "no";
    save(); broadcast();
    const pl = cfg.plants[seed];
    say(player, "You planted " + pl.name + ". Ready in about " + (pl.minutes || DEFAULT_MINUTES) + " minutes.");
    console.log(TAG + " " + player.nickname + " planted " + seed + " (plantId " + pl.plantId + ", native " + ok + ") at " + uid);
  });
});

// /herbpot add: the staff member's game reports where they are looking.
const pendingAdd = new Map();
Events.onClient("academy:herb:aimed", (player, p) => {
  const want = pendingAdd.get(player.id); pendingAdd.delete(player.id);
  if (!want || !isAdmin(player)) return;
  if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return say(player, "Aim your crosshair at the soil in a pot and try again.");
  if (dist(p, player.position) > 1500) return say(player, "Too far away, get closer.");
  for (const r of Object.values(db.plots)) if (dist(r, p) < 60) return say(player, "There's already a pot there.");
  let map; try { map = player.location()?.areaId; } catch (e) {}
  const r = { size: /small/.test(want) ? "Small_Plant" : /med/.test(want) ? "Medium_Plant" : "Large_Plant", x: p.x, y: p.y, z: p.z, map: map || "", manual: true, seed: "", gardener: "", pot: !/soil|nopot|existing/.test(want) };
  try { r.yaw = player.location()?.yaw || 0; } catch (e) {}
  const uid = Herbology.uidAt(p.x, p.y, p.z);
  db.plots[uid] = r; save(); broadcast(); spawnPot(uid, r);
  console.log(TAG + " " + player.nickname + " added pot " + uid + " at " + Math.round(p.x) + "," + Math.round(p.y) + "," + Math.round(p.z));
  say(player, "Pot added. Walk up to it and press F.");
});

function nearest(player) { let best = null, bd = 1e12; for (const [uid, r] of Object.entries(db.plots)) { const d = dist(r, player.position); if (d < bd) { bd = d; best = [Number(uid), r]; } } return best && bd < 1000 ? best : null; }

Events.on("chatCommand", (player, message, command, args) => {
  const c = String(command).toLowerCase();
  if (c !== "herbpot" && c !== "herbseed" && c !== "herbseeds") return;
  if (!isAdmin(player)) return say(player, "Staff only.");
  if (c === "herbseeds") { const e = Object.entries(cfg.plants).filter(([s]) => !args[0] || new RegExp(args[0], "i").test(s)); return say(player, e.length ? e.map(([s, p]) => s + " -> " + p.harvest).join(", ").slice(0, 450) : "No seeds found in the catalog."); }
  if (c === "herbseed") {
    const [who, item, n] = args; if (!who || !item) return say(player, "Use /herbseed <player> <seedId> [count]. /herbseeds lists seed ids.");
    const t = PlayerManager.getAll().find((x) => String(x.nickname).toLowerCase() === who.toLowerCase());
    if (!t) return say(player, "No player " + who);
    const want = Math.max(1, Math.min(99, parseInt(n) || 1));
    if (!InventoryCatalog.has(item)) return say(player, item + " isn't a game item. /herbseeds lists the seed names.");
    let def = null; try { def = InventoryCatalog.get(item); } catch (e) {}
    return t.inventory.give(item, want, {}, (err) => {
      if (!err) return say(player, "Gave " + want + " " + item + " to " + t.nickname);
      console.log(TAG + " give " + item + " x" + want + " failed " + err.code + " " + (err.message || "") + " def=" + JSON.stringify(def));
      if (want > 1) return t.inventory.give(item, 1, {}, (e2) => say(player, e2 ? "Failed: " + e2.code + " " + (e2.message || "") : "The game only allows 1 " + item + " at a time. Gave 1 to " + t.nickname));
      say(player, "Failed: " + err.code + " " + (err.message || ""));
    });
  }
  const sub = String(args[0] || "").toLowerCase();
  if (sub === "add") { pendingAdd.set(player.id, String(args[1] || "large").toLowerCase()); player.emit("academy:herb:aim", JSON.stringify({})); return; }
  if (sub === "list") { const v = view(); return say(player, v.length + " pots: " + v.filter((x) => x.plant && !x.ready).length + " growing, " + v.filter((x) => x.ready).length + " ready."); }
  if (sub === "model") { cfg.potModel = args.slice(1).join(" ") || "auto"; writeJson(CFG, cfg); for (const [u, r] of Object.entries(db.plots)) spawnPot(u, r); return say(player, "Pot model: " + cfg.potModel + " -> " + String(potModel())); }
  if (sub === "scale") { cfg.potScale = Math.max(0.2, Math.min(5, parseFloat(args[1]) || 1)); writeJson(CFG, cfg); for (const [u, r] of Object.entries(db.plots)) spawnPot(u, r); return say(player, "Pot size " + cfg.potScale); }
  if (sub === "find") { const w = args.slice(1).join(" ") || "pot", l = woCatalog(); if (!l.length) return say(player, "This server has no object catalog. Use /herbpot model <asset path>.");
    const re = new RegExp(w.replace(/[^a-z0-9_ ]/gi, ""), "i"), h = l.filter((e) => re.test(woText(e))).slice(0, 10);
    if (!h.length) return say(player, "Nothing matches " + w); h.forEach((e) => say(player, String(woModel(e)) + "  -  " + woText(e).slice(0, 90))); return; }
  const n = nearest(player);
  if (!n) return say(player, "No pot within 10 m. Commands: /herbpot add | list | grow | clear | remove, /herbseeds [word], /herbseed <player> <seedId> [n]");
  const [uid, r] = n;
  if (sub === "nopot") { r.pot = r.pot === false; spawnPot(uid, r); save(); return say(player, r.pot === false ? "No pot model here (soil only)." : "Pot model shown here."); }
  if (sub === "grow") { if (!r.seed) return say(player, "That pot is empty."); r.ready = true; try { Herbology.setGrowth(uid, 1, 0.99); } catch (e) {} save(); broadcast(); return say(player, "Ready to harvest."); }
  if (sub === "clear") { unplace(uid); r.seed = ""; r.ready = false; r.gardener = ""; save(); broadcast(); return say(player, "Pot emptied."); }
  if (sub === "remove") { unplace(uid); despawnPot(uid); delete db.plots[uid]; save(); broadcast(); return say(player, "Pot removed."); }
  return say(player, "Pot " + uid + ": " + (r.seed ? (cfg.plants[r.seed]?.name || r.seed) + " " + Math.floor(progress(r) * 100) + "% by " + r.gardener : "empty"));
});
