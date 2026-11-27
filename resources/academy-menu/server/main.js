// academy-menu: data for the full-screen Academy menu (character, daily schedule, curriculum)
// and school years. Staff commands: /setyear <name> <1-7>, /yearfeast. Everyone: /year
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const YEARS_FILE = path.join(DATA_DIR, "years.json");
const OCCUPATIONS_FILE = path.join(DATA_DIR, "occupations.json");
const AFFILIATIONS = [
    [/auror|ministry|magical law|unspeakable|obliviator|hit wizard/i, "Ministry of Magic"],
    [/professor|headmaster|headmistress|deputy|caretaker|matron|groundskeeper|librarian|prefect|head of house/i, "Hogwarts School"],
    [/shop|keeper|innkeeper|barman|barmaid|merchant|hogsmeade/i, "Hogsmeade"],
    [/healer|st mungo/i, "St Mungo's Hospital"],
    [/gringotts|goblin|curse.?breaker/i, "Gringotts"],
];
const CURRICULUM_FILE = path.join(DATA_DIR, "curriculum.json");
const RESOURCES = [path.join(__dirname, "..", ".."), path.join(process.cwd(), "resources")];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const YEAR_NAMES = ["", "First Year", "Second Year", "Third Year", "Fourth Year", "Fifth Year", "Sixth Year", "Seventh Year"];

const online = new Map();
Events.on("playerConnect", (p) => online.set(p.id, p));
Events.on("playerDisconnect", (p) => online.delete(p.id));

function account(p) { return String(p && p.nickname || "").trim().toLowerCase(); }

function findFile(rel) {
    for (const root of RESOURCES) {
        const f = path.join(root, rel);
        if (fs.existsSync(f)) return f;
    }
    return null;
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) { return fallback; }
}

function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, file);
}

function readYears() { return readJson(YEARS_FILE, {}); }
function yearOf(acc) { const y = Number(readYears()[acc]); return y >= 1 && y <= 7 ? y : 1; }

function permissionRole(acc) {
    const file = findFile(path.join("academy-ui", "data", "permissions.json"));
    const roles = (file && readJson(file, {})) || {};
    return String(roles[acc] || "student").toLowerCase();
}

function occupationOf(acc) {
    const set = readJson(OCCUPATIONS_FILE, {})[acc];
    if (set) return String(set);
    const role = permissionRole(acc);
    return role === "professor" ? "Professor" : role === "headprofessor" ? "Head Professor" : role === "admin" ? "Staff" : "Student";
}

function affiliationOf(occupation) {
    for (const [re, name] of AFFILIATIONS) if (re.test(occupation)) return name;
    return "";
}

function staffAccounts() {
    const file = findFile("hogwarts-rp/config.json");
    const cfg = (file && readJson(file, {})) || {};
    const staff = new Set([...(cfg.adminAccounts || []), ...(cfg.staffAccounts || [])].map(a => String(a).toLowerCase()));
    const pf = findFile(path.join("academy-ui", "data", "permissions.json"));
    const roles = (pf && readJson(pf, {})) || {};
    for (const [acc, role] of Object.entries(roles)) if (["admin", "headprofessor"].includes(String(role).toLowerCase())) staff.add(acc.toLowerCase());
    return staff;
}

function characterSave(acc) {
    const file = findFile(path.join("academy-characters", "server", "data", acc + ".json"));
    return (file && readJson(file, null)) || null;
}

function characterName(acc, fallback) {
    const s = characterSave(acc);
    return s && s.first ? (s.first + (s.last ? " " + s.last : "")) : (fallback || acc);
}

function gameWeekday() {
    const y = Number(World.year) || 1892, m = Number(World.month) || 1, d = Number(World.day) || 1;
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function lessons() {
    const file = findFile(path.join("academy-ui", "data", "lessons.json"));
    const list = (file && readJson(file, [])) || [];
    return (Array.isArray(list) ? list : []).map(l => {
        let professor = String(l.professor || "");
        if (professor && !/\s/.test(professor)) professor = characterName(professor.toLowerCase(), professor);
        return {
            subject: String(l.subject || "Lesson"),
            room: String(l.room || ""),
            professor,
            description: String(l.description || ""),
            start: Number(l.startMinute) || 0,
            duration: Number(l.duration) || 0,
            days: Array.isArray(l.days) ? l.days.map(Number) : [],
        };
    }).sort((a, b) => a.start - b.start);
}

function menuData(player) {
    const acc = account(player);
    const save = characterSave(acc) || {};
    let house = "";
    try { house = player.house && player.house !== "Unaffiliated" ? player.house : ""; } catch (_) {}
    const year = yearOf(acc);
    const occupation = occupationOf(acc);
    const isStudent = /^student$/i.test(occupation);
    const curriculum = readJson(CURRICULUM_FILE, { years: {} });
    return {
        character: {
            first: save.first || player.nickname,
            last: save.last || "",
            age: save.age || null,
            house: house || "Unsorted",
            year,
            yearName: YEAR_NAMES[year],
            occupation,
            isStudent,
            affiliation: affiliationOf(occupation),
            enrolled: save.createdAt || null,
            account: player.nickname,
            backstory: save.backstory || "",
        },
        schedule: {
            today: gameWeekday(),
            dayNames: DAY_NAMES,
            now: (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0),
            lessons: lessons(),
        },
        curriculum: { year, isStudent, years: curriculum.years || {} },
        houseCup: houseCupData(),
    };
}

Events.onClient("academy:menu:request", (player) => {
    try {
        player.emit("academy:menu:data", JSON.stringify(menuData(player)));
    } catch (error) {
        console.error("[academy-menu] Menu data error:", error);
    }
});

function findOnline(query) {
    const q = String(query || "").toLowerCase();
    if (!q) return [];
    const all = [...online.values()];
    const exact = all.filter(p => account(p) === q);
    if (exact.length) return exact;
    return all.filter(p => account(p).startsWith(q) ||
        characterName(account(p)).toLowerCase().split(" ").some(w => w.startsWith(q)));
}

function notify(player, text) { try { player.sendChat(text); } catch (_) {} }

Events.on("chatCommand", (player, message, command, args) => {
    const cmd = String(command).toLowerCase();
    if (cmd === "year") {
        const y = yearOf(account(player));
        return notify(player, "You are a " + YEAR_NAMES[y] + " student.");
    }
    if (cmd !== "setyear" && cmd !== "yearfeast" && cmd !== "setrole") return;

    if (!staffAccounts().has(account(player))) return notify(player, "Only staff can change school years.");

    if (cmd === "setrole") {
        const occupation = (args || []).slice(1).join(" ").replace(/[^\w '\-]/g, "").trim().slice(0, 40);
        if (!args[0] || !occupation) return notify(player, "Usage: /setrole <name> <occupation>  e.g. /setrole Daemon Auror");
        const matches = findOnline(args[0]);
        let acc;
        if (matches.length === 1) acc = account(matches[0]);
        else if (matches.length > 1) return notify(player, "More than one player matches \"" + args[0] + "\".");
        else if (characterSave(String(args[0]).toLowerCase())) acc = String(args[0]).toLowerCase();
        else return notify(player, "No player matches \"" + args[0] + "\". Offline players need their account name.");
        const pretty = occupation.replace(/\b\w/g, c => c.toUpperCase());
        const all = readJson(OCCUPATIONS_FILE, {});
        all[acc] = pretty;
        writeJson(OCCUPATIONS_FILE, all);
        notify(player, characterName(acc) + " is now: " + pretty + ".");
        console.log("[academy-menu] " + player.nickname + " set occupation of " + acc + " to " + pretty);
        return;
    }

    if (cmd === "setyear") {
        const year = Number(args[1]);
        if (!args[0] || !(year >= 1 && year <= 7)) return notify(player, "Usage: /setyear <name> <1-7>");
        const matches = findOnline(args[0]);
        let acc;
        if (matches.length === 1) acc = account(matches[0]);
        else if (matches.length > 1) return notify(player, "More than one player matches \"" + args[0] + "\".");
        else if (characterSave(String(args[0]).toLowerCase())) acc = String(args[0]).toLowerCase(); // offline, by account name
        else return notify(player, "No player matches \"" + args[0] + "\". Offline players need their account name.");

        const years = readYears();
        years[acc] = year;
        writeJson(YEARS_FILE, years);
        const name = characterName(acc);
        notify(player, name + " is now a " + YEAR_NAMES[year] + ".");
        for (const p of online.values()) if (account(p) === acc && p.id !== player.id) notify(p, "You are now a " + YEAR_NAMES[year] + ". Check your new curriculum in the Academy menu.");
        console.log("[academy-menu] " + player.nickname + " set " + acc + " to year " + year);
        return;
    }

    // /yearfeast: everyone with a character moves up one year (Year 7 stays at 7)
    const charDir = findFile(path.join("academy-characters", "server", "data"));
    const accounts = new Set(Object.keys(readYears()));
    if (charDir) for (const f of fs.readdirSync(charDir)) if (f.endsWith(".json")) accounts.add(f.slice(0, -5).toLowerCase());
    const years = readYears();
    let moved = 0;
    for (const acc of accounts) {
        if (!/^student$/i.test(occupationOf(acc))) continue;
        const current = Number(years[acc]) >= 1 ? Number(years[acc]) : 1;
        if (current < 7) { years[acc] = current + 1; moved++; } else years[acc] = 7;
    }
    writeJson(YEARS_FILE, years);
    try { Chat.sendToAll("The Start-of-Term Feast has begun! Every student moves up a year.", { author: "Hogwarts", color: 0xead49bff }); } catch (_) {}
    notify(player, moved + " students moved up a year.");
    console.log("[academy-menu] Year feast by " + player.nickname + ": " + moved + " students promoted.");
});

console.log("[academy-menu] Academy menu data and school years loaded.");

// ===== HOUSE CUP (points come from academy-detention) =====
function houseCupData() {
    let hp = null;
    for (const base of RESOURCES) {
        try { hp = JSON.parse(fs.readFileSync(path.join(base, "academy-detention", "data", "housepoints.json"), "utf8")); break; } catch (_) {}
    }
    const totals = (hp && hp.totals) || {};
    const standings = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"]
        .map(h => ({ house: h, points: Number(totals[h]) || 0 })).sort((a, b) => b.points - a.points);
    const recent = ((hp && hp.log) || []).slice(0, 12).map(e => ({
        house: e.house, amount: e.amount, by: e.by, target: e.target, reason: e.reason, at: e.at,
    }));
    return { standings, recent, since: (hp && hp.since) || null };
}
