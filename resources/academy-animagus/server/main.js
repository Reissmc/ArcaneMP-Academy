// academy-animagus server: the long road to becoming an Animagus.
// A player finds a hidden journal, then works through eight stages over about 1-2 real weeks.
// Staff:  /animagus place <spot>   stand where a hidden thing goes (see /animagus spots)
//         /animagus admin          the Animagus admin panel (every player, skip / reset / animals ...)
//         /animagus species <word> search the game's animal list   /animagus dump  write the API info file
// Players: /animagus (once they've begun) opens their journal.  /transform once they're an Animagus.
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-animagus/server";
const RES = path.join(HERE, "..", "..");
const DATA = path.join(HERE, "..", "data");
const F_PROGRESS = path.join(DATA, "progress.json");
const F_SPOTS = path.join(DATA, "spots.json");
const F_ANIMALS = path.join(DATA, "animals.json");
const F_DUMP = path.join(DATA, "api-dump.json");
const CHARS = path.join(RES, "academy-characters", "server", "data");
const UI_DATA = path.join(RES, "academy-ui", "data");

// ---------- tuning ----------
const T = {
    useRange: 400,            // cm, server check
    promptRange: 230,         // cm, how close before the hidden prompt shows
    examFailHours: 6,
    transformCooldownS: 10,
};

function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); }
const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
const H = 3600000;
const online = () => { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } };
const say = (p, t) => { try { p.sendChat("[Animagus] " + t); } catch (_) {} };
const notice = (p, t) => { try { p.emit("academy:notice", JSON.stringify({ message: t })); } catch (_) {} };
const send = (p, ev, d) => { try { p.emit(ev, JSON.stringify(d || {})); } catch (_) {} };
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : (v || {}); } catch (_) { return {}; } };

// ---------- the content ----------
const SPOTS = {
    journal:   { text: "Examine the worn leather journal", hint: "A hidden journal somewhere in the world" },
    lore1:     { text: "Examine the loose page" }, lore2: { text: "Examine the loose page" },
    lore3:     { text: "Examine the loose page" }, lore4: { text: "Examine the loose page" },
    leaf:      { text: "Pick a fresh Mandrake leaf" },
    phial:     { text: "Take the crystal phial" },
    spoon:     { text: "Take the silver teaspoon" },
    chrysalis: { text: "Search the leaves for a chrysalis" },
    moon:      { text: "Hold the phial up to the moonlight" },
    dew:       { text: "Gather the dew" },
    cache:     { text: "The hiding place" },
};
const WINDOWS = {
    night:    { text: "Only at night (21:00 - 05:00)", ok: (h) => h >= 21 || h < 5 },
    dawn:     { text: "Only at dawn (04:00 - 07:00)", ok: (h) => h >= 4 && h < 7 },
    twilight: { text: "Only at dawn (04:00 - 08:00) or dusk (18:00 - 21:00)", ok: (h) => (h >= 4 && h < 8) || (h >= 18 && h < 21) },
};
// type: spot | spotrepeat | repeat (journal button) | wait | exam | quiz.  after = objectives that must be done first.
const STAGES = [
    { id: "discovery", name: "Discovery", intro: "Somewhere in the world lies the journal of a witch who walked this path long ago, unregistered and unseen.",
      objectives: [{ id: "journal", type: "spot", spot: "journal", text: "Find the forgotten journal" }] },
    { id: "research", name: "Research", intro: "The journal is missing four pages. They were torn out and hidden. Find them, and learn what the change can do to a careless witch or wizard.",
      objectives: [
        { id: "lore1", type: "spot", spot: "lore1", text: "Find the first missing page" },
        { id: "lore2", type: "spot", spot: "lore2", text: "Find the second missing page" },
        { id: "lore3", type: "spot", spot: "lore3", text: "Find the third missing page" },
        { id: "lore4", type: "spot", spot: "lore4", text: "Find the fourth missing page" },
        { id: "exam", type: "exam", after: ["lore1", "lore2", "lore3", "lore4"], text: "Prove you understand the dangers (all answers correct)" }] },
    { id: "preparation", name: "Preparation", intro: "The ritual asks for four things. None of them may be bought.",
      objectives: [
        { id: "leaf", type: "spot", spot: "leaf", text: "Pick a fresh Mandrake leaf" },
        { id: "phial", type: "spot", spot: "phial", text: "Find a crystal phial" },
        { id: "spoon", type: "spot", spot: "spoon", text: "Find a silver teaspoon" },
        { id: "chrysalis", type: "spot", spot: "chrysalis", window: "night", text: "Find a Death's-head Hawk-Moth chrysalis" }] },
    { id: "conditioning", name: "Magical Conditioning", intro: "Before the leaf, the mind. Clear it at the turning of the day, when the world is between light and dark.",
      objectives: [{ id: "meditate", type: "repeat", count: 3, gapH: 20, window: "twilight", label: "Meditate", text: "Meditate at dawn or dusk on three separate days" }] },
    { id: "mandrake", name: "The Mandrake Leaf", intro: "The leaf must stay in your mouth from one moon to the next. Never swallow it. Never take it out. If you neglect it for too long it withers and you must begin the count again.",
      objectives: [{ id: "keepleaf", type: "repeat", count: 4, gapH: 20, loseH: 60, label: "Tend the leaf", text: "Keep the leaf in your mouth: tend to it once a day for four days" }] },
    { id: "brewing", name: "Transformation Preparation", intro: "The leaf has drunk your magic. Now it becomes the draught.",
      objectives: [
        { id: "moon", type: "spot", spot: "moon", window: "night", text: "Spit the leaf into the phial and hold it up to the moonlight" },
        { id: "dew", type: "spotrepeat", spot: "dew", count: 2, gapH: 20, window: "dawn", after: ["moon"], text: "Add dew untouched by sunlight, gathered on two separate dawns" },
        { id: "hide", type: "spot", spot: "cache", after: ["dew"], text: "Add the chrysalis and hide the phial somewhere dark and quiet" },
        { id: "brew", type: "wait", hours: 48, after: ["hide"], text: "Leave the phial undisturbed for two days" }] },
    { id: "first", name: "First Transformation", intro: "The draught is blood-red. Drink it, and say the words.",
      objectives: [
        { id: "drink", type: "spot", spot: "cache", window: "night", after: ["brew"], text: "Return to the phial by night and drink the potion" },
        { id: "control", type: "repeat", count: 2, gapH: 12, after: ["drink"], label: "Practise control", text: "Practise holding back the change, twice, half a day apart" }] },
    { id: "completion", name: "Completion", intro: "One question remains: what shape has your soul been waiting to take?",
      objectives: [{ id: "quiz", type: "quiz", text: "Discover your true form" }] },
];
const OBJ = {}; STAGES.forEach((s, si) => s.objectives.forEach(o => { OBJ[o.id] = Object.assign({ stage: si }, o); }));

const LORE = {
    journal: ["The Journal", "This book belonged to someone who never registered with the Ministry. The first page says: \"To become an Animagus is to be unmade and made again. Many have tried. Some were trapped halfway, neither beast nor witch. If you read on, read carefully.\" Four pages have been torn out. A note in the margin reads: \"Knowledge first. I hid the pages where only the patient would look.\""],
    lore1: ["Page One: The Register", "\"The Ministry keeps a Register of Animagi. In this century there have been only seven names on it. The rest of us keep our secret, and the penalty for that is Azkaban. Think on that before you go further.\""],
    lore2: ["Page Two: The Dangers", "\"A transformation done wrong cannot always be undone. A wizard in Little Hangleton spent eleven years as half a goose. Your mind can begin to slip if you stay in the form too long. The animal's instincts grow louder. Always come back while you still remember wanting to.\""],
    lore3: ["Page Three: The Leaf", "\"A single Mandrake leaf, held in the mouth from full moon to full moon. Not swallowed. Not removed. If it is lost, the whole thing begins again. Then the leaf goes into a crystal phial, in the light of the moon, with dew no sun or foot has touched, and the chrysalis of a Death's-head Hawk-Moth.\""],
    lore4: ["Page Four: The Words", "\"Every sunrise and sunset, wand to the heart: Amato Animo Animato Animagus. When the draught has rested in the dark and turned blood-red, drink it. It will hurt. You cannot choose the animal. The animal is already you.\""],
    leaf: ["The Mandrake Leaf", "The Mandrake screamed as you tore the leaf away. Keep it safe; it will spend the next days in your mouth."],
    chrysalis: ["The Chrysalis", "A Death's-head Hawk-Moth chrysalis, marked with its faint skull. It only shows itself by night."],
    moon: ["Moonlight", "The leaf sits in the phial, silver in the moonlight. It needs dew next, gathered before the sun touches it."],
    hide: ["The Hiding Place", "You add the chrysalis, seal the phial and leave it in the dark. Do not disturb it. Do not let anyone find it."],
    drink: ["The First Change", "The draught burned all the way down. For a moment your bones remembered another shape, then snapped back. You felt the second heartbeat. It will come again, and next time you must hold it back on purpose."],
};
const EXAM = [
    { q: "What happens to an Animagus who stays too long in animal form?", a: ["Nothing, it is perfectly safe", "Their mind may slip and the animal's instincts take over", "They become a werewolf", "They lose their wand"], c: 1 },
    { q: "What must you do if the Mandrake leaf leaves your mouth?", a: ["Pick it up and carry on", "Swallow it quickly", "Start the whole count again", "Brew a Shrinking Solution"], c: 2 },
    { q: "Who decides which animal you become?", a: ["You choose it", "The Ministry assigns one", "Your house decides", "Nobody: the animal is already part of who you are"], c: 3 },
    { q: "What must the dew be untouched by?", a: ["Sunlight and human feet", "Rain", "Magic", "Moonlight"], c: 0 },
    { q: "What is the penalty for an unregistered Animagus?", a: ["A fine of ten Galleons", "Azkaban", "Detention", "None at all"], c: 1 },
    { q: "When are the words spoken?", a: ["At midnight only", "Whenever you like", "At sunrise and sunset", "Only during a storm"], c: 2 },
];
const TRAITS = ["courage", "cunning", "wisdom", "loyalty", "freedom", "ferocity", "gentleness", "solitude", "vigilance", "playfulness"];
const QUIZ = [
    { q: "You wake in a forest at night with no memory of how you got there. What do you do first?", a: [["Climb high and look for a light", { vigilance: 2, freedom: 1 }], ["Listen. Stay still until I understand where I am", { wisdom: 2, solitude: 1 }], ["Pick a direction and walk. Fear won't help", { courage: 2, ferocity: 1 }], ["Call out. Someone might be looking for me", { loyalty: 2, playfulness: 1 }]] },
    { q: "A friend has betrayed a secret of yours. You...", a: [["Confront them, here and now", { courage: 2, ferocity: 1 }], ["Say nothing, and quietly remember", { cunning: 2, solitude: 1 }], ["Forgive them. Everyone makes mistakes", { gentleness: 2, loyalty: 1 }], ["Ask why. There's always a reason", { wisdom: 2, vigilance: 1 }]] },
    { q: "Which place feels most like home?", a: [["A cliff edge with the wind in my face", { freedom: 3 }], ["A crowded common room by the fire", { loyalty: 2, playfulness: 1 }], ["A library after everyone has gone", { wisdom: 2, solitude: 1 }], ["Deep woods where nobody can find me", { solitude: 2, vigilance: 1 }]] },
    { q: "In a duel, your strength is...", a: [["Raw power. I hit hardest", { ferocity: 2, courage: 1 }], ["Patience. I wait for their mistake", { vigilance: 2, cunning: 1 }], ["Tricks. They never see it coming", { cunning: 2, playfulness: 1 }], ["I'd rather talk them out of it", { gentleness: 2, wisdom: 1 }]] },
    { q: "Someone smaller than you is being picked on. You...", a: [["Step in immediately", { courage: 2, loyalty: 1 }], ["Find a clever way to turn it around", { cunning: 2, wisdom: 1 }], ["Stay with them afterwards", { gentleness: 2, loyalty: 1 }], ["Make sure the bully regrets it later", { ferocity: 2, cunning: 1 }]] },
    { q: "Pick a sound.", a: [["Rain on a window", { solitude: 2, gentleness: 1 }], ["A crowd cheering", { playfulness: 2, loyalty: 1 }], ["Thunder", { ferocity: 2, freedom: 1 }], ["Silence", { wisdom: 1, vigilance: 2 }]] },
    { q: "You find a locked door in the castle nobody talks about.", a: [["Open it. Obviously", { courage: 2, freedom: 1 }], ["Watch it for a few nights first", { vigilance: 2, cunning: 1 }], ["Research the history of that corridor", { wisdom: 3 }], ["Fetch my friends, we go together", { loyalty: 2, playfulness: 1 }]] },
    { q: "What do people get wrong about you?", a: [["They think I'm cold. I just don't need many people", { solitude: 3 }], ["They think I'm harmless", { ferocity: 1, cunning: 2 }], ["They think I never take anything seriously", { playfulness: 2, wisdom: 1 }], ["They think I'm reckless. I'm just not afraid", { courage: 2, freedom: 1 }]] },
    { q: "Your ideal free afternoon:", a: [["Flying, as fast as the broom will go", { freedom: 2, courage: 1 }], ["Swimming in the Black Lake with friends", { playfulness: 2, loyalty: 1 }], ["Walking the grounds alone, noticing everything", { vigilance: 2, solitude: 1 }], ["Looking after the creatures at the Vivarium", { gentleness: 3 }]] },
    { q: "When you're cornered, you...", a: [["Fight harder", { ferocity: 3 }], ["Find the way out nobody else saw", { cunning: 2, vigilance: 1 }], ["Stay calm and think", { wisdom: 2, courage: 1 }], ["Run, and live to fight another day", { freedom: 2, vigilance: 1 }]] },
    { q: "Which matters most?", a: [["Loyalty", { loyalty: 3 }], ["Freedom", { freedom: 3 }], ["Knowledge", { wisdom: 3 }], ["Winning", { cunning: 1, ferocity: 2 }]] },
    { q: "A stranger offers you something you want badly, for a price you can't see yet.", a: [["Refuse. Nothing worth having comes like that", { wisdom: 2, vigilance: 1 }], ["Accept, and find a way to cheat the price", { cunning: 3 }], ["Ask a friend what they think", { loyalty: 2, gentleness: 1 }], ["Take it. I'll deal with the cost", { courage: 1, freedom: 2 }]] },
];
const DEFAULT_ANIMALS = [
    ["Wolf", "loyalty:3 ferocity:2 courage:2 vigilance:1"], ["Fox", "cunning:3 playfulness:2 freedom:1 solitude:1"],
    ["Stag", "courage:2 wisdom:2 vigilance:2 gentleness:1"], ["Deer", "gentleness:3 vigilance:2 freedom:1"],
    ["Cat", "solitude:2 cunning:2 freedom:2 playfulness:1"], ["Owl", "wisdom:3 vigilance:2 solitude:2"],
    ["Raven", "cunning:2 wisdom:2 vigilance:1 playfulness:1"], ["Eagle", "freedom:3 courage:2 vigilance:1 ferocity:1"],
    ["Hawk", "vigilance:3 ferocity:1 freedom:2"], ["Snake", "cunning:3 solitude:2 ferocity:1"],
    ["Bear", "ferocity:2 courage:2 loyalty:2 solitude:1 gentleness:1"], ["Badger", "loyalty:3 courage:1 ferocity:1 gentleness:1"],
    ["Hare", "vigilance:2 playfulness:2 freedom:2 gentleness:1"], ["Lynx", "solitude:3 vigilance:2 cunning:1 ferocity:1"],
    ["Otter", "playfulness:3 loyalty:2 gentleness:1"], ["Horse", "freedom:3 loyalty:1 courage:1 gentleness:1"],
    ["Dog", "loyalty:3 playfulness:2 courage:1"], ["Falcon", "courage:2 freedom:2 vigilance:1 playfulness:1"],
];
const parseTraits = (s) => { const t = {}; String(s || "").split(/[\s,]+/).forEach(x => { const [k, v] = x.split(":"); if (TRAITS.includes(k)) t[k] = Math.max(0, Math.min(5, Number(v) || 0)); }); return t; };

// ---------- saved data ----------
const progress = readJson(F_PROGRESS, {}) || {};
const spots = readJson(F_SPOTS, {}) || {};
let animals = readJson(F_ANIMALS, null);
if (!Array.isArray(animals)) { animals = DEFAULT_ANIMALS.map(([name, t]) => ({ name, traits: parseTraits(t), species: "" })); writeJson(F_ANIMALS, animals); }
let saveT = null;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { writeJson(F_PROGRESS, progress); } catch (e) { console.error("[academy-animagus] save failed:", e.message); } }, 250); };
const saveSpots = () => writeJson(F_SPOTS, spots);
const saveAnimals = () => writeJson(F_ANIMALS, animals);

// ---------- who ----------
function rolesOf(nick) {
    const k = key(nick), out = [];
    const perm = String((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] || "").toLowerCase();
    if (perm === "admin") out.push("Admin");
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    if (e && Array.isArray(e.roles)) out.push(...e.roles);
    return out;
}
const isAdmin = (p) => rolesOf(p.nickname).some(r => ["Admin", "Headmaster", "Gamemaster"].includes(r));
function current(player) {
    const c = readJson(path.join(CHARS, fileKey(player.nickname) + ".json"), null);
    const name = (c && c.first) ? (String(c.first).trim() + " " + String(c.last || "").trim()).trim() : player.nickname;
    return { name, key: key(name) };
}
const playerFor = (k) => online().find(p => current(p).key === k) || null;
const gameHour = () => { try { return Number(World.hour) || 0; } catch (_) { return 12; } };
const clock = () => { try { return String(Number(World.hour) || 0).padStart(2, "0") + ":" + String(Number(World.minute) || 0).padStart(2, "0"); } catch (_) { return "--:--"; } };

// ---------- progress ----------
function rec(k, name, nick) {
    if (!progress[k]) progress[k] = { name, nick: key(nick), started: 0, stage: 0, obj: {}, lore: [], history: [], animal: null, quiz: null, completed: false };
    const r = progress[k]; if (name) r.name = name; if (nick) r.nick = key(nick);
    return r;
}
function log(r, text, by) { r.history.unshift({ at: Date.now(), text, by: by || null }); r.history = r.history.slice(0, 250); r.last = Date.now(); }
const ostate = (r, id) => (r.obj[id] = r.obj[id] || { done: false, count: 0, last: 0, at: 0 });
function addLore(r, id) { if (LORE[id] && !r.lore.includes(id)) r.lore.push(id); }
function waitLeft(r, o) {
    const dep = o.after && o.after[o.after.length - 1], s = dep && r.obj[dep];
    if (!s || !s.done) return null;
    const start = (r.obj[o.id] && r.obj[o.id].start) || s.at;
    return Math.max(0, start + o.hours * H - Date.now());
}
function cooldownLeft(r, o) {
    const s = r.obj[o.id]; if (!s) return 0;
    if (o.gapH && s.count > 0 && !s.done) return Math.max(0, s.last + o.gapH * H - Date.now());
    if (o.type === "exam" && s.failed) return Math.max(0, s.failed + T.examFailHours * H - Date.now());
    return 0;
}
const prereqsMet = (r, o) => !(o.after || []).some(a => !(r.obj[a] && r.obj[a].done));
function checkWithers(r) {   // the Mandrake leaf withers if neglected; finished waits complete themselves
    for (const o of Object.values(OBJ)) {
        if (o.type !== "wait" || o.stage !== r.stage || (r.obj[o.id] && r.obj[o.id].done) || !prereqsMet(r, o)) continue;
        const w = waitLeft(r, o); if (w === 0) completeObj(r, o.id);
    }
    for (const o of Object.values(OBJ)) {
        if (!o.loseH || o.stage !== r.stage) continue;
        const s = r.obj[o.id];
        if (s && !s.done && s.count > 0 && Date.now() - s.last > o.loseH * H) {
            log(r, "Neglected for too long: " + o.text.split(":")[0] + " - the count starts again (was " + s.count + "/" + o.count + ").");
            s.count = 0; s.last = 0; s.withered = Date.now(); save();
        }
    }
}
function completeObj(r, id, by) {
    const o = OBJ[id], s = ostate(r, id);
    if (s.done) return;
    s.done = true; s.at = Date.now(); if (o.count) s.count = o.count;
    addLore(r, id);
    log(r, (by ? "Staff completed: " : "Completed: ") + o.text, by);
    advance(r, by);
}
function advance(r, by) {
    while (r.stage < STAGES.length) {
        const st = STAGES[r.stage];
        if (!st.objectives.every(o => r.obj[o.id] && r.obj[o.id].done)) break;
        log(r, "Stage complete: " + st.name, by);
        r.stage++;
        if (r.stage < STAGES.length) log(r, "Stage unlocked: " + STAGES[r.stage].name, by);
    }
    if (r.stage >= STAGES.length) { r.stage = STAGES.length - 1; if (r.animal && !r.completed) { r.completed = true; log(r, "Became an Animagus: " + r.animal.name, by); } }
    save();
}

// ---------- quiz ----------
function scoreQuiz(answers) {
    const t = {}; TRAITS.forEach(k => t[k] = 0);
    QUIZ.forEach((q, i) => { const a = q.a[answers[i]]; if (a) for (const [k, v] of Object.entries(a[1])) t[k] += v; });
    const norm = (o) => Math.sqrt(TRAITS.reduce((s, k) => s + (o[k] || 0) ** 2, 0)) || 1;
    const nu = norm(t);
    const ranked = animals.map(a => ({ a, s: TRAITS.reduce((s, k) => s + (t[k] || 0) * (a.traits[k] || 0), 0) / (nu * norm(a.traits)) })).sort((x, y) => y.s - x.s);
    const top = ranked.filter(x => x.s >= ranked[0].s - 1e-9);
    return { animal: top[Math.floor(Math.random() * top.length)].a, traits: t };
}
function assignAnimal(r, name, by, how) {
    const a = animals.find(x => key(x.name) === key(name)); if (!a) return false;
    r.animal = { name: a.name, at: Date.now(), how: how || "quiz" };
    { const s = ostate(r, "quiz"); if (!s.done) { s.done = true; s.at = Date.now(); } }
    log(r, (by ? "Staff set the animal to " : "Animal revealed: ") + a.name, by);
    advance(r, by);
    return true;
}

// ---------- the game's animal forms (found at runtime; the exact API differs between builds) ----------
let speciesList = null;
function collectSpecies() {
    if (speciesList) return speciesList;
    const out = [], seen = new Set();
    const add = (e, src) => {
        if (e == null) return;
        const id = typeof e === "string" ? e : (e.species || e.id || e.speciesId || e.name || e.path);
        if (!id || seen.has(String(id))) return; seen.add(String(id));
        out.push({ id: String(id), name: typeof e === "string" ? e : String(e.name || e.displayName || id), kind: (e && e.kind) || src, canFly: !!(e && e.canFly) });
    };
    const tryCall = (obj, fn, src) => { try { const v = obj[fn](); if (Array.isArray(v)) v.forEach(x => add(x, src)); } catch (_) {} };
    const P = (typeof Player !== "undefined" && Player) || (online()[0] && online()[0].constructor) || null;
    try { if (P && typeof P.animalForms === "function") P.animalForms().forEach(e => add(e, "form")); } catch (e) { console.error("[academy-animagus] animalForms:", e.message); }
    try { if (typeof Beast !== "undefined" && Beast.catalog) tryCall(Beast, "catalog", "beast"); } catch (_) {}
    const roots = { World: typeof World !== "undefined" ? World : null, Character: typeof Character !== "undefined" ? Character : null,
        Beast: typeof Beast !== "undefined" ? Beast : null, Wildlife: typeof Wildlife !== "undefined" ? Wildlife : null,
        Animal: typeof Animal !== "undefined" ? Animal : null, Enemy: typeof Enemy !== "undefined" ? Enemy : null, PlayerManager: typeof PlayerManager !== "undefined" ? PlayerManager : null };
    for (const [rn, obj] of Object.entries(roots)) {
        if (!obj) continue;
        let names = []; try { names = Object.getOwnPropertyNames(obj).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(obj) || {})); } catch (_) {}
        for (const n of names) if (/animal|species|wildlife|creature|forms/i.test(n) && n !== "catalog") { try { if (typeof obj[n] === "function" && obj[n].length === 0) tryCall(obj, n, rn + "." + n); } catch (_) {} }
    }
    if (out.length > 25 || online().length) speciesList = out;   // retry later if the full list wasn't reachable yet
    return out;
}
// Words to look for in the game's list, best first; then a magical stand-in if the game has no such animal.
const HINTS = {
    wolf: [["wolf"], "Graphorn"], fox: [["fox"], "Kneazle"], stag: [["stag", "deer"], "Unicorn"], deer: [["doe", "deer", "stag"], "Unicorn"],
    cat: [["@cat"], "Kneazle@cat"], owl: [["owl"], "Jobberknoll"], raven: [["raven", "crow", "rook"], "Jobberknoll"],
    eagle: [["eagle", "hawk", "falcon"], "Hippogriff"], hawk: [["hawk", "falcon", "eagle"], "Jobberknoll"], falcon: [["falcon", "hawk", "eagle"], "Jobberknoll"],
    snake: [["snake", "serpent", "adder", "viper"], "Fwooper"], bear: [["bear"], "Graphorn"], badger: [["badger"], "Niffler"],
    hare: [["hare", "rabbit"], "Puffskein"], lynx: [["lynx", "bobcat"], "Kneazle"], otter: [["otter"], "Niffler"],
    horse: [["horse", "pony"], "Thestral"], dog: [["dog", "hound"], "Kneazle"],
};
function findIn(word) {
    const list = collectSpecies().filter(s => !/offspring|baby|cub|young/i.test(s.id)), w = word.toLowerCase();
    const rank = (s) => { const id = s.id.toLowerCase(); return id === w ? 0 : id.startsWith(w) ? 1 : id.endsWith(w) ? 2 : id.includes(w) ? 3 : 9; };
    const hits = list.map(s => [rank(s), s]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].id.length - b[1].id.length);
    return hits.length ? hits[0][1].id : "";
}
function resolveInfo(a) {
    if (a.species) return { id: a.species, how: "set" };
    const h = HINTS[key(a.name)] || [[key(a.name)], ""];
    for (const w of h[0]) { if (w === "@cat") return { id: "Kneazle@cat", how: "auto" }; const id = findIn(w); if (id) return { id, how: "auto" }; }
    const own = findIn(key(a.name)); if (own) return { id: own, how: "auto" };
    if (h[1]) return { id: h[1], how: "stand-in" };
    return { id: "", how: "none" };
}
const resolveSpecies = (a) => resolveInfo(a).id;
const transformed = new Map(), lastTransform = new Map();
// Forms that may fly, even when the game's own animal for them is a ground stand-in.
const BIRDS = ["owl", "raven", "eagle", "hawk", "falcon", "crow", "phoenix"];
const isBird = (name) => BIRDS.includes(key(name)) || !!(animals.find(x => key(x.name) === key(name)) || {}).flies;
// species may be "Kneazle@cat" for the castle cat's look.
function setForm(player, species) {
    try {
        if (!species) { player.setAnimalForm(null); return null; }
        const [sp, look] = String(species).split("@");
        player.setAnimalForm(look ? { species: sp, look } : { species: sp });
        return null;
    } catch (e) { return String(e && e.message || e); }
}
function transform(player, r, force) {
    if (!r || !r.completed || !r.animal) return say(player, "You don't know how to do that.");
    const id = player.id;
    if (!force && Date.now() - (lastTransform.get(id) || 0) < T.transformCooldownS * 1000) return say(player, "Give yourself a moment before changing again.");
    lastTransform.set(id, Date.now());
    if (transformed.get(id)) {
        const e = setForm(player, null); transformed.delete(id);
        if (e) console.error("[academy-animagus] revert failed:", e);
        send(player, "academy:animagus:form", { on: false });
        say(player, "You return to your own shape.");
    } else {
        const a = animals.find(x => key(x.name) === key(r.animal.name)) || r.animal;
        const sp = resolveSpecies(a);
        if (!sp) { say(player, "Your " + r.animal.name + " form isn't linked to a game animal yet. Ask staff to set it in the Animagus admin panel."); return; }
        const e = setForm(player, sp);
        if (e) { say(player, "The change wouldn't come (" + e + "). Tell staff."); console.error("[academy-animagus] transform " + sp + " failed:", e); return; }
        transformed.set(id, true);
        const info = collectSpecies().find(x => x.id === String(sp).split("@")[0]) || {};
        let scale = 1; try { const f = player.getAnimalForm(); if (f && Number.isFinite(f.scale)) scale = f.scale; } catch (_) {}
        send(player, "academy:animagus:form", { on: true, species: String(sp), canFly: !!info.canFly || isBird(a.name), scale });
        say(player, "You let go, and become the " + r.animal.name.toLowerCase() + ". Type /transform again to return.");
    }
    sendJournal(player);
}

// ---------- what the player sees ----------
function objView(r, o, h) {
    const s = r.obj[o.id] || {};
    const v = { id: o.id, text: o.text, done: !!s.done, type: o.type };
    if (o.count) v.progress = (s.count || 0) + " / " + o.count;
    if (o.window) { v.window = WINDOWS[o.window].text; v.windowOk = WINDOWS[o.window].ok(h); }
    v.locked = !prereqsMet(r, o);
    if (!s.done && !v.locked) {
        const cd = cooldownLeft(r, o); if (cd > 0) v.cooldownUntil = Date.now() + cd;
        if (o.type === "wait") { const w = waitLeft(r, o); if (w != null) v.cooldownUntil = Date.now() + w; }
        if (o.type === "repeat") v.action = o.label;
        if (o.type === "exam" && !(cd > 0)) v.exam = true;
        if (o.type === "quiz") v.quiz = true;
        if (o.type === "spot" || o.type === "spotrepeat") v.find = true;
        if (s.withered && Date.now() - s.withered < 72 * H) v.warning = "The leaf withered from neglect. The count has started again.";
    }
    return v;
}
// The one line players see on screen: where they are and what to do next.
function trackerOf(r, h) {
    if (r.completed) return null;
    const st = STAGES[r.stage];
    const open = st.objectives.filter(o => !(r.obj[o.id] && r.obj[o.id].done));
    const o = open.find(x => prereqsMet(r, x)) || open[0];
    if (!o) return null;
    const v = objView(r, o, h);
    return { stage: r.stage + 1, of: STAGES.length, name: st.name, text: o.text, progress: v.progress || null,
        until: v.cooldownUntil || null, window: o.window ? WINDOWS[o.window].text : null, windowOk: o.window ? WINDOWS[o.window].ok(h) : true,
        more: open.length - 1, action: v.action || (v.exam ? "Take the test in your journal" : v.quiz ? "Open your journal" : null) };
}
function journal(player) {
    const me = current(player), r = progress[me.key];
    if (!r || !r.started) return null;
    checkWithers(r);
    const h = gameHour();
    const done = Object.values(r.obj).filter(x => x.done).length, total = Object.keys(OBJ).length;
    return {
        tracker: trackerOf(r, h), trackerHidden: !!r.hideTracker,
        name: r.name, stage: r.stage, completed: r.completed, animal: r.animal ? r.animal.name : null, transformed: !!transformed.get(player.id),
        percent: r.completed ? 100 : Math.round(done / total * 100), clock: clock(), now: Date.now(),
        stages: STAGES.map((st, i) => ({ id: st.id, name: st.name, intro: i <= r.stage ? st.intro : null,
            state: (i < r.stage || (r.completed && i === r.stage)) ? "done" : i === r.stage ? "current" : "locked",
            objectives: i <= r.stage ? st.objectives.map(o => objView(r, o, h)) : [] })),
        lore: r.lore.map(id => ({ id, title: LORE[id][0], text: LORE[id][1] })),
        exam: EXAM.map(x => ({ q: x.q, a: x.a })),
        quiz: (r.stage === STAGES.length - 1 && !r.animal) ? QUIZ.map(x => ({ q: x.q, a: x.a.map(y => y[0]) })) : null,
    };
}
function sendJournal(player, show) {
    const j = journal(player);
    if (!j) { if (show) say(player, "You don't know anything about that."); send(player, "academy:animagus:journal", { show: false, none: true }); }
    else send(player, "academy:animagus:journal", Object.assign({ show: !!show }, j));
    sendSpots(player);
}
// Only the hidden spots this character needs right now are sent (nobody else can see them).
function sendSpots(player) {
    const me = current(player), r = progress[me.key], list = [];
    if (r && r.started) checkWithers(r);
    const add = (id, text) => { const s = spots[id]; if (s) list.push({ id, x: s.x, y: s.y, z: s.z, text: text || SPOTS[id].text, range: T.promptRange }); };
    if (!r || !r.started) add("journal");
    else {
        const st = STAGES[r.stage];
        for (const o of st.objectives) {
            const s = r.obj[o.id];
            if ((s && s.done) || !o.spot || !prereqsMet(r, o) || cooldownLeft(r, o) > 0) continue;
            if (o.id === "hide") add("cache", "Add the chrysalis and hide the phial here");
            else if (o.id === "drink") add("cache", "Drink the potion");
            else add(o.spot);
        }
    }
    send(player, "academy:animagus:spots", { spots: list });
}

// ---------- doing things ----------
function useSpot(player, id) {
    const sp = spots[id]; if (!sp) return;
    let pos = null; try { pos = player.position; } catch (_) {}
    if (!pos || Math.hypot(pos.x - sp.x, pos.y - sp.y, pos.z - sp.z) > T.useRange) return;
    const me = current(player);
    if (id === "journal") {
        const r = rec(me.key, me.name, player.nickname);
        if (r.started) return;
        r.started = Date.now(); log(r, "Found the journal and began the journey.");
        completeObj(r, "journal");
        notice(player, "You have found something you were not meant to find.");
        say(player, "The journal falls open in your hands. Type /animagus to read it. Tell no one.");
        console.log("[academy-animagus] " + me.name + " found the journal.");
        return sendJournal(player, true);
    }
    const r = progress[me.key]; if (!r || !r.started) return;
    checkWithers(r);
    const st = STAGES[r.stage];
    const o = st.objectives.find(x => x.spot === id && !(r.obj[x.id] && r.obj[x.id].done) && prereqsMet(r, x));
    if (!o) return;
    if (cooldownLeft(r, o) > 0) return say(player, "Not yet. Come back after a full day has passed.");
    if (o.window && !WINDOWS[o.window].ok(gameHour())) return say(player, "Not now. " + WINDOWS[o.window].text + ". It is " + clock() + ".");
    if (o.type === "spotrepeat") {
        const s = ostate(r, o.id); s.count++; s.last = Date.now();
        log(r, o.text.split(",")[0] + " (" + s.count + "/" + o.count + ")");
        if (s.count >= o.count) completeObj(r, o.id); else save();
        say(player, s.count >= o.count ? "That is enough dew." : "You gather the dew carefully. You'll need more, on another dawn.");
    } else {
        completeObj(r, o.id);
        say(player, LORE[o.id] ? LORE[o.id][1] : "Done: " + o.text);
        if (o.id === "drink") { try { player.emit("academy:animagus:shudder", "{}"); } catch (_) {} }
    }
    sendJournal(player, true);
}
function act(player, id) {
    const me = current(player), r = progress[me.key]; if (!r || !r.started) return;
    checkWithers(r);
    const o = STAGES[r.stage].objectives.find(x => x.id === id && x.type === "repeat");
    if (!o || (r.obj[o.id] && r.obj[o.id].done) || !prereqsMet(r, o)) return sendJournal(player);
    if (cooldownLeft(r, o) > 0) { say(player, "Not yet. Come back after a full day has passed."); return sendJournal(player); }
    if (o.window && !WINDOWS[o.window].ok(gameHour())) { say(player, "Not now. " + WINDOWS[o.window].text + ". It is " + clock() + "."); return sendJournal(player); }
    const s = ostate(r, o.id); s.count++; s.last = Date.now(); delete s.withered;
    log(r, o.label + " (" + s.count + "/" + o.count + ")");
    const msgs = { meditate: "You sit still, wand to your heart: Amato Animo Animato Animagus. Something listens.", keepleaf: "The leaf is bitter and dry on your tongue. You keep it there.", control: "The second heartbeat rises... and you hold it down. Barely." };
    say(player, msgs[o.id] || "Done.");
    if (s.count >= o.count) completeObj(r, o.id); else save();
    sendJournal(player);
}

// ---------- admin ----------
function adminList() {
    return Object.entries(progress).filter(([, r]) => r.started).map(([k, r]) => ({ key: k, name: r.name, nick: r.nick, stage: r.stage, stageName: STAGES[r.stage].name,
        completed: r.completed, animal: r.animal ? r.animal.name : null, last: r.last || r.started, online: !!playerFor(k) })).sort((a, b) => (b.last || 0) - (a.last || 0));
}
function adminView(k) {
    const r = progress[k]; if (!r) return null;
    const h = gameHour();
    return { key: k, name: r.name, nick: r.nick, started: r.started, stage: r.stage, completed: r.completed, animal: r.animal, quiz: r.quiz, history: r.history.slice(0, 120),
        stages: STAGES.map((st, i) => ({ name: st.name, state: (i < r.stage || (r.completed && i === r.stage)) ? "done" : i === r.stage ? "current" : "locked",
            objectives: st.objectives.map(o => { const v = objView(r, o, h); const s = r.obj[o.id] || {}; v.count = s.count || 0; v.max = o.count || 0; v.hasTimer = !!(o.gapH || o.type === "wait" || o.type === "exam"); return v; }) })) };
}
function adminPayload(p, sel) {
    return { show: true, admin: true, list: adminList(), view: sel ? adminView(sel) : null, animals: animals.map(a => { const r = resolveInfo(a); return { name: a.name, species: a.species, resolved: r.id, how: r.how, traits: a.traits, flies: isBird(a.name) }; }),
        species: collectSpecies().filter(x => !/offspring/i.test(x.id)).map(x => ({ id: x.id, kind: x.kind })).concat([{ id: "Kneazle@cat", kind: "castle cat" }]),
        traits: TRAITS, spots: Object.keys(SPOTS).map(id => ({ id, set: !!spots[id], text: SPOTS[id].text })), stageNames: STAGES.map(s => s.name),
        players: online().map(x => current(x)).map(c => ({ key: c.key, name: c.name })), speciesCount: collectSpecies().length };
}
function refreshTarget(k) { const p = playerFor(k); if (p) sendJournal(p); }
function adminAct(p, d) {
    const by = current(p).name, k = key(d.target), a = String(d.action || "");
    let r = progress[k];
    const need = () => { if (!r) { r = rec(k, d.name || k, ""); } return r; };
    if (a === "list" || a === "view") return send(p, "academy:animagus:admin", adminPayload(p, k && progress[k] ? k : null));
    if (a === "start") { need(); if (!r.started) { r.started = Date.now(); log(r, "Staff began the journey for them.", by); completeObj(r, "journal", by); } }
    else if (!r && !["addAnimal", "removeAnimal", "setSpecies", "editAnimal"].includes(a)) return say(p, "That character hasn't started.");
    switch (a) {
        case "skipStage": { const st = STAGES[r.stage]; st.objectives.forEach(o => { const s = ostate(r, o.id); if (!s.done) { s.done = true; s.at = Date.now(); if (o.count) s.count = o.count; addLore(r, o.id); } });
            if (st.id === "completion" && !r.animal) { const pick = scoreQuiz([]).animal; assignAnimal(r, pick.name, by, "staff"); }
            log(r, "Staff skipped stage: " + st.name, by); advance(r, by); break; }
        case "setStage": { const n = Math.max(0, Math.min(STAGES.length - 1, Number(d.stage) || 0));
            for (let i = 0; i < STAGES.length; i++) STAGES[i].objectives.forEach(o => { const s = ostate(r, o.id);
                if (i < n) { if (!s.done) { s.done = true; s.at = Date.now(); if (o.count) s.count = o.count; addLore(r, o.id); } } else if (i >= n) { r.obj[o.id] = { done: false, count: 0, last: 0, at: 0 }; } });
            r.completed = false; if (!(r.obj.quiz && r.obj.quiz.done)) { r.animal = null; r.quiz = null; }
            r.stage = n; log(r, "Staff moved them to stage " + (n + 1) + ": " + STAGES[n].name, by); save(); break; }
        case "completeAll": { STAGES.forEach(st => st.objectives.forEach(o => { const s = ostate(r, o.id); if (!s.done) { s.done = true; s.at = Date.now(); if (o.count) s.count = o.count; addLore(r, o.id); } }));
            r.stage = STAGES.length - 1; if (!r.animal) { const pick = d.animal && animals.find(x => key(x.name) === key(d.animal)) || scoreQuiz([]).animal; r.animal = { name: pick.name, at: Date.now(), how: "staff" }; }
            r.completed = true; log(r, "Staff completed the whole process (" + r.animal.name + ")", by); save(); break; }
        case "completeObj": if (OBJ[d.obj]) { if (OBJ[d.obj].type === "quiz") { if (!r.animal) assignAnimal(r, scoreQuiz([]).animal.name, by, "staff"); } else completeObj(r, d.obj, by); } break;
        case "undoObj": if (OBJ[d.obj]) { r.obj[d.obj] = { done: false, count: 0, last: 0, at: 0 }; if (OBJ[d.obj].stage < r.stage) r.stage = OBJ[d.obj].stage; if (OBJ[d.obj].type === "quiz") { r.animal = null; r.quiz = null; } r.completed = false; log(r, "Staff un-completed: " + OBJ[d.obj].text, by); save(); } break;
        case "addCount": if (OBJ[d.obj] && OBJ[d.obj].count) { const s = ostate(r, d.obj); s.count = Math.min(OBJ[d.obj].count, s.count + 1); s.last = Date.now(); log(r, "Staff added one to: " + OBJ[d.obj].text + " (" + s.count + "/" + OBJ[d.obj].count + ")", by); if (s.count >= OBJ[d.obj].count) completeObj(r, d.obj, by); else save(); } break;
        case "clearCooldowns": { for (const o of Object.values(OBJ)) { const s = r.obj[o.id]; if (!s) continue; if (o.gapH) s.last = 0; if (o.type === "exam") s.failed = 0;
                if (o.type === "wait") s.start = Date.now() - o.hours * H; }
            STAGES.forEach(st => st.objectives.filter(o => o.type === "wait").forEach(o => { const dep = r.obj[o.after[0]]; if (dep && dep.done) ostate(r, o.id).start = Date.now() - o.hours * H; }));
            log(r, "Staff cleared all cooldowns.", by); save(); break; }
        case "setCooldown": { const o = OBJ[d.obj], hrs = Math.max(0, Number(d.hours) || 0); if (!o) break; const s = ostate(r, o.id);
            if (o.gapH) { if (!s.count) s.count = 0; s.last = Date.now() - (o.gapH - hrs) * H; if (hrs > 0 && !s.count) s.count = 0; }
            else if (o.type === "wait") s.start = Date.now() - (o.hours - hrs) * H;
            else if (o.type === "exam") s.failed = Date.now() - (T.examFailHours - hrs) * H;
            log(r, "Staff set the wait on '" + o.text + "' to " + hrs + "h.", by); save(); break; }
        case "reset": { const name = r.name, nick = r.nick, hist = r.history; progress[k] = { name, nick, started: 0, stage: 0, obj: {}, lore: [], history: hist, animal: null, quiz: null, completed: false };
            r = progress[k]; log(r, "Staff reset all progress.", by); const tp = playerFor(k); if (tp && transformed.get(tp.id)) { setForm(tp, null); transformed.delete(tp.id); send(tp, "academy:animagus:form", { on: false }); } save(); break; }
        case "assignAnimal": if (!assignAnimal(r, d.animal, by, "staff")) say(p, "No animal called " + d.animal + "."); break;
        case "resetQuiz": case "allowRetake": { r.animal = null; r.quiz = null; r.completed = false; r.obj.quiz = { done: false, count: 0, last: 0, at: 0 };
            if (r.stage < STAGES.length - 1 && a === "allowRetake") {} log(r, a === "allowRetake" ? "Staff allowed a retake of the animal quiz." : "Staff reset the animal quiz.", by);
            const tp = playerFor(k); if (tp && transformed.get(tp.id)) { setForm(tp, null); transformed.delete(tp.id); send(tp, "academy:animagus:form", { on: false }); } save(); break; }
        case "addAnimal": { const name = String(d.name || "").trim().replace(/\s+/g, " ").slice(0, 30); if (!name) break;
            if (animals.some(x => key(x.name) === key(name))) { say(p, name + " already exists."); break; }
            animals.push({ name, species: String(d.species || "").trim(), traits: typeof d.traits === "object" ? parseTraits(Object.entries(d.traits).map(([x, y]) => x + ":" + y).join(" ")) : parseTraits(d.traits) });
            saveAnimals(); say(p, "Added " + name + " to the possible forms."); break; }
        case "editAnimal": case "setSpecies": { const an = animals.find(x => key(x.name) === key(d.name)); if (!an) break;
            if (d.species !== undefined) an.species = String(d.species || "").trim();
            if (d.flies !== undefined) an.flies = !!d.flies;
            if (d.traits && typeof d.traits === "object") an.traits = parseTraits(Object.entries(d.traits).map(([x, y]) => x + ":" + y).join(" "));
            saveAnimals(); say(p, "Saved " + an.name + "."); break; }
        case "removeAnimal": { const i = animals.findIndex(x => key(x.name) === key(d.name)); if (i >= 0 && animals.length > 1) { animals.splice(i, 1); saveAnimals(); say(p, "Removed " + d.name + "."); } break; }
        case "transform": { const tp = playerFor(k); if (tp) transform(tp, progress[k], true); else say(p, "They're not online."); break; }
    }
    if (r) refreshTarget(k);
    send(p, "academy:animagus:admin", adminPayload(p, k && progress[k] ? k : null));
}

// ---------- events ----------
Events.onClient("academy:animagus:use", (player, raw) => useSpot(player, String(parse(raw).id || "")));
Events.onClient("academy:animagus:act", (player, raw) => act(player, String(parse(raw).id || "")));
Events.onClient("academy:animagus:refresh", (player) => sendJournal(player));
Events.onClient("academy:animagus:track", (player) => { const me = current(player), r = progress[me.key]; if (!r || !r.started) return; r.hideTracker = !r.hideTracker; save(); sendJournal(player); });
Events.onClient("academy:animagus:exam", (player, raw) => {
    const me = current(player), r = progress[me.key]; if (!r || !r.started) return;
    const o = OBJ.exam, s = ostate(r, "exam");
    if (s.done || r.stage !== o.stage || !prereqsMet(r, o) || cooldownLeft(r, o) > 0) return sendJournal(player);
    const ans = parse(raw).answers || [];
    const right = EXAM.filter((q, i) => Number(ans[i]) === q.c).length;
    if (right === EXAM.length) { completeObj(r, "exam"); say(player, "Every answer right. You understand what you are risking. Now you need the ingredients."); }
    else { s.failed = Date.now(); log(r, "Failed the test of the dangers (" + right + "/" + EXAM.length + ")."); save(); say(player, right + " of " + EXAM.length + " correct. Study the pages again. You can try again in " + T.examFailHours + " hours."); }
    send(player, "academy:animagus:examresult", { ok: right === EXAM.length, right, total: EXAM.length });
    sendJournal(player);
});
Events.onClient("academy:animagus:quiz", (player, raw) => {
    const me = current(player), r = progress[me.key]; if (!r || !r.started || r.animal) return sendJournal(player);
    if (r.stage !== STAGES.length - 1) return sendJournal(player);
    const ans = (parse(raw).answers || []).map(Number);
    if (ans.length < QUIZ.length || ans.some((x, i) => !QUIZ[i].a[x])) return;
    const res = scoreQuiz(ans);
    r.quiz = { answers: ans, traits: res.traits, at: Date.now(), result: res.animal.name };
    assignAnimal(r, res.animal.name, null, "quiz");
    console.log("[academy-animagus] " + r.name + " is an Animagus: " + res.animal.name);
    send(player, "academy:animagus:reveal", { animal: res.animal.name });
    say(player, "Your form is the " + res.animal.name + ". Type /transform to change, and /transform again to return.");
    sendJournal(player);
});
Events.onClient("academy:animagus:transform", (player) => { const me = current(player); transform(player, progress[me.key]); });
Events.onClient("academy:animagus:admin", (player, raw) => { if (!isAdmin(player)) return; adminAct(player, parse(raw)); });

Events.on("chatCommand", (player, message, command) => {
    const c = key(command);
    if (c === "transform") { const me = current(player); return transform(player, progress[me.key]); }
    if (c !== "animagus") return;
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === c) args = args.slice(1);
    const sub = key(args[0]);
    if (sub === "track" || sub === "tracker") { const me = current(player), r = progress[me.key]; if (!r || !r.started) return say(player, "You don't know anything about that.");
        r.hideTracker = !r.hideTracker; save(); say(player, r.hideTracker ? "Tracker hidden. /animagus track to show it again." : "Tracker shown."); return sendJournal(player); }
    if (!sub || !isAdmin(player)) return sendJournal(player, true);
    if (sub === "admin") return send(player, "academy:animagus:admin", adminPayload(player, null));
    if (sub === "place") {
        const id = key(args[1]);
        if (!SPOTS[id]) return say(player, "Spots: " + Object.keys(SPOTS).join(", "));
        const p = player.position; if (!p) return;
        spots[id] = { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) }; saveSpots();
        online().forEach(sendSpots);
        return say(player, "Spot '" + id + "' saved here. Only players who need it will get the prompt, within " + (T.promptRange / 100) + " m.");
    }
    if (sub === "unplace") { const id = key(args[1]); delete spots[id]; saveSpots(); online().forEach(sendSpots); return say(player, "Removed spot " + id + "."); }
    if (sub === "spots") return say(player, Object.keys(SPOTS).map(id => (spots[id] ? "✓ " : "✗ ") + id).join("  "));
    if (sub === "species") {
        const w = key(args.slice(1).join(" ")), list = collectSpecies().filter(s => !w || s.id.toLowerCase().includes(w) || s.name.toLowerCase().includes(w));
        say(player, list.length + " match" + (list.length === 1 ? "" : "es") + ": " + list.slice(0, 25).map(s => s.id + (s.kind ? " (" + s.kind + ")" : "")).join(", "));
        return;
    }
    if (sub === "dump") { dumpApi(player); return say(player, "Wrote " + F_DUMP); }
    if (sub === "me") return sendJournal(player, true);
    say(player, "/animagus admin | place <spot> | unplace <spot> | spots | species <word> | dump | me");
});

function dumpApi(player) {
    speciesList = null;
    const out = { at: new Date().toISOString(), species: collectSpecies(), playerMethods: [], globals: {} };
    try { out.forms = (typeof Player !== "undefined" ? Player : player.constructor).animalForms(); } catch (e) { out.formsError = String(e.message || e); }
    try { let o = player; const seen = new Set(); while (o && o !== Object.prototype) { Object.getOwnPropertyNames(o).forEach(n => { if (/animal|form|perch|beast|morph|species/i.test(n)) seen.add(n); }); o = Object.getPrototypeOf(o); } out.playerMethods = [...seen]; } catch (_) {}
    const G = { Beast: typeof Beast !== "undefined" ? Beast : null, World: typeof World !== "undefined" ? World : null, Character: typeof Character !== "undefined" ? Character : null };
    for (const g of Object.keys(G)) { try { const o = G[g]; if (o) out.globals[g] = Object.getOwnPropertyNames(o).filter(n => /animal|form|species|catalog|wild|beast|perch/i.test(n)); } catch (_) {} }
    try { writeJson(F_DUMP, out); } catch (_) {}
    console.log("[academy-animagus] API: player " + JSON.stringify(out.playerMethods) + " species " + out.species.length);
}
let dumped = false;
function greet(nick, delay) {
    setTimeout(() => {
        const p = online().find(x => key(x.nickname) === key(nick)); if (!p) return;
        if (!dumped) { dumped = true; dumpApi(p); }
        sendJournal(p);
    }, delay);
}
Events.on("academy:player:entered", (nick) => greet(nick, 4000));
Events.on("academy:alt:switch", (nick) => { const p = online().find(x => key(x.nickname) === key(nick)); if (p && transformed.get(p.id)) { setForm(p, null); transformed.delete(p.id); send(p, "academy:animagus:form", { on: false }); } greet(nick, 2500); });
Events.on("playerDisconnect", (player) => { transformed.delete(player.id); lastTransform.delete(player.id); });
// Spots unlock with time (cooldowns ending, night falling), so refresh everyone's list now and then.
setInterval(() => online().forEach(p => { try { const r = progress[current(p).key]; if (r && r.started && !r.completed) sendJournal(p); else sendSpots(p); } catch (_) {} }), 60000);
console.log("[academy-animagus] Ready. " + Object.values(progress).filter(r => r.started).length + " on the path, " + animals.length + " forms, spots set: " + Object.keys(spots).length + "/" + Object.keys(SPOTS).length);

// ===== ADMIN_SPAWN_V1: lets the Admin Menu open the animagus staff panel =====
Events.onClient("academy:animagus:open-admin", (player) => {
    try {
        if (!isAdmin(player)) return;
        send(player, "academy:animagus:admin", adminPayload(player, null));
    } catch (e) { console.log("[academy-animagus] open-admin failed: " + e.message); }
});
