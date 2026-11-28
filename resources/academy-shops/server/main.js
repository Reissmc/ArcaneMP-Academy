// academy-shops: Hogsmeade shops run by the clerks already standing in them.
//   Look at a clerk and press F. Honeydukes (sweets that fill your hunger), Zonko's (joke items),
//   J. Pippin's Potions (the game's potions), Magic Neep (seeds for the greenhouse pots).
// Players: /pockets (sweets and joke items you carry)
// Staff:   aim at a clerk and /shop set honeydukes|zonkos|pippins|neep   /shop list   /shop remove <shop>
//          /shop price <shop> <item> <galleons>
"use strict";
const fs = require("fs");
const path = require("path");
const RES = path.join(__dirname, "..", "..");
const DATA = path.join(__dirname, "..", "data");
const SPOTS_FILE = path.join(DATA, "clerks.json");
const POCKETS_FILE = path.join(DATA, "pockets.json");
const PRICES_FILE = path.join(DATA, "prices.json");
const PURSES_FILE = path.join(RES, "academy-galleons", "data", "purses.json");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const UI_DATA = path.join(RES, "academy-ui", "data");
const TAG = "[academy-shops]";
const SHOP_RANGE = 450, HUNGER_MAX = 100;

// ---------------- the shops ----------------
// kind: "native" = a real game item into the satchel; "sweet" = eaten for hunger; "joke" = used for a prank effect.
const SHOPS = {
  honeydukes: { name: "Honeydukes", tagline: "Sweets of every sort", items: [
    { id: "ChocolateFrog", name: "Chocolate Frog", price: 2, kind: "sweet", hunger: 15, desc: "Hops once, then it's yours. Comes with a card." },
    { id: "PumpkinPasty", name: "Pumpkin Pasty", price: 3, kind: "sweet", hunger: 25, desc: "Warm, flaky and very filling." },
    { id: "CauldronCake", name: "Cauldron Cake", price: 3, kind: "sweet", hunger: 25, desc: "A rich chocolate cake shaped like a cauldron." },
    { id: "TreacleFudge", name: "Treacle Fudge", price: 2, kind: "sweet", hunger: 12, desc: "Sticks your teeth together for a minute." },
    { id: "BertieBotts", name: "Bertie Bott's Beans", price: 1, kind: "sweet", hunger: 5, desc: "Every flavour. And they mean every flavour." },
    { id: "FizzingWhizbee", name: "Fizzing Whizbee", price: 2, kind: "sweet", hunger: 8, desc: "Lifts you a few inches off the ground." },
    { id: "LiquoriceWand", name: "Liquorice Wand", price: 1, kind: "sweet", hunger: 8, desc: "Chewy, black and faintly magical." },
    { id: "PeppermintToad", name: "Peppermint Toad", price: 1, kind: "sweet", hunger: 8, desc: "Hops realistically in your stomach." },
    { id: "SugarQuill", name: "Sugar Quill", price: 1, kind: "sweet", hunger: 5, desc: "Suck it discreetly in class." },
    { id: "AcidPop", name: "Acid Pop", price: 1, kind: "sweet", hunger: 4, desc: "Burns a hole right through your tongue." },
  ] },
  zonkos: { name: "Zonko's Joke Shop", tagline: "Jokes, tricks and mischief", items: [
    { id: "Dungbomb", name: "Dungbomb", price: 3, kind: "joke", fx: "smoke", msg: "sets off a Dungbomb. The smell is unbelievable.", desc: "A cloud of the foulest smell in Britain." },
    { id: "StinkPellet", name: "Stink Pellets", price: 2, kind: "joke", fx: "smoke", msg: "drops a Stink Pellet. Everyone nearby gags.", desc: "Smaller than a Dungbomb, just as rude." },
    { id: "FilibusterFireworks", name: "Filibuster's Fireworks", price: 5, kind: "joke", fx: "firework|explosion", msg: "lets off Filibuster's Fireworks with a bang.", desc: "Wet-start, no-heat fireworks." },
    { id: "ExplodingSnap", name: "Exploding Snap", price: 3, kind: "joke", fx: "explosion|spark", msg: "plays Exploding Snap. The cards go off in a puff of smoke.", desc: "The card game that blows up in your face." },
    { id: "NoseBitingTeacup", name: "Nose-Biting Teacup", price: 4, kind: "joke", target: true, msg: "offers {t} a cup of tea. The teacup bites {t}'s nose!", desc: "Hand it to someone nearby." },
    { id: "FangedFrisbee", name: "Fanged Frisbee", price: 4, kind: "joke", target: true, msg: "throws a Fanged Frisbee at {t}. It snaps at their ankles!", desc: "Banned at Hogwarts. Naturally." },
    { id: "BelchPowder", name: "Belch Powder", price: 2, kind: "joke", target: true, msg: "slips Belch Powder into {t}'s drink. {t} lets out an enormous belch.", desc: "Sprinkle it near a friend." },
    { id: "HiccoughSweet", name: "Hiccough Sweet", price: 2, kind: "joke", target: true, msg: "gives {t} a Hiccough Sweet. {t} can't stop hiccoughing.", desc: "Looks like an ordinary sweet." },
  ] },
  pippins: { name: "J. Pippin's Potions", tagline: "Fine potions, properly brewed", items: [
    { id: "WoundCleaning", name: "Wiggenweld Potion", price: 4, kind: "native", desc: "Restores health." },
    { id: "PepperUp", name: "Pepper-Up Potion", price: 3, kind: "native", desc: "Steam from the ears, cold gone." },
    { id: "Edurus", name: "Edurus Potion", price: 6, kind: "native", desc: "Toughens the skin against harm." },
    { id: "Maxima", name: "Maxima Potion", price: 6, kind: "native", desc: "Spells hit harder for a while." },
    { id: "AMFillPotion", name: "Focus Potion", price: 6, kind: "native", desc: "Spells recover faster." },
    { id: "InvisibilityPotion", name: "Invisibility Potion", price: 8, kind: "native", desc: "Vanish from sight for a time." },
    { id: "AutoDamagePotion", name: "Thunderbrew Potion", price: 8, kind: "native", desc: "A storm that strikes your foes." },
    { id: "PolyJuice_Complete", name: "Polyjuice Potion", price: 20, kind: "native", desc: "Takes a month to brew. Not this one." },
    { id: "FelixFelicis", name: "Felix Felicis", price: 25, kind: "native", desc: "Liquid luck. Use sparingly." },
  ] },
  neep: { name: "The Magic Neep", tagline: "Seeds for the Hogwarts greenhouses", items: [
    { id: "Dittany_Seed", name: "Dittany Seeds", price: 5, kind: "native", once: true, desc: "Small plant. Heals wounds." },
    { id: "Knotgrass_Seed", name: "Knotgrass Seeds", price: 5, kind: "native", once: true, desc: "Small plant. Used in Polyjuice." },
    { id: "Mallowsweet_Seed", name: "Mallowsweet Seeds", price: 6, kind: "native", once: true, desc: "Small plant. Smoke for divination." },
    { id: "Fluxweed_Seed", name: "Fluxweed Seeds", price: 8, kind: "native", once: true, desc: "Picked at the full moon." },
    { id: "Shrivelfig_Seed", name: "Shrivelfig Seeds", price: 8, kind: "native", once: true, desc: "Medium plant. Shrinking solutions." },
    { id: "ChompingCabbage_Seed", name: "Chinese Chomping Cabbage Seeds", price: 10, kind: "native", once: true, desc: "Medium plant. Bites back." },
    { id: "Mandrake_Seed", name: "Mandrake Seeds", price: 12, kind: "native", once: true, desc: "Large plant. Wear earmuffs." },
    { id: "VenomousTentacula_Seed", name: "Venomous Tentacula Seeds", price: 15, kind: "native", once: true, desc: "Large plant. Keep your distance." },
  ] },
};
const ALL_CUSTOM = {}; for (const s of Object.values(SHOPS)) for (const it of s.items) if (it.kind !== "native") ALL_CUSTOM[it.id] = it;

// ---------------- storage ----------------
const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error(TAG + " save failed " + e.message); } }
const spots = readJson(SPOTS_FILE, {}) || {};
const pockets = readJson(POCKETS_FILE, {}) || {};
const prices = readJson(PRICES_FILE, {}) || {};
const priceOf = (shop, it) => (prices[shop] && Number.isFinite(prices[shop][it.id])) ? prices[shop][it.id] : it.price;

const say = (p, t) => { try { p.sendChat("[Shops] " + t); } catch (_) {} };
const notice = (p, t) => { try { p.emit("academy:notice", JSON.stringify({ message: t })); } catch (_) {} };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function isStaff(player) {
  const k = key(player.nickname);
  if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
  const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
  return !!(e && Array.isArray(e.roles) && e.roles.some((r) => r === "Admin" || r === "Gamemaster" || r === "Headmaster"));
}
const balance = (nick) => { const p = (readJson(PURSES_FILE, {}) || {})[key(nick)]; return p ? p.g : 0; };
const myPockets = (nick) => (pockets[key(nick)] = pockets[key(nick)] || {});

// Each character keeps their own pockets (alts swap like purses do).
Events.on("academy:alt:switch", (nick, fromSlot, toSlot) => {
  const k = key(nick);
  if (pockets[k] !== undefined) pockets[k + "#slot" + fromSlot] = pockets[k]; else delete pockets[k + "#slot" + fromSlot];
  if (pockets[k + "#slot" + toSlot] !== undefined) { pockets[k] = pockets[k + "#slot" + toSlot]; delete pockets[k + "#slot" + toSlot]; } else delete pockets[k];
  writeJson(POCKETS_FILE, pockets);
});

// ---------------- Galleons (through academy-galleons) ----------------
const pending = new Map(); let reqSeq = 0;
Events.on("academy:galleons:charged", (reqId, ok, bal) => { const cb = pending.get(reqId); if (cb) { pending.delete(reqId); cb(!!ok, bal); } });
function charge(nick, amount, cb) {
  const id = "shops-" + (++reqSeq) + "-" + Date.now();
  pending.set(id, cb);
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); cb(false, balance(nick)); } }, 4000);
  try { Events.emit("academy:galleons:charge", id, nick, amount); } catch (e) { pending.delete(id); cb(false, balance(nick)); }
}
const refund = (nick, amount) => { try { Events.emit("academy:galleons:refund", nick, amount); } catch (_) {} };

// ---------------- hunger (academy-characters keeps it in the character file) ----------------
function addHunger(player, n) {
  const f = path.join(CHAR_DIR, fileKey(player.nickname) + ".json");
  const c = readJson(f, null);
  if (!c) return null;
  const now = Math.max(0, Math.min(HUNGER_MAX, Math.round((Number(c.hunger) || 0) + n)));
  c.hunger = now;
  try { fs.writeFileSync(f, JSON.stringify(c)); } catch (e) { console.error(TAG + " hunger save failed " + e.message); return null; }
  try { player.emit("academy:hunger", JSON.stringify({ current: now, percentage: now })); } catch (_) {}
  return now;
}

// ---------------- effects for joke items ----------------
let fxList = null;
function fxFor(re) {
  if (!fxList) { try { fxList = Fx.catalog() || []; } catch (_) { fxList = []; } }
  const r = new RegExp(re, "i");
  const hit = fxList.find((e) => r.test([e.name, e.category, e.path].join(" ")));
  return hit ? hit.path : null;
}
let fxSeq = 0;
function playFx(player, re) {
  const p = fxFor(re); if (!p) return;
  const pos = player.position; let map; try { map = player.location()?.areaId; } catch (_) {}
  try { const fx = Fx.create("academy-shops:fx:" + (++fxSeq), p, { x: pos.x, y: pos.y, z: pos.z + 40, scale: 1, ttl: 6 }); if (fx && fx.setVirtualWorld && map) fx.setVirtualWorld(player.virtualWorld || 0, map); } catch (e) { console.log(TAG + " fx failed " + e.message); }
}
function tellNearby(player, text, range) {
  for (const o of online()) { try { if (dist(o.position, player.position) <= (range || 2000)) o.sendChat("* " + text); } catch (_) {} }
}
function charName(player) {
  const c = readJson(path.join(CHAR_DIR, fileKey(player.nickname) + ".json"), null);
  return c && c.first ? (c.first + " " + (c.last || "")).trim() : player.nickname;
}

// ---------------- talking to the client ----------------
const spotList = () => Object.entries(spots).map(([k, s]) => ({ key: k, name: SHOPS[k].name, x: s.x, y: s.y, z: s.z }));
const sendSpots = (p) => { try { p.emit("academy:shops:spots", JSON.stringify({ spots: spotList() })); } catch (_) {} };
Events.on("loadingFinished", (p) => setTimeout(() => sendSpots(p), 3000));
Events.onClient("academy:shops:sync", (p) => sendSpots(p));

function pocketView(nick) { return Object.entries(myPockets(nick)).filter(([, n]) => n > 0).map(([id, n]) => { const it = ALL_CUSTOM[id] || { name: id, kind: "sweet" }; return { id, name: it.name, count: n, kind: it.kind, desc: it.desc || "", target: !!it.target, hunger: it.hunger || 0 }; }); }
function shopView(player, k) {
  const s = SHOPS[k];
  return { mode: "shop", shop: k, name: s.name, tagline: s.tagline, galleons: balance(player.nickname), pockets: pocketView(player.nickname),
    items: s.items.map((it) => ({ id: it.id, name: it.name, price: priceOf(k, it), kind: it.kind, desc: it.desc, hunger: it.hunger || 0,
      owned: it.once ? safeHas(player, it.id) : false, once: !!it.once })) };
}
function safeHas(player, id) { try { return player.inventory.has(id, 1); } catch (_) { return false; } }
const atShop = (player, k) => spots[k] && dist(player.position, spots[k]) <= SHOP_RANGE;
const show = (player, view, msg, ok) => { try { player.emit("academy:shops:show", JSON.stringify(Object.assign(view, { message: msg || "", ok: ok !== false }))); } catch (_) {} };

Events.onClient("academy:shops:open", (player, p) => {
  const k = String(p && p.shop || "");
  if (!SHOPS[k] || !atShop(player, k)) return;
  show(player, shopView(player, k), "");
});

const busy = new Set();
Events.onClient("academy:shops:buy", (player, p) => {
  const k = String(p && p.shop || ""), s = SHOPS[k]; if (!s || !atShop(player, k) || busy.has(player.id)) return;
  const it = s.items.find((x) => x.id === String(p.item || "")); if (!it) return;
  const qty = it.once ? 1 : Math.max(1, Math.min(10, parseInt(p.qty) || 1));
  const cost = priceOf(k, it) * qty;
  const back = (msg, ok) => show(player, shopView(player, k), msg, ok);
  if (it.once && safeHas(player, it.id)) return back("You already have " + it.name + ". Seeds never run out - plant them as often as you like.", false);
  if (balance(player.nickname) < cost) return back("That's " + cost + " Galleons. You have " + balance(player.nickname) + ".", false);
  busy.add(player.id);
  charge(player.nickname, cost, (ok) => {
    if (!ok) { busy.delete(player.id); return back("You can't afford that.", false); }
    if (it.kind === "native") {
      player.inventory.give(it.id, qty, {}, (err) => {
        busy.delete(player.id);
        if (err) { refund(player.nickname, cost); console.log(TAG + " give " + it.id + " x" + qty + " failed " + err.code); return back(err.code === "INVALID_ARGUMENT" || err.code === "STACK_LIMIT" ? "You can't carry any more " + it.name + "." : "The clerk couldn't hand that over (" + err.code + "). You weren't charged.", false); }
        console.log(TAG + " " + player.nickname + " bought " + qty + "x " + it.id + " at " + k + " for " + cost);
        back("You bought " + (qty > 1 ? qty + " " : "") + it.name + " for " + cost + " Galleons." + (it.once ? " Plant them at any greenhouse pot." : " It's in your satchel."));
      });
      return;
    }
    const mine = myPockets(player.nickname); mine[it.id] = (mine[it.id] || 0) + qty; writeJson(POCKETS_FILE, pockets);
    busy.delete(player.id);
    console.log(TAG + " " + player.nickname + " bought " + qty + "x " + it.id + " at " + k + " for " + cost);
    back("You bought " + (qty > 1 ? qty + " " : "") + it.name + " for " + cost + " Galleons. " + (it.kind === "sweet" ? "It's in your satchel." : "It's in your satchel."));
  });
});

// Eat a sweet / use a joke item from your pockets.
function useItem(player, id, targetName) {
  const mine = myPockets(player.nickname), it = ALL_CUSTOM[id];
  if (!it || !(mine[id] > 0)) return "You don't have that any more.";
  const me = charName(player);
  if (it.kind === "sweet") {
    const h = addHunger(player, it.hunger || 5);
    if (h === null) return "Create a character first.";
    mine[id]--; writeJson(POCKETS_FILE, pockets);
    tellNearby(player, me + " eats a " + it.name + ".", 1200);
    return "You ate a " + it.name + ". Hunger " + h + "%.";
  }
  let target = null;
  if (it.target) {
    const near = online().filter((o) => o.id !== player.id && dist(o.position, player.position) <= 500);
    target = near.find((o) => key(o.nickname) === key(targetName)) || near.sort((a, b) => dist(a.position, player.position) - dist(b.position, player.position))[0];
    if (!target) return "There's nobody close enough. Stand next to someone first.";
  }
  mine[id]--; writeJson(POCKETS_FILE, pockets);
  if (it.fx) playFx(player, it.fx);
  tellNearby(player, me + " " + it.msg.replace(/\{t\}/g, target ? charName(target) : "someone"), 2500);
  return "";
}
Events.onClient("academy:shops:use", (player, p) => {
  const msg = useItem(player, String(p && p.item || ""), p && p.target);
  const k = String(p && p.shop || "");
  if (SHOPS[k] && atShop(player, k)) show(player, shopView(player, k), msg, !/don't|first|nobody/.test(msg));
  else show(player, { mode: "pockets", name: "Your Pockets", tagline: "Sweets and tricks you carry", galleons: balance(player.nickname), pockets: pocketView(player.nickname), items: [] }, msg, !/don't|first|nobody/.test(msg));
});

// ---------------- commands ----------------
const aimFor = new Map();
Events.on("chatCommand", (player, message, command, argsIn) => {
  const cmd = key(command);
  const parts = String(message || "").trim().split(/\s+/).filter(Boolean);
  const args = (Array.isArray(argsIn) && argsIn.length) ? argsIn.map(String) : (parts.length && key(parts[0].replace(/^\//, "")) === cmd ? parts.slice(1) : parts);
  if (cmd === "pockets" || cmd === "sweets") {
    return show(player, { mode: "pockets", name: "Your Pockets", tagline: "Sweets and tricks you carry", galleons: balance(player.nickname), pockets: pocketView(player.nickname), items: [] }, pocketView(player.nickname).length ? "" : "Your pockets are empty. Visit Honeydukes or Zonko's.");
  }
  if (cmd !== "shop" && cmd !== "shops") return;
  if (!isStaff(player)) return say(player, "Staff only.");
  const sub = key(args[0]), k = key(args[1]).replace(/[^a-z]/g, "");
  const names = Object.keys(SHOPS).join(", ");
  if (sub === "set") {
    if (!SHOPS[k]) return say(player, "Use /shop set <" + names + "> while aiming at the clerk.");
    aimFor.set(player.id, k); player.emit("academy:shops:aim", "{}"); return;
  }
  if (sub === "remove") { if (!spots[k]) return say(player, "No clerk set for " + k + "."); delete spots[k]; writeJson(SPOTS_FILE, spots); online().forEach(sendSpots); return say(player, SHOPS[k].name + " clerk removed."); }
  if (sub === "price") {
    const s = SHOPS[k], it = s && s.items.find((x) => key(x.id) === key(args[2]) || key(x.name).replace(/[^a-z]/g, "") === key(args[2]).replace(/[^a-z]/g, "")), n = Math.floor(Number(args[3]));
    if (!it || !Number.isFinite(n) || n < 0) return say(player, "Use /shop price <shop> <item id> <galleons>. Items: " + (s ? s.items.map((x) => x.id).join(", ") : names));
    (prices[k] = prices[k] || {})[it.id] = n; writeJson(PRICES_FILE, prices); return say(player, it.name + " now costs " + n + " Galleons.");
  }
  if (sub === "list" || !sub) return say(player, Object.keys(SHOPS).map((x) => SHOPS[x].name + ": " + (spots[x] ? "set" : "NOT SET")).join(" | ") + ". Aim at a clerk and /shop set <" + names + ">.");
  say(player, "Use /shop set|remove <" + names + ">, /shop price <shop> <item> <galleons>, /shop list");
});
Events.onClient("academy:shops:aimed", (player, p) => {
  const k = aimFor.get(player.id); aimFor.delete(player.id);
  if (!k || !isStaff(player)) return;
  let at = p && [p.x, p.y, p.z].every(Number.isFinite) && dist(p, player.position) < 800 ? p : null;
  if (!at) { const pos = player.position; at = { x: pos.x, y: pos.y, z: pos.z + 60 }; say(player, "Couldn't see what you were aiming at, so I used where you're standing."); }
  spots[k] = { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z) };
  writeJson(SPOTS_FILE, spots); online().forEach(sendSpots);
  console.log(TAG + " " + player.nickname + " set " + k + " clerk at " + JSON.stringify(spots[k]));
  say(player, SHOPS[k].name + " clerk set. Look at them and press F.");
});

console.log(TAG + " Ready. Clerks set: " + (Object.keys(spots).join(", ") || "none") + ".");

// Used from the satchel (academy-inventory).
Events.on("academy:shops:bagUse", (nick, id) => {
  const p = online().find((o) => key(o.nickname) === key(nick)); if (!p) return;
  const msg = useItem(p, String(id));
  if (msg) { try { p.emit("academy:inv:result", JSON.stringify({ ok: !/don't|first|nobody/.test(msg), message: msg })); } catch (_) {} }
});
