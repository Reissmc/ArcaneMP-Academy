// academy-chat: roleplay chat (local IC, OOC, /me, /do, shout, whisper, PMs, staff)
const fs = require("fs");
const path = require("path");

const RANGE = { say: 2000, shout: 5000, whisper: 300, me: 2000, do: 2000 }; // centimetres
const MAX_LEN = 240;
const RATE_MS = 800;

const RESOURCE_ROOTS = [path.join(__dirname, "..", ".."), path.join(process.cwd(), "resources")];
const online = new Map();
const lastSent = new Map();
const idCache = new Map();

Events.on("playerConnect", (player) => online.set(player.id, player));
Events.on("playerDisconnect", (player) => {
    clearBubble(player.id);
    online.delete(player.id);
    lastSent.delete(player.id);
});

function account(player) { return String(player.nickname || "").trim().toLowerCase(); }

function findFile(rel) {
    for (const root of RESOURCE_ROOTS) {
        const file = path.join(root, rel);
        if (fs.existsSync(file)) return file;
    }
    return null;
}

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return null; }
}

function staffAccounts() {
    const file = findFile("hogwarts-rp/config.json");
    const cfg = (file && readJson(file)) || {};
    return new Set([...(cfg.adminAccounts || []), ...(cfg.staffAccounts || [])].map(a => String(a).toLowerCase()));
}

// Character name + house, cached for 30 seconds per account.
function identity(player) {
    const acc = account(player);
    const cached = idCache.get(acc);
    if (cached && Date.now() - cached.at < 30000) return cached;

    let first = "", last = "", house = "";
    const charFile = findFile(path.join("academy-characters", "server", "data", acc + ".json"));
    const saved = charFile && readJson(charFile);
    if (saved) {
        first = saved.firstName || saved.first || (saved.look && saved.look.firstName) || "";
        last = saved.lastName || saved.last || (saved.look && saved.look.lastName) || "";
        if (!first && typeof saved.characterName === "string") first = saved.characterName;
        if (!first && typeof saved.name === "string") first = saved.name;
        house = saved.house || (saved.look && saved.look.house) || "";
    }
    if (!first) {
        const hrpFile = findFile(path.join("hogwarts-rp", "data", "characters.json"));
        const all = hrpFile && readJson(hrpFile);
        const entry = all && (all[acc] || all[player.nickname]);
        if (entry) {
            first = entry.first || entry.firstName || "";
            last = entry.last || entry.lastName || "";
            house = house || entry.house || "";
        }
    }
    try { if (!house && player.house && player.house !== "Unaffiliated") house = player.house; } catch (_) {}

    const name = (first ? first + (last ? " " + last : "") : String(player.nickname || "Unknown")).slice(0, 48);
    const result = { name, house: String(house || ""), at: Date.now() };
    idCache.set(acc, result);
    return result;
}

function clean(text) {
    return String(text || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_LEN);
}

function allowed(player) {
    const now = Date.now();
    if (now - (lastSent.get(player.id) || 0) < RATE_MS) {
        system(player, "You're sending messages too quickly.");
        return false;
    }
    lastSent.set(player.id, now);
    return true;
}

function emitLine(target, line) {
    try { target.emit("academy:chat:line", JSON.stringify(line)); } catch (_) {}
}

function system(player, text) {
    emitLine(player, { channel: "system", name: "", house: "", text });
}

function distance(a, b) {
    if (!a || !b) return Infinity;
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// Send a line to everyone in range (or everyone, if range is 0). Returns how many others heard it.
function deliver(from, channel, text, range, filter) {
    const me = identity(from);
    const origin = from.position;
    const line = { channel, name: me.name, house: me.house, text };
    let heard = 0;
    for (const target of online.values()) {
        if (!target || target.connected === false) continue;
        if (filter && !filter(target)) continue;
        if (range && target.id !== from.id && distance(origin, target.position) > range) continue;
        emitLine(target, line);
        if (target.id !== from.id) heard++;
    }
    console.log("[academy-chat] [" + channel + "] " + me.name + " (" + from.nickname + "): " + text);
    showSpeech(from, channel, text, me.name);
    return heard;
}

Events.on("chatMessage", (player, message) => {
    const text = clean(message);
    if (!text || !allowed(player)) return;
    deliver(player, "say", text, RANGE.say);
});

function findPlayer(query) {
    const q = String(query || "").toLowerCase();
    if (!q) return [];
    const exact = [...online.values()].filter(p => account(p) === q);
    if (exact.length) return exact;
    return [...online.values()].filter(p =>
        account(p).startsWith(q) || identity(p).name.toLowerCase().startsWith(q) ||
        identity(p).name.toLowerCase().split(" ").some(part => part.startsWith(q)));
}

const commands = {
    ooc: (player, args) => deliver(player, "ooc", clean(args.join(" ")), 0),
    me: (player, args) => deliver(player, "me", clean(args.join(" ")), RANGE.me),
    do: (player, args) => deliver(player, "do", clean(args.join(" ")), RANGE.do),
    shout: (player, args) => deliver(player, "shout", clean(args.join(" ")), RANGE.shout),
    whisper: (player, args) => deliver(player, "whisper", clean(args.join(" ")), RANGE.whisper),
    pm: (player, args) => {
        const matches = findPlayer(args[0]);
        const text = clean(args.slice(1).join(" "));
        if (!text) return system(player, "Usage: /pm <name> <message>");
        if (matches.length === 0) return system(player, "No online player matches \"" + args[0] + "\".");
        if (matches.length > 1) return system(player, "More than one player matches \"" + args[0] + "\". Be more specific.");
        const target = matches[0];
        const me = identity(player), them = identity(target);
        emitLine(target, { channel: "pm-in", name: me.name, house: me.house, text });
        emitLine(player, { channel: "pm-out", name: them.name, house: them.house, text });
        console.log("[academy-chat] [pm] " + player.nickname + " -> " + target.nickname + ": " + text);
    },
    staff: (player, args) => {
        const staff = staffAccounts();
        if (!staff.has(account(player))) return system(player, "Staff chat is for staff only.");
        deliver(player, "staff", clean(args.join(" ")), 0, t => staff.has(account(t)));
    },
    chat: (player) => system(player,
        "Chat: type normally to talk to people nearby. /ooc (or /o) out of character to everyone, " +
        "/me <action>, /do <description>, /s to shout, /w to whisper, /pm <name> <message>, /a staff chat."),
};

const aliases = { o: "ooc", s: "shout", w: "whisper", msg: "pm", a: "staff", chathelp: "chat" };

Events.on("chatCommand", (player, message, command, args) => {
    const name = aliases[String(command).toLowerCase()] || String(command).toLowerCase();
    const handler = commands[name];
    if (!handler) return; // other resources own other commands
    if (name !== "chat" && name !== "pm" && (!args || args.join("").trim() === "")) {
        return system(player, "Usage: /" + command + " <message>");
    }
    if (!allowed(player)) return;
    handler(player, args || []);
});

// SPEECH ABOVE HEADS
const bubbles = new Map(); // player.id -> { label, timer, typing }
const BUBBLE_LOOK = {
    fontSize: 20,
    maxWidth: 420,
    anchor: "bottom",
    offset: { x: 0, y: 0, z: -15 },
    outline: true,
    shadow: true,
};

function escapeMarkup(text) { return String(text).replaceAll("{", "{{"); }
function quoteWhite(text) { return escapeMarkup(text).replace(/("[^"]*"|\u201c[^\u201d]*\u201d)/g, "{#ffffff}$1{#}"); }

const BUBBLE_STYLE = {
    say:     { color: "#f3ead2", drawDistance: RANGE.say, fmt: (t) => escapeMarkup(t) },
    shout:   { color: "#ffb36b", drawDistance: RANGE.shout, fontSize: 24, fmt: (t) => "{b}" + escapeMarkup(t) + "{/b}" },
    whisper: { color: "#b9a780", drawDistance: RANGE.whisper, fontSize: 16, fmt: (t) => "{i}" + escapeMarkup(t) + "{/i}" },
    me:      { color: "#d6b8f0", drawDistance: RANGE.me, fmt: (t, n) => "{i}* " + escapeMarkup(n) + " " + quoteWhite(t) + "{/i}" },
    do:      { color: "#ead49b", drawDistance: RANGE.do, fmt: (t) => "{i}* " + quoteWhite(t) + "{/i}" },
};

function clearBubble(id) {
    const bubble = bubbles.get(id);
    if (!bubble) return;
    clearTimeout(bubble.timer);
    try { bubble.label.destroy(); } catch (_) {}
    bubbles.delete(id);
}

function setBubble(player, text, options, durationMs, typing) {
    clearBubble(player.id);
    let label;
    try {
        label = TextLabel.create(0, 0, 0, text, { markup: true, attachTo: player, ...BUBBLE_LOOK, ...options });
    } catch (error) {
        console.log("[academy-chat] Speech bubble error: " + error.message);
        return;
    }
    const timer = setTimeout(() => clearBubble(player.id), durationMs);
    bubbles.set(player.id, { label, timer, typing: !!typing });
}

function showSpeech(player, channel, text, name) {
    const style = BUBBLE_STYLE[channel];
    if (!style || !text) return;
    const { fmt, ...options } = style;
    const duration = Math.min(10000, Math.max(4000, 2500 + text.length * 60));
    setBubble(player, fmt(text, name), options, duration, false);
}

// "..." while someone has the chat open
Events.onClient("academy:chat:typing", (player, payload) => {
    const typing = !!(payload && payload.typing === true);
    const current = bubbles.get(player.id);
    if (typing) {
        if (current) return; // don't cover a message that's still showing
        setBubble(player, "{i}\u2026{/i}", { color: "#c6a45e", drawDistance: RANGE.say, fontSize: 26 }, 30000, true);
    } else if (current && current.typing) {
        clearBubble(player.id);
    }
});

console.log("[academy-chat] Roleplay chat loaded.");
