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
// SUBJECT_ROLES_V1
const TT_SUBJECTS = ["Charms","Transfiguration","Potions","Herbology","Defence Against the Dark Arts","Astronomy","History of Magic","Magical Theory","Flying","Care of Magical Creatures","Ancient Runes","Divination","Arithmancy","Quidditch Practice","Duelling Club","Detention"];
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

function subjectTitle(acc) {
    try {
        const file = findFile(path.join("academy-ui", "data", "roles.json"));
        const e = ((file && readJson(file, {})) || {})[acc];
        const rs = e && Array.isArray(e.roles) ? e.roles : [];
        const subs = TT_SUBJECTS.filter(s => rs.includes(s + " Professor"));
        if (!subs.length) return "";
        return "Professor of " + (subs.length === 1 ? subs[0] : subs.slice(0, -1).join(", ") + " & " + subs[subs.length - 1]);
    } catch (_) { return ""; }
}

function occupationOf(acc) {
    const set = readJson(OCCUPATIONS_FILE, {})[acc];
    const subj = subjectTitle(acc);
    if (set && !(subj && /^(head )?professor$/i.test(String(set)))) return String(set);
    if (subj) return subj;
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
            id: String(l.id || ""),
            title: String(l.title || ""),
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

// ===== TIMETABLE_V1: the ESC timetable grid; staff book lessons into its squares =====
const TT_ROWS = [[0,180,"Lights Out"],[180,360,"Lights Out"],[360,540,"Breakfast"],[540,720,"Morning Lessons"],[720,900,"Lunch"],[900,1080,"Afternoon Lessons"],[1080,1260,"Dinner"],[1260,1440,"Evening"]]; // SCHEDULE_6X_V1
const TT_BOOKABLE = (r) => !!r && /^(Morning|Afternoon) Lessons$/.test(r[2]);  // SCHEDULE_6X_V1
const ttHm30 = (m) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
function ttIsStaff(player) {
    const acc = account(player);
    const ui = (f) => { const file = findFile(path.join("academy-ui", "data", f)); return (file && readJson(file, {})) || {}; };
    if (["admin", "headprofessor", "professor"].includes(ui("permissions.json")[acc])) return true;
    const e = ui("roles.json")[acc];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => (/^(admin|gamemaster|professor|head ?professor|headmaster)$/i.test(r) || / professor$/i.test(r))));
}
function ttMySubjects(p) {
    const acc = account(p);
    const ui = (f) => { const file = findFile(path.join("academy-ui", "data", f)); return (file && readJson(file, {})) || {}; };
    if (["admin", "headprofessor"].includes(ui("permissions.json")[acc])) return null;
    const e = ui("roles.json")[acc];
    const rs = e && Array.isArray(e.roles) ? e.roles : [];
    if (rs.some(r => /^(admin|gamemaster|headmaster)$/i.test(r))) return null;
    return TT_SUBJECTS.filter(s => rs.includes(s + " Professor"));
}
function ttCanBook(p, subject) {
    const mine = ttMySubjects(p);
    if (mine === null) return true;
    const s = TT_SUBJECTS.find(x => x.toLowerCase() === String(subject || "").trim().toLowerCase());
    return !!s && mine.includes(s);
}
// CURRICULUM_V1: classes written in the F7 Curriculum page. A booking keeps its own saved copy of the class.
function ttCcFile() { return findFile(path.join("academy-ui", "data", "curriculum-classes.json")) || path.join(__dirname, "..", "..", "academy-ui", "data", "curriculum-classes.json"); }
function ttCcAll() { const l = readJson(ttCcFile(), []); return Array.isArray(l) ? l : []; }
function ttMyClasses(p) {
    if (!ttIsStaff(p)) return [];
    const acc = String(account(p)).toLowerCase(), mine = ttMySubjects(p);
    return ttCcAll().filter(c => (mine === null || String(c.owner || "").toLowerCase() === acc) && ttCanBook(p, c.subject))
        .map(c => ({ id: c.id, subject: c.subject, title: c.title }));
}
function ttClassFor(p, id, subject) {
    if (!id) return null;
    const c = ttCcAll().find(x => x.id === String(id));
    if (!c || String(c.subject).toLowerCase() !== String(subject).toLowerCase()) return null;
    return ttMyClasses(p).some(x => x.id === c.id) ? c : null;
}
function ttSnapshot(c) {
    return { classId: c.id, classVersion: c.version || 1, subject: c.subject, title: c.title, description: c.description,
        readings: c.readings, content: c.content, resources: c.resources, exam: c.exam, years: c.years, snapshotAt: new Date().toISOString() };
}
function ttMaterials(p) {
    const out = {};
    if (!ttIsStaff(p)) return out;
    const acc = String(account(p)).toLowerCase(), mgr = ttMySubjects(p) === null;
    ttRaw().forEach(l => {
        if (!l || !l.material) return;
        const who = [l.owner, l.professorAccount, l.createdBy, l.professor].map(x => String(x || "").toLowerCase());
        if (mgr || who.includes(acc)) out[l.id] = l.material;
    });
    return out;
}
function ttFile() { return findFile(path.join("academy-ui", "data", "lessons.json")) || path.join(__dirname, "..", "..", "academy-ui", "data", "lessons.json"); }
function ttRaw() { const l = readJson(ttFile(), []); return Array.isArray(l) ? l : []; }
function ttSend(p) {
    try { p.emit("academy:timetable:data", JSON.stringify({ staff: ttIsStaff(p), mySubjects: ttMySubjects(p), classes: ttMyClasses(p), materials: ttMaterials(p), today: gameWeekday(), now: (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0), rows: TT_ROWS, lessons: lessons() })); } catch (_) {}
}
const ttAll = () => { try { (PlayerManager.getAll() || []).forEach(ttSend); } catch (_) {} };
const ttParse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const ttClean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
Events.onClient("academy:timetable:request", (p) => ttSend(p));
Events.onClient("academy:timetable:save", (p, raw) => {
    if (!ttIsStaff(p)) return;
    const d = ttParse(raw), row = TT_ROWS.find(r => r[0] === Number(d.start)), day = Number(d.day), subject = ttClean(d.subject, 60);
    if (!row || !(day >= 0 && day <= 6) || !subject) return;
    // DOUBLE_PERIOD_V1: single = 30 min, double = two back-to-back periods; never into meals, breaks, curfew or lights out
    if (!TT_BOOKABLE(row)) { notify(p, row[2] + " can't be booked. Lessons go in Morning or Afternoon Lessons."); ttSend(p); return; }
    const dbl = d.double === true || d.double === "true" || Number(d.periods) === 2;
    if (dbl) {
        const nx = TT_ROWS.find(r => r[0] === row[1]);
        if (!nx || !TT_BOOKABLE(nx)) { notify(p, "A double period starting " + ttHm30(row[0]) + " would run into " + (nx ? nx[2] : "the end of the day") + ". Book it as a single, or start a period earlier."); ttSend(p); return; }
    }
    if (!ttCanBook(p, subject)) { notify(p, "You can only book lessons for the subject(s) you teach."); console.warn("[academy-menu] Blocked booking of " + subject + " by " + p.nickname); return; }
    const list = ttRaw();
    const cls = ttClassFor(p, d.classId, subject);
    if (d.classId && !cls) { notify(p, "That curriculum class is not available for this subject."); return; }
    list.push({ id: "tt" + Date.now().toString(36), subject, ...(cls ? { title: cls.title, material: ttSnapshot(cls) } : {}), room: ttClean(d.room, 60), professor: p.nickname, description: ttClean(d.description || (cls ? cls.description : ""), 200),
        startMinute: row[0], duration: (dbl ? 2 : 1) * (row[1] - row[0]), days: [day], createdBy: p.nickname, createdAt: new Date().toISOString() });
    writeJson(ttFile(), list);
    try { Events.emit("academy:lessons:changed"); } catch (_) {}
    console.log("[academy-menu] " + p.nickname + " booked " + subject + " on day " + day + " at " + row[0]);
    ttAll();
});
Events.onClient("academy:timetable:remove", (p, raw) => {
    if (!ttIsStaff(p)) return;
    const d = ttParse(raw), row = TT_ROWS.find(r => r[0] === Number(d.start)), day = Number(d.day);
    if (!row || !ttCanBook(p, d.subject)) return;
    const end = row[1] > row[0] ? row[1] : 1440;
    const list = ttRaw().map(l => {
        const st = Number(l.startMinute) || 0;
        if (st < end && st + (Number(l.duration) || 30) > row[0] && String(l.subject) === String(d.subject) && Array.isArray(l.days) && l.days.map(Number).includes(day)) {
            return Object.assign({}, l, { days: l.days.map(Number).filter(x => x !== day) });
        }
        return l;
    }).filter(l => !Array.isArray(l.days) || l.days.length);
    writeJson(ttFile(), list);
    try { Events.emit("academy:lessons:changed"); } catch (_) {}
    console.log("[academy-menu] " + p.nickname + " removed " + d.subject + " on day " + day + " at " + row[0]);
    ttAll();
});

// ===== FEAST_V1: Start-of-Term Feast stages + staff food control =====
// /feast start | next | back | stage <n> | status | end
// /food <breakfast|lunch|dinner|dessert> [minutes] | /food clear [minutes] | /food auto
const FEAST_FILE = "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-menu/feast-state.json";
const FEAST_STAGES = [
    { name: "Arrival", meal: "prep", say: "The Start-of-Term Feast is about to begin! First years, wait in the Entrance Hall. Everyone else, make your way to the Great Hall." },
    { name: "Doors open", meal: "prep", say: "The Great Hall doors are open. Please take your seats at your house tables." },
    { name: "Sorting Ceremony", meal: "prep", say: "Silence, please! The Sorting Ceremony will now begin." },
    { name: "Headmaster's welcome", meal: "prep", say: "Welcome, welcome to a new year at Hogwarts! Before we begin our banquet, a few start-of-term notices..." },
    { name: "Feast", meal: "dinner", say: "Let the feast begin!" },
    { name: "Dessert", meal: "dessert", say: "The plates clear themselves... and the puddings appear!" },
    { name: "To the common rooms", meal: "none", say: "The feast is over. Prefects, please lead your houses to their common rooms." },
];
const FEAST_HOLD_MS = 4 * 60 * 60 * 1000;   // a running feast holds the tables for up to 4 hours
const FEAST_END_MS = 5 * 60 * 1000;         // the last stage hands back to the timetable after 5 minutes
const FOOD_MEALS = ["breakfast", "lunch", "dinner", "dessert"];
let feastState = null;
try { feastState = JSON.parse(fs.readFileSync(FEAST_FILE, "utf8")); } catch (_) { feastState = null; }
function feastSave(state) {
    feastState = state;
    try {
        if (state) fs.writeFileSync(FEAST_FILE, JSON.stringify(state));
        else if (fs.existsSync(FEAST_FILE)) fs.unlinkSync(FEAST_FILE);
    } catch (e) { console.error("[academy-menu] FEAST SAVE ERROR:", e); }
}
function feastActive() { return feastState && Date.now() < Number(feastState.until) ? feastState : null; }
function feastAnnounce(text) { try { Chat.sendToAll(text, { author: "Hogwarts", color: 0xead49bff }); } catch (_) {} }
function feastGo(player, stage) {
    const st = FEAST_STAGES[stage];
    const last = stage === FEAST_STAGES.length - 1;
    feastSave({ mode: "feast", stage, meal: st.meal, until: Date.now() + (last ? FEAST_END_MS : FEAST_HOLD_MS), by: player.nickname });
    feastAnnounce(st.say);
    notify(player, "Feast stage " + (stage + 1) + "/" + FEAST_STAGES.length + ": " + st.name + " (tables: " + st.meal + ")." +
        (last ? " The timetable takes over again in 5 minutes." : " Type /feast next to continue."));
    console.log("[academy-menu] Feast stage " + (stage + 1) + " (" + st.name + ") by " + player.nickname);
}
Events.on("chatCommand", (player, message, command, args) => {
    const cmd = String(command).toLowerCase();
    if (cmd !== "feast" && cmd !== "food") return;
    if (!staffAccounts().has(account(player))) return notify(player, "Only staff can run the feast or serve food.");
    const sub = String((args && args[0]) || "").toLowerCase();
    const active = feastActive();

    if (cmd === "food") {
        if (sub === "auto" || sub === "schedule") {
            feastSave(null);
            notify(player, "Great Hall tables are back on the timetable.");
            return console.log("[academy-menu] Food back to schedule by " + player.nickname);
        }
        const meal = sub === "clear" ? "none" : sub;
        if (!FOOD_MEALS.includes(meal) && meal !== "none")
            return notify(player, "Usage: /food <breakfast|lunch|dinner|dessert> [minutes]  |  /food clear [minutes]  |  /food auto");
        const mins = Math.min(240, Math.max(1, Number(args[1]) || 30));
        if (active && active.mode === "feast") { active.meal = meal; feastSave(active); notify(player, "Tables set to " + meal + " for this feast stage."); }
        else { feastSave({ mode: "food", meal, until: Date.now() + mins * 60000, by: player.nickname }); notify(player, "Tables set to " + meal + " for " + mins + " min, then back to the timetable."); }
        return console.log("[academy-menu] Food set to " + meal + " by " + player.nickname);
    }

    const feasting = active && active.mode === "feast";
    if (sub === "start") return feastGo(player, 0);
    if (sub === "next") {
        if (!feasting) return notify(player, "No feast is running. Type /feast start");
        if (active.stage >= FEAST_STAGES.length - 1) return notify(player, "This is the last stage. Type /feast end to finish now.");
        return feastGo(player, active.stage + 1);
    }
    if (sub === "back") {
        if (!feasting) return notify(player, "No feast is running. Type /feast start");
        return feastGo(player, Math.max(0, active.stage - 1));
    }
    if (sub === "stage") {
        const n = Number(args[1]);
        if (!(n >= 1 && n <= FEAST_STAGES.length)) return notify(player, "Usage: /feast stage <1-" + FEAST_STAGES.length + ">");
        return feastGo(player, n - 1);
    }
    if (sub === "end") {
        feastSave(null);
        notify(player, "Feast ended. Great Hall tables are back on the timetable.");
        return console.log("[academy-menu] Feast ended by " + player.nickname);
    }
    if (sub === "status") {
        if (!active) return notify(player, "No feast or food override. Tables follow the timetable.");
        const left = Math.round((Number(active.until) - Date.now()) / 60000);
        return notify(player, (feasting ? "Feast stage " + (active.stage + 1) + "/" + FEAST_STAGES.length + ": " + FEAST_STAGES[active.stage].name : "Food override") +
            " | tables: " + active.meal + " | " + left + " min left | started by " + active.by);
    }
    notify(player, "Feast commands: /feast start, /feast next, /feast back, /feast stage <n>, /feast status, /feast end");
    notify(player, "Stages: " + FEAST_STAGES.map((s, i) => (i + 1) + ". " + s.name).join("  "));
});
console.log("[academy-menu] FEAST_V1 loaded: /feast and /food.");
