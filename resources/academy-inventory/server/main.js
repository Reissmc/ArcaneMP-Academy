// academy-inventory: the server side of the custom satchel (I key or /inv).
// Reads the server's own inventory model, uses / equips / gives items, and keeps each character's bag between visits.
"use strict";
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const BAGS_FILE = path.join(DATA, "bags.json");
const RES = path.join(__dirname, "..", "..");
const GAL_DATA = path.join(RES, "academy-galleons", "data");
const GIVE_RANGE_CM = 350;

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-inventory] Save failed:", e.message); } }
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const findOnline = (n) => online().find(p => key(p.nickname) === key(n)) || null;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

// ---- does another resource already save inventories or adopt loot? Then leave that to it. ----
function otherResourceUses(pattern) {
    try {
        for (const dir of fs.readdirSync(RES)) {
            if (dir === "academy-inventory") continue;
            const f = path.join(RES, dir, "server", "main.js");
            try { if (pattern.test(fs.readFileSync(f, "utf8"))) return dir; } catch (_) {}
        }
    } catch (_) {}
    return null;
}
const SAVER = otherResourceUses(/inventory\.replace\s*\(/);
const ADOPTER = otherResourceUses(/adoptNative\s*\(/);
const PERSIST = !SAVER;
const ADOPT = !ADOPTER;

// ---- saved bags, one per character (alts swap like purses do) ----
const bags = readJson(BAGS_FILE, {}) || {};
let saveTimer = null;
const saveBags = () => { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = null; writeJson(BAGS_FILE, bags); }, 1500); };
const restored = new Set();   // player ids whose bag has been given back this visit

function snapshot(player) { try { return player.inventory.list(); } catch (_) { return null; } }
function storeBag(player) {
    if (!PERSIST || !restored.has(player.id)) return;   // never overwrite a saved bag before it was restored
    const rows = snapshot(player); if (!rows) return;
    bags[key(player.nickname)] = rows; saveBags();
}
function restoreBag(player) {
    if (!PERSIST) { restored.add(player.id); return; }
    const saved = bags[key(player.nickname)];
    if (Array.isArray(saved) && saved.length) {
        try {
            player.inventory.replace(saved, (error) => {
                if (error) console.warn("[academy-inventory] restore failed for " + player.nickname + ": " + (error.code || error.message));
                restored.add(player.id); sendData(player);
            });
            return;
        } catch (e) { console.warn("[academy-inventory] restore threw:", e.message); }
    }
    restored.add(player.id);
}
Events.on("loadingFinished", (player) => { if (!restored.has(player.id)) setTimeout(() => { if (player.connected !== false) restoreBag(player); }, 1000); });
Events.on("playerInventoryUpdated", (player) => { storeBag(player); if (openFor.has(player.id)) sendData(player); });
Events.on("playerDisconnect", (player) => { storeBag(player); restored.delete(player.id); openFor.delete(player.id); });
Events.on("academy:alt:switch", (nick, fromSlot, toSlot) => {
    if (!PERSIST) return;
    const k = key(nick), p = findOnline(nick);
    const current = p && restored.has(p.id) ? snapshot(p) : bags[k];
    if (current) bags[k + "#slot" + fromSlot] = current; else delete bags[k + "#slot" + fromSlot];
    const next = bags[k + "#slot" + toSlot];
    if (next !== undefined) { bags[k] = next; delete bags[k + "#slot" + toSlot]; } else delete bags[k];
    saveBags();
    if (p) { try { p.inventory.replace(Array.isArray(next) ? next : [], () => sendData(p)); } catch (_) {} }
});

// ---- loot the game hands out (plants, ingredients, gear) joins the bag ----
let ADOPT_IDS = null;
function adoptIds() {
    if (ADOPT_IDS) return ADOPT_IDS;
    try { ADOPT_IDS = (InventoryCatalog.list() || []).filter(d => d && d.kind !== "mount").map(d => d.itemId || d.id).filter(Boolean); }
    catch (_) { ADOPT_IDS = []; }
    return ADOPT_IDS;
}
if (ADOPT) Events.on("playerInventoryNativeDelta", (player, delta) => {
    const ids = adoptIds(); if (!ids.length || !delta) return;
    try { player.inventory.adoptNative(delta.adoptionId, { itemIds: ids }, () => {}); } catch (_) {}
});

// ---- describing items for the UI ----
const catCache = new Map();
function catalog(id) {
    if (catCache.has(id)) return catCache.get(id);
    let d = null; try { d = InventoryCatalog.get(id); } catch (_) {}
    catCache.set(id, d || null); return d || null;
}
function prettyName(id) {
    const MOD_NAMES = { AurorUniform: "Auror Uniform", AurorCoat_Belt: "Auror Coat with Belt", AurorCoat_NoBelt: "Auror Coat without Belt" };
    const mb = String(id).replace(/_(M_)?(Common|Basic)$/i, "").replace(/_M$/, "");
    if (MOD_NAMES[mb]) return MOD_NAMES[mb];
    let s = String(id).replace(/_(Basic|Superb|Extraordinary|Legendary)$/i, "").replace(/_\d+$/, "");
    const NOUN = { head: "Hat", hat: "Hat", face: "Eyewear", glasses: "Eyewear", neck: "Neckwear", scarf: "Neckwear", back: "Cloak", cloak: "Cloak", hand: "Gloves", gloves: "Gloves", outfit: "Outfit" };
    const g = /^([A-Za-z]+)_(\d+)/.exec(String(id));
    if (g && NOUN[g[1].toLowerCase()]) return NOUN[g[1].toLowerCase()] + " No. " + parseInt(g[2], 10);
    return s.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
}
const SLOT_OF = { head: "Head", hat: "Head", face: "Face", glasses: "Face", neck: "Neck", scarf: "Neck", back: "Back", cloak: "Back", hand: "Hands", gloves: "Hands", outfit: "Outfit" };
// MOD_SLOTS_V1: slots for clothes from game mods (their ids don't start with the slot name).
const MOD_SLOT = [[/^aurorcoat/i, "Back"], [/^auroruniform/i, "Outfit"]];
function gearSlot(id) {
    for (const [re, slot] of MOD_SLOT) if (re.test(String(id))) return slot;
    const p = key(String(id).split("_")[0]); return SLOT_OF[p] || null;
}
function rarity(id) { const m = /_(Basic|Superb|Extraordinary|Legendary)$/i.exec(id); return m ? m[1] : ""; }
function category(row) {
    const d = catalog(row.itemId) || {};
    const holder = String(row.holder || d.holder || d.defaultHolder || "");
    const kind = row.kind || d.kind;
    if (kind === "gear") return "gear";
    if (kind === "tool" || kind === "mount") return "tools";
    if (/potion/i.test(holder) || /potion|edurus|wiggenweld|maxima|focus|invisibility|thunderbrew/i.test(row.itemId)) return "potions";
    if (/plant|seed/i.test(holder) || /mandrake|tentacula|cabbage|puffapod|knotgrass|seed/i.test(row.itemId)) return "plants";
    if (/quest|mission|key/i.test(holder)) return "quest";
    return "ingredients";
}
function usable(row, cat) { return cat === "potions" || cat === "plants"; }
function wandInfo(nick) {
    const w = (readJson(path.join(GAL_DATA, "wands.json"), {}) || {})[key(nick)];
    if (!w) return null;
    return { wood: w.loreWood || "", core: w.core || "", length: w.length || "", flex: w.flex || "", style: w.style || "" };
}
function galleons(nick) { const p = (readJson(path.join(GAL_DATA, "purses.json"), {}) || {})[key(nick)]; return p ? p.g : null; }

// INVPICS_V2: body type and house, so clothes show the same picture as in Gladrags
function invMe(player) {
    const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
    const c = readJson(path.join(RES, "academy-characters", "server", "data", key(player.nickname).replace(/[^a-z0-9_-]/g, "") + ".json"), {}) || {};
    const look = c.look || {}, preset = String((look.presets && look.presets.preset) || "");
    let h = ""; try { h = player.house || ""; } catch (_) {}
    if (!HOUSES.includes(h)) h = (c.sorting && c.sorting.house) || look.house || "";
    return { g: /female/i.test(preset) ? "F" : "M", h: HOUSES.includes(h) ? h : "" };
}
function sendData(player, note) {
    let rows = []; try { rows = player.inventory.list() || []; } catch (_) {}
    const items = rows.filter(r => !/_Hidden$/i.test(String(r.itemId || ""))).map((r, i) => {
        const cat = category(r);
        return {
            idx: i, itemId: r.itemId, name: prettyName(r.itemId), count: r.count || 1, cat,
            holder: r.holder || "", variation: r.variation || "", equipped: !!r.equipped && !isHidden(r),
            slot: cat === "gear" ? gearSlot(r.itemId) : null, rarity: cat === "gear" ? rarity(r.itemId) : "",
            stats: r.stats ? { level: r.stats.level, offense: r.stats.offense, defense: r.stats.defense, cooldown: r.stats.cooldown } : null,
            usable: usable(r, cat), tool: cat === "tools" && r.kind === "tool"
        };
    });
    // SHOPS_POCKETS_V1: sweets and joke items bought in Hogsmeade (kept by academy-shops) show in the satchel.
    try {
        const pk = (readJson(path.join(RES, "academy-shops", "data", "pockets.json"), {}) || {})[key(player.nickname)] || {};
        let n = items.length;
        for (const [id, c] of Object.entries(pk)) if (c > 0) items.push({ idx: n++, itemId: "shop:" + id, name: prettyName(id), count: c, cat: "food",
            holder: "Pockets", variation: "", equipped: false, slot: null, rarity: "", stats: null, usable: true, tool: false });
    } catch (_) {}
    const near = online().filter(o => o.id !== player.id && dist(o, player) <= GIVE_RANGE_CM).map(o => o.nickname);
    try {
        player.emit("academy:inv:data", JSON.stringify({ me: invMe(player), items, wand: wandInfo(player.nickname), galleons: galleons(player.nickname), near, note: note || "" }));
    } catch (_) {}
}
function dist(a, b) { try { const p = a.position, q = b.position; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); } catch (_) { return Infinity; } }
const openFor = new Set();
const reply = (player, ok, msg) => { try { player.emit("academy:inv:result", JSON.stringify({ ok, message: msg })); } catch (_) {} sendData(player); };

Events.onClient("academy:inv:open", (player) => { openFor.add(player.id); sendData(player); });
Events.onClient("academy:inv:closed", (player) => { openFor.delete(player.id); });
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "inv" && key(command) !== "inventory" && key(command) !== "bag") return;
    try { player.emit("academy:inv:toggle", "{}"); } catch (_) {}
});

function findRow(player, req) {
    let rows = []; try { rows = player.inventory.list() || []; } catch (_) {}
    return rows.find(r => r.itemId === req.itemId && (r.variation || "") === (req.variation || "")) || null;
}
// HIDE_V1: the game never leaves a gear slot empty, so "Take off" keeps the piece equipped but hidden.
const hiddenOf = (id) => { const sl = gearSlot(id); return (sl === "Hands" ? "Hand" : sl || String(id).split("_")[0]) + "_Hidden"; };
const isHidden = (r) => /_Hidden$/i.test(String(r.appearanceOverride || ""));
// HIDE_V2: "Take off" wears the slot's Hidden item; "Wear" swaps back. Hidden items never show in the bag.
function swapGear(player, row, slot, wear, step) {
    // SWAP_V2: never touch appearanceOverride. Wear equips the piece (a piece with a leftover look value from earlier
    // versions is swapped for a fresh copy first). Take off equips the slot's invisible "<Slot>_Hidden" piece.
    step = step || 0;
    const log = (t) => console.log("[academy-inventory] gear " + player.nickname + ": " + t);
    const fail = (t) => { log(t); reply(player, false, t); };
    const sameAs = (a, b) => a.itemId === b.itemId && (a.variation || "") === (b.variation || "");
    let rows = []; try { rows = player.inventory.list() || []; } catch (_) {}
    let target;
    if (wear) {
        target = rows.find(r => sameAs(r, row)) || rows.find(r => r.itemId === row.itemId);
        if (!target) { fail("That piece isn't in your bag any more."); return; }
        if (String(target.appearanceOverride || "") !== "") {
            if (step > 1) { fail("Couldn't reset " + prettyName(row.itemId) + "."); return; }
            try {
                player.inventory.remove(target.itemId, 1, { variation: target.variation }, (e1) => {
                    if (e1) { fail("Couldn't reset that piece (" + (e1.code || "remove") + ")."); return; }
                    player.inventory.give(target.itemId, 1, { identified: true }, (e2) => {
                        if (e2) { fail("Couldn't reset that piece (" + (e2.code || "give") + ")."); return; }
                        log("reset " + target.itemId);
                        swapGear(player, { itemId: target.itemId, variation: "" }, slot, true, step + 1);
                    });
                });
            } catch (e) { fail("Couldn't reset that piece."); }
            return;
        }
    } else {
        const hid = hiddenOf(row.itemId);
        target = rows.find(r => r.itemId === hid);
        if (!target) {
            if (step > 0) { fail("The game wouldn't give the invisible " + slot + " piece."); return; }
            try {
                player.inventory.give(hid, 1, { identified: true }, (e) => {
                    if (e) { fail("Couldn't take that off (" + (e.code || "error") + ")."); return; }
                    swapGear(player, row, slot, false, step + 1);
                });
            } catch (e) { fail("Couldn't take that off."); }
            return;
        }
    }
    const next = rows.map(r => {
        if (sameAs(r, target)) return Object.assign({}, r, { equipped: true });
        if (r.kind === "gear" && slot && gearSlot(r.itemId) === slot && r.equipped) return Object.assign({}, r, { equipped: false });
        return r;
    });
    try {
        player.inventory.replace(next, (error) => {
            if (error) { fail("Couldn't change your gear (" + (error.code || "error") + ")."); return; }
            log((wear ? "wear " : "take off ") + target.itemId + " ok");
            reply(player, true, prettyName(row.itemId) + (wear ? " equipped." : " taken off."));
        });
    } catch (e) { fail("Couldn't change your gear."); }
}
// MINI_REJOIN: the same two steps hogwarts-rp runs when you join - re-apply the look, then the inventory.
function miniRejoin(player) {
    const log = (t) => console.log("[academy-inventory] redraw " + player.nickname + ": " + t);
    setTimeout(() => {
        let look = null;
        try { look = player.getLook(); if (typeof look === "string") look = JSON.parse(look); } catch (e) { log("getLook failed " + e.message); }
        const again = () => {
            let rows = null; try { rows = player.inventory.list(); } catch (e) { log("list failed " + e.message); return; }
            try { player.inventory.replace(rows, (error) => log("inventory " + (error ? "refused " + (error.code || error.message) : "ok"))); }
            catch (e) { log("replace threw " + e.message); }
        };
        if (!look) { again(); return; }
        try { player.setLook(look, (error) => { log("look " + (error ? "refused " + (error.code || error.message) : "ok")); setTimeout(again, 250); }); }
        catch (e) { log("setLook threw " + e.message); again(); }
    }, 250);
}
// LOOK_REFRESH: re-apply the character's look so the game redraws their clothes straight away (like rejoining does).
function refreshLook(player) {
    setTimeout(() => {
        try {
            let look = player.getLook();
            if (typeof look === "string") { try { look = JSON.parse(look); } catch (_) {} }
            if (look) player.setLook(look, (error) => { if (error) console.log("[academy-inventory] look refresh: " + (error.code || error.message)); });
        } catch (e) { console.log("[academy-inventory] look refresh failed: " + e.message); }
    }, 300);
}
Events.onClient("academy:inv:action", (player, raw) => {
    { const rq = parse(raw); if (String(rq.itemId || "").startsWith("shop:")) {
        if (rq.action === "use") { Events.emit("academy:shops:bagUse", player.nickname, String(rq.itemId).slice(5)); setTimeout(() => sendData(player), 300); }
        else reply(player, false, "Sweets and joke items can only be used.");
        return; } }
    const req = parse(raw), row = findRow(player, req);
    if (!row) { reply(player, false, "That item isn't in your bag any more."); return; }
    const cat = category(row);
    if (req.action === "use") {
        if (!usable(row, cat)) { reply(player, false, "That can't be used from the bag."); return; }
        try {
            player.inventory.use(row.itemId, {}, (error) => {
                if (error) reply(player, false, error.code === "USE_IN_PROGRESS" ? "Wait a moment..." : error.code === "ITEM_NOT_USABLE" ? "That can't be used right now." : "Couldn't use it.");
                else reply(player, true, prettyName(row.itemId) + " used.");
            });
        } catch (e) { reply(player, false, "Couldn't use it."); }
        return;
    }
    if (req.action === "equip" || req.action === "unequip") {
        if (cat !== "gear") { reply(player, false, "Only gear can be worn."); return; }
        const slot = gearSlot(row.itemId), wear = req.action === "equip";
        swapGear(player, row, slot, wear, false);
        return;
    }
    if (req.action === "give") {
        const target = findOnline(req.to);
        const n = Math.max(1, Math.min(row.count || 1, req.count | 0 || 1));
        if (!target || target.id === player.id) { reply(player, false, "They aren't here."); return; }
        if (dist(target, player) > GIVE_RANGE_CM) { reply(player, false, target.nickname + " is too far away. Stand next to them."); return; }
        if (cat === "gear" && row.equipped) { reply(player, false, "Take it off first."); return; }
        const opts = cat === "gear" && row.stats ? { stats: row.stats, identified: row.identified } : {};
        try {
            player.inventory.remove(row.itemId, n, cat === "gear" ? { variation: row.variation } : {}, (error) => {
                if (error) { reply(player, false, "Couldn't hand it over."); return; }
                target.inventory.give(row.itemId, n, opts, (err2) => {
                    if (err2) { player.inventory.give(row.itemId, n, opts, () => {}); reply(player, false, target.nickname + " couldn't take it."); return; }
                    reply(player, true, "You gave " + target.nickname + " " + (n > 1 ? n + "x " : "") + prettyName(row.itemId) + ".");
                    try { target.emit("academy:inv:result", JSON.stringify({ ok: true, message: player.nickname + " gave you " + (n > 1 ? n + "x " : "") + prettyName(row.itemId) + "." })); } catch (_) {}
                    if (openFor.has(target.id)) sendData(target);
                });
            });
        } catch (e) { reply(player, false, "Couldn't hand it over."); }
        return;
    }
    if (req.action === "tool") { reply(player, true, ""); return; }
    reply(player, false, "Unknown action.");
});

// Players already online when the resource (re)starts.
for (const p of online()) restored.add(p.id);
console.log("[academy-inventory] Ready. Saving bags: " + (PERSIST ? "yes" : "no, " + SAVER + " does it") + ". Adopting loot: " + (ADOPT ? "yes" : "no, " + ADOPTER + " does it") + ".");

// ===== ADMIN_SPAWN_V1: Admin Menu "Spawn Items" =====
const SPAWN_UI = path.join(RES, "academy-ui", "data");
function spawnAllowed(player) {
    const k = key(player.nickname);
    const perms = readJson(path.join(SPAWN_UI, "permissions.json"), {}) || {};
    if (String(perms[k] || "").toLowerCase() === "admin") return true;
    const e = (readJson(path.join(SPAWN_UI, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Headmaster"));
}
let SPAWN_IDS = null;
function spawnCatalog() {
    if (SPAWN_IDS && SPAWN_IDS.length) return SPAWN_IDS;
    let list = [];
    try { list = InventoryCatalog.list() || []; } catch (_) {}
    SPAWN_IDS = list.map(d => ({ id: d && (d.itemId || d.id), kind: (d && d.kind) || "" }))
        .filter(d => d.id && !/_Hidden$/i.test(String(d.id)));
    for (const d of SPAWN_IDS) d.name = prettyName(d.id);
    return SPAWN_IDS;
}
Events.onClient("academy:spawn:open", (player) => {
    try {
        const ok = spawnAllowed(player);
        const names = ok ? online().map(p => String(p.nickname || "")).filter(Boolean).sort((a, b) => a.localeCompare(b)) : [];
        player.emit("academy:spawn:players", JSON.stringify({ allowed: ok, players: names }));
    } catch (_) {}
});
Events.onClient("academy:spawn:search", (player, raw) => {
    if (!spawnAllowed(player)) return;
    const q = String(parse(raw).q || "").trim().toLowerCase().slice(0, 60);
    const words = q.split(/\s+/).filter(Boolean);
    const all = spawnCatalog();
    const hits = [];
    for (const d of all) {
        const hay = (String(d.id) + " " + d.name).toLowerCase();
        if (words.every(w => hay.includes(w))) { hits.push({ id: d.id, name: d.name, kind: d.kind }); if (hits.length >= 80) break; }
    }
    try { player.emit("academy:spawn:items", JSON.stringify({ q, items: hits, total: all.length })); } catch (_) {}
});
Events.onClient("academy:spawn:give", (player, raw) => {
    const say = (ok, message) => { try { player.emit("academy:spawn:result", JSON.stringify({ ok, message })); } catch (_) {} };
    if (!spawnAllowed(player)) { say(false, "Only Admins can spawn items."); return; }
    const req = parse(raw);
    const target = findOnline(req.to);
    const id = String(req.itemId || "");
    const n = Math.max(1, Math.min(999, parseInt(req.count, 10) || 1));
    if (!target) { say(false, "That player isn't online any more."); return; }
    if (!id || !catalog(id)) { say(false, "That item isn't in the game's item list."); return; }
    const opts = category({ itemId: id }) === "gear" ? { identified: true } : {};
    try {
        target.inventory.give(id, n, opts, (error) => {
            if (error) { say(false, "The game refused it (" + (error.code || error.message || "error") + ")."); return; }
            console.log("[academy-inventory] SPAWN: " + player.nickname + " gave " + n + "x " + id + " to " + target.nickname);
            say(true, "Gave " + target.nickname + " " + (n > 1 ? n + "x " : "") + prettyName(id) + ".");
            try { target.emit("academy:inv:result", JSON.stringify({ ok: true, message: "You received " + (n > 1 ? n + "x " : "") + prettyName(id) + "." })); } catch (_) {}
            if (openFor.has(target.id)) sendData(target);
        });
    } catch (e) { say(false, "Couldn't give that item."); }
});
