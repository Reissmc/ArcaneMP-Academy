// academy-galleons: the Galleon currency, and Ollivanders' wand shop.
//   Every character has their own purse. New characters start with STARTING_PURSE,
//   and everyone gets DAILY_ALLOWANCE the first time they join each day (UK time).
//   Ollivanders: stand at the counter, press F, design a wand, buy it. It replaces your wand for good.
// Players: /galleons   /pay <name> <amount>
// Staff:   /galleons <name>   /galleons give|take|set <name> <amount>   /wandshop here   /wandshop probe

// ===================== CONFIGURATION =====================
const STARTING_PURSE = 50;
const DAILY_ALLOWANCE = 10;
const WAND_PRICE = 30;
const SHOP_RANGE_CM = 400;          // how close to the counter you must be
const MAX_PAY = 10000;              // most one /pay can move
const DEFAULT_WOODS = 10;           // wood styles offered until /wandshop probe finds the real number
const HANDLES = 14;                 // H000 - H013 (from the game's Field Guide)
const FINISHES = 3;                 // M00 - M02
// Lore only: shown on the receipt and saved with the wand for roleplay.
const LORE_WOODS = ["Acacia", "Alder", "Apple", "Ash", "Aspen", "Beech", "Blackthorn", "Black Walnut", "Cedar", "Cherry", "Chestnut", "Cypress", "Dogwood", "Ebony", "English Oak", "Fir", "Hawthorn", "Hazel", "Holly", "Hornbeam", "Larch", "Laurel", "Maple", "Pear", "Pine", "Poplar", "Red Oak", "Redwood", "Rowan", "Silver Lime", "Spruce", "Sycamore", "Vine", "Walnut", "Willow", "Yew"];
const CORES = ["Phoenix Feather", "Dragon Heartstring", "Unicorn Hair"];
const FLEX = ["Unyielding", "Rigid", "Quite Inflexible", "Slightly Yielding", "Surprisingly Swishy", "Pliant", "Supple", "Quite Bendy"];
const LENGTHS = ["9", "9½", "10", "10½", "11", "11½", "12", "12½", "13", "13½", "14", "14½"];
// =========================================================

const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const PURSES_FILE = path.join(DATA, "purses.json");
const WANDS_FILE = path.join(DATA, "wands.json");
const SHOP_FILE = path.join(DATA, "shop.json");
const UI_DATA = path.join(__dirname, "..", "..", "academy-ui", "data");
const CHAR_DIR = path.join(__dirname, "..", "..", "academy-characters", "server", "data");

const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-galleons] Save failed:", e.message); } }
const say = (p, t) => { try { p.sendChat("[Galleons] " + t); } catch (_) {} };
const notice = (p, t) => { try { p.emit("academy:notice", JSON.stringify({ message: t })); } catch (_) {} };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const findOnline = (n) => online().find(p => key(p.nickname) === key(n)) || null;
const today = () => { try { return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" }); } catch (_) { return new Date().toISOString().slice(0, 10); } };
const pad = (n, w) => String(n).padStart(w, "0");

const purses = readJson(PURSES_FILE, {}) || {};
const wands = readJson(WANDS_FILE, {}) || {};
const shop = readJson(SHOP_FILE, {}) || {};
const savePurses = () => writeJson(PURSES_FILE, purses);
const saveWands = () => writeJson(WANDS_FILE, wands);
const saveShop = () => writeJson(SHOP_FILE, shop);
const woodCount = () => Array.isArray(shop.woods) && shop.woods.length ? shop.woods.length : DEFAULT_WOODS;
const woodIds = () => Array.isArray(shop.woods) && shop.woods.length ? shop.woods : Array.from({ length: DEFAULT_WOODS }, (_, i) => i);

function isStaff(player) {
    const k = key(player.nickname);
    if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function hasCharacter(nick) { const c = readJson(path.join(CHAR_DIR, fileKey(nick) + ".json"), null); return !!(c && c.look); }

// ----- purses -----
function purse(nick) {
    const k = key(nick);
    if (!purses[k]) purses[k] = { g: STARTING_PURSE, lastDaily: null, started: new Date().toISOString() };
    return purses[k];
}
function balance(nick) { const p = purses[key(nick)]; return p ? p.g : 0; }
function sendPurse(player, gained) {
    try { player.emit("academy:galleons", JSON.stringify({ galleons: balance(player.nickname), gained: gained || 0 })); } catch (_) {}
}
function addGalleons(nick, amount) {
    const p = purse(nick);
    p.g = Math.max(0, Math.round(p.g + amount));
    savePurses();
    const pl = findOnline(nick);
    if (pl) sendPurse(pl, amount);
    return p.g;
}
function dailyAllowance(player) {
    if (!hasCharacter(player.nickname)) return;
    const p = purse(player.nickname);
    const d = today();
    if (p.lastDaily === d) { sendPurse(player); return; }
    const first = p.lastDaily === null;
    p.lastDaily = d;
    p.g += DAILY_ALLOWANCE;
    savePurses();
    sendPurse(player, DAILY_ALLOWANCE);
    setTimeout(() => notice(player, (first ? "You have " + STARTING_PURSE + " Galleons to start with. " : "") + "Daily allowance: +" + DAILY_ALLOWANCE + " Galleons."), 4000);
}

// ----- wands -----
function styleOf(c) { return "T" + pad(c.wood, 3) + "_M" + pad(c.woodFinish, 2) + "_H" + pad(c.handle, 3) + "_M" + pad(c.handleFinish, 2); }
function applyWand(player, style, cb) {
    let look;
    try { look = player.getLook(); } catch (e) { cb && cb(e); return; }
    if (!look || !look.presets || !Object.keys(look.presets).length) { cb && cb(new Error("no look yet")); return; }
    look.wandStyle = style;
    player.setLook(look, (error) => {
        if (error) { cb && cb(error); return; }
        let back = null;
        try { back = (player.getLook() || {}).wandStyle || null; } catch (_) {}
        cb && cb(null, back === style);
    });
}
function saveWandToCharacter(nick, style) {
    const f = path.join(CHAR_DIR, fileKey(nick) + ".json");
    const c = readJson(f, null);
    if (!c || !c.look) return;
    c.look.wandStyle = style;
    try { fs.writeFileSync(f, JSON.stringify(c)); } catch (e) { console.error("[academy-galleons] Could not save wand to character:", e.message); }
}
function reapplyWand(player) {
    const w = wands[key(player.nickname)];
    if (!w || !w.style) return;
    let cur = null;
    try { cur = (player.getLook() || {}).wandStyle || null; } catch (_) {}
    if (cur !== w.style) applyWand(player, w.style, () => {});
}

// ----- joining / switching character -----
function onEntered(nick) {
    const p = findOnline(nick);
    if (!p) return;
    setTimeout(() => { if (p.connected !== false) { dailyAllowance(p); sendShopSpot(p); } }, 1500);
    setTimeout(() => { if (p.connected !== false) reapplyWand(p); }, 5000);
}
Events.on("academy:player:entered", onEntered);
Events.on("academy:character:created", onEntered);
Events.on("loadingFinished", (player) => setTimeout(() => { sendPurse(player); sendShopSpot(player); reapplyWand(player); }, 4000));
Events.onClient("academy:galleons:request", (player) => { sendPurse(player); sendShopSpot(player); });

// Each character keeps their own purse and wand.
Events.on("academy:alt:switch", (nick, fromSlot, toSlot) => {
    const k = key(nick);
    for (const store of [purses, wands]) {
        if (store[k] !== undefined) store[k + "#slot" + fromSlot] = store[k];
        else delete store[k + "#slot" + fromSlot];
        if (store[k + "#slot" + toSlot] !== undefined) { store[k] = store[k + "#slot" + toSlot]; delete store[k + "#slot" + toSlot]; }
        else delete store[k];
    }
    savePurses(); saveWands();
    setTimeout(() => { const p = findOnline(nick); if (p) sendPurse(p); }, 2500);
});

// ----- the shop -----
function sendShopSpot(player) {
    if (!shop.counter) return;
    try { player.emit("academy:wandshop:spot", JSON.stringify(shop.counter)); } catch (_) {}
}
function atCounter(player) {
    if (!shop.counter) return false;
    let pos = null; try { pos = player.position; } catch (_) {}
    if (!pos) return false;
    const c = shop.counter;
    return Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z) <= SHOP_RANGE_CM;
}
function shopData(player) {
    const w = wands[key(player.nickname)] || null;
    return {
        price: WAND_PRICE, galleons: balance(player.nickname),
        woods: woodIds(), handles: HANDLES, finishes: FINISHES,
        loreWoods: LORE_WOODS, cores: CORES, flex: FLEX, lengths: LENGTHS,
        current: w,
    };
}
Events.onClient("academy:wandshop:open", (player) => {
    if (!atCounter(player)) return;
    if (!hasCharacter(player.nickname)) return;
    player.emit("academy:wandshop:show", JSON.stringify(shopData(player)));
});

const buying = new Set();
Events.onClient("academy:wandshop:buy", (player, raw) => {
    const reply = (ok, message) => { try { player.emit("academy:wandshop:result", JSON.stringify({ ok, message, data: shopData(player) })); } catch (_) {} };
    if (buying.has(player.id)) return;
    if (!atCounter(player)) { reply(false, "You need to be at Ollivanders' counter."); return; }
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) { d = {}; }
    d = d || {};
    const c = {
        wood: Number(d.wood), woodFinish: Number(d.woodFinish), handle: Number(d.handle), handleFinish: Number(d.handleFinish),
        loreWood: String(d.loreWood || ""), core: String(d.core || ""), flex: String(d.flex || ""), length: String(d.length || ""),
    };
    const int = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
    if (!woodIds().includes(c.wood) || !int(c.woodFinish, FINISHES) || !int(c.handle, HANDLES) || !int(c.handleFinish, FINISHES)) { reply(false, "Ollivander doesn't make that wand."); return; }
    if (!LORE_WOODS.includes(c.loreWood) || !CORES.includes(c.core) || !FLEX.includes(c.flex) || !LENGTHS.includes(c.length)) { reply(false, "Choose a wood, core, length and flexibility."); return; }
    if (balance(player.nickname) < WAND_PRICE) { reply(false, "You need " + WAND_PRICE + " Galleons. You have " + balance(player.nickname) + "."); return; }
    const style = styleOf(c);
    const mine = wands[key(player.nickname)];
    if (mine && mine.style === style) { reply(false, "That's the wand you already carry. Change its wood or handle to buy a new one."); return; }
    buying.add(player.id);
    applyWand(player, style, (error, took) => {
        buying.delete(player.id);
        if (error || !took) {
            // The game didn't take it: put their old wand back and charge nothing.
            const old = wands[key(player.nickname)];
            if (old && old.style) applyWand(player, old.style, () => {});
            reply(false, "That wand wouldn't take shape. Try another wood or handle (you weren't charged).");
            console.log("[academy-galleons] Wand " + style + " refused for " + player.nickname + (error ? ": " + (error.code || error.message) : ""));
            return;
        }
        addGalleons(player.nickname, -WAND_PRICE);
        wands[key(player.nickname)] = Object.assign({ style, bought: new Date().toISOString() }, c);
        saveWands();
        saveWandToCharacter(player.nickname, style);
        console.log("[academy-galleons] " + player.nickname + " bought wand " + style + " (" + c.loreWood + ", " + c.core + ")");
        reply(true, c.length + "\" " + c.loreWood + " with a " + c.core + " core, " + c.flex.toLowerCase() + ". It's yours.");
    });
});

// ----- chat commands -----
Events.on("chatCommand", (player, message, command, argsIn) => {
    const cmd = key(command);
    // ARGS_FIX_V1: read the arguments whether the server sends them separately or as the whole chat line (with or without the command)
    const parts = String(message || "").trim().split(/\s+/).filter(Boolean);
    const args = (Array.isArray(argsIn) && argsIn.length) ? argsIn.map(String)
        : (parts.length && key(parts[0].replace(/^\//, "")) === cmd ? parts.slice(1) : parts);
    if (cmd === "galleons" || cmd === "gold" || cmd === "pay") console.log("[academy-galleons] /" + cmd + " from " + player.nickname + " args=" + JSON.stringify(args));
    if (cmd === "galleons" || cmd === "gold") {
        if (!args.length || !isStaff(player)) { say(player, "You have " + balance(player.nickname) + " Galleons."); return; }
        const sub = key(args[0]);
        if (["give", "take", "set"].includes(sub)) {
            const t = args[1], n = Math.floor(Number(args[2]));
            if (!t || !Number.isFinite(n) || n < 0) { say(player, "Use /galleons " + sub + " <name> <amount>"); return; }
            const before = balance(t);
            const after = sub === "give" ? addGalleons(t, n) : sub === "take" ? addGalleons(t, -n) : addGalleons(t, n - before);
            say(player, key(t) + " now has " + after + " Galleons.");
            const tp = findOnline(t);
            if (tp && tp !== player && after !== before) say(tp, (after > before ? "A member of staff gave you " + (after - before) : "A member of staff took " + (before - after)) + " Galleons.");
            console.log("[academy-galleons] " + player.nickname + " " + sub + " " + key(t) + " " + n + " -> " + after);
            return;
        }
        say(player, key(args[0]) + " has " + balance(args[0]) + " Galleons.");
        return;
    }
    if (cmd === "pay") {
        const t = findOnline(args[0]), n = Math.floor(Number(args[1]));
        if (!t || !Number.isFinite(n) || n <= 0 || n > MAX_PAY) { say(player, "Use /pay <name> <amount> (they must be online)."); return; }
        if (t === player) { say(player, "You can't pay yourself."); return; }
        let a = null, b = null; try { a = player.position; b = t.position; } catch (_) {}
        if (a && b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 500) { say(player, "Stand next to them to hand over Galleons."); return; }
        if (balance(player.nickname) < n) { say(player, "You only have " + balance(player.nickname) + " Galleons."); return; }
        addGalleons(player.nickname, -n); addGalleons(t.nickname, n);
        say(player, "You gave " + n + " Galleons to " + t.nickname + ".");
        say(t, player.nickname + " gave you " + n + " Galleons.");
        console.log("[academy-galleons] " + player.nickname + " paid " + t.nickname + " " + n); try { Events.emit("academy:econ:paylog", player.nickname, t.nickname, n); } catch (_) {}
        return;
    }
    if (cmd === "wandshop") {
        if (!isStaff(player)) { say(player, "Admins only."); return; }
        const sub = key(args[0]);
        if (sub === "here") {
            let pos = null, vw = 0; try { pos = player.position; vw = player.virtualWorld; } catch (_) {}
            if (!pos) { say(player, "Couldn't read your position."); return; }
            shop.counter = { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z), vw };
            saveShop();
            for (const p of online()) sendShopSpot(p);
            say(player, "Ollivanders' counter set here. Players within " + (SHOP_RANGE_CM / 100) + " m can press F.");
            return;
        }
        if (sub === "probe") { probeWoods(player); return; }
        say(player, "Use /wandshop here (stand at the counter) or /wandshop probe.");
        return;
    }
});

// /wandshop probe: tries each wood code on the admin and keeps the ones the game really has.
function probeWoods(player) {
    let original = null; try { original = (player.getLook() || {}).wandStyle || null; } catch (_) {}
    const found = [];
    let i = 0;
    const MAX = 30;
    say(player, "Testing wood styles 0-" + (MAX - 1) + " on your wand. Keep still, this takes about a minute.");
    const next = () => {
        if (i >= MAX || player.connected === false) {
            if (found.length) { shop.woods = found; saveShop(); }
            say(player, "Found " + found.length + " wood styles: " + (found.length ? found.join(", ") : "none (kept the defaults)") + ".");
            console.log("[academy-galleons] Wood probe found " + found.length + ": " + found.join(","));
            const back = wands[key(player.nickname)];
            const restore = (back && back.style) || original;
            if (restore) applyWand(player, restore, () => {});
            else { try { const l = player.getLook(); delete l.wandStyle; player.setLook(l, () => {}); } catch (_) {} }
            return;
        }
        const n = i++;
        applyWand(player, "T" + pad(n, 3) + "_M00_H000_M00", (error, took) => { if (!error && took) found.push(n); setTimeout(next, 300); });
    };
    next();
}

console.log("[academy-galleons] Ready. Purses: " + Object.keys(purses).length + ", wand shop " + (shop.counter ? "set" : "NOT SET (use /wandshop here)") + ", " + woodCount() + " wood styles.");

// ===== CLOTHES_BRIDGE: lets academy-clothes (Gladrags) take payment from purses =====
Events.on("academy:galleons:charge", (reqId, nick, amount) => {
    const n = Math.floor(Number(amount));
    let ok = false;
    try { if (Number.isFinite(n) && n >= 0 && balance(nick) >= n) { addGalleons(nick, -n); ok = true; } } catch (e) { console.error("[academy-galleons] charge failed:", e.message); }
    Events.emit("academy:galleons:charged", reqId, ok, balance(nick));
});
Events.on("academy:galleons:refund", (nick, amount) => {
    const n = Math.floor(Number(amount));
    if (Number.isFinite(n) && n > 0) addGalleons(nick, n);
});
// ===== /CLOTHES_BRIDGE =====

// ===== WANDMAKER_BRIDGE_V1: a wand bought from the player wand shop becomes this character's wand =====
Events.on("academy:galleons:setwand", (nick, rec) => {
    try {
        if (!rec || !/^T\d{3}_M\d{2}_H\d{3}_M\d{2}$/.test(String(rec.style || ""))) return;
        wands[key(nick)] = Object.assign({}, rec, { bought: rec.bought || new Date().toISOString() });
        saveWands();
        saveWandToCharacter(nick, rec.style);
    } catch (e) { console.error("[academy-galleons] setwand failed:", e.message); }
});
