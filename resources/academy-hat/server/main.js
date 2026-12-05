// academy-hat: the Sorting Hat ceremony (standalone).
// F at the Hat -> sit on the stool -> Hat on your head -> 8 questions -> house -> Hat off, stand.
// The server decides who may start, which question is current, what each answer scores and which house is saved.
const fs = require("fs");
const path = require("path");

const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-hat/server";
const ROOT = path.join(HERE, "..");
const DATA = path.join(ROOT, "data");
const CONFIG_FILE = path.join(ROOT, "config.json");
const PROGRESS_FILE = path.join(DATA, "progress.json");
const CHARACTERS_DIR = path.join(ROOT, "..", "academy-characters", "server", "data");
const UI_DATA = path.join(ROOT, "..", "academy-ui", "data");

const HOUSE = { G: "Gryffindor", H: "Hufflepuff", R: "Ravenclaw", S: "Slytherin" };
const HALL_REGION = "HOG_GreatHall";
const HAT_REST = "academy-hat:rest", HAT_WORN = "academy-hat:worn";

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
        ["The Bold", "G"], ["The Good", "H"], ["The Wise", "R"], ["The Great", "S"] ] },
    { q: "A classmate is being picked on by older students. You...", a: [
        ["Step in at once, whatever the odds.", "G"],
        ["Stay with them afterwards so they aren't alone.", "H"],
        ["Find a clever way to turn the tables without a fight.", "R"],
        ["Make note of the bullies. Debts are always repaid.", "S"] ] },
    { q: "Which of these would you most like to study?", a: [
        ["Defence Against the Dark Arts", "G"],
        ["Herbology and Magical Creatures", "H"],
        ["Ancient Runes and Arithmancy", "R"],
        ["Potions, and the secrets in old books", "S"] ] },
    { q: "Given the choice, you would rather be...", a: [
        ["Praised for your courage", "G"],
        ["Trusted by everyone you know", "H"],
        ["Envied for your knowledge", "R"],
        ["Feared for your power", "S"] ] },
    { q: "Late at night you hear a strange noise in the common room. You...", a: [
        ["Grab your wand and go to see what it is.", "G"],
        ["Wake your friends so no one faces it alone.", "H"],
        ["Listen carefully and work out what it is before acting.", "R"],
        ["Stay out of sight and let someone else find out first.", "S"] ] },
    { q: "And finally... what do you want most from your time at Hogwarts?", a: [
        ["Adventure, and the chance to prove myself.", "G"],
        ["Friends who will stand by me for life.", "H"],
        ["To learn everything there is to learn.", "R"],
        ["To become someone the world will not forget.", "S"] ] },
];

// ---------- small helpers ----------
const key = (n) => String(n || "").trim().toLowerCase();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; } }
function writeJson(file, v) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(file + ".tmp", file); }
    catch (error) { console.error("[academy-hat] Save failed:", error.message); }
}

const DEFAULTS = {
    stool: { x: 369079.5, y: -449272.25, z: -81841.25, yaw: -89 },
    tune: { hat: 95, seat: -90, rest: -20 },
    startRange: 450, answerTimeoutMs: 600000, revealMs: 7000, removeOldHat: true,
};
const fileConfig = readJson(CONFIG_FILE, {}) || {};
const config = Object.assign({}, DEFAULTS, fileConfig);
config.stool = Object.assign({}, DEFAULTS.stool, fileConfig.stool || {});
config.tune = Object.assign({}, DEFAULTS.tune, fileConfig.tune || {});
const saveConfig = () => writeJson(CONFIG_FILE, config);

const progress = readJson(PROGRESS_FILE, {}) || {};
const saveProgress = () => writeJson(PROGRESS_FILE, progress);

function isStaff(p) {
    const k = key(p.nickname);
    const hrp = readJson(path.join(ROOT, "..", "hogwarts-rp", "config.json"), {}) || {};
    if ([].concat(hrp.adminAccounts || [], hrp.staffAccounts || []).map(key).includes(k)) return true;
    if (["admin", "headprofessor", "professor"].includes(key((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k]))) return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(admin|gamemaster)$/i.test(r)));
}
function say(p, text) { try { p.emit("academy:chat:local", "[Sorting] " + text); } catch (_) { try { p.sendChat("[Sorting] " + text); } catch (_) {} } }
function send(p, ev, data) { try { p.emit(ev, JSON.stringify(data || {})); } catch (_) {} }
function tell(p, text) { send(p, "academy:hat:notice", { text }); say(p, text); }
function online() { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } }
function findOnline(name) { const k = key(name); return online().find(p => key(p.nickname) === k) || null; }
function regionOf(p) { try { const l = p.location(); return (l && l.regionId) || ""; } catch (_) { return ""; } }
function posOf(p) { try { const q = p.position; return q && Number.isFinite(q.x) ? { x: q.x, y: q.y, z: q.z } : null; } catch (_) { return null; } }
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);
function character(nick) { return readJson(path.join(CHARACTERS_DIR, key(nick).replace(/[^a-z0-9_-]/g, "") + ".json"), null); }

// Saved quiz state belongs to one character: if the character is wiped and recreated, old answers/results are dropped.
function freshProgress(nick) {
    let rec = progress[nick];
    if (!rec) { rec = {}; progress[nick] = rec; }
    const c = character(nick);
    const stamp = String((c && c.createdAt) || "");
    if (rec.charStamp !== undefined && rec.charStamp !== stamp) { delete rec.answers; delete rec.pending; }
    rec.charStamp = stamp;
    return rec;
}

// ---------- the Hat (resting on the stool, or on a student's head) ----------
function destroyHat(k) { try { Character.destroy(k); } catch (_) {} }
function spawnHat(k, zOffset) {
    destroyHat(k);
    const s = config.stool;
    try { Character.create(k, "SortingHat", { x: s.x, y: s.y, z: s.z + zOffset, yaw: Math.round(s.yaw || 0), label: "The Sorting Hat" }); }
    catch (error) { console.error("[academy-hat] Hat spawn failed:", error && error.message || error); }
}
function removeOldHat() { if (config.removeOldHat !== false) destroyHat("academy-sorting:hat"); }
function restHat() { removeOldHat(); destroyHat(HAT_WORN); spawnHat(HAT_REST, config.tune.rest); }
function wornHat() { removeOldHat(); destroyHat(HAT_REST); spawnHat(HAT_WORN, config.tune.hat); }

// ---------- scoring ----------
function tallyOf(answers) {
    const t = { G: 0, H: 0, R: 0, S: 0 }; let last = null;
    answers.forEach((n, i) => { const a = QUESTIONS[i] && QUESTIONS[i].a[n]; if (a) { t[a[1]] += 1; last = a[1]; } });
    return { t, last };
}
function pickHouse(t, last) {
    const best = Math.max(...Object.values(t));
    const top = Object.keys(t).filter(k => t[k] === best);
    const letter = top.length === 1 ? top[0] : (top.includes(last) ? last : top[Math.floor(Math.random() * top.length)]);
    return HOUSE[letter];
}

// Writes the house through academy-characters, then reads it back to be sure it really saved.
async function applyHouse(name, house) {
    const nick = key(name);
    if (!Object.values(HOUSE).includes(house)) return false;
    try { await Events.emit("academy:sorting:finalize", name, house); } catch (error) { console.error("[academy-hat] finalize failed:", error && error.message || error); }
    await sleep(1500);
    const c = character(nick);
    const ok = !!(c && c.sorting && c.sorting.ceremonyCompleted && c.sorting.house === house);
    const rec = progress[nick] || (progress[nick] = {});
    if (ok) { rec.sorted = house; delete rec.pending; delete rec.answers; saveProgress(); }
    else console.warn("[academy-hat] " + name + ": " + house + " could not be confirmed as saved; it stays pending.");
    return ok;
}

// ---------- sessions ----------
const sessions = new Map();   // player.id -> session
let busy = null;              // player.id currently on the stool

function end(s, reason, message) {
    if (s.ended) return;
    s.ended = true;
    clearTimeout(s.timer); clearTimeout(s.seatTimer); clearTimeout(s.revealTimer);
    sessions.delete(s.id);
    if (busy === s.id) busy = null;
    restHat();
    if (s.player && s.player.connected !== false) send(s.player, "academy:hat:end", { reason, message: message || "" });
    console.log("[academy-hat] " + s.name + " ended (" + reason + ")");
}

function ask(s) {
    if (s.ended) return;
    const q = QUESTIONS[s.qIndex];
    s.asked = Date.now();
    clearTimeout(s.timer);
    s.timer = setTimeout(() => end(s, "timeout", "The Hat grew tired of waiting. Your answers are saved - press F at the Hat to carry on."), config.answerTimeoutMs);
    send(s.player, "academy:hat:question", { q: s.qIndex, total: QUESTIONS.length, text: q.q, options: q.a.map(a => a[0]) });
}

function conclude(s) {
    if (s.ended) return;
    clearTimeout(s.timer);
    const r = tallyOf(s.answers);
    s.house = pickHouse(r.t, r.last);
    s.stage = "reveal";
    if (!s.test) { progress[s.nick].pending = s.house; progress[s.nick].name = s.name; saveProgress(); }   // saved BEFORE the reveal
    console.log("[academy-hat] " + s.name + " scores " + JSON.stringify(r.t) + " -> " + s.house + (s.test ? " (test, not saved)" : ""));
    send(s.player, "academy:hat:house", { house: s.house });
    s.revealTimer = setTimeout(() => finish(s), config.revealMs);
}

async function finish(s) {
    if (s.ended || s.finalizing) return;
    s.finalizing = true;
    if (s.test) { end(s, "test-done", "Test finished: the Hat said " + s.house + ". Nothing was saved."); return; }
    const ok = await applyHouse(s.name, s.house);
    if (ok) {
        const c = character(s.nick), who = (c && c.first) || s.name;
        for (const p of online()) if (p === s.player || regionOf(p) === HALL_REGION) say(p, who + " has been sorted into " + s.house + "!");
        console.log("[academy-hat] " + s.name + " sorted into " + s.house);
    }
    end(s, ok ? "done" : "unsaved", ok ? "" : "The Hat chose " + s.house + " for you, but it could not be recorded. Press F at the Hat again to retry.");
}

function begin(player, test) {
    try {
        if (!player || player.connected === false || sessions.has(player.id)) return;
        const nick = key(player.nickname);
        const c = character(nick);
        if (!c || !c.look) { tell(player, "Create your character first."); return; }
        if (!test) {
            freshProgress(nick);
            if (c.sorting && c.sorting.ceremonyCompleted) { tell(player, "You have already been sorted" + (c.sorting.house ? " into " + c.sorting.house : "") + "."); return; }
            if (progress[nick].pending) {
                const owed = progress[nick].pending;
                applyHouse(player.nickname, owed).then(ok => tell(player, ok ? "The Sorting Hat has placed you in " + owed + "." : "The Hat chose " + owed + " for you, but it could not be recorded yet. Try again in a moment."));
                return;
            }
        }
        if (busy !== null && sessions.has(busy)) { tell(player, "Someone is already under the Hat. Please wait your turn."); return; }
        const p = posOf(player);
        if (!p || dist(p, config.stool) > config.startRange) { tell(player, "Stand beside the Sorting Hat first."); return; }
        const s = { player, id: player.id, name: player.nickname, nick, test: !!test, stage: "seating", qIndex: 0, answers: [], asked: 0, house: null,
            finalizing: false, ended: false, timer: null, seatTimer: null, revealTimer: null };
        sessions.set(player.id, s); busy = player.id;
        console.log("[academy-hat] " + s.name + " begins" + (test ? " (test)" : ""));
        send(player, "academy:hat:begin", { stool: config.stool, seatZ: config.stool.z + config.tune.seat });
        s.seatTimer = setTimeout(() => { if (s.stage === "seating") end(s, "seat-timeout", "The Hat could not seat you. Please try again."); }, 8000);
    } catch (error) { console.error("[academy-hat] begin failed:", error && error.stack || error); }
}

// ---------- events from the player ----------
Events.onClient("academy:sorting:start", (player) => begin(player, false));   // F at the Hat / "Visit the Sorting Hat" (hogwarts-rp)
Events.onClient("academy:hat:start", (player) => begin(player, false));

Events.onClient("academy:hat:seated", (player, data) => {
    const s = sessions.get(player.id);
    if (!s || s.stage !== "seating") return;
    clearTimeout(s.seatTimer);
    if (!data || data.ok !== true) { end(s, "seat-failed", "Could not sit you on the stool. Stand closer and try again."); return; }
    s.stage = "quiz";
    wornHat();
    console.log("[academy-hat] " + s.name + " is seated and the Hat is on their head");
    if (!s.test) {
        const old = Array.isArray(progress[s.nick].answers) ? progress[s.nick].answers : [];
        for (const n of old) { const q = QUESTIONS[s.answers.length]; if (!q || !Number.isInteger(n) || !q.a[n]) break; s.answers.push(n); }
        s.qIndex = s.answers.length;
        progress[s.nick].answers = s.answers.slice(); progress[s.nick].name = s.name; saveProgress();
        if (s.qIndex > 0) console.log("[academy-hat] " + s.name + " resumes at question " + (s.qIndex + 1));
    }
    if (s.qIndex >= QUESTIONS.length) conclude(s); else ask(s);
});

Events.onClient("academy:hat:answer", (player, data) => {
    const s = sessions.get(player.id);
    if (!s || s.stage !== "quiz" || !data) return;
    if (Date.now() - s.asked < 400) return;            // too fast to be a real answer
    if (data.q !== s.qIndex) return;                   // stale or duplicate: ignore
    const q = QUESTIONS[s.qIndex];
    if (!q || !Number.isInteger(data.option) || !q.a[data.option]) { ask(s); return; }   // invalid: show the same question again
    s.answers.push(data.option);
    if (!s.test) { progress[s.nick].answers = s.answers.slice(); saveProgress(); }
    console.log("[academy-hat] " + s.name + " answered Q" + (s.qIndex + 1) + "/" + QUESTIONS.length + ": " + "ABCD"[data.option]);
    s.qIndex += 1;
    if (s.qIndex < QUESTIONS.length) ask(s); else conclude(s);
});

Events.onClient("academy:hat:cancel", (player) => {
    const s = sessions.get(player.id);
    if (!s || (s.stage !== "quiz" && s.stage !== "seating")) return;
    end(s, "left", "You stepped away. Your answers are saved - press F at the Hat to carry on.");
});

Events.on("playerDisconnect", (player) => {
    const s = sessions.get(player.id);
    if (!s) return;
    if (s.stage === "reveal" && !s.test && !s.finalizing) { s.finalizing = true; applyHouse(s.name, s.house); }   // the result is not lost
    end(s, "disconnect");
});

// ---------- staff commands ----------
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (!["hattest", "hatcancel", "hatadjust", "hatreset", "hatstatus"].includes(cmd)) return;
    if (!isStaff(player)) { say(player, "Only staff can use /" + cmd + "."); return; }
    let args = String(message || "").trim().split(/\s+/).filter(Boolean);
    if (args.length && key(args[0]).replace(/^\//, "") === cmd) args = args.slice(1);
    if (cmd === "hattest") { begin(player, true); return; }
    if (cmd === "hatcancel") {
        const t = args[0] ? findOnline(args[0]) : player;
        const s = t && sessions.get(t.id);
        if (!s) { say(player, "They are not in the ceremony."); return; }
        end(s, "cancelled", "A member of staff stopped the ceremony."); say(player, "Stopped."); return;
    }
    if (cmd === "hatadjust") {
        const what = key(args[0]), cm = Number(args[1]);
        if (!["hat", "seat", "rest"].includes(what) || !Number.isFinite(cm)) { say(player, "Usage: /hatadjust hat|seat|rest <cm>  (now hat " + config.tune.hat + ", seat " + config.tune.seat + ", rest " + config.tune.rest + ")"); return; }
        config.tune[what] = cm; saveConfig();
        if (busy !== null && sessions.has(busy)) wornHat(); else restHat();
        say(player, "Set " + what + " to " + cm + " cm." + (what === "seat" ? " (applies from the next ceremony)" : "")); return;
    }
    if (cmd === "hatreset") {
        const k = key(args[0]);
        if (!k) { say(player, "Usage: /hatreset <account>  (clears their saved quiz answers)"); return; }
        delete progress[k]; saveProgress(); say(player, "Cleared saved quiz progress for " + k + "."); return;
    }
    say(player, "Stool at " + Math.round(config.stool.x) + ", " + Math.round(config.stool.y) + ", " + Math.round(config.stool.z) + ". In ceremony now: " + sessions.size + ".");
});

// ---------- startup ----------
setTimeout(restHat, 8000);
setTimeout(async () => {   // a result decided but never applied (reload or crash during the reveal) is applied now
    for (const nick of Object.keys(progress)) {
        freshProgress(nick);
        const rec = progress[nick];
        if (!rec || !rec.pending) continue;
        const c = character(nick);
        if (c && c.sorting && c.sorting.ceremonyCompleted) { delete rec.pending; delete rec.answers; saveProgress(); continue; }
        if (c && c.look) { console.log("[academy-hat] Applying saved result for " + nick + ": " + rec.pending); await applyHouse(rec.name || nick, rec.pending); }
    }
    saveProgress();
}, 12000);
Events.on("resourceStop", (name) => { if (name === "academy-hat") { destroyHat(HAT_WORN); destroyHat(HAT_REST); } });
console.log("[academy-hat] ready. Stool at " + Math.round(config.stool.x) + ", " + Math.round(config.stool.y) + ", " + Math.round(config.stool.z));
