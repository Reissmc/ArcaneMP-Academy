// academy-clothes: Gladrags Wizardwear, the clothes shop in Hogsmeade.
//   Stand at the counter, press F, buy clothes with Galleons. They go into your bag's Wardrobe tab,
//   where you click them and press Wear.
// Staff: /gladrags here      set the counter where you stand
//        /gladrags open      open the shop anywhere (for testing)
//        /gladrags reload    re-read data/shop.json (prices, role-locked clothes, hidden items)
"use strict";
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const SHOP_FILE = path.join(DATA, "shop.json");
const RES = path.join(__dirname, "..", "..");
const UI_DATA = path.join(RES, "academy-ui", "data");
const MENU_DATA = path.join(RES, "academy-menu", "data");
const PURSES_FILE = path.join(RES, "academy-galleons", "data", "purses.json");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const SHOP_RANGE_CM = 400;
const RARITY = /_(Basic|Common|Uncommon|Rare|Epic|Superb|Extraordinary|Legendary)$/i;

const DEFAULTS = {
    counter: null,
    prices: { Outfit: 30, Back: 25, Head: 15, Neck: 10, Hand: 10, Face: 10 },
    // "Outfit_123": ["Auror", "Head Auror"]  -> only characters with that occupation or role can see and buy it
    restricted: {},
    // item bases that never show in the shop, e.g. "Outfit_099"
    hidden: [],
};

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-clothes] Save failed:", e.message); } }
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const say = (p, t) => { try { p.sendChat("[Gladrags] " + t); } catch (_) {} };

let shop = null;
function loadShop() {
    const d = readJson(SHOP_FILE, null);
    shop = Object.assign({}, DEFAULTS, d || {});
    shop.prices = Object.assign({}, DEFAULTS.prices, (d && d.prices) || {});
    if (!d) writeJson(SHOP_FILE, shop);
}
loadShop();
const saveShop = () => writeJson(SHOP_FILE, shop);

// ---------- who you are (for role-locked clothes) ----------
function isStaff(player) {
    const k = key(player.nickname);
    if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function identity(nick) {
    const k = key(nick), out = [];
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    if (e && Array.isArray(e.roles)) out.push(...e.roles);
    const occ = (readJson(path.join(MENU_DATA, "occupations.json"), {}) || {})[k];
    if (occ) out.push(typeof occ === "string" ? occ : (occ.name || occ.occupation || ""));
    return out.map(key).filter(Boolean);
}
// MOD_CLOTHES_V1: clothes from installed game mods. Players need the mod installed to see them.
// g = body type (M/F) the piece is made for; roles = who may buy it (staff always can).
const MOD_CLOTHES = [
    { id: "AurorUniform_M_Common", base: "AurorUniform_M", slot: "Outfit", name: "Auror Uniform", g: "M", roles: ["Auror"] },
    { id: "AurorUniform_Common", base: "AurorUniform", slot: "Outfit", name: "Auror Uniform", g: "F", roles: ["Auror"] },
    { id: "AurorCoat_Belt_M_Common", base: "AurorCoat_Belt_M", slot: "Back", name: "Auror Coat with Belt", g: "M", roles: ["Auror"] },
    { id: "AurorCoat_Belt_Common", base: "AurorCoat_Belt", slot: "Back", name: "Auror Coat with Belt", g: "F", roles: ["Auror"] },
    { id: "AurorCoat_NoBelt_M_Common", base: "AurorCoat_NoBelt_M", slot: "Back", name: "Auror Coat without Belt", g: "M", roles: ["Auror"] },
    { id: "AurorCoat_NoBelt_Common", base: "AurorCoat_NoBelt", slot: "Back", name: "Auror Coat without Belt", g: "F", roles: ["Auror"] },
];
const modPiece = (base) => MOD_CLOTHES.find(m => m.base === base) || null;
const rolesFor = (base) => { const m = modPiece(base); return m ? m.roles : shop.restricted[base]; };
function allowed(player, base) {
    const who = rolesFor(base);
    if (!Array.isArray(who) || !who.length) return true;
    if (isStaff(player)) return true;
    const mine = identity(player.nickname);
    return who.some(r => mine.includes(key(r)));
}

// ---------- what the shop sells: every piece of clothing the game knows ----------
const SLOT_NAME = { Outfit: "Outfit", Back: "Robe", Head: "Hat", Neck: "Scarf", Hand: "Gloves", Face: "Glasses" };
const RANK = { basic: 0, common: 0, uncommon: 1, superb: 1, rare: 2, extraordinary: 2, epic: 3, legendary: 3 };
let stock = null;
function nameOf(d, base) {
    const n = d && (d.displayName || d.name || d.label || d.title);
    if (n && typeof n === "string" && !/^[A-Za-z]+_\d+/.test(n)) return n;
    const m = /^([A-Za-z]+)_(\d+)/.exec(base);
    return m ? (SLOT_NAME[m[1]] || m[1]) + " No. " + parseInt(m[2], 10) : base.replace(/_/g, " ");
}
function buildStock() {
    if (stock) return stock;
    const best = new Map();
    let sampled = false;
    try {
        for (const d of InventoryCatalog.list() || []) {
            if (!d || d.kind !== "gear") continue;
            const id = String(d.itemId || d.id || "");
            const base = id.replace(RARITY, "");
            const slot = base.split("_")[0];
            if (!SLOT_NAME[slot] || !/^[A-Za-z]+_\d+$/.test(base)) continue;
            if (!sampled) { sampled = true; console.log("[academy-clothes] Catalog sample: " + JSON.stringify(d).slice(0, 300)); }
            const m = RARITY.exec(id), rank = m ? (RANK[key(m[1])] ?? 5) : 4;
            const prev = best.get(base);
            if (!prev || rank < prev.rank) best.set(base, { id, base, slot, name: nameOf(d, base), rank });
        }
    } catch (e) { console.error("[academy-clothes] Catalog error:", e.message); }
    for (const m of MOD_CLOTHES) if (!best.has(m.base)) best.set(m.base, { id: m.id, base: m.base, slot: m.slot, name: m.name, rank: 0, g: m.g, mod: true });
    const order = Object.keys(SLOT_NAME);
    stock = [...best.values()].sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot) || a.base.localeCompare(b.base, "en", { numeric: true }));
    console.log("[academy-clothes] " + stock.length + " pieces of clothing in stock.");
    return stock;
}
const price = (slot) => Math.max(0, Math.floor(Number(shop.prices[slot]) || 0));
function galleons(nick) { const p = (readJson(PURSES_FILE, {}) || {})[key(nick)]; return p ? p.g : 0; }
function ownedBases(player) {
    const out = new Set();
    try { for (const r of player.inventory.list() || []) out.add(String(r.itemId || "").replace(RARITY, "")); } catch (_) {}
    return out;
}
// Which picture to show: the player's body type and house.
const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
function me(player) {
    const c = readJson(path.join(CHAR_DIR, key(player.nickname).replace(/[^a-z0-9_-]/g, "") + ".json"), {}) || {};
    const look = c.look || {}, preset = String((look.presets && look.presets.preset) || "");
    let h = ""; try { h = player.house || ""; } catch (_) {}
    if (!HOUSES.includes(h)) h = (c.sorting && c.sorting.house) || look.house || "";
    return { g: /female/i.test(preset) ? "F" : "M", h: HOUSES.includes(h) ? h : "" };
}
function shopData(player) {
    const owned = ownedBases(player), hidden = new Set(shop.hidden || []);
    const mine = me(player).g;
    const items = buildStock().filter(s => !hidden.has(s.base) && allowed(player, s.base) && (!s.g || s.g === mine)).map(s => ({
        id: s.id, base: s.base, slot: s.slot, name: s.name, price: price(s.slot), owned: owned.has(s.base),
        locked: (rolesFor(s.base) || []).join(", "), mod: !!s.mod,
    }));
    return { items, galleons: galleons(player.nickname), slots: SLOT_NAME, me: me(player) };
}

// ---------- the counter ----------
function sendSpot(player) { if (shop.counter) { try { player.emit("academy:clothes:spot", JSON.stringify(shop.counter)); } catch (_) {} } }
function atCounter(player) {
    if (!shop.counter) return false;
    let p = null; try { p = player.position; } catch (_) {}
    if (!p) return false;
    const c = shop.counter;
    return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) <= SHOP_RANGE_CM;
}
const anywhere = new Set();   // staff who opened it with /gladrags open
const canShop = (player) => atCounter(player) || anywhere.has(player.id);
function show(player) { try { player.emit("academy:clothes:show", JSON.stringify(shopData(player))); } catch (_) {} }

Events.on("loadingFinished", (player) => setTimeout(() => sendSpot(player), 4000));
Events.onClient("academy:clothes:request", (player) => sendSpot(player));
Events.onClient("academy:clothes:open", (player) => { if (canShop(player)) show(player); });
Events.onClient("academy:clothes:closed", (player) => { anywhere.delete(player.id); });
Events.on("playerDisconnect", (player) => { anywhere.delete(player.id); buying.delete(player.id); });

// ---------- paying: academy-galleons keeps the purses, so ask it ----------
let reqSeq = 0;
const waiting = new Map();
Events.on("academy:galleons:charged", (reqId, ok, bal) => {
    const w = waiting.get(reqId); if (!w) return;
    waiting.delete(reqId); clearTimeout(w.timer); w.cb(!!ok, Number(bal));
});
function charge(nick, amount, cb) {
    if (amount <= 0) { cb(true, galleons(nick)); return; }
    const reqId = "clothes-" + (++reqSeq) + "-" + Date.now();
    const timer = setTimeout(() => { if (waiting.delete(reqId)) cb(null, galleons(nick)); }, 4000);
    waiting.set(reqId, { cb, timer });
    try { Events.emit("academy:galleons:charge", reqId, key(nick), amount); } catch (_) { clearTimeout(timer); waiting.delete(reqId); cb(null, galleons(nick)); }
}
const refund = (nick, amount) => { if (amount > 0) { try { Events.emit("academy:galleons:refund", key(nick), amount); } catch (_) {} } };

// ---------- buying ----------
const buying = new Map();   // player id -> { item, cost } while the game is handing it over
function result(player, ok, message, extra) {
    try { player.emit("academy:clothes:result", JSON.stringify(Object.assign({ ok, message, data: shopData(player) }, extra || {}))); } catch (_) {}
}
function fail(player, code) {
    if (/FULL|CAPACITY|LIMIT/i.test(code || "")) return "Your wardrobe is full (20 pieces). Give or sell something first.";
    return "Gladrags couldn't hand that over (" + (code || "error") + ").";
}
Events.onClient("academy:clothes:buy", (player, raw) => {
    if (buying.has(player.id)) return;
    if (!canShop(player)) { result(player, false, "You need to be at the Gladrags counter."); return; }
    const req = parse(raw);
    const item = buildStock().find(s => s.id === String(req.id || ""));
    if (!item || (shop.hidden || []).includes(item.base)) { result(player, false, "Gladrags doesn't sell that."); return; }
    if (!allowed(player, item.base)) { result(player, false, "That's only for " + shop.restricted[item.base].join(", ") + "."); return; }
    if (ownedBases(player).has(item.base)) { result(player, false, "You already own that. It's in your bag's Wardrobe tab."); return; }
    const cost = price(item.slot);
    if (galleons(player.nickname) < cost) { result(player, false, "That costs " + cost + " Galleons. You have " + galleons(player.nickname) + "."); return; }
    buying.set(player.id, { item, cost });
    charge(player.nickname, cost, (ok) => {
        if (ok === null) { buying.delete(player.id); result(player, false, "The till isn't working (Galleons didn't answer). You weren't charged."); return; }
        if (!ok) { buying.delete(player.id); result(player, false, "That costs " + cost + " Galleons. You have " + galleons(player.nickname) + "."); return; }
        let handed = false;
        try {
            player.inventory.give(item.id, 1, { identified: true }, (error) => {
                if (handed) return; handed = true;
                if (!error) { done(player, true); return; }
                console.log("[academy-clothes] Server give of " + item.id + " refused (" + (error.code || error.message) + "), asking the game instead.");
                try { player.emit("academy:clothes:roll", JSON.stringify({ id: item.id })); } catch (_) { done(player, false, error.code); }
            });
        } catch (e) {
            handed = true;
            try { player.emit("academy:clothes:roll", JSON.stringify({ id: item.id })); } catch (_) { done(player, false, e.message); }
        }
    });
});
// The game client handed it over itself (fallback when the server inventory refuses gear).
Events.onClient("academy:clothes:rolled", (player, raw) => {
    if (!buying.has(player.id)) return;
    const d = parse(raw);
    done(player, !!d.ok, d.error);
});
function done(player, ok, code) {
    const b = buying.get(player.id); if (!b) return;
    buying.delete(player.id);
    if (!ok) { refund(player.nickname, b.cost); result(player, false, fail(player, code) + " You weren't charged."); return; }
    console.log("[academy-clothes] " + player.nickname + " bought " + b.item.id + " for " + b.cost);
    // the bag refreshes a moment later once the game has the item
    setTimeout(() => result(player, true, b.item.name + " is yours. Find it in your bag's Wardrobe tab and press Wear.", { bought: b.item.id }), 1200);
}

// ---------- staff commands ----------
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "gladrags") return;
    if (!isStaff(player)) { say(player, "Gladrags is in Hogsmeade. Visit the counter and press F."); return; }
    const sub = key(String(message || "").trim().split(/\s+/)[1]);
    if (sub === "here") {
        let pos = null, vw = 0; try { pos = player.position; vw = player.virtualWorld; } catch (_) {}
        if (!pos) { say(player, "Couldn't read your position."); return; }
        shop.counter = { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z), vw };
        saveShop();
        for (const p of online()) sendSpot(p);
        say(player, "Counter set here. Players within " + (SHOP_RANGE_CM / 100) + " m can press F to shop.");
        return;
    }
    if (sub === "open") { anywhere.add(player.id); show(player); return; }
    if (sub === "reload") { loadShop(); stock = null; say(player, "Reloaded: " + buildStock().length + " pieces in stock."); return; }
    if (["lock","unlock","locked","lockall","unlockall"].includes(sub)) return;
    say(player, "Use /gladrags here, open, reload, lock, unlock, locked, lockall, unlockall.");
});

setTimeout(() => { try { buildStock(); } catch (_) {} for (const p of online()) sendSpot(p); }, 2000);
console.log("[academy-clothes] Ready. Counter: " + (shop.counter ? "set" : "not set yet (/gladrags here)") + ".");
// GEARINFO: staff diagnostic - the game's "hidden" gear ids and how worn gear is recorded.
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "gearinfo" || !isStaff(player)) return;
    let hidden = []; try { hidden = (InventoryCatalog.list() || []).map(d => String(d.itemId || d.id || "")).filter(id => /hidden|none|empty|naked/i.test(id)); } catch (e) { hidden = ["ERR " + e.message]; }
    let worn = []; try { worn = (player.inventory.list() || []).filter(r => r.kind === "gear"); } catch (e) { worn = ["ERR " + e.message]; }
    const lines = ["Hidden ids: " + JSON.stringify(hidden).slice(0, 400), "Gear rows: " + worn.length];
    for (const r of worn.slice(0, 6)) lines.push(JSON.stringify(r).slice(0, 300));
    console.log("[academy-clothes] GEARINFO " + JSON.stringify({ hidden, worn }).slice(0, 8000));
    for (const l of lines) say(player, l);
});
// CATINFO: staff diagnostic - what the server's item catalog and inventory can do.
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "catinfo" || !isStaff(player)) return;
    const names = (o) => { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort().join(", "); };
    let cat = "", inv = "", ex = "";
    try { cat = names(InventoryCatalog); } catch (e) { cat = "ERR " + e.message; }
    try { inv = names(player.inventory); } catch (e) { inv = "ERR " + e.message; }
    try { ex = JSON.stringify(InventoryCatalog.get("Outfit_032_Common")); } catch (e) { ex = "ERR " + e.message; }
    console.log("[academy-clothes] CATINFO catalog: " + cat + " || inventory: " + inv + " || example: " + ex);
    say(player, "Catalog: " + cat.slice(0, 300)); say(player, "Inventory: " + inv.slice(0, 300));
});

// ===== GLADRAGS_LOCK_V1: staff-only clothes. Locked pieces vanish from the shop for students and can't be bought. =====
// /gladrags lock robe 48 | robe 40-55 | robe 3 7 12 | Back_048     /gladrags unlock ...     /gladrags locked
// /gladrags lockall robe     /gladrags unlockall robe        (robe, outfit, hat, scarf, gloves, glasses)
const LOCK_TAG = "Staff Only";
const SLOT_WORD = { robe: "Back", robes: "Back", back: "Back", outfit: "Outfit", outfits: "Outfit", hat: "Head", hats: "Head", head: "Head",
    scarf: "Neck", scarves: "Neck", neck: "Neck", gloves: "Hand", glove: "Hand", hand: "Hand", glasses: "Face", face: "Face" };
const numOf = (base) => parseInt(String(base).split("_")[1], 10);
const restrictedMap = () => { if (!shop.restricted || typeof shop.restricted !== "object") shop.restricted = {}; return shop.restricted; };
const isLocked = (base) => { const r = restrictedMap()[base]; return Array.isArray(r) && r.includes(LOCK_TAG); };
function lockPiece(base) { if (isLocked(base)) return false; restrictedMap()[base] = [LOCK_TAG]; return true; }
function unlockPiece(base) {
    if (!isLocked(base)) return false;
    const left = restrictedMap()[base].filter(r => r !== LOCK_TAG);
    if (left.length) restrictedMap()[base] = left; else delete restrictedMap()[base];
    return true;
}
function pickPieces(words) {
    const out = new Set(), bad = [];
    let slot = null;
    for (const w of words) {
        const lw = key(w);
        if (!lw) continue;
        if (SLOT_WORD[lw]) { slot = SLOT_WORD[lw]; continue; }
        if (/^[a-z]+_\d+/i.test(w)) {
            const base = w.replace(RARITY, "");
            const hit = buildStock().find(s => key(s.base) === key(base));
            if (hit) out.add(hit.base); else bad.push(w);
            continue;
        }
        const m = /^(\d+)(?:-(\d+))?$/.exec(lw);
        if (m && slot) {
            const a = +m[1], b = m[2] ? +m[2] : a, lo = Math.min(a, b), hi = Math.max(a, b);
            const hits = buildStock().filter(s => s.slot === slot && !s.mod && numOf(s.base) >= lo && numOf(s.base) <= hi);
            if (hits.length) hits.forEach(s => out.add(s.base)); else bad.push(w);
            continue;
        }
        bad.push(m ? w + " (say which kind first, e.g. robe " + w + ")" : w);
    }
    return { bases: [...out], bad };
}
function ranges(nums) {
    nums = [...new Set(nums)].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < nums.length;) {
        let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
        out.push(i === j ? String(nums[i]) : nums[i] + "-" + nums[j]); i = j + 1;
    }
    return out.join(", ");
}
function sayLong(player, text) { for (let i = 0; i < text.length; i += 180) say(player, text.slice(i, i + 180)); }
const LOCK_SUBS = ["lock", "unlock", "locked", "lockall", "unlockall"];
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "gladrags" || !isStaff(player)) return;
    const words = String(message || "").trim().split(/\s+/);
    const sub = key(words[1]), rest = words.slice(2);
    if (!LOCK_SUBS.includes(sub)) return;
    if (sub === "locked") {
        const bySlot = {};
        for (const s of buildStock()) if (isLocked(s.base)) (bySlot[s.slot] = bySlot[s.slot] || []).push(numOf(s.base));
        const slots = Object.keys(bySlot);
        if (!slots.length) { say(player, "Nothing is locked. Students can buy everything."); return; }
        for (const sl of slots) sayLong(player, (SLOT_NAME[sl] || sl) + " (" + bySlot[sl].length + "): " + ranges(bySlot[sl]));
        return;
    }
    if (sub === "lockall" || sub === "unlockall") {
        const slot = SLOT_WORD[key(rest[0])];
        if (!slot) { say(player, "Example: /gladrags " + sub + " robe   (robe, outfit, hat, scarf, gloves, glasses)"); return; }
        let n = 0;
        for (const s of buildStock()) if (s.slot === slot && !s.mod) n += (sub === "lockall" ? lockPiece(s.base) : unlockPiece(s.base)) ? 1 : 0;
        saveShop();
        say(player, (sub === "lockall" ? "Locked " : "Unlocked ") + n + " " + SLOT_NAME[slot].toLowerCase() + " pieces.");
        return;
    }
    if (!rest.length) { say(player, "Example: /gladrags " + sub + " robe 48   or   robe 40-55   or   robe 3 7 12"); return; }
    const { bases, bad } = pickPieces(rest);
    let n = 0;
    for (const b of bases) n += (sub === "lock" ? lockPiece(b) : unlockPiece(b)) ? 1 : 0;
    if (n) saveShop();
    const nums = {};
    for (const b of bases) { const s = buildStock().find(x => x.base === b); if (s) (nums[s.slot] = nums[s.slot] || []).push(numOf(b)); }
    const what = Object.keys(nums).map(sl => (SLOT_NAME[sl] || sl) + " " + ranges(nums[sl])).join("; ");
    say(player, (sub === "lock" ? "Locked " : "Unlocked ") + n + " piece(s)" + (what ? ": " + what : "") + (bases.length > n ? " (" + (bases.length - n) + " already " + (sub === "lock" ? "locked" : "unlocked") + ")" : "") + ".");
    if (bad.length) say(player, "Didn't understand: " + bad.join(", "));
});
console.log("[academy-clothes] Staff-only lock ready (" + Object.keys(restrictedMap()).filter(isLocked).length + " pieces locked).");
// ===== /GLADRAGS_LOCK_V1 =====
