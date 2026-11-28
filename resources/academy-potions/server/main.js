// academy-potions: brew potions at cauldrons in the Potions classroom.
// Staff stand next to each cauldron and type /cauldron add. Players walk up, press F, pick a recipe and brew:
// add ingredients in order, stir with the rod (clockwise / anti-clockwise) and keep the heat right on the thermometer.
// A finished brew goes into the player's satchel as the real game potion.
"use strict";
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-potions/server";
const RES = path.join(HERE, "..", "..");
const DATA = path.join(HERE, "..", "data");
const FILE = path.join(DATA, "cauldrons.json");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const OWNER = "reiss1892";
const USE_RANGE_CM = 450;
const COOLDOWN_MS = 15000;

const RECIPES = {
    potions: {
        wiggenweld: {
            name: "Wiggenweld Potion", colour: "#79c86a", year: 1, desc: "Heals wounds and restores vitality.",
            items: ["WiggenweldPotion", "Wiggenweld", "HealthPotion"],
            steps: [{ heat: [55, 70] }, { add: "Horklump Juice" }, { stir: "cw", turns: 3 }, { add: "Stinksap" }, { stir: "ccw", turns: 2 }, { heat: [25, 40], hold: 3 }],
        },
        focus: {
            name: "Focus Potion", colour: "#58a6e0", year: 2, desc: "Sharpens the mind so spells recover faster.",
            items: ["FocusPotion", "Focus", "AMFillPotion"],
            steps: [{ heat: [40, 55] }, { add: "Lacewing Flies" }, { add: "Lacewing Flies" }, { stir: "cw", turns: 2 }, { add: "Fluxweed Stem" }, { stir: "cw", turns: 2 }, { heat: [40, 55], hold: 4 }],
        },
        edurus: {
            name: "Edurus Potion", colour: "#d9a84a", year: 3, desc: "Hardens the skin against harm.",
            items: ["EdurusPotion", "Edurus", "DefensePotion"],
            steps: [{ heat: [70, 85] }, { add: "Ashwinder Eggs" }, { stir: "cw", turns: 2 }, { add: "Mongrel Fur" }, { add: "Mongrel Fur" }, { stir: "ccw", turns: 3 }, { heat: [70, 85], hold: 3 }],
        },
        maxima: {
            name: "Maxima Potion", colour: "#c8443a", year: 4, desc: "Strengthens every spell you cast.",
            items: ["MaximaPotion", "Maxima", "DamagePotion"],
            steps: [{ heat: [80, 95] }, { add: "Spider Fang" }, { stir: "ccw", turns: 4 }, { add: "Leech Juice" }, { add: "Leech Juice" }, { stir: "cw", turns: 1 }, { heat: [60, 75], hold: 3 }],
        },
        invisibility: {
            name: "Invisibility Potion", colour: "#cdd6e6", year: 5, desc: "Turns the drinker unseen for a short while.",
            items: ["InvisibilityPotion", "Invisibility"],
            steps: [{ heat: [30, 45] }, { add: "Moonstone" }, { stir: "ccw", turns: 5 }, { add: "Knotgrass" }, { add: "Knotgrass" }, { heat: [65, 80], hold: 3 }, { stir: "cw", turns: 1 }],
        },
        thunderbrew: {
            name: "Thunderbrew Potion", colour: "#8a6ad9", year: 6, desc: "A stormy brew that strikes nearby foes.",
            items: ["ThunderbrewPotion", "Thunderbrew", "AutoDamagePotion"],
            steps: [{ heat: [85, 98] }, { add: "Shrivelfig" }, { stir: "cw", turns: 3 }, { add: "Stench of the Dead" }, { stir: "ccw", turns: 3 }, { heat: [85, 98], hold: 2 }],
        },
    },
    ingredients: {
        "Horklump Juice": { glyph: "drop", colour: "#c98a5a", items: ["HorklumpJuice"] },
        "Stinksap": { glyph: "drop", colour: "#6e8a3a", items: ["Stinksap"] },
        "Lacewing Flies": { glyph: "wing", colour: "#9fc7a8", items: ["LacewingFlies", "LacewingFly"] },
        "Fluxweed Stem": { glyph: "leaf", colour: "#7aa85a", items: ["FluxweedStem", "Fluxweed"] },
        "Ashwinder Eggs": { glyph: "egg", colour: "#e07a4a", items: ["AshwinderEggs"] },
        "Mongrel Fur": { glyph: "fur", colour: "#8a6a4a", items: ["MongrelFur"] },
        "Spider Fang": { glyph: "fang", colour: "#e8e0d0", items: ["SpiderFang"] },
        "Leech Juice": { glyph: "drop", colour: "#7a2a3a", items: ["LeechJuice"] },
        "Moonstone": { glyph: "gem", colour: "#c8d8f0", items: ["Moonstone"] },
        "Knotgrass": { glyph: "leaf", colour: "#9ab86a", items: ["Knotgrass"] },
        "Shrivelfig": { glyph: "fig", colour: "#8a4a7a", items: ["Shrivelfig"] },
        "Stench of the Dead": { glyph: "skull", colour: "#7a8a7a", items: ["StenchOfTheDead", "StenchoftheDead"] },
    },
};

const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function posOf(p) { try { const q = p.position; return q && [q.x, q.y, q.z].every(Number.isFinite) ? { x: q.x, y: q.y, z: q.z } : null; } catch (_) { return null; } }
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
function say(p, t) { try { p.emit("academy:chat:local", "[Potions] " + t); } catch (_) {} }
function charName(nick) { const c = readJson(path.join(CHAR_DIR, fileKey(nick) + ".json"), null) || {}; return [c.first, c.last].filter(Boolean).join(" ") || nick; }
function isStaff(p) {
    if (key(p.nickname) === OWNER) return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[key(p.nickname)];
    const roles = e && Array.isArray(e.roles) ? e.roles : [];
    const legacy = (readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[key(p.nickname)];
    return !!legacy || roles.some(r => /^(admin|gamemaster|professor|head ?professor|headmaster)$/i.test(r));
}

// ---------- saved cauldrons + settings ----------
const store = Object.assign({ cauldrons: [], supplies: "free" }, readJson(FILE, {}));
function save() {
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE + ".tmp", JSON.stringify(store, null, 1)); fs.renameSync(FILE + ".tmp", FILE); }
    catch (e) { console.error("[academy-potions] save failed: " + e.message); }
}
function pushCauldrons(target) {
    const list = store.cauldrons.map(c => ({ id: c.id, x: c.x, y: c.y, z: c.z, cam: c.cam || null }));
    (target ? [target] : online()).forEach(p => { try { p.emit("academy:potions:cauldrons", JSON.stringify(list)); } catch (_) {} });
}

// ---------- match recipes to the game's own item ids ----------
let catalog = [];
const resolved = {};   // display name -> itemId (or null)
function loadCatalog() {
    try { catalog = (InventoryCatalog.list() || []).map(d => ({ id: d.itemId || d.id, type: String(d.itemType || ""), kind: d.kind })).filter(d => d.id); } catch (_) { catalog = []; }
}
function resolveItem(name, candidates, wantPotion) {
    if (name in resolved) return resolved[name];
    if (!catalog.length) loadCatalog();
    const pool = catalog.filter(d => wantPotion ? /potion/i.test(d.type) || /potion/i.test(d.id) : !/gear/i.test(d.type));
    let hit = null;
    for (const c of candidates) { hit = pool.find(d => norm(d.id) === norm(c)); if (hit) break; }
    if (!hit) for (const c of candidates) { const n = norm(c); if (n.length < 5) continue; hit = pool.find(d => norm(d.id).includes(n)); if (hit) break; }
    resolved[name] = hit ? hit.id : null;
    return resolved[name];
}
function potionId(r) { return resolveItem(r.name, r.items, true); }
function ingredientId(name) { const ing = RECIPES.ingredients[name] || {}; return resolveItem(name, [name].concat(ing.items || []), false); }
function needs(r) { const n = {}; r.steps.forEach(s => { if (s.add) n[s.add] = (n[s.add] || 0) + 1; }); return n; }

function counts(player) {
    const out = {}; let rows = [];
    try { rows = player.inventory.list() || []; } catch (_) {}
    rows.forEach(r => { if (r && r.itemId) out[r.itemId] = (out[r.itemId] || 0) + (Number(r.count) || 1); });
    return out;
}
function shelfFor(player) {
    const have = store.supplies === "inventory" ? counts(player) : null;
    return Object.keys(RECIPES.ingredients).map(name => {
        const id = ingredientId(name);
        return { name, glyph: RECIPES.ingredients[name].glyph, colour: RECIPES.ingredients[name].colour, count: have ? (id ? have[id] || 0 : 0) : null };
    });
}

// ---------- brewing sessions ----------
const sessions = new Map();   // nick -> { recipe, cauldron, started, id }
const lastBrew = new Map();
function nearestCauldron(p) {
    const at = posOf(p); if (!at) return null;
    let best = null, bd = Infinity;
    store.cauldrons.forEach(c => { const dd = d3(at, c); if (dd < bd) { bd = dd; best = c; } });
    return best && bd <= USE_RANGE_CM ? best : null;
}
function send(p, ev, data) { try { p.emit(ev, JSON.stringify(data)); } catch (_) {} }

Events.onClient("academy:potions:open", (player) => {
    const c = nearestCauldron(player);
    if (!c) { send(player, "academy:potions:result", { ok: false, error: "Move closer to the cauldron." }); return; }
    const recipes = Object.keys(RECIPES.potions).map(k => {
        const r = RECIPES.potions[k];
        return { key: k, name: r.name, colour: r.colour, desc: r.desc, year: r.year, steps: r.steps, needs: needs(r) };
    });
    send(player, "academy:potions:open", { cauldron: c.id, supplies: store.supplies, recipes, shelf: shelfFor(player) });
});

Events.onClient("academy:potions:start", (player, raw) => {
    let d = raw; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = {}; } }
    const nick = key(player.nickname), r = RECIPES.potions[d && d.recipe];
    const c = nearestCauldron(player);
    const fail = (error) => send(player, "academy:potions:started", { ok: false, error });
    if (!r) return fail("Pick a recipe first.");
    if (!c) return fail("Move closer to the cauldron.");
    const wait = (lastBrew.get(nick) || 0) + COOLDOWN_MS - Date.now();
    if (wait > 0) return fail("Your cauldron is still cooling. Try again in " + Math.ceil(wait / 1000) + "s.");
    const busy = [...sessions.entries()].find(([n, s]) => n !== nick && s.cauldron === c.id);
    if (busy) return fail(charName(busy[0]) + " is already brewing at this cauldron.");
    if (store.supplies === "inventory") {
        const need = needs(r), have = counts(player);
        const missing = Object.keys(need).filter(n => { const id = ingredientId(n); return !id || (have[id] || 0) < need[n]; });
        if (missing.length) return fail("You're missing: " + missing.map(n => need[n] + "× " + n).join(", ") + ".");
        Object.keys(need).forEach(n => { try { player.inventory.remove(ingredientId(n), need[n], {}, () => {}); } catch (_) {} });
    }
    const s = { recipe: d.recipe, cauldron: c.id, started: Date.now(), id: Math.random().toString(36).slice(2) };
    sessions.set(nick, s);
    send(player, "academy:potions:started", { ok: true, session: s.id, recipe: d.recipe, shelf: shelfFor(player) });
});

function grade(q) { return q >= 90 ? "Outstanding" : q >= 75 ? "Exceeds Expectations" : q >= 55 ? "Acceptable" : "Poor"; }
Events.onClient("academy:potions:finish", (player, raw) => {
    let d = raw; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = {}; } }
    const nick = key(player.nickname), s = sessions.get(nick);
    if (!s || !d || d.session !== s.id) return;
    sessions.delete(nick);
    lastBrew.set(nick, Date.now());
    const r = RECIPES.potions[s.recipe];
    const minMs = r.steps.length * 1500;
    const quality = Math.max(0, Math.min(100, Math.round(Number(d.quality) || 0)));
    const name = charName(nick);
    const nearby = online().filter(p => { const a = posOf(p), b = posOf(player); return a && b && d3(a, b) < 2500; });
    if (!d.success || quality < 35 || Date.now() - s.started < minMs) {
        send(player, "academy:potions:result", { ok: false, ruined: true, name: r.name, quality, reason: d.reason || "The brew was ruined." });
        nearby.forEach(p => { if (p !== player) say(p, name + "'s cauldron belches green smoke. The " + r.name + " is ruined!"); });
        return;
    }
    const g = grade(quality), id = potionId(r);
    const finish = (given) => {
        send(player, "academy:potions:result", { ok: true, name: r.name, quality, grade: g, given, colour: r.colour });
        nearby.forEach(p => { if (p !== player) say(p, name + " brewed a " + r.name + " (" + g + ")."); });
        console.log("[academy-potions] " + nick + " brewed " + r.name + " " + quality + "% " + (given ? "-> satchel" : "(no item id)"));
    };
    if (!id) { finish(false); return; }
    try { player.inventory.give(id, 1, {}, (err) => finish(!err)); } catch (_) { finish(false); }
});
Events.onClient("academy:potions:cancel", (player) => { sessions.delete(key(player.nickname)); });
Events.on("playerDisconnect", (player) => sessions.delete(key(player.nickname)));
Events.on("loadingFinished", (player) => setTimeout(() => pushCauldrons(player), 2000));

// ---------- /cauldron (staff) ----------
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "cauldron" && key(command) !== "cauldrons") return;
    if (!isStaff(player)) { say(player, "Only staff can set up cauldrons."); return; }
    // CAULDRON_ARGS_V2: the message may or may not start with the command itself
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === key(command)) args = args.slice(1);
    const sub = key(args[0]);
    if (sub === "add") {
        const at = posOf(player); if (!at) { say(player, "Couldn't read your position."); return; }
        const id = (store.cauldrons.reduce((m, c) => Math.max(m, c.id), 0) || 0) + 1;
        store.cauldrons.push({ id, x: at.x, y: at.y, z: at.z }); save(); pushCauldrons();
        say(player, "Cauldron " + id + " added where you're standing (" + store.cauldrons.length + " in total). Players press F here to brew."); return;
    }
    if (sub === "remove") {
        let c = args[1] && /^\d+$/.test(args[1]) ? store.cauldrons.find(x => x.id === Number(args[1])) : nearestCauldron(player);
        if (!c) { say(player, "Stand at a cauldron or give its number: /cauldron remove <number>"); return; }
        store.cauldrons = store.cauldrons.filter(x => x !== c); save(); pushCauldrons();
        say(player, "Cauldron " + c.id + " removed."); return;
    }
    if (sub === "list") {
        const at = posOf(player);
        if (!store.cauldrons.length) { say(player, "No cauldrons yet. Stand at one and type /cauldron add."); return; }
        store.cauldrons.forEach(c => say(player, "Cauldron " + c.id + (at ? " - " + Math.round(d3(at, c) / 100) + " m away" : "")));
        return;
    }
    if (sub === "supplies") {
        const m = key(args[1]);
        if (m === "free" || m === "inventory") { store.supplies = m; save(); say(player, m === "free" ? "Ingredients now come free from the classroom stores." : "Players now need the ingredients in their own satchel."); }
        else say(player, "Supplies are '" + store.supplies + "'. Use /cauldron supplies free  or  /cauldron supplies inventory");
        return;
    }
    if (sub === "items") {
        loadCatalog(); Object.keys(resolved).forEach(k => delete resolved[k]);
        Object.values(RECIPES.potions).forEach(r => say(player, r.name + " -> " + (potionId(r) || "NOT FOUND")));
        say(player, "Ingredients: " + Object.keys(RECIPES.ingredients).map(n => n + "=" + (ingredientId(n) || "?")).join(", "));
        return;
    }
    if (sub === "camera") {
        const c = nearestCauldron(player);
        if (!c) { say(player, "Stand at the cauldron first."); return; }
        if (key(args[1]) === "clear") { delete c.cam; save(); pushCauldrons(); say(player, "Cauldron " + c.id + " uses the automatic camera again."); return; }
        camAsk.set(key(player.nickname), c.id);
        send(player, "academy:potions:capcam", { id: c.id });
        return;
    }
    if (sub === "fx") {
        const a1 = key(args[1]);
        if (a1 === "off") { store.fxPath = "off"; save(); say(player, "Brewing effect turned off."); return; }
        if (a1 === "auto") { delete store.fxPath; save(); say(player, "Brewing effect: automatic (" + (autoFx() || "none found") + ")."); return; }
        if (a1 === "scale" && Number(args[2]) > 0) { store.fxScale = Math.min(5, Number(args[2])); save(); say(player, "Brewing effect size set to " + store.fxScale + "."); return; }
        if (/^\d+$/.test(a1) && fxListing[Number(a1) - 1]) { store.fxPath = fxListing[Number(a1) - 1].path; save(); say(player, "Brewing effect set to " + fxListing[Number(a1) - 1].name + ". Start a brew to see it."); return; }
        const q = args.slice(a1 === "list" ? 2 : 1).join(" ").toLowerCase();
        fxListing = fxCandidates().filter(e => !q || (e.name + " " + e.path + " " + e.category).toLowerCase().includes(q)).slice(0, 15);
        if (!fxListing.length) { say(player, "No effects match '" + q + "'. Try /cauldron fx list water, smoke or magic."); return; }
        fxListing.forEach((e, i) => say(player, (i + 1) + ". [" + (e.category || "?") + "] " + e.name));
        say(player, "Pick one with /cauldron fx <number>. Now using: " + (store.fxPath === "off" ? "off" : (store.fxPath || "auto")));
        return;
    }
    say(player, "/cauldron add · remove [number] · list · camera [clear] · fx list [word] | fx <number> | fx scale <n> | fx off · supplies free|inventory · items");
});

setTimeout(() => { try { loadCatalog(); const miss = Object.values(RECIPES.potions).filter(r => !potionId(r)).map(r => r.name); console.log("[academy-potions] Ready. " + store.cauldrons.length + " cauldron(s), supplies " + store.supplies + (miss.length ? ". No game item found for: " + miss.join(", ") : ". All potions matched to game items.")); } catch (e) { console.log("[academy-potions] Ready."); } }, 3000);


// ===== BREW_CAMERA_FX_V1: saved camera per cauldron + a brewing effect in the real cauldron =====
const camAsk = new Map();   // nick -> cauldron id waiting for a camera
let fxListing = [];
Events.onClient("academy:potions:camview", (player, raw) => {
    let d = raw; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = null; } }
    const id = camAsk.get(key(player.nickname)); camAsk.delete(key(player.nickname));
    const c = store.cauldrons.find(x => x.id === id);
    const ok = (v) => v && [v.x, v.y, v.z].every(Number.isFinite);
    if (!c || !d || !d.view || !ok(d.view.position)) { say(player, "Couldn't read your camera. Try again."); return; }
    c.cam = { position: d.view.position, rotation: d.view.rotation, lens: d.view.lens && Number.isFinite(d.view.lens.fov) ? { fov: d.view.lens.fov } : undefined, target: ok(d.target) ? d.target : undefined };
    save(); pushCauldrons();
    say(player, "Camera saved for cauldron " + c.id + ". Players brewing here will see exactly this view.");
});
function fxCandidates() { let l = []; try { l = Fx.catalog() || []; } catch (_) {} return l.filter(e => e && e.path).map(e => ({ name: String(e.name || e.path.split("/").pop()), path: e.path, category: e.category || "" })); }
function autoFx() {
    const l = fxCandidates(), t = (e) => (e.name + " " + e.path).toLowerCase();
    const hit = l.find(e => /cauldron|potion|brew/.test(t(e))) || l.find(e => /bubbl|boil/.test(t(e))) || l.find(e => /steam/.test(t(e)));
    return hit ? hit.path : null;
}
const brewFx = new Map();   // nick -> { key }
function fxStart(nick, c, at, colour) {
    if (store.fxPath === "off") return;
    const p = store.fxPath || autoFx(); if (!p || !at) return;
    const k = "academy-potions:brew:" + c.id;
    try {
        const e = Fx.create(k, p, { x: at.x, y: at.y, z: at.z, scale: store.fxScale || 1, streamRange: 4000 });
        if (e && colour) {
            const n = parseInt(String(colour).slice(1), 16), col = { r: (n >> 16) / 255 * 1.6, g: ((n >> 8) & 255) / 255 * 1.6, b: (n & 255) / 255 * 1.6, a: 1 };
            ["Color", "Colour", "BaseColor", "Base Color", "Tint", "SpriteColor", "LiquidColor", "Color1"].forEach(nm => { try { e.setColor(nm, col); } catch (_) {} });
        }
        brewFx.set(nick, k);
    } catch (e) { console.log("[academy-potions] effect failed: " + e.message); }
}
function fxStop(nick, delay) { const k = brewFx.get(nick); if (!k) return; brewFx.delete(nick); setTimeout(() => { try { Fx.destroy(k); } catch (_) {} }, delay || 0); }
Events.onClient("academy:potions:start", (player, raw) => {
    let d = raw; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = {}; } }
    const nick = key(player.nickname);
    setTimeout(() => {
        const s = sessions.get(nick); if (!s || Date.now() - s.started > 2000) return;
        const c = store.cauldrons.find(x => x.id === s.cauldron); if (!c) return;
        const ok = (v) => v && [v.x, v.y, v.z].every(Number.isFinite) && d3(v, c) < 500;
        const at = (c.cam && ok(c.cam.target)) ? c.cam.target : (ok(d && d.target) ? d.target : null);
        fxStart(nick, c, at, (RECIPES.potions[s.recipe] || {}).colour);
    }, 120);
});
Events.onClient("academy:potions:finish", (player) => fxStop(key(player.nickname), 5000));
Events.onClient("academy:potions:cancel", (player) => fxStop(key(player.nickname), 0));
Events.on("playerDisconnect", (player) => fxStop(key(player.nickname), 0));
