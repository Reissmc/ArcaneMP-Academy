// academy-wandmaker: a player-owned wand shop in Tomes and Scrolls, Hogsmeade.
//   The owner crafts wands at the crafting table (upstairs bedroom) and sells them from the front counter.
//   Customers look at the counter and press F. Galleons go to the owner's purse, online or not.
// Staff: aim and /wandmaker counter | /wandmaker bench   /wandmaker owner <name>   /wandmaker info
"use strict";
const fs = require("fs");
const path = require("path");
const RES = path.join(__dirname, "..", "..");
const DATA = path.join(__dirname, "..", "data");
const SHOP_FILE = path.join(DATA, "shop.json");
const GAL = path.join(RES, "academy-galleons", "data");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const TAG = "[academy-wandmaker]";
const RANGE = 450, MAX_STOCK = 40, MAX_PRICE = 100000;

const HANDLES = 14, FINISHES = 3, DEFAULT_WOODS = 10;
const LORE_WOODS = ["Acacia", "Alder", "Apple", "Ash", "Aspen", "Beech", "Blackthorn", "Black Walnut", "Cedar", "Cherry", "Chestnut", "Cypress", "Dogwood", "Ebony", "Elder", "English Oak", "Fir", "Hawthorn", "Hazel", "Holly", "Hornbeam", "Larch", "Laurel", "Maple", "Pear", "Pine", "Poplar", "Red Oak", "Redwood", "Rowan", "Silver Lime", "Spruce", "Sycamore", "Vine", "Walnut", "Willow", "Yew"];
const CORES = ["Phoenix Feather", "Dragon Heartstring", "Unicorn Hair", "Dittany Stalk", "Veela Hair", "Kelpie Hair", "Wampus Cat Hair"];
const FLEX = ["Unyielding", "Rigid", "Quite Inflexible", "Slightly Yielding", "Surprisingly Swishy", "Pliant", "Supple", "Quite Bendy", "Whippy"];
const LENGTHS = ["8", "8½", "9", "9½", "10", "10¼", "10½", "10¾", "11", "11¼", "11½", "11¾", "12", "12½", "13", "13½", "14", "14½", "15"];

const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error(TAG + " save failed " + e.message); } }
const shop = Object.assign({ owner: "startedcoast", counter: null, bench: null, stock: [], sales: [], seq: 0 }, readJson(SHOP_FILE, {}) || {});
const save = () => writeJson(SHOP_FILE, shop);
const pad = (n, w) => String(n).padStart(w, "0");
const styleOf = (c) => "T" + pad(c.wood, 3) + "_M" + pad(c.woodFinish, 2) + "_H" + pad(c.handle, 3) + "_M" + pad(c.handleFinish, 2);
const woodIds = () => { const s = readJson(path.join(GAL, "shop.json"), {}) || {}; return Array.isArray(s.woods) && s.woods.length ? s.woods : Array.from({ length: DEFAULT_WOODS }, (_, i) => i); };
const balance = (nick) => { const p = (readJson(path.join(GAL, "purses.json"), {}) || {})[key(nick)]; return p ? p.g : 0; };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const findOnline = (n) => online().find((p) => key(p.nickname) === key(n)) || null;
const say = (p, t) => { try { p.sendChat("[Wandmaker] " + t); } catch (_) {} };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const isOwner = (p) => key(p.nickname) === key(shop.owner);
function isStaff(player) {
  const k = key(player.nickname);
  if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
  const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
  return !!(e && Array.isArray(e.roles) && e.roles.some((r) => r === "Admin" || r === "Gamemaster" || r === "Headmaster"));
}
function charName(nick) { const c = readJson(path.join(CHAR_DIR, fileKey(nick) + ".json"), null); return c && c.first ? (c.first + " " + (c.last || "")).trim() : nick; }
const near = (p, spot) => spot && dist(p.position, spot) <= RANGE;

// ---- Galleons through academy-galleons ----
const pending = new Map(); let reqSeq = 0;
Events.on("academy:galleons:charged", (id, ok, bal) => { const cb = pending.get(id); if (cb) { pending.delete(id); cb(!!ok, bal); } });
function charge(nick, amount, cb) {
  const id = "wandmaker-" + (++reqSeq) + "-" + Date.now(); pending.set(id, cb);
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); cb(false); } }, 4000);
  try { Events.emit("academy:galleons:charge", id, nick, amount); } catch (_) { pending.delete(id); cb(false); }
}
const credit = (nick, amount) => { try { Events.emit("academy:galleons:refund", nick, amount); } catch (_) {} };

// ---- putting a wand in someone's hand (and keeping it there, through academy-galleons) ----
function applyWand(player, style, cb) {
  let look; try { look = player.getLook(); if (typeof look === "string") look = JSON.parse(look); } catch (e) { return cb(e); }
  if (!look || !look.presets || !Object.keys(look.presets).length) return cb(new Error("no look"));
  look.wandStyle = style;
  player.setLook(look, (err) => {
    if (err) return cb(err);
    let back = null; try { back = (player.getLook() || {}).wandStyle || null; } catch (_) {}
    cb(null, back === style);
  });
}
// WAND_REDRAW_V1: the game only redraws the wand in hand when the look and inventory are re-applied (like rejoining).
function redraw(player) {
  setTimeout(() => {
    if (player.connected === false) return;
    let look = null; try { look = player.getLook(); if (typeof look === "string") look = JSON.parse(look); } catch (_) {}
    const again = () => { try { player.inventory.replace(player.inventory.list(), () => {}); } catch (_) {} };
    if (!look) return again();
    try { player.setLook(look, () => setTimeout(again, 250)); } catch (_) { again(); }
  }, 600);
}
const currentStyle = (player) => { try { return (player.getLook() || {}).wandStyle || null; } catch (_) { return null; } };

// ---- what the client is told ----
const spotsFor = (p) => ({ counter: shop.counter, bench: shop.bench, owner: isOwner(p), ownerName: charName(shop.owner) });
const sendSpots = (p) => { try { p.emit("academy:wandmaker:spots", JSON.stringify(spotsFor(p))); } catch (_) {} };
Events.on("loadingFinished", (p) => setTimeout(() => sendSpots(p), 3500));
Events.on("academy:player:entered", (nick) => { const p = findOnline(nick); if (p) sendSpots(p); });
Events.onClient("academy:wandmaker:sync", (p) => sendSpots(p));

const publicWand = (w) => ({ id: w.id, style: w.style, wood: w.wood, woodFinish: w.woodFinish, handle: w.handle, handleFinish: w.handleFinish, loreWood: w.loreWood, core: w.core, flex: w.flex, length: w.length, price: w.price, name: w.name || "" });
function counterView(p, msg, ok) {
  return { mode: "counter", owner: isOwner(p), ownerName: charName(shop.owner), galleons: balance(p.nickname), stock: shop.stock.map(publicWand),
    sales: isOwner(p) ? shop.sales.slice(0, 12) : [], message: msg || "", ok: ok !== false };
}
function benchView(p, msg, ok) {
  return { mode: "bench", owner: true, ownerName: charName(shop.owner), galleons: balance(p.nickname), stock: shop.stock.map(publicWand),
    woods: woodIds(), handles: HANDLES, finishes: FINISHES, loreWoods: LORE_WOODS, cores: CORES, flex: FLEX, lengths: LENGTHS, message: msg || "", ok: ok !== false };
}
const show = (p, v) => { try { p.emit("academy:wandmaker:show", JSON.stringify(v)); } catch (_) {} };

Events.onClient("academy:wandmaker:open", (p, d) => {
  const where = String(d && d.where || "");
  if (where === "counter" && near(p, shop.counter)) return show(p, counterView(p));
  if (where === "bench" && near(p, shop.bench)) {
    if (!isOwner(p)) return say(p, "This is " + charName(shop.owner) + "'s crafting table.");
    return show(p, benchView(p));
  }
});

// Owner: try a style in your own hand (restored when the table closes).
const trying = new Map();   // player id -> original style
Events.onClient("academy:wandmaker:try", (p, d) => {
  if (!isOwner(p) || !near(p, shop.bench) || !d) return;
  const c = { wood: Number(d.wood), woodFinish: Number(d.woodFinish), handle: Number(d.handle), handleFinish: Number(d.handleFinish) };
  if (!woodIds().includes(c.wood) || !(c.woodFinish >= 0 && c.woodFinish < FINISHES) || !(c.handle >= 0 && c.handle < HANDLES) || !(c.handleFinish >= 0 && c.handleFinish < FINISHES)) return;
  if (!trying.has(p.id)) trying.set(p.id, currentStyle(p));
  applyWand(p, styleOf(c), (err, took) => { if (err || !took) show(p, benchView(p, "The wood wouldn't take that shape. Try another combination.", false)); });
});
function restoreTry(p) {
  if (!trying.has(p.id)) return;
  const orig = trying.get(p.id); trying.delete(p.id);
  const mine = (readJson(path.join(GAL, "wands.json"), {}) || {})[key(p.nickname)];
  const back = (mine && mine.style) || orig;
  if (back) applyWand(p, back, () => {});
}
Events.onClient("academy:wandmaker:closed", (p) => restoreTry(p));
Events.on("playerDisconnect", (p) => trying.delete(p.id));

// Owner: craft a wand onto the counter.
Events.onClient("academy:wandmaker:craft", (p, d) => {
  if (!isOwner(p) || !near(p, shop.bench) || !d) return;
  const c = { wood: Number(d.wood), woodFinish: Number(d.woodFinish), handle: Number(d.handle), handleFinish: Number(d.handleFinish),
    loreWood: String(d.loreWood || ""), core: String(d.core || ""), flex: String(d.flex || ""), length: String(d.length || ""),
    price: Math.floor(Number(d.price)), name: String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 40) };
  const bad = (m) => show(p, benchView(p, m, false));
  if (!woodIds().includes(c.wood) || !(c.woodFinish >= 0 && c.woodFinish < FINISHES) || !(c.handle >= 0 && c.handle < HANDLES) || !(c.handleFinish >= 0 && c.handleFinish < FINISHES)) return bad("Choose a wood style, handle and finishes.");
  if (!LORE_WOODS.includes(c.loreWood) || !CORES.includes(c.core) || !FLEX.includes(c.flex) || !LENGTHS.includes(c.length)) return bad("Choose a wood, core, flexibility and length.");
  if (!Number.isFinite(c.price) || c.price < 0 || c.price > MAX_PRICE) return bad("Set a price between 0 and " + MAX_PRICE + " Galleons.");
  if (shop.stock.length >= MAX_STOCK) return bad("The counter is full (" + MAX_STOCK + " wands). Take some down first.");
  const w = Object.assign({ id: "w" + (++shop.seq), style: styleOf(c), made: new Date().toISOString() }, c);
  shop.stock.push(w); save();
  console.log(TAG + " " + p.nickname + " crafted " + w.id + " " + w.style + " " + w.length + "\" " + w.loreWood + "/" + w.core + " for " + w.price);
  show(p, benchView(p, "Crafted a " + w.length + "\" " + w.loreWood + " wand with a " + w.core + " core. It's on the counter for " + w.price + " Galleons."));
});

// Owner: change a price or take a wand down.
Events.onClient("academy:wandmaker:manage", (p, d) => {
  if (!isOwner(p) || !d) return;
  const from = d.from === "bench" ? "bench" : "counter";
  if (!near(p, from === "bench" ? shop.bench : shop.counter)) return;
  const view = (m, ok) => show(p, from === "bench" ? benchView(p, m, ok) : counterView(p, m, ok));
  const w = shop.stock.find((x) => x.id === String(d.id)); if (!w) return view("That wand isn't on the counter any more.", false);
  if (d.action === "price") {
    const n = Math.floor(Number(d.price)); if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) return view("Set a price between 0 and " + MAX_PRICE + ".", false);
    w.price = n; save(); return view((w.name || "That wand") + " now costs " + n + " Galleons.");
  }
  if (d.action === "remove") { shop.stock = shop.stock.filter((x) => x !== w); save(); return view("Took the " + w.length + "\" " + w.loreWood + " wand off the counter."); }
});

// Customers: buy a wand. It replaces the wand they carry, like at Ollivanders.
const buying = new Set();
Events.onClient("academy:wandmaker:buy", (p, d) => {
  if (!near(p, shop.counter) || buying.has(p.id) || !d) return;
  const back = (m, ok) => show(p, counterView(p, m, ok));
  if (isOwner(p)) return back("You can't buy from your own shop.", false);
  const w = shop.stock.find((x) => x.id === String(d.id)); if (!w) return back("Someone else just bought that wand.", false);
  if (balance(p.nickname) < w.price) return back("That wand costs " + w.price + " Galleons. You have " + balance(p.nickname) + ".", false);
  buying.add(p.id);
  shop.stock = shop.stock.filter((x) => x !== w); save();          // hold it while we take payment
  const putBack = () => { shop.stock.push(w); save(); };
  charge(p.nickname, w.price, (ok) => {
    if (!ok) { buying.delete(p.id); putBack(); return back("You can't afford that wand.", false); }
    applyWand(p, w.style, (err, took) => {
      buying.delete(p.id);
      if (err || !took) { credit(p.nickname, w.price); putBack(); console.log(TAG + " wand " + w.style + " refused for " + p.nickname); return back("The wand wouldn't take to you (you weren't charged).", false); }
      const record = { style: w.style, wood: w.wood, woodFinish: w.woodFinish, handle: w.handle, handleFinish: w.handleFinish,
        loreWood: w.loreWood, core: w.core, flex: w.flex, length: w.length, maker: shop.owner, name: w.name || "", bought: new Date().toISOString() };
      try { Events.emit("academy:galleons:setwand", p.nickname, record); } catch (_) {}
      credit(shop.owner, w.price);
      try { p.emit("academy:wandmaker:unlock", "{}"); } catch (_) {}
      redraw(p);
      shop.sales.unshift({ at: new Date().toISOString(), buyer: charName(p.nickname), price: w.price, wand: w.length + "\" " + w.loreWood + ", " + w.core }); shop.sales = shop.sales.slice(0, 50); save();
      const o = findOnline(shop.owner); if (o) say(o, charName(p.nickname) + " bought your " + w.length + "\" " + w.loreWood + " wand for " + w.price + " Galleons.");
      console.log(TAG + " " + p.nickname + " bought " + w.id + " " + w.style + " for " + w.price);
      back("The wand chooses you. " + w.length + "\" " + w.loreWood + " with a " + w.core + " core, " + w.flex.toLowerCase() + ". It's yours.");
    });
  });
});

// ---- staff commands ----
const aimFor = new Map();
Events.on("chatCommand", (player, message, command, argsIn) => {
  const cmd = key(command); if (cmd !== "wandmaker") return;
  const parts = String(message || "").trim().split(/\s+/).filter(Boolean);
  const args = (Array.isArray(argsIn) && argsIn.length) ? argsIn.map(String) : (parts.length && key(parts[0].replace(/^\//, "")) === cmd ? parts.slice(1) : parts);
  if (!isStaff(player)) return say(player, "Staff only.");
  const sub = key(args[0]);
  if (sub === "counter" || sub === "bench") { aimFor.set(player.id, sub); player.emit("academy:wandmaker:aim", "{}"); return; }
  if (sub === "owner") { if (!args[1]) return say(player, "Use /wandmaker owner <account name>"); shop.owner = key(args[1]); save(); online().forEach(sendSpots); return say(player, "The wand shop now belongs to " + shop.owner + "."); }
  say(player, "Owner: " + shop.owner + " | counter " + (shop.counter ? "set" : "NOT SET") + " | crafting table " + (shop.bench ? "set" : "NOT SET") + " | " + shop.stock.length + " wands for sale. Aim and use /wandmaker counter or /wandmaker bench.");
});
Events.onClient("academy:wandmaker:aimed", (player, p) => {
  const what = aimFor.get(player.id); aimFor.delete(player.id);
  if (!what || !isStaff(player)) return;
  let at = p && [p.x, p.y, p.z].every(Number.isFinite) && dist(p, player.position) < 800 ? p : null;
  if (!at) { const q = player.position; at = { x: q.x, y: q.y, z: q.z + 40 }; }
  shop[what] = { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z) }; save(); online().forEach(sendSpots);
  say(player, (what === "counter" ? "Shop counter" : "Crafting table") + " set.");
});

console.log(TAG + " Ready. Owner " + shop.owner + ", counter " + (shop.counter ? "set" : "NOT SET") + ", table " + (shop.bench ? "set" : "NOT SET") + ", " + shop.stock.length + " wands for sale.");

// WAND_HANDLES_V1: once a player's game has collected the wand handles, redraw their wand so the right one shows.
Events.onClient("academy:wandmaker:unlocked", (p, d) => {
  console.log("[academy-wandmaker] wand handles for " + p.nickname + ": " + (d && d.why));
  if (d && d.ok && d.why !== "already") redraw(p);
});
