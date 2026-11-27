// academy-sorting: the Sorting Ceremony.
// A new student is met outside the main entrance by a guide, walked to a Great Hall full of
// students, sits beneath the Sorting Hat and answers 8 questions. Each student gets a private copy.
//
// Staff setup (stand where you want each thing, then type):
//   /sortpoint start   where the new student appears (outside the main entrance)
//   /sortpoint guide   where the guide waits for them
//   /sortpath add      a point on the walk to the Great Hall (repeat along the route)
//   /sortpath clear    start the route again        /sortpath list   show it
//   /sortpoint stool   where the student sits for the Sorting (face the hall)
//   /sortpoint aside   where the guide stands to watch the Sorting
// Staff: /sort <player> runs the ceremony for someone (re-sorts them). /sortcancel <player> stops it.
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-sorting/server";
const POINTS_FILE = path.join(HERE, "..", "data", "points.json");
const PERMISSIONS_FILE = path.join(HERE, "../../academy-ui/data/permissions.json");
const CHARACTERS_DIR = path.join(HERE, "../../academy-characters/server/data");

const SETTINGS = {
    guideId: "MatildaWeasley",
    guideName: "Professor Weasley",
    studentIds: ["SebastianSallow", "OminisGaunt", "NatsaiOnai", "PoppySweeting", "GarrethWeasley", "EverettClopton",
        "LeanderPrewett", "ImeldaReyes", "DuncanHobhouse", "LucanBrattleby", "AndrewLarson", "AdelaideOakes",
        "ClaireBeaumont", "CressidaBlume", "NellieOggspire", "SamanthaDale", "NoraTreadwell", "ZenobiaNoke", "SacharissaTugwood"],
    ghosts: ["NearlyHeadlessNick", "FatFriar"],
    // Great Hall tables (centre x, centre y) and how far from the centre line the benches are.
    tables: [{ x: 368031.7, y: -450974.2 }, { x: 368522.8, y: -451064.6 }, { x: 369017.4, y: -451147.1 }],
    floorZ: -82000,
    benchOffset: 130,
    seatSpacing: 125,
    studentSitClip: "/Game/Animation/Human/Stations/Sitting/HUF_STN_SIT_Bench_Idle_EatingApple_ANM.HUF_STN_SIT_Bench_Idle_EatingApple_ANM",
    studentStandZ: 90,      // a character's position is a player's (about 90 cm above the floor)
    hatOnStoolZ: 0,         // the hat's height above the stool point while it waits
    hatOnHeadZ: 95,         // the hat's height above the stool point once the student is seated
    worldBase: 70000,       // private worlds start here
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
const points = Object.assign({ start: null, guide: null, stool: null, aside: null, path: [] }, readJson(POINTS_FILE, {}));
function savePoints() {
    try {
        fs.mkdirSync(path.dirname(POINTS_FILE), { recursive: true });
        fs.writeFileSync(POINTS_FILE + ".tmp", JSON.stringify(points, null, 1));
        fs.renameSync(POINTS_FILE + ".tmp", POINTS_FILE);
    } catch (error) { console.error("[academy-sorting] Save failed:", error.message); }
}
const ready = () => !!(points.start && points.guide && points.stool && points.path.length);

const key = (n) => String(n || "").trim().toLowerCase();
const isStaff = (p) => ["admin", "headprofessor", "professor"].includes((readJson(PERMISSIONS_FILE, {}) || {})[key(p.nickname)] || "student");
function say(p, text) { try { p.sendChat("[Sorting] " + text); } catch (_) {} }
function send(p, ev, data) { try { p.emit(ev, JSON.stringify(data || {})); } catch (_) {} }
function online() { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } }
function findOnline(name) { const k = key(name); return online().find(p => key(p.nickname) === k) || null; }
function character(nick) { return readJson(path.join(CHARACTERS_DIR, key(nick).replace(/[^a-z0-9_-]/g, "") + ".json"), null); }
function here(player) {
    const p = player.position;
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
    let yaw = 0;
    try { const e = player.rotation && player.rotation.toEuler && player.rotation.toEuler(); if (e && Number.isFinite(e.z)) yaw = e.z * 180 / Math.PI; } catch (_) {}
    return { x: p.x, y: p.y, z: p.z, yaw: Math.round(yaw) };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const yawTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;

// ---------- sessions ----------
const sessions = new Map(); // player.id -> session
let worldCounter = 0;

class Cancelled extends Error {}

function makeSession(player) {
    const s = {
        player, id: player.id, nick: player.nickname, world: SETTINGS.worldBase + (++worldCounter % 20000),
        keys: [], cancelled: false, answers: [], waiters: new Map(),
        map: (() => { try { const l = player.location(); return (l && l.areaId) || "Overland"; } catch (_) { return "Overland"; } })(),
    };
    s.check = () => { if (s.cancelled || player.connected === false || sessions.get(player.id) !== s) throw new Cancelled(); };
    s.wait = (name, ms) => new Promise((resolve) => {
        const t = setTimeout(() => { s.waiters.delete(name); resolve(null); }, ms);
        s.waiters.set(name, (v) => { clearTimeout(t); s.waiters.delete(name); resolve(v === undefined ? true : v); });
    });
    s.fire = (name, v) => { const f = s.waiters.get(name); if (f) f(v); };
    return s;
}

function spawn(s, k, id, opts) {
    const full = "academy-sorting:" + s.id + ":" + k;
    let c = null;
    try { c = Character.create(full, id, opts); } catch (error) { console.error("[academy-sorting] Could not create " + id + ":", error.message); return null; }
    if (c) {
        try { c.setVirtualWorld(s.world, s.map); } catch (_) {}
        if (!s.keys.includes(full)) s.keys.push(full);
    }
    return c;
}

function cleanup(s) {
    for (const k of s.keys) { try { Character.destroy(k); } catch (_) {} }
    s.keys = [];
    for (const f of s.waiters.values()) { try { f(null); } catch (_) {} }
}

async function say_line(s, speaker, text, extra) {
    s.check();
    const ms = Math.min(9000, 1600 + text.length * 48);
    send(s.player, "academy:ceremony:line", Object.assign({ speaker, text, ms }, extra || {}));
    await Promise.race([sleep(ms), s.wait("skip", ms)]);
    s.check();
}
function shot(s, name, data) { send(s.player, "academy:ceremony:camera", Object.assign({ shot: name }, data || {})); }

async function walkBoth(s, guide, wp, idx, total) {
    s.check();
    // The guide walks a little ahead; the student walks to just behind the point.
    const prev = idx === 0 ? points.guide : points.path[idx - 1];
    const yaw = yawTo(prev, wp) * Math.PI / 180;
    const behind = { x: wp.x - Math.cos(yaw) * 170, y: wp.y - Math.sin(yaw) * 170, z: wp.z };
    try { guide && guide.moveTo(wp.x, wp.y, wp.z, { gait: "walk" }); } catch (_) {}
    let moved = false;
    try { moved = s.player.moveTo(behind.x, behind.y, behind.z, { owner: "academy-sorting:walk", acceptRadius: 120, ttlMs: 40000 }); } catch (_) {}
    if (!moved) { try { s.player.teleport(behind.x, behind.y, behind.z, { yaw: Math.round(yaw * 180 / Math.PI) }); } catch (_) {} return; }
    const result = await s.wait("walked", 42000);
    s.check();
    if (result !== "arrived") {
        // Stuck on something: put them where they should be.
        try { s.player.teleport(behind.x, behind.y, behind.z, { yaw: Math.round(yaw * 180 / Math.PI) }); } catch (_) {}
        await sleep(600);
    }
}

Events.on("playerMoveEnded", (player, owner, reason) => {
    if (owner !== "academy-sorting:walk") return;
    const s = sessions.get(player.id);
    if (s) s.fire("walked", reason);
});

function fillHall(s) {
    const ids = SETTINGS.studentIds.filter(id => { try { return Character.isAllowed(id); } catch (_) { return false; } });
    const seats = [];
    for (const t of SETTINGS.tables) {
        for (const side of [-1, 1]) {
            for (let i = -3; i <= 3; i++) seats.push({ x: t.x + side * SETTINGS.benchOffset, y: t.y + i * SETTINGS.seatSpacing, yaw: side > 0 ? 180 : 0 });
        }
    }
    // Shuffle the seats and give each student one.
    for (let i = seats.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    ids.forEach((id, n) => {
        const seat = seats[n];
        if (!seat) return;
        const c = spawn(s, "student" + n, id, { x: seat.x, y: seat.y, z: SETTINGS.floorZ + SETTINGS.studentStandZ, yaw: seat.yaw });
        if (c) setTimeout(() => { try { c.playClip(SETTINGS.studentSitClip, { loop: true, rate: 0.8 + Math.random() * 0.4 }); } catch (_) {} }, 400 + n * 60);
    });
    // Ghosts drifting along the aisles.
    SETTINGS.ghosts.forEach((id, n) => {
        const t1 = SETTINGS.tables[n % SETTINGS.tables.length], t2 = SETTINGS.tables[(n + 1) % SETTINGS.tables.length];
        const ax = (t1.x + t2.x) / 2, ay = (t1.y + t2.y) / 2, z = SETTINGS.floorZ + SETTINGS.studentStandZ;
        const g = spawn(s, "ghost" + n, id, { x: ax, y: ay - 400, z, yaw: 90 });
        try { g && g.moveAlong([{ x: ax, y: ay + 400, z, wait: 3 }, { x: ax, y: ay - 400, z, wait: 3 }], { loop: "loop", speed: 70 }); } catch (_) {}
    });
}

async function runCeremony(player, startedBy) {
    if (sessions.has(player.id)) return;
    const s = makeSession(player);
    sessions.set(player.id, s);
    console.log("[academy-sorting] Ceremony started for " + player.nickname + (startedBy ? " by " + startedBy : ""));
    const G = SETTINGS.guideName;
    try {
        const c = character(player.nickname) || {};
        const first = String(c.first || "").trim() || "young one";

        // ---- 1. Outside the main entrance ----
        send(player, "academy:ceremony:begin", { stool: points.stool });
        await sleep(900);
        try { player.setVirtualWorld(s.world); } catch (_) {}
        try { player.teleport(points.start.x, points.start.y, points.start.z, { yaw: Math.round(yawTo(points.start, points.guide)) }); } catch (_) {}
        await sleep(2500);
        s.check();
        const guide = spawn(s, "guide", SETTINGS.guideId, { x: points.guide.x, y: points.guide.y, z: points.guide.z, yaw: Math.round(yawTo(points.guide, points.start)), label: G });
        fillHall(s);
        await sleep(1200);
        shot(s, "talk", { a: points.start, b: points.guide });
        send(player, "academy:ceremony:fade", { to: 0 });
        await sleep(1200);
        await say_line(s, G, "Ah, there you are! Welcome to Hogwarts School of Witchcraft and Wizardry, " + first + ".");
        await say_line(s, G, "I am Professor Weasley, Deputy Headmistress. Before you may join your classmates, you must be Sorted into your House.");
        await say_line(s, G, "There are four: Gryffindor, Hufflepuff, Ravenclaw and Slytherin. Your House will be something like your family while you are here.");
        await say_line(s, G, "Now, follow me. The Great Hall is waiting.");

        // ---- 2. The walk ----
        shot(s, "follow");
        const lines = [
            [Math.floor(points.path.length / 3), "Your triumphs will earn your House points. Any rule-breaking, and you will lose them."],
            [Math.floor(points.path.length * 2 / 3), "The whole school has gathered for you this evening. No need to be nervous… well, not too nervous."],
        ];
        for (let i = 0; i < points.path.length; i++) {
            const line = lines.find(l => l[0] === i && i > 0);
            if (line) send(player, "academy:ceremony:line", { speaker: G, text: line[1], ms: 6000 });
            await walkBoth(s, guide, points.path[i], i, points.path.length);
        }

        // ---- 3. The Great Hall ----
        const last = points.path[points.path.length - 1];
        shot(s, "hall", { from: last, stool: points.stool });
        await say_line(s, G, "Here we are: the Great Hall.");
        await say_line(s, G, "The Sorting Hat is waiting for you at the front. Go on, take your seat beneath it.");
        if (points.aside && guide) { try { guide.moveTo(points.aside.x, points.aside.y, points.aside.z, { gait: "walk" }); } catch (_) {} }
        spawn(s, "hat", "SortingHat", { x: points.stool.x, y: points.stool.y, z: points.stool.z + SETTINGS.hatOnStoolZ, yaw: Math.round(points.stool.yaw || 0), label: "The Sorting Hat", promptText: "[F] Sit beneath the Sorting Hat", promptRange: 300 });
        send(player, "academy:ceremony:free", { stool: points.stool });
        const sat = await s.wait("sat", 180000);
        s.check();
        if (!sat) { send(player, "academy:ceremony:seat", { stool: points.stool }); await sleep(800); }

        // ---- 4. Under the Hat ----
        spawn(s, "hat", "SortingHat", { x: points.stool.x, y: points.stool.y, z: points.stool.z + SETTINGS.hatOnHeadZ, yaw: Math.round(points.stool.yaw || 0) });
        shot(s, "hat", { stool: points.stool });
        await sleep(1200);
        const H = "The Sorting Hat";
        await say_line(s, H, "Hmm… what have we here? Another head for me to look inside.");
        await say_line(s, H, "Difficult. Very difficult. Plenty of courage, I see. Not a bad mind, either. There's talent, oh yes…");
        await say_line(s, H, "Answer me truthfully, " + first + ", and we shall see where you belong.");
        const tally = { G: 0, H: 0, R: 0, S: 0 };
        let lastPick = null;
        for (let i = 0; i < QUESTIONS.length; i++) {
            s.check();
            const q = QUESTIONS[i];
            send(player, "academy:ceremony:question", { index: i + 1, total: QUESTIONS.length, text: q.q, options: q.a.map(a => a[0]) });
            const pick = await s.wait("answer", 300000);
            s.check();
            const n = Number(pick);
            if (!Number.isInteger(n) || !q.a[n]) throw new Cancelled();
            tally[q.a[n][1]] += 1;
            lastPick = q.a[n][1];
            s.answers.push(n);
        }
        const best = Math.max(...Object.values(tally));
        const top = Object.keys(tally).filter(k => tally[k] === best);
        const letter = top.length === 1 ? top[0] : (top.includes(lastPick) ? lastPick : top[Math.floor(Math.random() * top.length)]);
        const house = HOUSE[letter];

        await say_line(s, H, top.length > 1 ? "Hmm… torn, truly torn. But I think… yes, I know just where to put you." : "Ah, there's no doubt about it. I know exactly where you belong.");
        await say_line(s, H, "Better be…");
        send(player, "academy:ceremony:house", { house });
        await say_line(s, H, house.toUpperCase() + "!", { shout: true, house });
        await sleep(2500);

        // ---- 5. Save it and hand back control ----
        await Events.emit("academy:sorting:finalize", player.nickname, house);
        await sleep(400);
        await say_line(s, G, "Congratulations! Welcome to " + house + ". Your new housemates will show you the way.");
        send(player, "academy:ceremony:fade", { to: 1 });
        await sleep(1300);
        cleanup(s);
        try { player.setVirtualWorld(0); } catch (_) {}
        send(player, "academy:ceremony:end", { house });
        await sleep(600);
        send(player, "academy:ceremony:fade", { to: 0 });
        console.log("[academy-sorting] " + player.nickname + " sorted into " + house + " " + JSON.stringify(tally));
    } catch (error) {
        if (!(error instanceof Cancelled)) console.error("[academy-sorting] Ceremony error:", error && error.stack || error);
        cleanup(s);
        if (player.connected !== false) {
            try { player.setVirtualWorld(0); } catch (_) {}
            send(player, "academy:ceremony:end", { cancelled: true });
        }
    } finally {
        if (sessions.get(player.id) === s) sessions.delete(player.id);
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
Events.onClient("academy:ceremony:sit", (player) => { const s = sessions.get(player.id); if (s) s.fire("sat", true); });
Events.onClient("academy:ceremony:answer", (player, data) => { const s = sessions.get(player.id); if (s) s.fire("answer", data && data.index); });
Events.onClient("academy:ceremony:skip", (player) => { const s = sessions.get(player.id); if (s) s.fire("skip", true); });

Events.on("playerDisconnect", (player) => { cancel(player); });

// ---------- when it starts ----------
function unsorted(nick) { const c = character(nick); return !!(c && c.look && !(c.sorting && c.sorting.ceremonyCompleted)); }
function maybeStart(player, delay) {
    setTimeout(() => {
        if (!player || player.connected === false || sessions.has(player.id)) return;
        if (!unsorted(player.nickname)) return;
        if (!ready()) { console.log("[academy-sorting] " + player.nickname + " needs sorting, but the ceremony points aren't set yet."); return; }
        runCeremony(player, null);
    }, delay);
}
Events.on("academy:character:created", (nick) => { const p = findOnline(nick); if (p) maybeStart(p, 4000); });
Events.on("academy:player:entered", (nick) => { const p = findOnline(nick); if (p) maybeStart(p, 3000); });

// ---------- staff commands ----------
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["sortpoint", "sortpath", "sort", "sortcancel", "sortstatus"].includes(cmd)) return;
    if (!isStaff(player)) { say(player, "Only staff can use /" + cmd + "."); return; }
    const args = String(message || "").trim().split(/\s+/).slice(1);
    if (cmd === "sortpoint") {
        const name = String(args[0] || "").toLowerCase();
        if (!["start", "guide", "stool", "aside"].includes(name)) { say(player, "Usage: /sortpoint start | guide | stool | aside"); return; }
        const pos = here(player);
        if (!pos) { say(player, "Couldn't read your position."); return; }
        points[name] = pos; savePoints();
        say(player, "Saved the '" + name + "' point." + (ready() ? " The ceremony is ready." : ""));
        return;
    }
    if (cmd === "sortpath") {
        const sub = String(args[0] || "").toLowerCase();
        if (sub === "add") {
            const pos = here(player);
            if (!pos) { say(player, "Couldn't read your position."); return; }
            points.path.push(pos); savePoints();
            say(player, "Route point " + points.path.length + " added.");
        } else if (sub === "clear") { points.path = []; savePoints(); say(player, "Route cleared."); }
        else if (sub === "undo") { points.path.pop(); savePoints(); say(player, "Removed the last route point. " + points.path.length + " left."); }
        else say(player, "Route has " + points.path.length + " points. Use /sortpath add | undo | clear");
        return;
    }
    if (cmd === "sortstatus") {
        const miss = ["start", "guide", "stool"].filter(n => !points[n]);
        if (!points.path.length) miss.push("route (/sortpath add)");
        say(player, miss.length ? "Still to set: " + miss.join(", ") : "Ready. Route: " + points.path.length + " points" + (points.aside ? "" : " (no 'aside' point, the guide will stay at the front)") + ".");
        return;
    }
    const target = args[0] ? findOnline(args[0]) : player;
    if (!target) { say(player, "That player isn't online."); return; }
    if (cmd === "sortcancel") { say(player, cancel(target) ? "Stopped " + target.nickname + "'s ceremony." : "They aren't in a ceremony."); return; }
    if (!ready()) { say(player, "Set the points first. Type /sortstatus to see what's missing."); return; }
    if (sessions.has(target.id)) { say(player, "They're already in the ceremony."); return; }
    say(player, "Starting the Sorting Ceremony for " + target.nickname + ".");
    runCeremony(target, player.nickname);
});

console.log("[academy-sorting] Loaded. Ceremony " + (ready() ? "ready (" + points.path.length + " route points)." : "NOT set up yet: type /sortstatus in game."));
