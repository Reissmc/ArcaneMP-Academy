// academy-discordsync
// Tells the Hogwarts Moderator Discord bot which character each player is using, so the bot can
// update their Discord nickname and roles. It only READS game data and never changes gameplay:
// every failure is caught and logged, and nothing here can block a player.

const fs = require("node:fs");
const path = require("node:path");

const RES = path.join(__dirname, "..", "..");                       // .../resources
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const YEARS = path.join(RES, "academy-menu", "data", "years.json");
const OCCUPATIONS = path.join(RES, "academy-menu", "data", "occupations.json");
const CHARROLES = path.join(RES, "academy-ui", "data", "charroles.json");
const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
const SNAPSHOT_MS = 60 * 1000;

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; }
}
const key = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");

// Settings live OUTSIDE the game folder (like discord-gate.json) so the token never ends up in git/GitHub backups.
const CONFIG_FILE = process.env.DISCORDSYNC_CONFIG || "/opt/arcanemp/discordsync.json";
const cfg = readJson(CONFIG_FILE, null);
const ENABLED = !!(cfg && cfg.url && cfg.token);
if (!ENABLED) console.error("[academy-discordsync] " + CONFIG_FILE + " missing or incomplete - sync DISABLED");

const entered = new Map();   // account key -> nickname, for players currently playing a character
const steamIds = new Map();  // account key -> steam id (remembered from the connection)

// Builds everything the bot needs to know about the character a player is using right now.
function buildCharacter(nick) {
    const k = key(nick);
    if (!k) return null;
    const c = readJson(path.join(CHAR_DIR, k + ".json"), null);
    if (!c || !c.first || !c.last) return null;

    const attrs = {};
    if (c.sorting && c.sorting.ceremonyCompleted && HOUSES.includes(c.sorting.house)) attrs.house = c.sorting.house;

    const year = readJson(YEARS, {})[k];
    if (year) attrs.year = Number(year) || year;

    const job = readJson(OCCUPATIONS, {})[k] || c.occupation;
    if (job) attrs.job = job;

    // Titles (Auror, Headmaster, "Head of Gryffindor", "<Subject> Professor" ...) are stored per character.
    const entry = ((readJson(CHARROLES, {}).chars || {})[k] || {})[c.createdAt];
    const titles = entry && Array.isArray(entry.roles) ? entry.roles.filter(Boolean).map(String) : [];
    if (titles.length) attrs.title = titles;

    attrs.student = job === "Student";
    attrs.professor = job === "Professor" || titles.some((t) => /professor/i.test(t));

    const subjects = titles.map((t) => /^(.*\S)\s+Professor$/i.exec(t)).filter(Boolean).map((m) => m[1]);
    if (subjects.length) attrs.subject = subjects;

    const heads = titles
        .map((t) => /^Head of (\w+)$/i.exec(t))
        .filter(Boolean)
        .map((m) => HOUSES.find((h) => h.toLowerCase() === m[1].toLowerCase()))
        .filter(Boolean);
    if (heads.length) attrs.head_of_house = heads;

    return { name: (c.first + " " + c.last).trim(), attributes: attrs };
}

async function post(body) {
    if (!ENABLED) return false;
    for (let i = 0; i < 3; i++) {
        try {
            const res = await fetch(cfg.url, {
                method: "POST",
                headers: { "Content-Type": "application/json", "Authorization": "Bearer " + cfg.token },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(5000),
            });
            if (res.ok) return true;
            if (res.status < 500 && res.status !== 429) {
                console.error("[academy-discordsync] bot refused the update, HTTP " + res.status);
                return false;
            }
        } catch (_) { /* bot restarting or busy - retry */ }
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    console.error("[academy-discordsync] could not reach the bot (it will catch up on the next snapshot)");
    return false;
}

function sendCharacter(nick, event) {
    try {
        const k = key(nick);
        const character = buildCharacter(nick);
        if (!k || !character) return;
        post({ event, account_id: k, steam_id: steamIds.get(k) || undefined, character })
            .then((ok) => { if (ok) console.log("[academy-discordsync] sent " + event + ": " + k); })
            .catch(() => {});
    } catch (error) {
        console.error("[academy-discordsync] send failed:", error);
    }
}

// Remember each player's Steam ID so the bot can use the same lookup as the whitelist check. Read-only.
Events.on("playerConnecting", (connection) => {
    try {
        const k = key(connection.nickname);
        const s = String(connection.steamId || "").trim();
        if (k && /^\d{17}$/.test(s)) steamIds.set(k, s);
    } catch (_) {}
});

// Player entered the world as a character (also fires again after switching characters).
Events.on("academy:player:entered", (nick) => {
    try {
        const k = key(nick);
        if (!k) return;
        entered.set(k, String(nick));
        setTimeout(() => sendCharacter(nick, "join"), 1500);   // let character files finish saving first
    } catch (_) {}
});

// Admin switched to their other character.
Events.on("academy:alt:switch", (nick) => {
    try {
        if (entered.has(key(nick))) setTimeout(() => sendCharacter(nick, "switch"), 1500);
    } catch (_) {}
});

Events.on("playerDisconnect", (player) => {
    try {
        const k = key(player && player.nickname);
        if (!k || !entered.delete(k)) return;
        post({ event: "leave", account_id: k, steam_id: steamIds.get(k) || undefined }).catch(() => {});
    } catch (_) {}
});

// Every minute send the full list of who is playing. This repairs anything missed (bot restarts,
// crashes, edited characters) and treats anyone not in the list as having left.
function snapshot() {
    try {
        let online = null;
        try {
            online = new Set((PlayerManager.getAll() || []).filter((p) => p.connected).map((p) => key(p.nickname)));
        } catch (_) {}
        const players = [];
        for (const [k, nick] of entered) {
            if (online && !online.has(k)) { entered.delete(k); continue; }
            const character = buildCharacter(nick);
            if (character) players.push({ account_id: k, steam_id: steamIds.get(k) || undefined, character });
        }
        post({ event: "snapshot", players }).catch(() => {});
    } catch (error) {
        console.error("[academy-discordsync] snapshot failed:", error);
    }
}

if (ENABLED) {
    setInterval(snapshot, SNAPSHOT_MS);
    setTimeout(snapshot, 10000);
    console.log("[academy-discordsync] STARTED");
}
