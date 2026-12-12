// academy-height: every character gets a permanent random height.
// A whole number from 1 (shortest) to 10 (tallest) is rolled once, saved in the character's data as "heightRoll",
// and applied every time they join, load into a new area or switch character.

// ===================== CONFIGURATION =====================
// The size each roll gives, as a multiple of the normal character (1.00). 5 is average.
const HEIGHT_SCALES = {
    1: 0.80,   // shortest
    2: 0.85,
    3: 0.90,
    4: 0.95,
    5: 1.00,   // average (the game's default)
    6: 1.04,
    7: 1.08,
    8: 1.12,
    9: 1.16,
    10: 1.20,  // tallest
};
// "full" also scales their collision so they walk through doors at the right size; "visual" only scales the body.
const SCALE_MODE = "full";
// true: characters made before this script existed get a roll the next time they join.
// false: they stay at the default size until an admin rerolls them with /height.
const ROLL_EXISTING_CHARACTERS = true;
// =========================================================

const fs = require("fs");
const path = require("path");

const CHAR_DIR = path.join(__dirname, "..", "..", "academy-characters", "server", "data");
const PERMISSIONS_FILE = path.join(__dirname, "..", "..", "academy-ui", "data", "permissions.json");
const BACKUP_FILE = path.join(__dirname, "..", "data", "heights.json");   // a safety copy, per account and character slot

const acctKey = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
const charFile = (nick) => path.join(CHAR_DIR, acctKey(nick) + ".json");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 2)); fs.renameSync(f + ".tmp", f); }
function activeSlot(nick) { return Number((readJson(path.join(CHAR_DIR, "alts", acctKey(nick), "meta.json"), {}) || {}).active) || 1; }
const backupKey = (nick) => acctKey(nick) + "#" + activeSlot(nick);
const validRoll = (n) => Number.isInteger(n) && n >= 1 && n <= 10;

function findOnline(nick) {
    try { return (PlayerManager.getAll() || []).find(p => acctKey(p.nickname) === acctKey(nick)) || null; } catch (_) { return null; }
}

// The generator: a whole number from 1 to 10.
function rollHeight() { return 1 + Math.floor(Math.random() * 10); }

// Save a roll into the character file (and the safety copy).
function saveRoll(nick, roll) {
    const file = charFile(nick);
    const character = readJson(file, null);
    if (!character) return false;
    character.heightRoll = roll;
    fs.writeFileSync(file, JSON.stringify(character));
    const backup = readJson(BACKUP_FILE, {}) || {};
    backup[backupKey(nick)] = roll;
    writeJson(BACKUP_FILE, backup);
    return true;
}

// Their saved roll, rolling one first if they don't have one yet.
function getRoll(nick, { forceNew = false } = {}) {
    const character = readJson(charFile(nick), null);
    if (!character || !character.look) return null;            // still in the creator
    if (!forceNew && validRoll(character.heightRoll)) return character.heightRoll;
    let roll = forceNew ? null : (readJson(BACKUP_FILE, {}) || {})[backupKey(nick)];
    if (!validRoll(roll)) {
        if (!forceNew && !ROLL_EXISTING_CHARACTERS) return null;
        roll = rollHeight();
        console.log("[academy-height] Rolled " + roll + " (x" + HEIGHT_SCALES[roll] + ") for " + nick);
    }
    saveRoll(nick, roll);
    return roll;
}

// Resize them to match.
function applyHeight(player, opts) {
    try {
        if (!player || player.connected === false) return;
        const roll = getRoll(player.nickname, opts);
        const scale = validRoll(roll) ? Number(HEIGHT_SCALES[roll]) || 1 : 1;
        if (Math.abs((Number(player.getScale && player.getScale()) || 1) - scale) > 0.001) player.setScale(scale, SCALE_MODE);
    } catch (error) {
        console.error("[academy-height] Could not apply height:", error);
    }
}
const later = (nick, ms, opts) => setTimeout(() => applyHeight(findOnline(nick), opts), ms);

// A brand-new character always gets a fresh roll.
Events.on("academy:character:created", (nick) => later(nick, 1500, { forceNew: true }));
// Joining, loading into a new area, and switching to their other character.
Events.on("loadingFinished", (player) => setTimeout(() => applyHeight(player), 500));
Events.on("academy:player:entered", (nick) => later(nick, 500));
Events.on("academy:alt:switch", (nick) => later(nick, 2500));

// Staff: /height [player]  shows a roll   |   /height <player> reroll   |   /height <player> <1-10>
Events.on("chatCommand", (player, message, command) => {
    if (String(command || "").toLowerCase() !== "height") return;
    const say = (t) => { try { player.sendChat("[Height] " + t); } catch (_) {} };
    const role = String((readJson(PERMISSIONS_FILE, {}) || {})[acctKey(player.nickname)] || "student");
    if (!["admin", "headprofessor"].includes(role)) { say("Only admins can use /height."); return; }
    const args = String(message || "").trim().split(/\s+/).slice(1);
    const target = args[0] ? findOnline(args[0]) : player;
    if (!target) { say("That player isn't online."); return; }
    const arg = String(args[1] || "").toLowerCase();
    if (arg === "reroll") { applyHeight(target, { forceNew: true }); }
    else if (arg) {
        const n = Number(arg);
        if (!validRoll(n)) { say("Use a number from 1 to 10, or 'reroll'."); return; }
        saveRoll(target.nickname, n); applyHeight(target);
    }
    const roll = getRoll(target.nickname);
    say(target.nickname + " is height " + (roll || "?") + " of 10 (x" + (HEIGHT_SCALES[roll] || 1) + ").");
});

console.log("[academy-height] Loaded. Heights " + HEIGHT_SCALES[1] + "x to " + HEIGHT_SCALES[10] + "x, mode '" + SCALE_MODE + "'.");

// ===== HEIGHT_V1: Admin Menu HEIGHT tab (same permission as /height: admin or headprofessor) =====
function heightRoleOf(p) { return String((readJson(PERMISSIONS_FILE, {}) || {})[acctKey(p.nickname)] || "student"); }
function heightReply(p, d) { try { p.emit("academy:height:admin:state", JSON.stringify(d)); } catch (_) {} }
Events.onClient("academy:height:admin", (p, raw) => {
    let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; } d = d || {};
    if (!["admin", "headprofessor"].includes(heightRoleOf(p))) { heightReply(p, { error: "Only admins and Head Professors can change heights." }); return; }
    const acct = acctKey(d.account);
    if (!acct) return;
    const target = findOnline(acct);
    const nick = target ? target.nickname : acct;
    const act = String(d.action || "get");
    let msg = "";
    try {
        if (act === "set") {
            const n = Number(d.roll);
            if (!validRoll(n)) { heightReply(p, { account: acct, error: "Height must be a whole number from 1 to 10." }); return; }
            if (!saveRoll(nick, n)) { heightReply(p, { account: acct, error: "No saved character found for " + acct + "." }); return; }
            if (target) applyHeight(target);
            msg = acct + " set to height " + n + " (x" + HEIGHT_SCALES[n] + ")" + (target ? "." : " - applies when they next join.");
            console.log("[academy-height] " + p.nickname + " set " + acct + " to " + n + " from the Admin Menu");
        } else if (act === "reroll") {
            if (target) applyHeight(target, { forceNew: true }); else getRoll(nick, { forceNew: true });
            const r = getRoll(nick);
            msg = acct + " re-rolled to height " + r + " (x" + HEIGHT_SCALES[r] + ").";
            console.log("[academy-height] " + p.nickname + " re-rolled " + acct + " to " + r + " from the Admin Menu");
        }
        const roll = getRoll(nick);
        if (roll === null) { heightReply(p, { account: acct, roll: null, scales: HEIGHT_SCALES, online: !!target, error: acct + " hasn't finished making a character yet." }); return; }
        heightReply(p, { account: acct, roll, scales: HEIGHT_SCALES, online: !!target, msg });
    } catch (e) {
        console.error("[academy-height] Admin Menu error:", e);
        heightReply(p, { account: acct, error: "Height change failed - check the server log." });
    }
});
console.log("[academy-height] HEIGHT_V1: Admin Menu height slider ready.");
