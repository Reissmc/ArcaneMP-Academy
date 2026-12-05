// academy-sorting v2: the new student's arrival, from Hogsmeade Station to the Sorting Hat.
//
//  1. Hogsmeade Station: Cornelius Blackthorne (Auror) meets them, introduces himself and points to a portkey.
//  2. The portkey takes them to Diagon Alley with a wand voucher. They hand it over at Ollivanders for their wand.
//  3. Outside the shop Cornelius is waiting with a second portkey to the Hogwarts boathouse.
//  4. They follow Cornelius on foot from the boathouse up to the Great Hall (full control).
//  5. In the Great Hall, in front of everyone, they sit on the stool and the Sorting Hat goes on their head.
// Everything up to the Great Hall is private to the student; the Sorting itself is watched by the whole Hall.
//
// Staff setup: stand where each thing goes, facing the right way, and type /sortpoint <name>:
//   station    where the new student appears at Hogsmeade Station
//   cornelius  where Cornelius waits at the station          portkey   the first portkey (next to him)
//   diagon     where they arrive in Diagon Alley              ollivander  Mr Ollivander behind his counter
//   outside    where Cornelius waits outside Ollivanders     portkey2  the second portkey (next to him)
//   boathouse  where they arrive at the Hogwarts boathouse   guide     where Cornelius waits at the boathouse
//   stool      where the student sits in the Great Hall (face the hall)
//   aside      where Cornelius stands to watch the Sorting (optional)
// Then walk from the boathouse to the stool typing /sortpath add every few steps (/sortpath undo | clear).
// /sortstatus shows what's missing.  /sort <player> runs it for someone.  /sortcancel <player> stops it.
// /sortmodel stool|portkey <asset path or catalog id | auto | none>   /sortadjust hat|seat|stool <cm>
// /sortfind <word>  searches the game's object catalog (e.g. /sortfind stool)
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-sorting/server";
const DATA = path.join(HERE, "..", "data");
const POINTS_FILE = path.join(DATA, "points.json");
const PROGRESS_FILE = path.join(DATA, "progress.json");
const UI_DATA = path.join(HERE, "../../academy-ui/data");
const CHARACTERS_DIR = path.join(HERE, "../../academy-characters/server/data");

const OVERLAND = "/Game/Levels/Overland/Overland";
const DIAGON = "/Sil_LondonDungeon/Maps/Sil_LondonDungeon_DungeonMap";   // CurseForge 1520949 (on the server's mod list)
const MIST_FX = "/Game/VFX/Niagara/AmbientFX/VFX_NS_BreathMist_Single_Heavy.VFX_NS_BreathMist_Single_Heavy";
const POP_FX = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";

const SETTINGS = {
    cornelius: { first: "Cornelius", last: "Blackthorne", fallbackId: "MatildaWeasley", label: "Cornelius Blackthorne" },
    ollivanderId: "GerboldOllivander",
    deputy: { account: "talktome2352", baseId: "GerboldOllivander", fallbackId: "MatildaWeasley", label: "Deputy Headmaster" },   // INTRO_EXPRESS_V1: whose character look the Deputy Headmaster wears
    boardClip: "",         // INTRO_EXPRESS_V1: optional animation path played when boarding the train (empty = none)
    sitClip: "/Game/Animation/Human/Stations/Sitting/HUF_STN_SIT_Bench_Idle_EatingApple_ANM.HUF_STN_SIT_Bench_Idle_EatingApple_ANM",
    hall: "HOG_GreatHall",
    worldBase: 70000,
    followNear: 650,       // cm: Cornelius walks on once the student is this close to him
    useRange: 350,         // cm: how close you must be to press F on something
};
const QUESTIONS = [
    { q: "Dawn or dusk?", a: [
        ["Dawn, when the whole day is still an adventure.", "G"],
        ["Dusk, when the work is done and friends gather.", "H"],
        ["The quiet hour before dawn, for thinking.", "R"],
        ["Dusk, when the shadows hide what I'm up to.", "S"] ] },
    { q: "You find a locked door in a corridor you shouldn't be in. What do you do?", a: [
        ["Open it. Whatever's behind it, I can face it.", "G"],
        ["Leave it be, and tell a friend in case anyone needs help.", "H"],
        ["Study the lock. A puzzle is a puzzle.", "R"],
        ["Remember where it is. It may be useful one day.", "S"] ] },
    { q: "Which would you most like to be remembered as?", a: [
        ["The Bold", "G"],
        ["The Good", "H"],
        ["The Wise", "R"],
        ["The Great", "S"] ] },
    { q: "A classmate is being picked on by older students. You…", a: [
        ["Step in at once, whatever the odds.", "G"],
        ["Stay with them afterwards so they aren't alone.", "H"],
        ["Find a clever way to turn the tables without a fight.", "R"],
        ["Make note of the bullies. Debts are always repaid.", "S"] ] },
    { q: "Which of these would you most like to study?", a: [
        ["Defence Against the Dark Arts", "G"],
        ["Herbology and Magical Creatures", "H"],
        ["Ancient Runes and Arithmancy", "R"],
        ["Potions, and the secrets in old books", "S"] ] },
    { q: "Given the choice, you would rather be…", a: [
        ["Praised for your courage", "G"],
        ["Trusted by everyone you know", "H"],
        ["Envied for your knowledge", "R"],
        ["Feared for your power", "S"] ] },
    { q: "Late at night you hear a strange noise in the common room. You…", a: [
        ["Grab your wand and go to see what it is.", "G"],
        ["Wake your friends so no one faces it alone.", "H"],
        ["Listen carefully and work out what it is before acting.", "R"],
        ["Stay out of sight and let someone else find out first.", "S"] ] },
    { q: "And finally… what do you want most from your time at Hogwarts?", a: [
        ["Adventure, and the chance to prove myself.", "G"],
        ["Friends who will stand by me for life.", "H"],
        ["To learn everything there is to learn.", "R"],
        ["To become someone the world will not forget.", "S"] ] },
];


const HOUSE = { G: "Gryffindor", H: "Hufflepuff", R: "Ravenclaw", S: "Slytherin" };

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; } }
function writeJson(file, v) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(file + ".tmp", file); }
    catch (error) { console.error("[academy-sorting] Save failed:", error.message); }
}
const points = Object.assign({ path: [] }, readJson(POINTS_FILE, {}));
if (!points.tune) points.tune = { hat: 95, seat: -90, stool: -90 };
if (!points.models) points.models = { stool: "auto", portkey: "auto" };
const savePoints = () => writeJson(POINTS_FILE, points);
const progress = readJson(PROGRESS_FILE, {}) || {};
const saveProgress = () => writeJson(PROGRESS_FILE, progress);

// ===== SORT_FIX_V1 =====
// Saved quiz state belongs to one character: if the character is wiped and recreated, old answers/results must not carry over.
function freshProgress(nick) {
    let rec = progress[nick];
    if (!rec) { rec = {}; progress[nick] = rec; }
    const c = character(nick);
    const stamp = String((c && c.createdAt) || "");
    if (rec.charStamp !== undefined && rec.charStamp !== stamp) { delete rec.answers; delete rec.pending; delete rec.sorted; }
    rec.charStamp = stamp;
    return rec;
}

const NEEDED = ["station", "cornelius", "train", "diagon", "ollivander", "outside", "gate", "boathouse", "stairs", "stool"];
const ALL_POINTS = NEEDED.concat(["aside", "carriage", "carriage2", "hatwalk", "portkey", "portkey2", "guide"]);
const missing = () => NEEDED.filter(n => !points[n]).concat(points.path.length ? [] : ["route (/sortpath add)"]);
const ready = () => missing().length === 0;

const key = (n) => String(n || "").trim().toLowerCase();
function isStaff(p) {
    const k = key(p.nickname);
    if (["admin", "headprofessor", "professor"].includes((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k])) return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(admin|gamemaster)$/i.test(r)));
}
function say(p, text) { try { p.emit("academy:chat:local", "[Sorting] " + text); } catch (_) { try { p.sendChat("[Sorting] " + text); } catch (_) {} } }
function send(p, ev, data) { try { p.emit(ev, JSON.stringify(data || {})); } catch (_) {} }
function online() { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } }
function findOnline(name) { const k = key(name); return online().find(p => key(p.nickname) === k) || null; }
function character(nick) { return readJson(path.join(CHARACTERS_DIR, key(nick).replace(/[^a-z0-9_-]/g, "") + ".json"), null); }
function areaOf(player) { try { const l = player.location(); return (l && l.areaId) || "Overland"; } catch (_) { return "Overland"; } }
function regionOf(player) { try { const l = player.location(); return (l && l.regionId) || ""; } catch (_) { return ""; } }
function here(player) {
    const p = player.position;
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
    let yaw = 0;
    try { const e = player.rotation && player.rotation.toEuler && player.rotation.toEuler(); if (e && Number.isFinite(e.z)) yaw = e.z * 180 / Math.PI; } catch (_) {}
    return { x: p.x, y: p.y, z: p.z, yaw: Math.round(yaw), map: areaOf(player) };
}
function posOf(player) { try { const p = player.position; return p && Number.isFinite(p.x) ? { x: p.x, y: p.y, z: p.z } : null; } catch (_) { return null; } }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);
const yawTo = (a, b) => Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
const mapPath = (area) => (!area || area === "Overland") ? OVERLAND : (/^Sil_/i.test(area) ? DIAGON : OVERLAND);

// ---------- Cornelius looks exactly like the real Cornelius Blackthorne character ----------
let corneliusLook = null, corneliusLookAt = 0;
function findCornelius() {
    if (corneliusLook && Date.now() - corneliusLookAt < 300000) return corneliusLook;
    const want = (c) => c && c.look && key(c.first) === key(SETTINGS.cornelius.first) && key(c.last) === key(SETTINGS.cornelius.last);
    try {
        for (const f of fs.readdirSync(CHARACTERS_DIR)) {
            if (!f.endsWith(".json")) continue;
            const c = readJson(path.join(CHARACTERS_DIR, f), null);
            if (want(c)) { corneliusLook = c.look; corneliusLookAt = Date.now(); return corneliusLook; }
        }
        const alts = path.join(CHARACTERS_DIR, "alts");
        for (const acct of fs.readdirSync(alts)) {
            for (const f of fs.readdirSync(path.join(alts, acct))) {
                const b = readJson(path.join(alts, acct, f), null);
                if (b && want(b.character)) { corneliusLook = b.character.look; corneliusLookAt = Date.now(); return corneliusLook; }
            }
        }
    } catch (_) {}
    return null;
}

// ---------- props: the stool and the portkeys ----------
function catalogEntries() {
    for (const fn of ["catalog", "models", "list", "meshes"]) {
        try { if (typeof WorldObject[fn] === "function") { const l = WorldObject[fn](); if (Array.isArray(l) && l.length) return l; } } catch (_) {}
    }
    return [];
}
function entryText(e) { return typeof e === "string" ? e : [e.name, e.path, e.model, e.id, e.category].filter(v => v != null).join(" "); }
function entryModel(e) { return typeof e === "string" ? e : (e.path || e.model || e.id); }
function findModel(re) { const hit = catalogEntries().find(e => re.test(entryText(e))); return hit ? entryModel(hit) : null; }
function modelFor(kind) {
    const m = points.models[kind];
    if (m === "none") return null;
    if (m && m !== "auto") return /^\d+$/.test(String(m)) ? Number(m) : m;
    return kind === "stool" ? findModel(/stool/i) : findModel(/boot|portkey|old_?shoe|kettle|tin_?can/i);
}
function placeObject(k, kind, at, opts, world) {
    const model = modelFor(kind);
    if (model == null) return null;
    try {
        const o = WorldObject.create(k, model, Object.assign({ x: at.x, y: at.y, z: at.z, yaw: at.yaw || 0, collision: false, streamRange: 20000 }, opts || {}));
        if (o && world != null) { try { o.setVirtualWorld(world, at.map || "Overland"); } catch (_) {} }
        return o;
    } catch (error) { console.error("[academy-sorting] " + kind + " model failed:", error.message); return null; }
}
function fx(k, p, at, world, scale, ttl) {
    try {
        const e = Fx.create(k, p, { x: at.x, y: at.y, z: at.z, scale: scale || 1, ttl: ttl || undefined, streamRange: 20000 });
        if (e && world != null) { try { e.setVirtualWorld(world, at.map || "Overland"); } catch (_) {} }
        return e;
    } catch (_) { return null; }
}

// ---------- the public Hall: the stool and the Sorting Hat stay there for everyone ----------
let hallBusy = null;   // nick of whoever is being sorted right now
function hatAt(z, extra) {
    if (!points.stool) return;
    try { Character.destroy("academy-sorting:hat"); } catch (_) {}
    try {
        Character.create("academy-sorting:hat", "SortingHat", Object.assign({ x: points.stool.x, y: points.stool.y, z, yaw: Math.round(points.stool.yaw || 0), label: "The Sorting Hat" }, extra || {}));
    } catch (error) { console.error("[academy-sorting] Hat failed:", error.message); }
}
function setupHall() {
    try { WorldObject.destroy("academy-sorting:stool"); } catch (_) {}
    if (!points.stool) return;
    const s = points.stool;
    placeObject("academy-sorting:stool", "stool", { x: s.x, y: s.y, z: s.z + points.tune.stool, yaw: s.yaw, map: s.map }, { streamRange: 15000 }, null);
    hatAt(s.z + points.tune.stool + 70);   // the Hat waits on the stool
}
function audience(except) {
    return online().filter(p => p !== except && regionOf(p) === SETTINGS.hall && !(p.virtualWorld > 0));
}
function toHall(s, speaker, text, ms, extra) {
    for (const p of audience(s.player)) send(p, "academy:ceremony:watch", Object.assign({ speaker, text, ms }, extra || {}));
}

// ---------- sessions ----------
const sessions = new Map(); // player.id -> session
let worldCounter = 0;
class Cancelled extends Error {}

function makeSession(player) {
    const s = {
        player, id: player.id, nick: player.nickname, world: SETTINGS.worldBase + (++worldCounter % 20000),
        keys: [], objects: [], effects: [], cancelled: false, waiters: new Map(),
    };
    s.check = () => { if (s.cancelled || player.connected === false || sessions.get(player.id) !== s) throw new Cancelled(); };
    s.wait = (name, ms) => new Promise((resolve) => {
        const t = setTimeout(() => { s.waiters.delete(name); resolve(null); }, ms);
        s.waiters.set(name, (v) => { clearTimeout(t); s.waiters.delete(name); resolve(v === undefined ? true : v); });
    });
    s.fire = (name, v) => { const f = s.waiters.get(name); if (f) f(v); };
    return s;
}
function spawn(s, k, id, opts, at, world) {
    const full = "academy-sorting:" + s.id + ":" + k;
    let c = null;
    try { c = Character.create(full, id, opts); }
    catch (error) {
        if (opts && opts.look) { const o = Object.assign({}, opts); delete o.look; try { c = Character.create(full, id, o); } catch (_) {} }
        if (!c) { console.error("[academy-sorting] Could not create " + id + ":", error.message); return null; }
    }
    if (c) {
        try { c.setVirtualWorld(world == null ? s.world : world, (at && at.map) || "Overland"); } catch (_) {}
        if (!s.keys.includes(full)) s.keys.push(full);
    }
    return c;
}
function spawnCornelius(s, k, at, world) {
    const look = findCornelius();
    const opts = { x: at.x, y: at.y, z: at.z, yaw: Math.round(at.yaw || 0), label: SETTINGS.cornelius.label };
    if (look) opts.look = look;
    const c = spawn(s, k, look ? "GerboldOllivander" : SETTINGS.cornelius.fallbackId, opts, at, world);
    if (c) { try { c.setWand(true); } catch (_) {} }
    return c;
}
// ===== INTRO_EXPRESS_V1: the Deputy Headmaster looks exactly like the real Deputy Headmaster's character =====
let deputyLook = null, deputyLookAt = 0;
function findDeputyLook() {
    if (deputyLook && Date.now() - deputyLookAt < 300000) return deputyLook;
    const c = character(SETTINGS.deputy.account);
    if (c && c.look) { deputyLook = c.look; deputyLookAt = Date.now(); return deputyLook; }
    return null;
}
function deputyLabel() {
    const c = character(SETTINGS.deputy.account);
    return c && c.last ? SETTINGS.deputy.label + " " + c.last : SETTINGS.deputy.label;
}
function spawnDeputy(s, k, at, world) {
    const look = findDeputyLook();
    const opts = { x: at.x, y: at.y, z: at.z, yaw: Math.round(at.yaw || 0), label: deputyLabel() };
    if (look) opts.look = look;
    else console.log("[academy-sorting] Deputy Headmaster look not found for account " + SETTINGS.deputy.account + " - using a stand-in.");
    const c = spawn(s, k, look ? SETTINGS.deputy.baseId : SETTINGS.deputy.fallbackId, opts, at, world);
    if (c) { try { c.setWand(true); } catch (_) {} }
    return c;
}
// ===== /INTRO_EXPRESS_V1 =====
function unspawn(s, k) { const full = "academy-sorting:" + s.id + ":" + k; try { Character.destroy(full); } catch (_) {} s.keys = s.keys.filter(x => x !== full); }
function cleanup(s) {
    for (const k of s.keys) { try { Character.destroy(k); } catch (_) {} }
    for (const k of s.objects) { try { WorldObject.destroy(k); } catch (_) {} }
    for (const k of s.effects) { try { Fx.destroy(k); } catch (_) {} }
    s.keys = []; s.objects = []; s.effects = [];
    for (const f of [...s.waiters.values()]) { try { f(null); } catch (_) {} }
}

const C = "Cornelius Blackthorne", O = "Mr Ollivander", H = "The Sorting Hat", D = "Deputy Headmaster";
async function line(s, speaker, text, extra) {
    s.check();
    const ms = Math.min(9000, 1600 + text.length * 48);
    send(s.player, "academy:ceremony:line", Object.assign({ speaker, text, ms }, extra || {}));
    await Promise.race([sleep(ms), s.wait("skip", ms)]);
    s.check();
}
function shot(s, name, data) { send(s.player, "academy:ceremony:camera", Object.assign({ shot: name }, data || {})); }
function hold(s, on) { send(s.player, "academy:tour:hold", { on: !!on }); }
function hint(s, text) { send(s.player, "academy:ceremony:hint", { text }); }

// Something they walk up to and press F on.
async function useAt(s, id, at, text, waitMs) {
    s.check();
    send(s.player, "academy:tour:prompt", { id, x: at.x, y: at.y, z: at.z, text, range: SETTINGS.useRange });
    const r = await s.wait("use:" + id, waitMs || 900000);
    send(s.player, "academy:tour:prompt", { id: null });
    s.check();
    if (!r) throw new Cancelled();
}
Events.onClient("academy:tour:use", (player, data) => {
    const s = sessions.get(player.id); if (!s || !data) return;
    s.fire("use:" + String(data.id || ""), true);
});

// Moving them: same map = teleport, another map = load it.
async function goTo(s, at) {
    s.check();
    send(s.player, "academy:ceremony:fade", { to: 1 });
    await sleep(1100);
    try { s.player.setVirtualWorld(s.world); } catch (_) {}
    if (areaOf(s.player) === (at.map || "Overland")) {
        try { s.player.teleport(at.x, at.y, at.z, { yaw: Math.round(at.yaw || 0) }); } catch (_) {}
        await sleep(1800);
    } else {
        try { s.player.travelToMap(mapPath(at.map), { position: { x: at.x, y: at.y, z: at.z }, yaw: Math.round(at.yaw || 0) }); }
        catch (error) { console.error("[academy-sorting] travel failed:", error.message); }
        const r = await s.wait("travelled", 90000);
        s.check();
        if (r === 3) { say(s.player, "Diagon Alley isn't installed on your game yet. Rejoin the server so it downloads."); throw new Cancelled(); }
        try { s.player.setVirtualWorld(s.world); } catch (_) {}
        await sleep(1500);
    }
    s.check();
}
Events.on("playerMapTravelComplete", (player, requestId, status) => { const s = sessions.get(player.id); if (s) s.fire("travelled", status); });

// A portkey next to Cornelius: touch it and it whisks you away.
async function portkey(s, k, at, to, text) {
    const pk = { x: at.x, y: at.y, z: at.z - 80, yaw: at.yaw, map: at.map };
    const ok = "academy-sorting:" + s.id + ":" + k;
    if (placeObject(ok, "portkey", pk, { scale: 1 }, s.world)) s.objects.push(ok);
    const fk = ok + ":glow"; if (fx(fk, MIST_FX, { x: at.x, y: at.y, z: at.z - 40, map: at.map }, s.world, 1.2)) s.effects.push(fk);
    await useAt(s, k, at, text);
    fx(ok + ":pop", POP_FX, { x: at.x, y: at.y, z: at.z, map: at.map }, s.world, 2, 4);
    try { Audio.playSoundAt("spell_apparate_out", at.x, at.y, at.z, { range: 2500, virtualWorld: s.world }); } catch (_) {}
    hold(s, true);
    await sleep(500);
    await goTo(s, to);
    fx(ok + ":land", POP_FX, { x: to.x, y: to.y, z: to.z, map: to.map }, s.world, 2, 4);
    try { s.player.setVirtualWorld(s.world); } catch (_) {}
}

// ===== INTRO_EXPRESS_V1: Hogwarts Express, gate and Hall helpers =====
function atSide(at, cm) {   // a spot beside a point, so Cornelius stands next to the gate rather than in it
    const r = ((Number(at.yaw) || 0) + 90) * Math.PI / 180;
    return { x: at.x + Math.cos(r) * cm, y: at.y + Math.sin(r) * cm, z: at.z, yaw: Number(at.yaw) || 0, map: at.map };
}
function inFront(at, cm) {  // a spot in front of a point (the way it faces), looking back at it
    const yaw = Number(at.yaw) || 0, r = yaw * Math.PI / 180;
    let back = yaw + 180; if (back > 180) back -= 360;
    return { x: at.x + Math.cos(r) * cm, y: at.y + Math.sin(r) * cm, z: at.z, yaw: Math.round(back), map: at.map };
}
async function boardTrain(s) {
    s.check();
    hint(s, "Walk to the Hogwarts Express and board");
    await useAt(s, "train", points.train, "Board the Hogwarts Express");
    hold(s, true);
    if (SETTINGS.boardClip) send(s.player, "academy:ceremony:clip", { path: SETTINGS.boardClip });
    await sleep(SETTINGS.boardClip ? 2400 : 700);
    if (SETTINGS.boardClip) send(s.player, "academy:ceremony:clipstop", {});
}
async function trainJourney(s, first) {
    hold(s, true);
    unspawn(s, "cornelius");
    const lines = [
        [C, "Mind the step, " + first + ". Find a seat by the window. The view is half the journey."],
        [C, "Listen to that whistle. Once you've heard it, you never forget it."],
        [C, "It's a fair ride to Diagon Alley. Moors first, then the villages, then the smoke of the city."],
        [C, "Keep that voucher safe. Hand it to Mr Ollivander and let the wand choose you."],
        [C, "And there it is. We're slowing. Gather yourself, we've arrived."],
    ];
    if (points.carriage && points.carriage2) {
        await goTo(s, points.carriage);
        spawnCornelius(s, "cornelius", points.carriage2);
        await sleep(600);
        await scene(s, points.carriage, points.carriage2, lines);
        hold(s, true);
        unspawn(s, "cornelius");
    } else {
        send(s.player, "academy:ceremony:fade", { to: 1 });
        await sleep(1100);
        for (const [who, text] of lines) await line(s, who, text);
    }
    await goTo(s, points.diagon);
}
// Arriving in the Hall with the Deputy Headmaster: wide shot, he walks to his place, then over your shoulder at him.
async function hallFilmDeputy(s, deputy, door, hatSpot, aside) {
    if (!points.stool) return;
    hold(s, true);
    shot(s, "film", { type: "establish", stool: points.stool, door });
    await line(s, D, "Here we are. The Great Hall.");
    if (deputy && dist(hatSpot, aside) > 250) {
        const speed = 150, ms = Math.min(14000, Math.max(2500, dist(hatSpot, aside) / speed * 1000));
        shot(s, "film", { type: "track", points: [hatSpot, aside], speed });
        try { deputy.moveTo(aside.x, aside.y, aside.z, { gait: "walk" }); } catch (_) {}
        send(s.player, "academy:ceremony:line", { speaker: D, text: "The four long tables are the four houses. Soon one of them will be yours.", ms: Math.min(ms, 7000) });
        await sleep(ms); s.check();
    }
    shot(s, "film", { type: "shoulder", from: posOf(s.player) || hatSpot, at: aside });
    await sleep(900); s.check();
}
// ===== /INTRO_EXPRESS_V1 =====
// Talking scene: camera on the two of them, controls held.
async function scene(s, a, b, lines) {
    hold(s, true);
    shot(s, "talk", { a, b });
    send(s.player, "academy:ceremony:fade", { to: 0 });
    for (const [who, text] of lines) { if (text.startsWith("Go on, step aboard")) showTrain(s); await line(s, who, text); }
    shot(s, "follow");
    hold(s, false);
}
function firstName(nick) { const c = character(nick) || {}; return String(c.first || "").trim() || "there"; }

// ================= THE JOURNEY =================
async function runCeremony(player, startedBy) {
    if (sessions.has(player.id)) return;
    const s = makeSession(player);
    sessions.set(player.id, s);
    const nick = key(player.nickname), first = firstName(player.nickname);
    freshProgress(nick);
    progress[nick].world = s.world; saveProgress();   // lets a resource reload bring the player back out of their private world
    const resume = !!(progress[nick].wand && Array.isArray(progress[nick].answers) && progress[nick].answers.length > 0);
    console.log("[academy-sorting] Arrival started for " + player.nickname + (startedBy ? " by " + startedBy : ""));
    try {
        // SORT_FIX_V1: a house that was decided but never applied (the player left during the reveal) is applied now, without redoing the quiz.
        if (progress[nick].pending && !progress[nick].sorted) {
            const owed = progress[nick].pending;
            await Events.emit("academy:sorting:finalize", player.nickname, owed);
            progress[nick].sorted = owed; delete progress[nick].pending; delete progress[nick].answers; saveProgress();
            say(player, "The Sorting Hat has placed you in " + owed + ".");
            console.log("[academy-sorting] Applied the saved result for " + player.nickname + ": " + owed);
            return;
        }
        send(player, "academy:ceremony:begin", { stool: points.stool });
        await sleep(900);

        // ===== INTRO_EXPRESS_V1: Hogwarts Express -> Diagon Alley -> Ollivanders -> main gate -> Hogwarts -> Deputy Headmaster -> Sorting =====
        let cornelius = null, deputy = null;
        const hatSpot = points.hatwalk || inFront(points.stool, 330);
        if (!progress[nick].wand) {
            // ---- 1. Hogsmeade Station: the Hogwarts Express waits behind them ----
            await goTo(s, points.station);
            cornelius = spawnCornelius(s, "cornelius", points.cornelius);
            await sleep(800);
            await scene(s, points.station, points.cornelius, [
                [C, "Ah, there you are, " + first + ". I was beginning to think you'd lost your nerve."],
                [C, "Cornelius Blackthorne, Auror, Ministry of Magic. The school has asked me to start you on your way to Hogwarts."],
                [C, "Behind you stands the Hogwarts Express. She has carried generations of young witches and wizards north, and today she carries you."],
                [C, "But no student arrives at Hogwarts without a wand. We stop at Diagon Alley first, and Mr Ollivander will be expecting you."],
                [C, "Here, a voucher from the school. Keep it safe."],
                [C, "Go on, step aboard. I'll be right behind you."],
            ]);
            send(player, "academy:tour:item", { name: "Wand Voucher", text: "Redeem at Ollivanders, Diagon Alley" });
            await boardTrain(s);

            // ---- 2. The journey to Diagon Alley ----
            await trainJourney(s, first); hideTrain(s);

            // ---- 3. Diagon Alley: Cornelius sends them to Ollivanders ----
            const oli = spawn(s, "ollivander", SETTINGS.ollivanderId, { x: points.ollivander.x, y: points.ollivander.y, z: points.ollivander.z, yaw: Math.round(points.ollivander.yaw || 0), label: "Mr Ollivander" }, points.ollivander);
            cornelius = spawnCornelius(s, "cornelius", points.outside);
            send(player, "academy:ceremony:fade", { to: 0 });
            hold(s, false);
            for (const text of [
                "Diagon Alley. Busy as ever, I see.",
                "Keep your wits about you. Half these shopkeepers will try to sell you something you don't need.",
                "Ollivanders is just along the street. I'll wait for you outside. Hand over your voucher and see which wand finds you.",
            ]) await line(s, C, text);
            hint(s, "Find Ollivanders and hand over your voucher");
            await useAt(s, "ollivander", points.ollivander, "Hand Mr Ollivander your wand voucher");
            await scene(s, here(player) || points.ollivander, points.ollivander, [
                [O, "Ah. Yes. I wondered when I'd be seeing you, " + first + ". A voucher from Hogwarts, I see."],
                [O, "Don't be nervous. Everyone is, the first time. A wand is a very personal thing."],
                [O, "Let me see... hold this one. Give it a wave."],
                [O, "No, no. Not that one. Wands do not lie."],
                [O, "Try this. Yes... do you feel the warmth in your fingers? That is the magic recognising you."],
                [O, "Every Ollivander wand has a core of a powerful magical substance. No two are the same."],
            ]);
            try { oli && oli.setWand(true); } catch (_) {}
            await line(s, O, "Splendid. Remember: it is the wand that chooses the wizard. Look after it, and it will look after you.");
            await line(s, O, "Off you go. Mr Blackthorne will be waiting outside.");
            send(player, "academy:tour:item", { name: "Your Wand", text: "From Ollivanders - the voucher has been used" });
            progress[nick].wand = new Date().toISOString(); saveProgress();
            try { Events.emit("academy:wand:collected", player.nickname); } catch (_) {}

            // ---- 4. Outside Ollivanders, then out through the main gate ----
            hint(s, "Head back outside - Cornelius is waiting");
            await waitNear(s, points.outside, 450, 600000);
            await scene(s, here(player) || points.outside, points.outside, [
                [C, "There you are. Let's have a look - oh, that's a fine wand. It suits you."],
                [C, "Right then. We've done what we came for. Hogwarts is waiting, and so is the Sorting."],
                [C, "We leave by the main gate of Diagon Alley. Follow me."],
            ]);
            const gateSide = atSide(points.gate, 250);
            hint(s, "Follow Cornelius to the main gate");
            await walkRoute(s, cornelius, points.outside, (points.gatepath || []).concat([gateSide]));
            await scene(s, here(player) || points.gate, gateSide, [
                [C, "This is as far as I go. Beyond the gate the road leads to Hogwarts, and the castle will take you in."],
                [C, "Walk with confidence. You're a student now, and the whole street can tell."],
                [C, "The Deputy Headmaster will meet you at the castle doors. Go on, through you go. I think you'll do well."],
            ]);
            hint(s, "Walk through the main gate");
            await waitNear(s, points.gate, 300, 600000);
            hold(s, true);
            unspawn(s, "cornelius"); unspawn(s, "ollivander");
            await goTo(s, points.boathouse);
        } else if (resume) {
            await goTo(s, points.path[points.path.length - 1]);   // already part-way through the quiz, so skip the walk
        } else {
            await goTo(s, points.boathouse);
        }

        if (!resume) {
            // ---- 5. Hogwarts: up to the Great Hall building, where the Deputy Headmaster waits ----
            deputy = spawnDeputy(s, "deputy", points.stairs);
            send(player, "academy:ceremony:fade", { to: 0 });
            hold(s, false);
            send(player, "academy:ceremony:line", { speaker: "Hogwarts", text: "Hogwarts. Make your way up to the Great Hall.", ms: 6000 });
            hint(s, "Make your way up to the Great Hall");
            await walkTo(s, points.stairs, 600);
            await scene(s, here(player) || points.stairs, points.stairs, [
                [D, "Ah. There you are. We've been expecting you."],
                [D, "Welcome to Hogwarts, " + first + ". You've travelled far, and I hope the journey was kind."],
                [D, "Tonight you begin something remarkable. But first, as is tradition, you must be Sorted."],
                [D, "Four Houses stand ready to welcome you. Gryffindor, Hufflepuff, Ravenclaw and Slytherin. Each has its own pride, and each will become your family here."],
                [D, "Follow me. The Sorting Hat has been waiting rather impatiently."],
            ]);
            hint(s, "Follow the Deputy Headmaster to the Sorting Hat");
            await walkRoute(s, deputy, points.stairs, (points.hallpath || []).concat([hatSpot]));
            await line(s, D, "Don't be alarmed when it speaks. It has a great deal to say, and a very long memory.");
        }

        // ---- 6. The Great Hall, in front of everyone ----
        if (resume) send(player, "academy:ceremony:fade", { to: 0 });
        unspawn(s, "deputy");
        try { player.setVirtualWorld(0); } catch (_) {}
        const aside = points.aside || hatSpot;
        const asideDeputy = spawnDeputy(s, "aside", dist(hatSpot, aside) > 250 ? hatSpot : aside, 0);
        if (hallBusy && hallBusy !== nick) {
            send(player, "academy:ceremony:line", { speaker: D, text: "Hang on - someone's under the Hat already. We'll wait our turn.", ms: 6000 });
            const t0 = Date.now();
            while (hallBusy && hallBusy !== nick && Date.now() - t0 < 1800000) { await sleep(1500); s.check(); }
            if (hallBusy && hallBusy !== nick) throw new Cancelled();   // never take the stool from someone mid-ceremony
        }
        hallBusy = nick;
        await hallFilmDeputy(s, asideDeputy, points.path[points.path.length - 1], hatSpot, aside);
        toHall(s, D, "Make way, everyone. A new student for the Sorting.", 5000);
        await line(s, D, "Go on, then. Take a seat on the stool. The Hat won't bite.");
        shot(s, "follow"); hold(s, false);
        hint(s, "Sit on the stool");
        await useAt(s, "stool", points.stool, "Sit on the stool beneath the Sorting Hat");
        send(player, "academy:ceremony:seat", { stool: points.stool, z: points.stool.z + points.tune.seat });
        hold(s, true);
        await sleep(900);
        hatAt(points.stool.z + points.tune.hat);
        console.log("[academy-sorting] " + player.nickname + " is seated and the Hat is placed");
        shot(s, "film", { type: "stool", stool: points.stool });   // SORT_CINE_V1
        await sleep(1200);
        const hatLine = async (text, extra) => { extra = Object.assign({ voice: "tts" }, extra || {}); toHall(s, H, text, Math.min(9000, 1600 + text.length * 48), extra); await line(s, H, text, extra); };
        await hatLine("Hmm... what have we here? Another head for me to look inside.");
        await hatLine("Difficult. Very difficult. Answer me truthfully, " + first + ", and we shall see where you belong.");
        const tally = { G: 0, H: 0, R: 0, S: 0 };
        let lastPick = null;
        // SORT_FIX_V1: answers are saved as they are given, so leaving and rejoining carries on from the next question.
        const answers = [];
        for (const saved of (Array.isArray(progress[nick].answers) ? progress[nick].answers : [])) {
            const q = QUESTIONS[answers.length];
            if (!q || !Number.isInteger(saved) || !q.a[saved]) break;
            answers.push(saved); tally[q.a[saved][1]] += 1; lastPick = q.a[saved][1];
        }
        progress[nick].answers = answers.slice(); saveProgress();
        for (let i = answers.length; i < QUESTIONS.length; i++) {
            const q = QUESTIONS[i];
            let n = -1;
            for (let tries = 0; tries < 3 && n < 0; tries++) {
                s.check();
                s.askedAt = Date.now();
                send(player, "academy:ceremony:question", { index: i + 1, total: QUESTIONS.length, text: q.q, options: q.a.map(a => a[0]) });
                const pick = await s.wait("answer", 300000);
                s.check();
                // a timeout or bad data asks the question again; it never picks an answer for the player
                if (typeof pick === "number" && Number.isInteger(pick) && q.a[pick]) n = pick;
            }
            if (n < 0) throw new Cancelled();
            tally[q.a[n][1]] += 1; lastPick = q.a[n][1];
            answers.push(n); progress[nick].answers = answers.slice(); saveProgress();
            console.log("[academy-sorting] " + player.nickname + " answered Q" + (i + 1) + "/" + QUESTIONS.length + ": " + "ABCD"[n]);
        }
        const best = Math.max(...Object.values(tally));
        const top = Object.keys(tally).filter(k => tally[k] === best);
        const letter = top.length === 1 ? top[0] : (top.includes(lastPick) ? lastPick : top[Math.floor(Math.random() * top.length)]);
        const house = HOUSE[letter];
        progress[nick].pending = house; saveProgress();   // SORT_FIX_V1: saved before the reveal, so leaving during it cannot lose it
        await hatLine(top.length > 1 ? "Torn, truly torn... but no, I know just where to put you." : "Ah, there's no doubt about it at all.");
        await hatLine("Better be...");
        send(player, "academy:ceremony:house", { house });
        for (const p of audience(player)) send(p, "academy:ceremony:watchhouse", { house, name: first });
        await hatLine(house.toUpperCase() + "!", { shout: true, house });
        for (const p of audience(player)) say(p, first + " has been sorted into " + house + "!");
        await sleep(2000);

        await Events.emit("academy:sorting:finalize", player.nickname, house);
        progress[nick].sorted = house; delete progress[nick].pending; delete progress[nick].answers; saveProgress();
        shot(s, "film", { type: "shoulder", from: points.stool, at: aside });
        await line(s, D, "Congratulations, " + first + ". " + house + " - a fine House. Go on, your new housemates are waiting.", { voice: "tts" });
        hatAt(points.stool.z + points.tune.stool + 70);
        send(player, "academy:ceremony:end", { house });
        hallBusy = null;
        await sleep(6000);
        console.log("[academy-sorting] " + player.nickname + " sorted into " + house + " " + JSON.stringify(tally));
    } catch (error) {
        if (!(error instanceof Cancelled)) console.error("[academy-sorting] Arrival error:", error && error.stack || error);
        else console.log("[academy-sorting] Arrival interrupted for " + player.nickname + " - progress is kept");
        if (player.connected !== false) {
            try { if (player.virtualWorld === s.world) player.setVirtualWorld(0); } catch (_) {}
            send(player, "academy:ceremony:end", { cancelled: true });
        }
    } finally {
        if (hallBusy === nick) { hallBusy = null; hatAt(points.stool ? points.stool.z + points.tune.stool + 70 : 0); }
        cleanup(s);
        if (sessions.get(player.id) === s) sessions.delete(player.id);
        if (progress[nick] && progress[nick].world) { delete progress[nick].world; saveProgress(); }
    }
}

// INTRO_EXPRESS_V1: the student walks to a spot on their own (with a nudge, and a rescue if they get lost).
async function walkTo(s, at, range) {
    const t0 = Date.now(); let nagged = 0;
    while (true) {
        s.check();
        const p = posOf(s.player);
        if (p && dist(p, at) <= range) return;
        const waited = Date.now() - t0;
        if (waited > 90000 && Date.now() - nagged > 60000) {
            nagged = Date.now();
            send(s.player, "academy:ceremony:line", { speaker: "Hogwarts", text: "Follow the path up to the castle. The Great Hall is at the top of the stairs.", ms: 5000 });
        }
        if (waited > 420000) {
            try { s.player.teleport(at.x, at.y, at.z, { yaw: Math.round(at.yaw || 0) }); } catch (_) {}
            await sleep(1500);
            return;
        }
        await sleep(500);
    }
}
// Wait for the student to reach a spot.
async function waitNear(s, at, range, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        s.check();
        const p = posOf(s.player);
        if (p && dist(p, at) <= range) return true;
        await sleep(500);
    }
    return false;
}
// Cornelius walks to the next point, then waits there until the student catches up.
async function lead(s, guide, wp) {
    s.check();
    try { guide && guide.moveTo(wp.x, wp.y, wp.z, { gait: "walk" }); } catch (_) {}
    const t0 = Date.now(); let nagged = 0;
    while (true) {
        await sleep(500); s.check();
        const p = posOf(s.player);
        if (p && dist(p, wp) <= SETTINGS.followNear) return;
        const waited = Date.now() - t0;
        if (waited > 45000 && Date.now() - nagged > 30000) { nagged = Date.now(); send(s.player, "academy:ceremony:line", { speaker: C, text: "This way - keep up!", ms: 3500 }); }
        if (waited > 240000) {   // lost: bring them to him
            try { s.player.teleport(wp.x, wp.y, wp.z, { yaw: Math.round(wp.yaw || 0) }); } catch (_) {}
            await sleep(1500);
            return;
        }
    }
}

function cancel(player) {
    const s = sessions.get(player.id);
    if (!s) return false;
    s.cancelled = true;
    for (const f of [...s.waiters.values()]) { try { f(null); } catch (_) {} }
    return true;
}

// ---------- from the student's game ----------
Events.onClient("academy:ceremony:answer", (player, data) => {
    const s = sessions.get(player.id);
    if (!s) return;
    if (Date.now() - (s.askedAt || 0) < 400) return;   // SORT_FIX_V1: ignore stale or duplicate answers
    s.fire("answer", data && typeof data.index === "number" ? data.index : null);
});
Events.onClient("academy:ceremony:skip", (player) => { const s = sessions.get(player.id); if (s) s.fire("skip", true); });
Events.on("playerDisconnect", (player) => { cancel(player); });

// ---------- when it starts ----------
function unsorted(nick) { const c = character(nick); return !!(c && c.look && !(c.sorting && c.sorting.ceremonyCompleted)); }
function maybeStart(player, delay) {
    setTimeout(() => {
        if (!player || player.connected === false || sessions.has(player.id)) return;
        if (!unsorted(player.nickname)) return;
        if (!ready()) { console.log("[academy-sorting] " + player.nickname + " needs sorting, but these points aren't set: " + missing().join(", ")); return; }
        runCeremony(player, null);
    }, delay);
}
Events.on("academy:character:created", (nick) => { const p = findOnline(nick); if (p) maybeStart(p, 4000); });
Events.on("academy:player:entered", (nick) => { const p = findOnline(nick); if (p) maybeStart(p, 3000); });

// ---------- staff commands ----------
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["sortpoint", "sortpath", "sort", "sortcancel", "sortstatus", "sortmodel", "sortadjust", "sortfind", "sortbench"].includes(cmd)) return;
    if (!isStaff(player)) { say(player, "Only staff can use /" + cmd + "."); return; }
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === cmd) args = args.slice(1);
    if (cmd === "sortbench") { benchCommand(player, args); return; }   // SORT_CINE_V1
    if (cmd === "sortpoint") {
        const name = key(args[0]);
        if (!ALL_POINTS.includes(name)) { say(player, "Usage: /sortpoint " + ALL_POINTS.join(" | ")); return; }
        const pos = here(player);
        if (!pos) { say(player, "Couldn't read your position."); return; }
        points[name] = pos; savePoints();
        if (name === "stool") setupHall();
        say(player, "Saved '" + name + "' (" + pos.map + ")." + (ready() ? " Everything is set - the arrival is ready." : " Still to set: " + missing().join(", ")));
        return;
    }
    if (cmd === "sortpath") {
        const sub = key(args[0]);
        if (sub === "add") { const pos = here(player); if (!pos) { say(player, "Couldn't read your position."); return; } points.path.push(pos); savePoints(); say(player, "Route point " + points.path.length + " added."); }
        else if (sub === "clear") { points.path = []; savePoints(); say(player, "Route cleared."); }
        else if (sub === "undo") { points.path.pop(); savePoints(); say(player, "Removed the last route point. " + points.path.length + " left."); }
        else say(player, "Route has " + points.path.length + " points. Use /sortpath add | undo | clear");
        return;
    }
    if (cmd === "sortstatus") {
        const m = missing();
        say(player, m.length ? "Still to set: " + m.join(", ") : "Ready. Route: " + points.path.length + " points.");
        say(player, "Stool model: " + (modelFor("stool") || "none found - use /sortfind stool then /sortmodel stool <id>") + " | Portkey model: " + (modelFor("portkey") || "none found (glow only)"));
        say(player, "Cornelius look: " + (findCornelius() ? "found (your Cornelius Blackthorne character)" : "not found - he'll use a stand-in look"));
        return;
    }
    if (cmd === "sortfind") {
        const word = args.join(" ");
        const list = catalogEntries();
        if (!list.length) { say(player, "This server doesn't expose an object catalog. Use /sortmodel stool <asset path> instead."); return; }
        const hits = list.filter(e => new RegExp(word.replace(/[^a-z0-9_ ]/gi, ""), "i").test(entryText(e))).slice(0, 12);
        if (!hits.length) { say(player, "Nothing matches '" + word + "'."); return; }
        hits.forEach(e => say(player, String(entryModel(e)) + "  -  " + entryText(e).slice(0, 90)));
        return;
    }
    if (cmd === "sortmodel") {
        const kind = key(args[0]), v = args[1];
        if (!["stool", "portkey"].includes(kind) || !v) { say(player, "Usage: /sortmodel stool|portkey <asset path | catalog id | auto | none>"); return; }
        points.models[kind] = v; savePoints();
        if (kind === "stool") setupHall();
        say(player, kind + " model set to " + v + ". Now using: " + (modelFor(kind) || "none"));
        return;
    }
    if (cmd === "sortadjust") {
        const what = key(args[0]), cm = Number(args[1]);
        if (!["hat", "seat", "stool"].includes(what) || !Number.isFinite(cm)) { say(player, "Usage: /sortadjust hat|seat|stool <cm>  (now hat " + points.tune.hat + ", seat " + points.tune.seat + ", stool " + points.tune.stool + ")"); return; }
        points.tune[what] = cm; savePoints(); setupHall();
        say(player, "Set " + what + " to " + cm + " cm.");
        return;
    }
    const target = args[0] ? findOnline(args[0]) : player;
    if (!target) { say(player, "That player isn't online."); return; }
    if (cmd === "sortcancel") { say(player, cancel(target) ? "Stopped " + target.nickname + "'s arrival." : "They aren't in it."); return; }
    if (!ready()) { say(player, "Set the points first. Still to set: " + missing().join(", ")); return; }
    if (sessions.has(target.id)) { say(player, "They're already in it."); return; }
    if (key(args[1]) === "full") { const rec = progress[key(target.nickname)] || {}; delete rec.wand; delete rec.answers; delete rec.pending; delete rec.sorted; saveProgress(); }
    say(player, "Starting the arrival for " + target.nickname + (progress[key(target.nickname)] && progress[key(target.nickname)].wand ? " (wand already collected - from the boathouse; add 'full' to start at the station)." : "."));
    runCeremony(target, player.nickname);
});

setTimeout(setupHall, 4000);
Events.on("resourceStop", (name) => { if (name === "academy-sorting") { try { Character.destroy("academy-sorting:hat"); WorldObject.destroy("academy-sorting:stool"); } catch (_) {} } });
console.log("[academy-sorting] v2 loaded. Arrival " + (ready() ? "ready (" + points.path.length + " route points)." : "NOT set up yet - still to set: " + missing().join(", ")));

// ===== SORT_CINE_V1: seated students on the benches + film shots in the Great Hall =====
const BENCH_IDS = ["SebastianSallow", "PoppySweeting", "NatsaiOnai", "OminisGaunt", "AmitThakkar", "GarrethWeasley",
    "EverettClopton", "LeanderPrewett", "ImeldaReyes", "DukeAtkins", "T3TownspersonFemale1", "T3TownspersonMale1"];
if (!Array.isArray(points.benches)) points.benches = [];
let benchKeys = [];
function spawnBenches() {
    for (const k of benchKeys) { try { Character.destroy(k); } catch (_) {} }
    benchKeys = [];
    const ids = BENCH_IDS.filter(id => { try { return Character.isAllowed(id); } catch (_) { return true; } });
    if (!ids.length) { if (points.benches.length) console.log("[academy-sorting] No student characters allowed for the benches."); return; }
    const lift = Number(points.tune && points.tune.bench) || 0;
    points.benches.forEach((b, n) => {
        const k = "academy-sorting:bench:" + n;
        try {
            const c = Character.create(k, ids[n % ids.length], { x: b.x, y: b.y, z: b.z + lift, yaw: Math.round(b.yaw || 0) });
            benchKeys.push(k);
            if (c) setTimeout(() => { try { c.playClip(SETTINGS.sitClip, { loop: true, rate: 0.85 + Math.random() * 0.3 }); } catch (_) {} }, 600 + n * 80);
        } catch (error) { console.error("[academy-sorting] Bench student " + n + " failed:", error.message); }
    });
}
function benchCommand(player, args) {
    const sub = key(args[0]);
    if (sub === "add") {
        const pos = here(player); if (!pos) { say(player, "Couldn't read your position."); return; }
        if (Number.isFinite(Number(args[1]))) pos.yaw = Math.round(Number(args[1]));
        points.benches.push(pos); savePoints(); spawnBenches();
        say(player, "Bench seat " + points.benches.length + " saved (facing " + pos.yaw + "). Stand on the next seat and type /sortbench add again.");
    } else if (sub === "undo") { points.benches.pop(); savePoints(); spawnBenches(); say(player, "Removed the last seat. " + points.benches.length + " left."); }
    else if (sub === "clear") { points.benches = []; savePoints(); spawnBenches(); say(player, "All bench students removed."); }
    else if (sub === "height") {
        const cm = Number(args[1]); if (!Number.isFinite(cm)) { say(player, "Usage: /sortbench height <cm>  (now " + (points.tune.bench || 0) + ")"); return; }
        points.tune.bench = cm; savePoints(); spawnBenches(); say(player, "Bench students moved " + cm + " cm up/down.");
    } else if (sub === "respawn") { spawnBenches(); say(player, "Respawned " + benchKeys.length + " students."); }
    else say(player, "/sortbench add [yaw] | undo | clear | height <cm> | respawn   (" + points.benches.length + " seats saved). Stand on a seat, facing the way the student should face.");
}
// Arriving in the Hall: wide shot, track Cornelius up the aisle, then over your shoulder at him.
async function hallFilm(s, guide, door, aside) {
    if (!points.stool) return;
    hold(s, true);
    shot(s, "film", { type: "establish", stool: points.stool, door });
    await line(s, C, "Here we are. The Great Hall.", { voice: "c_hall" });
    if (guide && dist(door, aside) > 250) {
        const speed = 150, ms = Math.min(14000, Math.max(2500, dist(door, aside) / speed * 1000));
        shot(s, "film", { type: "track", points: [door, aside], speed });
        try { guide.moveTo(aside.x, aside.y, aside.z, { gait: "walk" }); } catch (_) {}
        send(s.player, "academy:ceremony:line", { speaker: C, text: "The four long tables are the four houses. Soon one of them will be yours.", ms: Math.min(ms, 7000), voice: "c_tables" });
        await sleep(ms); s.check();
    }
    shot(s, "film", { type: "shoulder", from: posOf(s.player) || door, at: aside });
    await sleep(900); s.check();
}
setTimeout(spawnBenches, 5000);
Events.on("resourceStop", (name) => { if (name === "academy-sorting") for (const k of benchKeys) { try { Character.destroy(k); } catch (_) {} } });
// ===== /SORT_CINE_V1 =====


// ===== SORT_FIX_V1 (appended) =====
// 1) If this resource is reloaded while someone is in the ceremony they would be left alone in their private world. Bring them back.
setTimeout(() => {
    for (const p of online()) {
        const rec = progress[key(p.nickname)];
        if (!rec || !rec.world || sessions.has(p.id)) continue;
        try { if (p.virtualWorld === rec.world) p.setVirtualWorld(0); } catch (_) {}
        delete rec.world; saveProgress();
        console.log("[academy-sorting] Returned " + p.nickname + " to the normal world after a reload");
    }
}, 3000);

// 2) The "Visit the Sorting Hat" button and F at the Hat (hogwarts-rp) send academy:sorting:start. Nothing was listening.
Events.onClient("academy:sorting:start", (player) => {
    try {
        if (sessions.has(player.id)) return;
        const c = character(player.nickname);
        if (c && c.sorting && c.sorting.ceremonyCompleted) { player.emit("academy:sorting:completed", JSON.stringify({ house: c.sorting.house || "" })); return; }
        if (!unsorted(player.nickname)) { say(player, "Create your character first."); return; }
        if (!ready()) { say(player, "The Sorting is not set up yet. Please tell a member of staff."); return; }
        runCeremony(player, null);
    } catch (error) { console.error("[academy-sorting] start request failed:", error && error.message || error); }
});

// 3) Staff diagnostic: writes the functions this ArcaneMP build exposes to the server log.
function apiNames(label, obj) {
    try {
        if (obj == null) { console.log("[academy-sorting] API " + label + ": (none)"); return; }
        const names = new Set();
        let o = obj;
        for (let d = 0; o && o !== Object.prototype && d < 5; d++) { for (const n of Object.getOwnPropertyNames(o)) names.add(n); o = Object.getPrototypeOf(o); }
        try { for (const n in obj) names.add(n); } catch (_) {}
        console.log("[academy-sorting] API " + label + ": " + Array.from(names).sort().join(", "));
    } catch (error) { console.log("[academy-sorting] API " + label + " failed: " + (error && error.message)); }
}
Events.on("chatCommand", (player, message, command) => {
    if (String(command || "").toLowerCase() !== "sortapi") return;
    if (!isStaff(player)) { say(player, "Only staff can use /sortapi."); return; }
    const at = posOf(player) || { x: 0, y: 0, z: 0 };
    apiNames("player", player);
    apiNames("Character (static)", Character);
    apiNames("WorldObject (static)", WorldObject);
    apiNames("Fx (static)", Fx);
    try {
        const c = Character.create("academy-sorting:apitest", "SortingHat", { x: at.x, y: at.y, z: at.z + 800, yaw: 0 });
        apiNames("character instance", c);
    } catch (error) { console.log("[academy-sorting] API test character failed: " + (error && error.message)); }
    try { Character.destroy("academy-sorting:apitest"); } catch (_) {}
    try {
        const model = modelFor("stool");
        if (model != null) { const o = WorldObject.create("academy-sorting:apitest2", model, { x: at.x, y: at.y, z: at.z + 800, collision: false }); apiNames("object instance", o); }
    } catch (error) { console.log("[academy-sorting] API test object failed: " + (error && error.message)); }
    try { WorldObject.destroy("academy-sorting:apitest2"); } catch (_) {}
    say(player, "Done. The function lists are in the server log.");
});
// ===== /SORT_FIX_V1 =====


// ===== SORTGO_V1: staff teleport to saved intro points: /sortgo <point> =====
const sortgoTravelers = new Set();
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (cmd !== "sortgo") return;
    if (!isStaff(player)) { say(player, "Only staff can use /sortgo."); return; }
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === cmd) args = args.slice(1);
    const name = key(args[0]);
    const at = ALL_POINTS.includes(name) ? points[name] : null;
    if (!at) {
        const have = ALL_POINTS.filter(n => points[n]);
        say(player, "Usage: /sortgo <point>. Saved points: " + (have.length ? have.join(", ") : "none"));
        return;
    }
    try {
        if (areaOf(player) === (at.map || "Overland")) {
            player.teleport(at.x, at.y, at.z, { yaw: Math.round(at.yaw || 0) });
            say(player, "Teleported to '" + name + "'.");
        } else {
            sortgoTravelers.add(player.id);
            say(player, "Travelling to '" + name + "' (" + (at.map || "Overland") + ") - this loads another map, give it a moment.");
            player.travelToMap(mapPath(at.map), { position: { x: at.x, y: at.y, z: at.z }, yaw: Math.round(at.yaw || 0) });
        }
    } catch (error) { say(player, "Couldn't travel: " + (error && error.message || error)); }
});
Events.on("playerMapTravelComplete", (player, requestId, status) => {
    if (!sortgoTravelers.has(player.id)) return;
    sortgoTravelers.delete(player.id);
    if (status === 3) say(player, "That map isn't installed on your game. Install 'Diagon Alley London & Knockturn Alley' from the in-game Mods menu, then rejoin.");
    else say(player, "Arrived.");
});
// ===== /SORTGO_V1 =====

// ===== TRAIN_ROUTES_V1 =====
async function walkRoute(s, guide, start, route) {
    let from = start;
    for (const wp of route) {
        const t0 = Date.now();
        await lead(s, guide, wp);
        const left = dist(from, wp) / 150 * 1000 - (Date.now() - t0);   // let him finish this leg before turning
        if (left > 0) await sleep(left);
        s.check();
        from = wp;
    }
}
function showTrain(s) {   // REAL_EXPRESS_V1
    try {
        const train = World.hogwartsExpress;
        const cfg = readJson(path.join(HERE, "../../hogwarts-rp/config.json"), {}) || {};
        const want = cfg.train && cfg.train.stationStop;
        const stop = train.stops.find(x => x.id === want) || train.stops.find(x => /hogsmeade/i.test(String(x.id)));
        if (!stop) { console.log("[academy-sorting] No station stop. Stops: " + train.stops.map(x => x.id).join(", ")); return; }
        const shared = [...sessions.values()].some(x => x !== s && x.needsTrain);
        s.needsTrain = true;
        if (shared && train.get().spawned) return;
        if (train.get().spawned) train.despawn();
        train.spawn(stop.t);
        console.log("[academy-sorting] Express spawned at " + stop.id);
    } catch (error) { console.error("[academy-sorting] Express failed:", error && error.message); }
}
function hideTrain(s) {
    s.needsTrain = false;
    if ([...sessions.values()].some(x => x.needsTrain)) return;
    try { if (World.hogwartsExpress.get().spawned) World.hogwartsExpress.despawn(); }
    catch (error) { console.error("[academy-sorting] Express despawn failed:", error && error.message); }
}
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (cmd !== "walkpoint") return;
    if (!isStaff(player)) { say(player, "Only staff can use /" + cmd + "."); return; }
    const args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === cmd) args.shift();
    const what = key(args[0]), sub = key(args[1]);
    if (what !== "gate" && what !== "hall") { say(player, "Usage: /walkpoint gate add|undo|clear | hall add|undo|clear"); return; }
    const name = what + "path";
    const list = points[name] || (points[name] = []);
    if (sub === "add") { const pos = here(player); if (!pos) { say(player, "Couldn't read your position."); return; } list.push(pos); }
    else if (sub === "undo") list.pop();
    else if (sub === "clear") list.length = 0;
    else { say(player, "Use add, undo or clear."); return; }
    savePoints(); say(player, what + " route: " + list.length + " points.");
});
// ===== /TRAIN_ROUTES_V1 =====
