
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "../../academy-ui/data");
const LESSONS_FILE = path.join(DATA, "lessons.json");
const PERMISSIONS_FILE = path.join(DATA, "permissions.json");
const TEACHING_FILE = path.join(DATA, "teaching.json");
const MENU_DATA = path.join(__dirname, "../../academy-menu/data");
const YEARS_FILE = path.join(MENU_DATA, "years.json");
const OCCUPATIONS_FILE = path.join(MENU_DATA, "occupations.json");
const CURRICULUM_FILE = path.join(MENU_DATA, "curriculum.json");

function load(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (_) {
        return fallback;
    }
}

function save(file, value) {
    const temp = file + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(value, null, 2));
    fs.renameSync(temp, file);
}

let lessons = load(LESSONS_FILE, []);
let roles = load(PERMISSIONS_FILE, {});
let teaching = load(TEACHING_FILE, { learned: {}, history: [] });

if (!Array.isArray(lessons)) lessons = [];
if (!roles || typeof roles !== "object") roles = {};
if (!teaching || typeof teaching !== "object") teaching = { learned: {}, history: [] };
if (!teaching.learned) teaching.learned = {};
if (!Array.isArray(teaching.history)) teaching.history = [];

roles.reiss1892 = "admin";
save(PERMISSIONS_FILE, roles);

const spells = [
    ["Spell_Accio","Accio"],["Spell_Alohomora","Alohomora"],
    ["Spell_Alohomora_L2","Alohomora II"],["Spell_Alohomora_L3","Alohomora III"],
    ["Spell_Transformation","Transformation"],["Spell_Oppugno","Oppugno"],
    ["Spell_ArrestoMomentum","Arresto Momentum"],["Spell_AvadaKedavra","Avada Kedavra"],
    ["Spell_Expulso","Expulso"],["Spell_Confringo","Confringo"],
    ["Spell_Crucio","Crucio"],["Spell_Conjuration","Conjuration"],
    ["Spell_Depulso","Depulso"],["Spell_Descendo","Descendo"],
    ["Spell_Diffindo","Diffindo"],["Spell_Disillusionment","Disillusionment"],
    ["Spell_Vanishment","Vanishment"],["Spell_Expelliarmus","Expelliarmus"],
    ["Spell_FiendFyre","Fiendfyre"],["Spell_Flipendo","Flipendo"],
    ["Spell_Glacius","Glacius"],["Spell_Imperius","Imperio"],
    ["Spell_Incendio","Incendio"],["Spell_Levioso","Levioso"],
    ["Spell_Lumos","Lumos"],["Spell_Petrificus","Petrificus Totalus"],
    ["Spell_Protego","Protego"],["Spell_Reparo","Reparo"],
    ["Spell_Revelio","Revelio"],["Spell_Stupefy","Stupefy"],
    ["Spell_TransformationOverland","Transformation (Overland)"],
    ["Spell_Wingardium","Wingardium Leviosa"],   // MODSPELLS_V1: Spells & Talents mod
    ["Spell_Tarantallegra","Tarantallegra"],
    ["Spell_Aguamenti","Aguamenti"],
    ["Spell_Obliviate","Obliviate"],
    ["Spell_Apparition","Apparition"],
    ["Spell_ProtegoDiabolica","Protego Diabolica"],
    ["Spell_ProtegoMaxima","Protego Maxima"],
    ["Spell_Avis","Avis"],
    ["Spell_CallTheDeath","Call the Death"],
    ["Spell_Morsmordre","Morsmordre"]
].map(x => ({ id: x[0], name: x[1] }));

const key = value => String(value || "").trim().toLowerCase();
const nickname = player => String(player.nickname || "").trim();

const CHARACTER_DATA_DIR = path.join(__dirname, "../../academy-characters/server/data");

function characterName(player) {
    const accountName = nickname(player);
    const safeName = accountName.toLowerCase().replace(/[^a-z0-9_-]/g, "");

    if (!safeName) return accountName;

    try {
        const file = path.join(CHARACTER_DATA_DIR, safeName + ".json");
        const character = JSON.parse(fs.readFileSync(file, "utf8"));
        const fullName = [character.first, character.last]
            .map(value => String(value || "").trim())
            .filter(Boolean)
            .join(" ");

        return fullName || accountName;
    } catch (_) {
        console.warn("[academy-management] Character name unavailable for " + accountName);
        return accountName;
    }
}
const role = player => roles[key(nickname(player))] || "student";
const canManage = player => ["admin","headprofessor","professor"].includes(role(player));
const isManager = player => ["admin","headprofessor"].includes(role(player));

// SUBJECT_ROLES_V1: one Professor role per subject. Booking permissions are enforced here on the server.
const SUBJECT_LIST = ["Charms","Transfiguration","Potions","Herbology","Defence Against the Dark Arts","Astronomy","History of Magic","Magical Theory","Flying","Care of Magical Creatures","Ancient Runes","Divination","Arithmancy","Quidditch Practice","Duelling Club","Detention"];
const SUBJECT_ROLES = SUBJECT_LIST.map(s => s + " Professor");
const canonSubject = s => SUBJECT_LIST.find(x => x.toLowerCase() === String(s || "").trim().toLowerCase()) || null;
function taughtSubjects(player) {
    const rs = adminRolesOf(key(nickname(player)));
    return SUBJECT_LIST.filter(s => rs.includes(s + " Professor"));
}
function canBookSubject(player, subject) {
    if (isManager(player)) return true;
    const rs = adminRolesOf(key(nickname(player)));
    if (rs.some(r => ADMIN_STAFF.includes(r))) return true;
    const s = canonSubject(subject);
    return !!s && rs.includes(s + " Professor");
}

function send(player, event, data) {
    player.emit(event, JSON.stringify(data));
}

async function announceLesson(item) {
    try {
        const secretFile = "/opt/arcanemp/academy-whitelist-api.secret";
        const secretLine = fs.readFileSync(secretFile, "utf8").trim();
        const secret = secretLine.replace(/^API_SECRET=/, "");

        if (!secret) throw new Error("API secret is empty");

        const hours = Math.floor(item.startMinute / 60);
        const minutes = item.startMinute % 60;
        const start = String(hours).padStart(2, "0") + ":" +
                      String(minutes).padStart(2, "0");

        const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];   // SCHEDULE_V3: day names for the Discord lesson post

        const days = item.days.map(day => weekdays[day]);

        const response = await fetch("http://127.0.0.1:3100/lesson-announcement", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-secret": secret
            },
            body: JSON.stringify({
                lessonId: item.id,
               subject: item.subject,
                professor: item.professor,
                room: item.room,
                start,
                duration: item.duration,
                days,
                description: item.description || ""
            })
        });

        if (!response.ok) {
            throw new Error("Announcement API returned HTTP " + response.status);
        }

        console.log("[academy-management] Discord lesson announcement sent.");
    } catch (error) {
        console.error("[academy-management] Discord announcement failed:", error.message);
    }
}

async function deleteLessonAnnouncement(lessonId) {
    try {
        const secretFile = "/opt/arcanemp/academy-whitelist-api.secret";
        const secretLine = fs.readFileSync(secretFile, "utf8").trim();
        const secret = secretLine.replace(/^API_SECRET=/, "");
        if (!secret) throw new Error("API secret is empty");

        const response = await fetch("http://127.0.0.1:3100/lesson-announcement/delete", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-secret": secret
            },
            body: JSON.stringify({ lessonId }),
            signal: AbortSignal.timeout(10000)
        });

        if (!response.ok) throw new Error("Deletion API returned HTTP " + response.status);
        const result = await response.json();
        return result.deleted ? "deleted" : "not-found";
    } catch (error) {
        console.error("[academy-management] Discord lesson deletion failed:", error.message);
        return "failed";
    }
}

function read(raw) {
    if (typeof raw === "string") {
        try { return JSON.parse(raw); } catch (_) { return null; }
    }
    return raw && typeof raw === "object" ? raw : null;
}

function onlinePlayers() {
    try { return PlayerManager.getAll() || []; }
    catch (_) { return []; }
}

function findOnline(name) {
    return onlinePlayers().find(p => key(p.nickname) === key(name)) || null;
}

function timeNow() {
    return (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0);
}

function weekday() {
    const year = Number(World.year) || 1892;
    const month = Math.max(1, Number(World.month) || 1);
    const day = Math.max(1, Number(World.day) || 1);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function formatTime(total) {
    return String(Math.floor(total / 60) % 24).padStart(2, "0") + ":" +
        String(total % 60).padStart(2, "0");
}

const weekdays = [   // SCHEDULE_V4_30MIN: every block 30 min, meal (food) times unchanged
    [0,390,"Lights Out"],
    [390,420,"Wake Up"],
    [420,480,"Breakfast"],
    [480,510,"Period 1"],
    [510,540,"Period 2"],
    [540,570,"Period 3"],
    [570,600,"Period 4"],
    [600,630,"Morning Break"],
    [630,660,"Period 5"],
    [660,690,"Period 6"],
    [690,720,"Period 7"],
    [720,750,"Period 8"],
    [750,780,"Lunch"],
    [780,810,"Free Period"],
    [810,840,"Period 9"],
    [840,870,"Period 10"],
    [870,900,"Period 11"],
    [900,930,"Period 12"],
    [930,960,"Period 13"],
    [960,990,"Period 14"],
    [990,1020,"Clubs"],
    [1020,1050,"Free Time"],
    [1050,1080,"Study Hall"],
    [1080,1140,"Dinner"],
    [1140,1170,"Evening Activities 1"],
    [1170,1200,"Evening Activities 2"],
    [1200,1230,"Evening Activities 3"],
    [1230,1260,"Evening Activities 4"],
    [1260,1290,"Common Room 1"],
    [1290,1320,"Common Room 2"],
    [1320,1350,"Common Room 3"],
    [1350,1380,"Common Room 4"],
    [1380,1410,"Curfew"],
    [1410,1440,"Lights Out"]
];

const weekends = weekdays;

function sendSchedule(player) {
    const day = weekday();
    const now = timeNow();
    const routine = (day === 0 || day === 6) ? weekends : weekdays;
    const block = routine.find(x => now >= x[0] && now < x[1]);
    const nextBlock = routine.find(x => x[0] > now);
    const today = lessons.filter(x => Array.isArray(x.days) && x.days.includes(day));

    const active = today.find(x =>
        now >= Number(x.startMinute) &&
        now < Number(x.startMinute) + Number(x.duration)
    );

    const nextLesson = today
        .filter(x => Number(x.startMinute) > now)
        .sort((a,b) => Number(a.startMinute) - Number(b.startMinute))[0];

    const wrapBlock = nextBlock || routine.slice().sort((x, y) => x[0] - y[0])[0];   // SCHEDULE_V3: after the last block comes Lights Out
    let next = wrapBlock ? { start: wrapBlock[0], name: wrapBlock[2] } : null;
    let periodEnd = active ? Number(active.startMinute) + Number(active.duration) : (block ? block[1] : null);
    if (!active && nextLesson && periodEnd != null && Number(nextLesson.startMinute) < periodEnd) periodEnd = Number(nextLesson.startMinute);
    if (nextLesson && (!next || Number(nextLesson.startMinute) < next.start)) {
        next = { start: Number(nextLesson.startMinute), name: nextLesson.subject };
    }

    const names = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

    //     console.log("[SCHEDULE DEBUG MANAGEMENT] day=" + day + " time=" + formatTime(now) + " lessons=" + today.length + " active=" + (active ? active.subject : "NONE"));
    send(player, "academy:schedule:data", {
        day: names[day],
        time: formatTime(now),
        period: active ? active.subject : (block ? block[2] : "Free Time"),
        curfew: formatTime((routine.find(x => x[2] === "Curfew") || [1380])[0]),
        ends: periodEnd != null ? formatTime(periodEnd) : null,
        leftMin: periodEnd != null ? Math.max(0, periodEnd - now) : null,
        speed: (() => { const m = now, b = (m >= 1410 || m < 390) ? 420 : ((routine.find(x => m >= x[0] && m < x[1]) || [0, 30])[1] - (routine.find(x => m >= x[0] && m < x[1]) || [0, 30])[0]); return b / 30; })(),   // FLEXCLOCK_V1: in-game min per real min
        current: active ? active.subject : (block ? block[2] : "Free Time"),
        detail: active ? active.professor + " · " + active.room :
            (block ? block[2] : "No scheduled activity"),
        next: next ? next.name : "End of day's activities",
        nextTime: next ? formatTime(next.start) : "--:--",
        role: role(player),
        lessons: today.map(x => ({
            id: x.id,
            subject: x.subject,
            room: x.room,
            professor: x.professor,
            start: formatTime(Number(x.startMinute)),
            duration: x.duration,
            days: x.days,
            description: x.description || ""
        }))
    });
}

function characterNameByAccount(account) {
    const safe = key(account).replace(/[^a-z0-9_-]/g, "");
    try {
        const c = JSON.parse(fs.readFileSync(path.join(CHARACTER_DATA_DIR, safe + ".json"), "utf8"));
        const full = [c.first, c.last].map(v => String(v || "").trim()).filter(Boolean).join(" ");
        return full || account;
    } catch (_) { return account; }
}

function spellName(id) {
    const s = spells.find(x => x.id === id);
    return s ? s.name : String(id || "").replace(/^Spell_/, "");
}

function houseOf(p) {
    try { return p.house && p.house !== "Unaffiliated" ? String(p.house) : ""; } catch (_) { return ""; }
}

function curriculumSubjects() {
    const c = load(CURRICULUM_FILE, { years: {} });
    const set = new Set();
    Object.values(c.years || {}).forEach(list => (list || []).forEach(x => x && x.subject && set.add(String(x.subject))));
    return [...set].sort();
}

function sendTeachingData(player) {
    const manager = isManager(player);
    const years = load(YEARS_FILE, {});
    const occupations = load(OCCUPATIONS_FILE, {});
    const online = onlinePlayers();
    const onlineKeys = new Set(online.map(p => key(p.nickname)));

    const students = online
        .filter(p => role(p) === "student")
        .map(p => {
            const account = nickname(p);
            return {
                account,
                name: characterName(p),
                house: houseOf(p),
                year: Number(years[key(account)]) || 1,
                occupation: occupations[key(account)] || "Student",
                learned: (teaching.learned[key(account)] || []).filter(id => spells.some(x => x.id === id))
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name));

    const staffAccounts = new Set(Object.keys(roles).map(key));
    online.forEach(p => staffAccounts.add(key(p.nickname)));

    send(player, "academy:teaching:data", {
        role: role(player),
        isManager: manager,
        account: nickname(player),
        lessons: lessons.map(x => ({
            id: x.id,
            subject: x.subject,
            room: x.room,
            professor: x.professor,
            start: formatTime(Number(x.startMinute) || 0),
            startMinute: Number(x.startMinute) || 0,
            duration: Number(x.duration) || 0,
            days: Array.isArray(x.days) ? x.days : [],
            description: x.description || "",
            students: Array.isArray(x.students) ? x.students : [],
            canEdit: canEditLesson(player, x)
        })),
        onlineStudents: students.map(x => x.account),
        students,
        spells,
        history: teaching.history.slice(0, 40).map(h => Object.assign({}, h, {
            spellName: spellName(h.spell),
            studentName: characterNameByAccount(h.student)
        })),
        learned: teaching.learned[key(nickname(player))] || [],
        subjects: manager ? curriculumSubjects() : taughtSubjects(player),
        staff: manager ? [...staffAccounts].filter(Boolean).map(account => ({
            account,
            name: characterNameByAccount(account),
            role: roles[account] || "student",
            online: onlineKeys.has(account),
            year: Number(years[account]) || 1,
            occupation: occupations[account] || ""
        })).sort((a, b) => {
            const order = { admin: 0, headprofessor: 1, professor: 2, student: 3 };
            return (order[a.role] - order[b.role]) || a.name.localeCompare(b.name);
        }) : []
    });
}

const STANDARD_SPELLS = [
    "Spell_Accio",
    "Spell_Alohomora",
    "Spell_Alohomora_L2",
    "Spell_Alohomora_L3",
    "Spell_Transformation",
    "Spell_Oppugno",
    "Spell_ArrestoMomentum",
    "Spell_AvadaKedavra",
    "Spell_Expulso",
    "Spell_Confringo",
    "Spell_Crucio",
    "Spell_Conjuration",
    "Spell_Depulso",
    "Spell_Descendo",
    "Spell_Diffindo",
    "Spell_Disillusionment",
    "Spell_Vanishment",
    "Spell_Expelliarmus",
    "Spell_FiendFyre",
    "Spell_Flipendo",
    "Spell_Glacius",
    "Spell_Imperius",
    "Spell_Incendio",
    "Spell_Levioso",
    "Spell_Lumos",
    "Spell_Petrificus",
    "Spell_Protego",
    "Spell_Reparo",
    "Spell_Revelio",
    "Spell_Stupefy",
    "Spell_TransformationOverland",
    "Spell_Wingardium",   // MODSPELLS_V1
    "Spell_Tarantallegra",
    "Spell_Aguamenti",
    "Spell_Obliviate",
    "Spell_Apparition",
    "Spell_ProtegoDiabolica",
    "Spell_ProtegoMaxima",
    "Spell_Avis",
    "Spell_CallTheDeath",
    "Spell_Morsmordre"
];

function applySpells(target) {
    if (!target) return;
    const learned = Array.from(new Set([
        "Spell_Stupefy",
        ...(teaching.learned[key(target.nickname)] || [])
            .filter(spell => STANDARD_SPELLS.includes(spell))
    ]));
    target.emit("spells:policy", JSON.stringify({
        unlocked: learned,
        spellSets: 1,
        revoked: STANDARD_SPELLS.filter(spell => !learned.includes(spell))
    }));
}
function grantSpell(student, spellId, teacher, lessonName) {
    const studentKey = key(student);
    if (!studentKey || !spells.some(x => x.id === spellId)) return false;

    if (!Array.isArray(teaching.learned[studentKey])) {
        teaching.learned[studentKey] = [];
    }
    if (teaching.learned[studentKey].includes(spellId)) return false;

    teaching.learned[studentKey].push(spellId);
    teaching.history.unshift({
        student,
        spell: spellId,
        teacher,
        lesson: lessonName,
        time: new Date().toISOString()
    });
    teaching.history = teaching.history.slice(0, 200);
    save(TEACHING_FILE, teaching);

    const target = findOnline(student);
    if (target) applySpells(target);
    return true;
}

function canEditLesson(player, lesson) {
    if (!lesson || !canManage(player)) return false;
    const account = key(nickname(player));
    return isManager(player) ||
        key(lesson.owner) === account ||
        key(lesson.professorAccount) === account ||
        key(lesson.professor) === account;
}

function validLesson(data) {
    const subject = String(data.subject || "").trim().slice(0, 60);
    const room = String(data.room || "").trim().slice(0, 60);
    const start = String(data.start || "");
    const duration = Number(data.duration);
    const days = Array.isArray(data.days) ?
        [...new Set(data.days.map(Number))] : [];

    if (!subject || !room || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(start) ||
        !Number.isInteger(duration) || duration < 15 || duration > 180 ||
        !days.length || days.some(x => !Number.isInteger(x) || x < 0 || x > 6)) {
        return null;
    }

    const parts = start.split(":").map(Number);
    return {
        subject, room,
        startMinute: parts[0] * 60 + parts[1],
        duration, days,
        description: String(data.description || "").slice(0, 160)
    };
}

Events.onClient("academy:management:schedule:request", player => sendSchedule(player));

Events.onClient("academy:management:lesson:create", (player, raw) => {
    console.log("[academy-management] CREATE LESSON EVENT RECEIVED from " + nickname(player));
    console.log("[academy-management] CREATE LESSON PAYLOAD: " + String(raw));
    const data = read(raw);
    const item = data && validLesson(data);
    if (!item || !canManage(player)) {
        send(player, "academy:notice", { message: "Check the lesson details and your staff permissions." });
        return;
    }

    if (!canBookSubject(player, item.subject)) {
        send(player, "academy:notice", { message: "You can only book lessons for the subject(s) you teach." });
        console.warn("[academy-management] Blocked booking of " + item.subject + " by " + nickname(player));
        return;
    }
    item.subject = canonSubject(item.subject) || item.subject;
    if (data.classId && !ccAttach(player, item, data.classId)) {
        send(player, "academy:notice", { message: "You cannot use that curriculum class." });
        return;
    }
    item.id = "lesson-" + Date.now() + "-" + Math.floor(Math.random() * 10000);
    item.professor = characterName(player);
    item.professorAccount = nickname(player);
    item.owner = key(nickname(player));
    item.students = [];
    lessons.push(item);
    save(LESSONS_FILE, lessons);
    announceLesson(item);
    send(player, "academy:notice", { message: "Lesson created successfully." });
    sendSchedule(player);
    if (canManage(player)) sendTeachingData(player);
});

Events.onClient("academy:management:lesson:edit", (player, raw) => {
    const data = read(raw);
    if (!data || !data.id) return;
    const existing = lessons.find(x => x.id === String(data.id));
    if (!canEditLesson(player, existing)) {
        send(player, "academy:notice", { message: "You cannot edit that lesson." });
        return;
    }
    const item = validLesson(data);
    if (!item) {
        send(player, "academy:notice", { message: "Check the lesson details." });
        return;
    }
    if (!canBookSubject(player, item.subject)) {
        send(player, "academy:notice", { message: "You can only book lessons for the subject(s) you teach." });
        console.warn("[academy-management] Blocked edit to " + item.subject + " by " + nickname(player));
        return;
    }
    item.subject = canonSubject(item.subject) || item.subject;
    if (data.classId) {
        if (!ccAttach(player, item, data.classId)) {
            send(player, "academy:notice", { message: "You cannot use that curriculum class." });
            return;
        }
    } else if (existing.material && existing.material.subject && existing.material.subject !== item.subject) {
        send(player, "academy:notice", { message: "This lesson uses saved " + existing.material.subject + " material. Keep the subject, or choose a " + item.subject + " class." });
        return;
    }
    Object.assign(existing, item);
    save(LESSONS_FILE, lessons);
    send(player, "academy:notice", { message: "Lesson updated successfully." });
    sendSchedule(player);
    if (canManage(player)) sendTeachingData(player);
});

Events.onClient("academy:management:lesson:delete", async (player, raw) => {
    const data = read(raw);
    if (!data || !data.id) return;
    const lesson = lessons.find(x => x.id === String(data.id));
    if (!canEditLesson(player, lesson)) {
        send(player, "academy:notice", { message: "You cannot cancel that lesson." });
        return;
    }

    const discordStatus = await deleteLessonAnnouncement(lesson.id);
    lessons = lessons.filter(x => x.id !== lesson.id);
    save(LESSONS_FILE, lessons);

    const discordNotice = discordStatus === "deleted"
        ? " Discord announcement deleted."
        : discordStatus === "not-found"
            ? " No linked Discord announcement was found."
            : " Discord announcement deletion failed; check the API logs.";
    send(player, "academy:notice", { message: "Lesson cancelled." + discordNotice });
    sendSchedule(player);
    if (canManage(player)) sendTeachingData(player);
});

// CURRICULUM_V1: reusable classes written by professors. A booking keeps its own saved copy of the class,
// so editing or deleting a class later never changes lessons that are already on the timetable.
const CCLASSES_FILE = path.join(DATA, "curriculum-classes.json");
let cclasses = load(CCLASSES_FILE, []);
if (!Array.isArray(cclasses)) cclasses = [];
const ccStr = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, n);
const ccNote = (player, message) => send(player, "academy:notice", { message });
const ccManager = player => isManager(player) || adminRolesOf(key(nickname(player))).some(r => ADMIN_STAFF.includes(r));

function ccClean(data) {
    const subject = canonSubject(data.subject);
    const title = ccStr(data.title, 80).trim();
    if (!subject || !title) return null;
    let years = (Array.isArray(data.years) ? data.years : []).map(Number).filter(y => Number.isInteger(y) && y >= 1 && y <= 7);
    years = [...new Set(years)].sort((a, b) => a - b);
    if (!years.length) years = [1, 2, 3, 4, 5, 6, 7];
    const ex = data.exam && typeof data.exam === "object" ? data.exam : {};
    const questions = (Array.isArray(ex.questions) ? ex.questions : []).slice(0, 20).map(q => {
        q = q || {};
        const options = (Array.isArray(q.options) ? q.options : []).map(o => ccStr(o, 150).trim()).filter(Boolean).slice(0, 4);
        return { q: ccStr(q.q, 300).trim(), options, answer: Number(q.answer) };
    }).filter(q => q.q && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
    const pm = Number(ex.passMark);
    return {
        subject, title, years,
        description: ccStr(data.description, 400).trim(),
        readings: ccStr(data.readings, 6000),
        content: ccStr(data.content, 12000),
        resources: ccStr(data.resources, 3000),
        exam: { enabled: !!ex.enabled && questions.length > 0, passMark: Number.isFinite(pm) ? Math.max(0, Math.min(100, pm)) : 60, questions }
    };
}

function ccSnapshot(c) {
    return { classId: c.id, classVersion: c.version || 1, subject: c.subject, title: c.title, description: c.description,
        readings: c.readings, content: c.content, resources: c.resources, exam: c.exam, years: c.years, snapshotAt: new Date().toISOString() };
}

function ccOwn(player, c) {
    return !!c && (isManager(player) || key(c.owner) === key(nickname(player)));
}

// Copies a class onto a lesson (title + saved material). Returns false if this player may not use that class.
function ccAttach(player, item, classId) {
    const c = cclasses.find(x => x.id === String(classId));
    if (!ccOwn(player, c) || !canBookSubject(player, c.subject)) return false;
    item.subject = c.subject;
    item.title = c.title;
    item.material = ccSnapshot(c);
    setTimeout(() => { try { ccSend(player); } catch (_) {} }, 300);
    return true;
}

function ccSend(player) {
    if (!canManage(player)) return;
    const acct = key(nickname(player));
    const manager = ccManager(player);
    const materials = {};
    lessons.forEach(l => { if (l && l.material && canEditLesson(player, l)) materials[l.id] = l.material; });
    send(player, "academy:curriculum:data", {
        classes: cclasses.filter(c => manager || key(c.owner) === acct),
        subjects: manager ? SUBJECT_LIST : taughtSubjects(player),
        manager,
        materials
    });
}

Events.onClient("academy:management:cclass:request", player => {
    try { ccSend(player); } catch (e) { console.error("[academy-management] curriculum request error:", e); }
});

Events.onClient("academy:management:cclass:save", (player, raw) => {
    const data = read(raw);
    if (!data || !canManage(player)) return;
    const item = ccClean(data);
    if (!item) { ccNote(player, "Choose a subject and give the class a title."); return; }
    if (!canBookSubject(player, item.subject)) { ccNote(player, "You can only create classes for the subject(s) you teach."); return; }
    const acct = key(nickname(player));
    const now = new Date().toISOString();
    if (data.id) {
        const c = cclasses.find(x => x.id === String(data.id));
        if (!ccOwn(player, c)) { ccNote(player, "You cannot edit that class."); return; }
        Object.assign(c, item, { version: (c.version || 1) + 1, updatedAt: now });
    } else {
        if (cclasses.filter(c => key(c.owner) === acct).length >= 200) { ccNote(player, "You have reached the limit of 200 classes."); return; }
        cclasses.push(Object.assign({
            id: "cc-" + Date.now() + "-" + Math.floor(Math.random() * 10000),
            owner: acct, ownerName: characterName(player), version: 1, createdAt: now, updatedAt: now
        }, item));
    }
    save(CCLASSES_FILE, cclasses);
    ccNote(player, "Class saved. Lessons already booked keep their saved material.");
    ccSend(player);
});

Events.onClient("academy:management:cclass:delete", (player, raw) => {
    const data = read(raw);
    if (!data || !data.id || !canManage(player)) return;
    const c = cclasses.find(x => x.id === String(data.id));
    if (!ccOwn(player, c)) { ccNote(player, "You cannot delete that class."); return; }
    cclasses = cclasses.filter(x => x.id !== c.id);
    save(CCLASSES_FILE, cclasses);
    ccNote(player, "Class deleted. Lessons already booked from it keep their saved material.");
    ccSend(player);
});

Events.onClient("academy:management:role:set", (player, raw) => {
    console.log("[academy-management] Role update request received from " +
        nickname(player));

    const data = read(raw);

    if (!data) {
        console.warn("[academy-management] Role update rejected: invalid payload.");
        send(player, "academy:notice", { message: "Invalid role update request." });
        return;
    }

    if (!isManager(player)) {
        console.warn("[academy-management] Role update rejected: " +
            nickname(player) + " has role " + role(player));
        send(player, "academy:notice", {
            message: "You do not have permission to assign roles."
        });
        return;
    }

    const name = key(data.nickname);
    const value = key(data.role);

    if (!name || name === "reiss1892" ||
        !["student","professor","headprofessor","admin"].includes(value)) {
        send(player, "academy:notice", {
            message: "Invalid player account or role. Your own administrator account is protected."
        });
        return;
    }

    roles[name] = value;

    try {
        save(PERMISSIONS_FILE, roles);
    } catch (error) {
        console.error("[academy-management] Could not save role:", error);
        send(player, "academy:notice", { message: "Could not save the role. Check server logs." });
        return;
    }

    const target = findOnline(name);

    if (target) {
        sendSchedule(target);
    }

    send(player, "academy:notice", {
        message: name + " is now " + value +
            (target ? ". Their permissions have been refreshed." : ". Changes apply when they next connect.")
    });

    sendSchedule(player);
    sendTeachingData(player);

    console.log("[academy-management] Role updated: " +
        name + " => " + value + " by " + nickname(player));
});

Events.onClient("academy:management:teaching:request", player => {
    if (!canManage(player)) return; // students just see the dashboard
    sendTeachingData(player);
});

Events.onClient("academy:management:teaching:roster:add", (player, raw) => {
    if (!canManage(player)) return;
    const data = read(raw);
    if (!data) return;
    const lesson = lessons.find(x => x.id === data.lessonId);
    const target = findOnline(data.nickname);
    if (!canEditLesson(player, lesson) || !target || role(target) !== "student") {
        send(player, "academy:notice", { message: "Choose an online student and a lesson you can manage." });
        return;
    }
    if (!Array.isArray(lesson.students)) lesson.students = [];
    if (lesson.students.some(x => key(x) === key(target.nickname))) {
        send(player, "academy:notice", { message: "That student is already registered." });
        return;
    }
    lesson.students.push(target.nickname);
    save(LESSONS_FILE, lessons);
    send(player, "academy:notice", { message: target.nickname + " added to " + lesson.subject + "." });
    sendTeachingData(player);
});

Events.onClient("academy:management:teaching:roster:remove", (player, raw) => {
    if (!canManage(player)) return;
    const data = read(raw);
    if (!data) return;
    const lesson = lessons.find(x => x.id === data.lessonId);
    if (!canEditLesson(player, lesson)) return;
    lesson.students = (Array.isArray(lesson.students) ? lesson.students : [])
        .filter(x => key(x) !== key(data.nickname));
    save(LESSONS_FILE, lessons);
    send(player, "academy:notice", { message: "Student removed from the register." });
    sendTeachingData(player);
});

Events.onClient("academy:management:teaching:grant:individual", (player, raw) => {
    if (!canManage(player)) return;
    const data = read(raw);
    if (!data) return;
    const target = findOnline(data.nickname);
    if (!target || role(target) !== "student") {
        send(player, "academy:notice", { message: "Choose an online student." });
        return;
    }
    const added = grantSpell(target.nickname, data.spellId, nickname(player), "Individual teaching");
    send(player, "academy:notice", {
        message: added ? "Spell taught to " + target.nickname + "." :
            "That student already knows the spell, or the spell is invalid."
    });
    sendTeachingData(player);
});

Events.onClient("academy:management:teaching:grant:class", (player, raw) => {
    if (!canManage(player)) return;
    const data = read(raw);
    if (!data) return;
    const lesson = lessons.find(x => x.id === data.lessonId);
    if (!canEditLesson(player, lesson) || !spells.some(x => x.id === data.spellId)) {
        send(player, "academy:notice", { message: "Choose a lesson you can manage and a valid spell." });
        return;
    }
    const students = Array.isArray(lesson.students) ? lesson.students : [];
    let granted = 0;
    let known = 0;
    students.forEach(name => {
        if (grantSpell(name, data.spellId, nickname(player), lesson.subject)) granted++;
        else known++;
    });
    send(player, "academy:notice", {
        message: "Class teaching complete: " + granted + " granted, " + known + " already knew it."
    });
    sendTeachingData(player);
});

Events.onClient("academy:management:teaching:revoke", (player, raw) => {
    if (!canManage(player)) return;
    const data = read(raw);
    if (!data) return;
    const studentKey = key(data.nickname);
    const spellId = String(data.spellId || "");
    if (!studentKey || spellId === "Spell_Stupefy") {
        send(player, "academy:notice", { message: "Basic Cast cannot be removed." });
        return;
    }
    const list = Array.isArray(teaching.learned[studentKey]) ? teaching.learned[studentKey] : [];
    if (!list.includes(spellId)) {
        send(player, "academy:notice", { message: "That student doesn't know this spell." });
        return;
    }
    teaching.learned[studentKey] = list.filter(x => x !== spellId);
    teaching.history.unshift({
        student: data.nickname, spell: spellId, teacher: nickname(player),
        lesson: "Spell removed", revoked: true, time: new Date().toISOString()
    });
    teaching.history = teaching.history.slice(0, 200);
    save(TEACHING_FILE, teaching);
    const target = findOnline(data.nickname);
    if (target) applySpells(target);
    send(player, "academy:notice", { message: spellName(spellId) + " removed from " + characterNameByAccount(data.nickname) + "." });
    sendTeachingData(player);
});

Events.onClient("academy:management:student:update", (player, raw) => {
    if (!isManager(player)) {
        send(player, "academy:notice", { message: "Only head professors and administrators can change years and occupations." });
        return;
    }
    const data = read(raw);
    const account = data && key(data.account);
    if (!account) return;
    try {
        fs.mkdirSync(MENU_DATA, { recursive: true });
        const changes = [];
        if (data.year !== undefined && data.year !== null && data.year !== "") {
            const year = Number(data.year);
            if (Number.isInteger(year) && year >= 1 && year <= 7) {
                const years = load(YEARS_FILE, {});
                years[account] = year;
                save(YEARS_FILE, years);
                changes.push("Year " + year);
            }
        }
        if (typeof data.occupation === "string") {
            const occupation = data.occupation.replace(/[^\w '\-]/g, "").trim().slice(0, 40)
                .replace(/\b\w/g, c => c.toUpperCase());
            const occupations = load(OCCUPATIONS_FILE, {});
            if (occupation) occupations[account] = occupation; else delete occupations[account];
            save(OCCUPATIONS_FILE, occupations);
            changes.push(occupation || "default occupation");
        }
        send(player, "academy:notice", { message: characterNameByAccount(account) + " updated: " + (changes.join(", ") || "no changes") + "." });
    } catch (error) {
        console.error("[academy-management] Student update failed:", error);
        send(player, "academy:notice", { message: "Could not save the student's details." });
    }
    sendTeachingData(player);
});

Events.on("loadingFinished", player => {
    console.log("[academy-management] Loading finished for: " + nickname(player) + " | Role: " + role(player));

    try {
        sendSchedule(player);
        console.log("[academy-management] Schedule sent to " + nickname(player));
    } catch (error) {
        console.log("[academy-management] Schedule error: " + error);
    }

    try {
        applySpells(player);
    } catch (error) {
        console.log("[academy-management] Spell error: " + error);
    }
});

console.log("[academy-management] Standalone timetable and spell management loaded.");
console.log("[academy-management] Lessons: " + lessons.length + " | Spells: " + spells.length);

// ===== SECOND CHARACTERS: each character keeps its own learned spells =====
Events.on("academy:alt:switch", (nick, from, to) => {
    try {
        const k = key(nick);
        if (!k) return;
        teaching.alts = teaching.alts || {};
        teaching.alts[k] = teaching.alts[k] || {};
        teaching.alts[k][from] = teaching.learned[k] || [];
        teaching.learned[k] = teaching.alts[k][to] || [];
        delete teaching.alts[k][to];
        save(TEACHING_FILE, teaching);
        const p = (PlayerManager.getAll() || []).find(x => key(x.nickname) === k);
        if (p) applySpells(p);
    } catch (error) {
        console.error("[academy-management] Character switch error:", error);
    }
});


// ===== ADMIN MENU (F6): multiple roles per player + per-player spells =====
// Roles live in academy-ui/data/roles.json as a list per account: { "account": { "roles": ["Admin", "Auror"], ... } }.
// permissions.json keeps its single role ("admin" / "professor" / "student") so every other resource keeps working:
//   Admin or Gamemaster -> "admin", Professor -> "professor" (or "headprofessor" if they already were), otherwise "student".
// Year roles are kept in step with academy-menu/data/years.json, so the Esc menu and the F7 panel agree.
const ADMIN_ROLES_FILE = path.join(DATA, "roles.json");
const ADMIN_OWNER = "reiss1892";
const ADMIN_YEARS = ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6", "Year 7"];
const ADMIN_ROLE_GROUPS = [
    ["Staff", ["Headmaster", "Deputy Headmaster", "Gamemaster", "Admin"]],
    ["Faction", ["Professor", "Auror", "Head Auror", "Head of Auror Office"]],
    ["Subject Professors", SUBJECT_ROLES],
    ["Heads of House", ["Head of Gryffindor", "Head of Slytherin", "Head of Ravenclaw", "Head of Hufflepuff"]],
    ["Student", ADMIN_YEARS.concat(["Prefect", "Graduate"])],
];
const ADMIN_ALL_ROLES = ADMIN_ROLE_GROUPS.flatMap(g => g[1]);
const ADMIN_STAFF = ["Headmaster", "Gamemaster", "Admin"];
const ADMIN_ALWAYS_SPELLS = ["Spell_Stupefy"];   // applySpells always gives Stupefy

let adminRoles = load(ADMIN_ROLES_FILE, {});
if (!adminRoles || typeof adminRoles !== "object") adminRoles = {};

const adminSort = list => Array.from(new Set(list)).filter(r => ADMIN_ALL_ROLES.includes(r))
    .sort((a, b) => ADMIN_ALL_ROLES.indexOf(a) - ADMIN_ALL_ROLES.indexOf(b));

// Everything a player holds, reconciled with the older single-role and year files.
function adminRolesOf(account) {
    const acct = key(account);
    const legacy = roles[acct] || "student";
    const entry = adminRoles[acct];
    let list = entry && Array.isArray(entry.roles) ? entry.roles.slice() : [];
    // First look, or the F7 panel changed their role since we last saved: follow it.
    if (!entry || entry.legacy !== legacy) {
        if (legacy === "admin") { if (!list.some(r => ADMIN_STAFF.includes(r))) list.push("Admin"); }
        else list = list.filter(r => !ADMIN_STAFF.includes(r));
        if (legacy === "professor" || legacy === "headprofessor") { if (!list.includes("Professor")) list.push("Professor"); }
        else if (entry) list = list.filter(r => r !== "Professor");
    }
    if (legacy === "student") list = list.filter(r => !SUBJECT_ROLES.includes(r));
    if (acct === ADMIN_OWNER && !list.some(r => ADMIN_STAFF.includes(r))) list.push("Admin");
    list = list.filter(r => !ADMIN_YEARS.includes(r));
    const year = Number(load(YEARS_FILE, {})[acct]);
    if (!list.includes("Graduate") && Number.isInteger(year) && year >= 1 && year <= 7) list.push("Year " + year);
    return adminSort(list);
}

function adminCanUse(player) {
    const acct = key(nickname(player));
    return acct === ADMIN_OWNER || adminRolesOf(acct).some(r => ADMIN_STAFF.includes(r));
}

// Roles that can't be switched off for this player by this admin (so nobody locks themselves or the owner out).
function adminProtected(acct, viewer) {
    if (acct === ADMIN_OWNER) return ["Admin"];
    if (acct === viewer) { const staff = adminRolesOf(acct).filter(r => ADMIN_STAFF.includes(r)); return staff.length === 1 ? staff : []; }
    return [];
}

function adminPlayer(p, viewer) {
    const acct = key(nickname(p));
    return {
        account: acct,
        name: characterName(p),
        roles: adminRolesOf(acct),
        spells: Array.from(new Set(ADMIN_ALWAYS_SPELLS.concat((teaching.learned[acct] || []).filter(id => spells.some(s => s.id === id))))),
        protectedRoles: adminProtected(acct, viewer),
    };
}

function adminData(player) {
    const viewer = key(nickname(player));
    return {
        me: viewer,
        roleGroups: ADMIN_ROLE_GROUPS,
        spells,
        alwaysSpells: ADMIN_ALWAYS_SPELLS,
        players: onlinePlayers().map(p => adminPlayer(p, viewer)).sort((a, b) => a.name.localeCompare(b.name)),
    };
}

function adminSaveRoles(acct, wanted, by) {
    let list = adminSort(wanted);
    for (const r of adminProtected(acct, by)) if (!list.includes(r)) list.push(r);
    // One year at a time (the highest one ticked), and a Graduate has none.
    const years = list.filter(r => ADMIN_YEARS.includes(r));
    list = list.filter(r => !ADMIN_YEARS.includes(r));
    if (!list.includes("Graduate") && years.length) list.push(years[years.length - 1]);
    list = adminSort(list);

    // The single role everything else reads.
    const before = roles[acct] || "student";
    const legacy = list.some(r => ADMIN_STAFF.includes(r)) ? "admin"
        : (list.includes("Professor") || list.some(r => SUBJECT_ROLES.includes(r))) ? (before === "headprofessor" ? "headprofessor" : "professor")
        : "student";
    if (legacy !== before) { roles[acct] = legacy; save(PERMISSIONS_FILE, roles); }

    // Year 1-7 goes into years.json like the F7 panel does.
    const year = list.find(r => ADMIN_YEARS.includes(r));
    const allYears = load(YEARS_FILE, {}) || {};
    const n = year ? Number(year.slice(5)) : null;
    if (n ? allYears[acct] !== n : acct in allYears) {
        if (n) allYears[acct] = n; else delete allYears[acct];
        fs.mkdirSync(MENU_DATA, { recursive: true });
        save(YEARS_FILE, allYears);
    }

    adminRoles[acct] = { roles: list.filter(r => !ADMIN_YEARS.includes(r)), legacy, updatedBy: by, updatedAt: new Date().toISOString() };
    save(ADMIN_ROLES_FILE, adminRoles);
    try { Events.emit("academy:roles:changed", acct, JSON.stringify(list)); } catch (_) {}
    return list;
}

function adminSaveSpells(acct, wanted, by) {
    const valid = Array.from(new Set(wanted.filter(id => spells.some(s => s.id === id) && !ADMIN_ALWAYS_SPELLS.includes(id))));
    const before = teaching.learned[acct] || [];
    const added = valid.filter(id => !before.includes(id));
    const removed = before.filter(id => !valid.includes(id));
    if (!added.length && !removed.length) return { added, removed };
    teaching.learned[acct] = valid;
    const time = new Date().toISOString();
    added.forEach(id => teaching.history.unshift({ student: acct, spell: id, teacher: by, lesson: "Admin Menu", time }));
    removed.forEach(id => teaching.history.unshift({ student: acct, spell: id, teacher: by, lesson: "Admin Menu (revoked)", time }));
    teaching.history = teaching.history.slice(0, 200);
    save(TEACHING_FILE, teaching);
    return { added, removed };
}

// ===== CHARROLES_V1: roles belong to the CHARACTER being played, not the account =====
// Staff roles (Admin, Gamemaster, Headmaster) stay on the account. Every other role is stored per character in
// academy-ui/data/charroles.json and put into roles.json whenever the character changes.
// Only accounts that have an alts folder are handled. Everyone else is unchanged.
const CR_FILE = path.join(DATA, "charroles.json");
const CR_CHARS = path.join(__dirname, "..", "..", "academy-characters", "server", "data");
const CR_ACCOUNT_ROLES = ["Admin", "Gamemaster"];   // Headmaster is per character (Daemon only)
let crState = load(CR_FILE, {});
if (!crState || typeof crState !== "object") crState = {};
if (!crState.chars || typeof crState.chars !== "object") crState.chars = {};
if (!crState.migrated || typeof crState.migrated !== "object") crState.migrated = {};
const crSave = () => { try { save(CR_FILE, crState); } catch (e) { console.error("[academy-charroles] save error:", e); } };
const crJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return null; } };
const crClean = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
const crName = (c) => (String((c && c.first) || "") + " " + String((c && c.last) || "")).trim() || "Unnamed";
const crId = (c) => String((c && c.createdAt) || crName(c).toLowerCase());
const crIsMulti = (a) => fs.existsSync(path.join(CR_CHARS, "alts", crClean(a), "meta.json"));
const crCharRoles = (list) => (list || []).filter(r => !CR_ACCOUNT_ROLES.includes(r) && !ADMIN_YEARS.includes(r));

function crChars(a) {
    const out = [];
    const act = crJson(path.join(CR_CHARS, crClean(a) + ".json"));
    if (act && act.first !== undefined) out.push({ id: crId(act), name: crName(act), active: true });
    try {
        const dir = path.join(CR_CHARS, "alts", crClean(a));
        for (const f of fs.readdirSync(dir)) {
            if (!/^slot[0-9]+[.]json$/.test(f)) continue;
            const b = crJson(path.join(dir, f));
            if (b && b.character) out.push({ id: crId(b.character), name: crName(b.character), active: false });
        }
    } catch (_) {}
    return out;
}

// First time an account is seen: every one of its characters gets the roles it has now. Nothing is lost; trim per character in F6.
function crMigrate(a) {
    if (crState.migrated[a]) return;
    const eff = crCharRoles(adminRolesOf(a));
    crState.chars[a] = crState.chars[a] || {};
    for (const c of crChars(a)) crState.chars[a][c.id] = { name: c.name, roles: eff.slice() };
    crState.migrated[a] = new Date().toISOString();
    crSave();
    console.log("[academy-charroles] " + a + ": every character starts with the account's current roles (" + (eff.join(", ") || "none") + "). Trim per character in the F6 Admin Menu.");
}

// Put the roles of the character being played into force.
function crApply(account) {
    try {
        const a = key(account);
        if (!a || !crIsMulti(a)) return;
        crMigrate(a);
        const act = crChars(a).find(c => c.active);
        if (!act) return;
        crState.chars[a] = crState.chars[a] || {};
        const rec = crState.chars[a][act.id] || (crState.chars[a][act.id] = { name: act.name, roles: [] });
        rec.name = act.name;
        crSave();
        const cur = adminRolesOf(a);
        const keep = cur.filter(r => CR_ACCOUNT_ROLES.includes(r) || ADMIN_YEARS.includes(r));
        const desired = adminSort(keep.concat(rec.roles));
        if (desired.length === cur.length && desired.every(r => cur.includes(r))) return;
        adminSaveRoles(a, desired, "charroles");
        console.log("[academy-charroles] " + a + " is playing " + act.name + ": roles now " + (desired.join(", ") || "none"));
    } catch (e) { console.error("[academy-charroles] apply error:", e); }
}

// Whenever roles are saved (F6 menu), remember them for the character being played.
Events.on("academy:roles:changed", (account, raw) => {
    try {
        const a = key(account);
        if (!a || !crIsMulti(a) || !crState.migrated[a]) return;
        const act = crChars(a).find(c => c.active);
        if (!act) return;
        let list = [];
        try { list = JSON.parse(String(raw || "[]")); } catch (_) { return; }
        if (!Array.isArray(list)) return;
        crState.chars[a] = crState.chars[a] || {};
        crState.chars[a][act.id] = { name: act.name, roles: adminSort(crCharRoles(list)) };
        crSave();
    } catch (e) { console.error("[academy-charroles] capture error:", e); }
});

Events.on("academy:alt:switch", (nick) => setTimeout(() => crApply(nick), 400));
Events.on("academy:character:created", (nick) => setTimeout(() => crApply(nick), 1200));
Events.on("academy:player:entered", (nick) => setTimeout(() => crApply(nick), 800));
setTimeout(() => {
    try { for (const a of fs.readdirSync(path.join(CR_CHARS, "alts"))) crApply(a); } catch (_) {}
}, 12000);

// /charroles (admins): shows which roles each of your characters has.
Events.on("chatCommand", (player, message, command) => {
    if (String(command || "").toLowerCase() !== "charroles") return;
    try {
        if (!adminCanUse(player)) { player.sendChat("Only admins can use /charroles."); return; }
        const a = key(nickname(player));
        if (!crIsMulti(a)) { player.sendChat("[Character roles] This account has one character, so its roles are that character's roles."); return; }
        crMigrate(a);
        player.sendChat("[Character roles] Staff roles on the account: " + (adminRolesOf(a).filter(r => CR_ACCOUNT_ROLES.includes(r)).join(", ") || "none"));
        for (const c of crChars(a)) {
            const rec = (crState.chars[a] || {})[c.id];
            player.sendChat("[Character roles] " + c.name + (c.active ? " (playing now)" : "") + ": " + ((rec && rec.roles.length) ? rec.roles.join(", ") : "no roles"));
        }
    } catch (e) { console.error("[academy-charroles] command error:", e); }
});
console.log("[academy-charroles] Per-character roles ready.");

function adminOpen(player) {
    if (!adminCanUse(player)) {
        send(player, "academy:notice", { message: "Only Gamemasters and Admins can use the Admin Menu." });
        console.warn("[academy-admin] Refused the Admin Menu to " + nickname(player));
        return;
    }
    player.emit("academy:admin:open", JSON.stringify(adminData(player)));
}

Events.onClient("academy:admin:open-request", player => { try { adminOpen(player); } catch (e) { console.error("[academy-admin] OPEN ERROR:", e); } });

Events.onClient("academy:admin:refresh", player => {
    try {
        if (!adminCanUse(player)) { player.emit("academy:admin:close", "{}"); return; }
        player.emit("academy:admin:data", JSON.stringify(adminData(player)));
    } catch (e) { console.error("[academy-admin] REFRESH ERROR:", e); }
});

Events.onClient("academy:admin:apply", (player, raw) => {
    const reply = (ok, message, p) => player.emit("academy:admin:result", JSON.stringify({ ok, message, player: p || null }));
    try {
        if (!adminCanUse(player)) { reply(false, "You don't have access to the Admin Menu."); player.emit("academy:admin:close", "{}"); return; }
        const d = read(raw) || {};
        const acct = key(d.account);
        const by = key(nickname(player));
        const target = findOnline(acct);
        if (!acct || !target) { reply(false, "That player isn't connected any more."); return; }
        let wantRoles = Array.isArray(d.roles) ? d.roles.map(String) : [];
        // HEADMASTER_V1: only the character Daemon Hawthorn can be Headmaster
        if (wantRoles.includes("Headmaster") && !adminRolesOf(acct).includes("Headmaster") && !__hmIsDaemon(acct)) {
            wantRoles = wantRoles.filter(r => r !== "Headmaster");
            try { player.emit("academy:notice", JSON.stringify({ message: "Headmaster can only be given to Daemon Hawthorn." })); } catch (_) {}
        }
        const wantSpells = Array.isArray(d.spells) ? d.spells.map(String) : [];

        const before = adminRolesOf(acct);
        const after = adminSaveRoles(acct, wantRoles, by);
        const sp = adminSaveSpells(acct, wantSpells, by);

        // Apply straight away.
        try { applySpells(target); } catch (_) {}
        try { sendSchedule(target); } catch (_) {}
        if (target !== player) { try { sendTeachingData(player); } catch (_) {} }

        const gained = after.filter(r => !before.includes(r)), lost = before.filter(r => !after.includes(r));
        const name = characterName(target);
        const bits = [];
        if (gained.length) bits.push("+" + gained.join(", +"));
        if (lost.length) bits.push("-" + lost.join(", -"));
        if (sp.added.length) bits.push(sp.added.length + " spell" + (sp.added.length > 1 ? "s" : "") + " granted");
        if (sp.removed.length) bits.push(sp.removed.length + " spell" + (sp.removed.length > 1 ? "s" : "") + " revoked");
        reply(true, bits.length ? name + " updated: " + bits.join(" · ") + "." : "No changes to save.", adminPlayer(target, by));
        if (bits.length && target !== player) send(target, "academy:notice", { message: "A member of staff updated your roles and spells." });
        console.log("[academy-admin] " + by + " updated " + acct + ": roles [" + after.join(", ") + "], +" + sp.added.length + "/-" + sp.removed.length + " spells");
    } catch (e) {
        console.error("[academy-admin] APPLY ERROR:", e);
        reply(false, "Could not save. Check the server log.");
    }
});

Events.on("chatCommand", (player, message, command) => {
    if (String(command || "").toLowerCase() !== "admin") return;
    try { adminOpen(player); } catch (e) { console.error("[academy-admin] OPEN ERROR:", e); }
});

// Other resources can read roles.json, or listen for "academy:roles:changed" (account, JSON list of roles).
console.log("[academy-admin] Admin Menu ready (F6 or /admin) for Gamemasters and Admins.");

// ===== RE-SEND SPELLS ONCE THEY'RE REALLY IN THE GAME =====
// loadingFinished can come before the selection screen / creator, so the game misses it. Send again after they enter.
function resendSpells(nick) {
    const p = findOnline(nick);
    if (!p) return;
    [1500, 6000, 15000].forEach(ms => setTimeout(() => { try { if (p.connected !== false) applySpells(p); } catch (_) {} }, ms));
}
Events.on("academy:player:entered", nick => resendSpells(nick));
Events.on("academy:character:created", nick => resendSpells(nick));
Events.on("academy:alt:switch", nick => resendSpells(nick));


// ===== ADMIN MENU: MODERATION (warn / kick / ban) =====
// Stored in academy-ui/data/moderation.json. Bans match the account name AND every PC (hardware id) that account
// has joined from, so a banned player can't just come back under a new name on the same machine.
const MOD_FILE = path.join(DATA, "moderation.json");
let moderation = load(MOD_FILE, null);
if (!moderation || typeof moderation !== "object") moderation = {};
moderation.bans = moderation.bans || {};          // account -> { reason, by, at, until (ms or null), hwids: [] }
moderation.warnings = moderation.warnings || {};  // account -> [{ reason, by, at }]
moderation.seen = moderation.seen || {};          // account -> { hwids: [], steamId, discord, last }
moderation.log = moderation.log || [];
const saveModeration = () => { try { save(MOD_FILE, moderation); } catch (e) { console.error("[academy-admin] Could not save moderation:", e); } };
const modLog = (entry) => { moderation.log.unshift(Object.assign({ at: new Date().toISOString() }, entry)); moderation.log = moderation.log.slice(0, 500); };

function activeBan(acct) {
    const b = moderation.bans[acct];
    if (!b) return null;
    if (b.until && Date.now() > b.until) { delete moderation.bans[acct]; saveModeration(); return null; }
    return b;
}
function banText(b) {
    const until = b.until ? "until " + new Date(b.until).toUTCString().replace(/:\d\d GMT$/, " GMT") : "permanently";
    return "You are banned from The Academy " + until + ". Reason: " + (b.reason || "no reason given") + ". Appeal on our Discord.";
}

// Turn banned players away at the door.
Events.on("playerConnecting", (connection) => {
    try {
        const acct = key(connection.nickname);
        const hwid = String(connection.hardwareId || "");
        if (acct) {
            const s = moderation.seen[acct] = moderation.seen[acct] || { hwids: [] };
            if (hwid && !s.hwids.includes(hwid)) s.hwids = s.hwids.concat(hwid).slice(-10);
            if (connection.steamId) s.steamId = String(connection.steamId);
            if (connection.discordName) s.discord = String(connection.discordName);
            s.last = new Date().toISOString();
        }
        let ban = acct ? activeBan(acct) : null;
        let banned = acct;
        if (!ban && hwid) {
            for (const [a, b] of Object.entries(moderation.bans)) {
                if (Array.isArray(b.hwids) && b.hwids.includes(hwid) && activeBan(a)) { ban = b; banned = a; break; }
            }
        }
        saveModeration();
        if (ban) {
            console.log("[academy-admin] Refused banned player " + (connection.nickname || "?") + (banned !== acct ? " (same PC as banned " + banned + ")" : ""));
            connection.reject(banText(ban));
        }
    } catch (error) {
        console.error("[academy-admin] Ban check failed:", error);
    }
});

function modPlayerExtras(acct) {
    return { warnings: (moderation.warnings[acct] || []).slice(0, 20), banned: !!activeBan(acct) };
}
function modBanList() {
    return Object.entries(moderation.bans).filter(([a]) => activeBan(a))
        .map(([account, b]) => ({ account, reason: b.reason, by: b.by, at: b.at, until: b.until || null }))
        .sort((x, y) => String(y.at).localeCompare(String(x.at)));
}
function modSend(player, ok, message) {
    player.emit("academy:admin:result", JSON.stringify({ ok, message, player: null }));
    try { player.emit("academy:admin:data", JSON.stringify(adminData(player))); } catch (_) {}
}
// Who may be moderated: never yourself or the owner, and only the owner can act on other staff.
function modAllowed(actorAcct, targetAcct) {
    if (!targetAcct) return "Pick a player first.";
    if (targetAcct === actorAcct) return "You can't do that to yourself.";
    if (targetAcct === ADMIN_OWNER) return "The server owner can't be moderated.";
    if (adminRolesOf(targetAcct).some(r => ADMIN_STAFF.includes(r)) && actorAcct !== ADMIN_OWNER) return "Only the server owner can moderate other staff.";
    return null;
}

Events.onClient("academy:admin:moderate", (player, raw) => {
    try {
        if (!adminCanUse(player)) { modSend(player, false, "You don't have access to the Admin Menu."); return; }
        const d = read(raw) || {};
        const by = key(nickname(player));
        const acct = key(d.account);
        const action = String(d.action || "");
        const reason = String(d.reason || "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
        const refused = modAllowed(by, acct);
        if (refused) { modSend(player, false, refused); return; }
        const target = findOnline(acct);
        const name = target ? characterName(target) + " (" + acct + ")" : acct;

        if (action === "warn") {
            if (!reason) { modSend(player, false, "Give a reason for the warning."); return; }
            const list = moderation.warnings[acct] = moderation.warnings[acct] || [];
            list.unshift({ reason, by, at: new Date().toISOString() });
            modLog({ action: "warn", target: acct, by, reason }); saveModeration();
            if (target) {
                send(target, "academy:notice", { message: "WARNING from staff: " + reason });
                try { target.sendChat("[Staff Warning] " + reason + " (warning " + list.length + ")"); } catch (_) {}
                try { target.emit("academy:admin:warned", JSON.stringify({ reason, count: list.length })); } catch (_) {}
            }
            console.log("[academy-admin] " + by + " warned " + acct + ": " + reason);
            modSend(player, true, name + " warned (" + list.length + " warning" + (list.length === 1 ? "" : "s") + " total).");
            return;
        }
        if (action === "clearwarns") {
            delete moderation.warnings[acct];
            modLog({ action: "clearwarns", target: acct, by }); saveModeration();
            modSend(player, true, "Cleared " + name + "'s warnings.");
            return;
        }
        if (action === "kick") {
            if (!target) { modSend(player, false, "They aren't online."); return; }
            modLog({ action: "kick", target: acct, by, reason }); saveModeration();
            console.log("[academy-admin] " + by + " kicked " + acct + ": " + (reason || "-"));
            setTimeout(() => { try { target.kick("Kicked by staff" + (reason ? ": " + reason : ".")); } catch (e) { console.error("[academy-admin] Kick failed:", e); } }, 300);
            modSend(player, true, name + " was kicked.");
            return;
        }
        if (action === "ban") {
            if (!reason) { modSend(player, false, "Give a reason for the ban."); return; }
            const minutes = Number(d.minutes) || 0;   // 0 = permanent
            const hwids = ((moderation.seen[acct] || {}).hwids || []).slice();
            const ban = { reason, by, at: new Date().toISOString(), until: minutes > 0 ? Date.now() + minutes * 60000 : null, hwids };
            moderation.bans[acct] = ban;
            modLog({ action: "ban", target: acct, by, reason, minutes }); saveModeration();
            console.log("[academy-admin] " + by + " banned " + acct + " " + (minutes ? "for " + minutes + " min" : "permanently") + ": " + reason);
            if (target) setTimeout(() => { try { target.kick(banText(ban)); } catch (e) { console.error("[academy-admin] Kick failed:", e); } }, 300);
            modSend(player, true, name + " was banned " + (minutes ? "for " + modDuration(minutes) : "permanently") + ".");
            return;
        }
        if (action === "unban") {
            if (!moderation.bans[acct]) { modSend(player, false, acct + " isn't banned."); return; }
            delete moderation.bans[acct];
            modLog({ action: "unban", target: acct, by }); saveModeration();
            console.log("[academy-admin] " + by + " unbanned " + acct);
            modSend(player, true, acct + " was unbanned.");
            return;
        }
        modSend(player, false, "Unknown action.");
    } catch (error) {
        console.error("[academy-admin] MODERATE ERROR:", error);
        modSend(player, false, "That didn't work. Check the server log.");
    }
});
function modDuration(min) {
    if (min % 1440 === 0) return (min / 1440) + " day" + (min === 1440 ? "" : "s");
    if (min % 60 === 0) return (min / 60) + " hour" + (min === 60 ? "" : "s");
    return min + " minutes";
}

// Add warnings and bans to what the Admin Menu receives.
{
    const baseAdminPlayer = adminPlayer, baseAdminData = adminData;
    adminPlayer = function (p, viewer) { return Object.assign(baseAdminPlayer(p, viewer), modPlayerExtras(key(nickname(p)))); };
    adminData = function (player) { return Object.assign(baseAdminData(player), { bans: modBanList() }); };
}
console.log("[academy-admin] Moderation ready: " + modBanList().length + " active ban(s).");


// ===== WHITELIST (replaces the Discord bot) =====
// Anyone not on the whitelist is turned away at the connection screen with a personal code, e.g. "K7QM2P".
// Staff let them in from the Admin Menu (F6 -> WHITELIST) or with /whitelist <code or name>.
// Staff (Admin / Gamemaster) are always let in. Everyone who has played before was added on first start.
const WHITELIST_ENABLED = true;
const WL_FILE = path.join(DATA, "whitelist.json");
const WL_CODE_DAYS = 7;   // an unused code expires after this many days (they just get a new one)
const WL_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0/O or 1/I mix-ups

let whitelist = load(WL_FILE, null);
if (!whitelist || typeof whitelist !== "object" || !whitelist.allowed) {
    // First start: everyone who already plays here stays allowed.
    whitelist = { allowed: {}, pending: {} };
    const seed = new Set();
    try { const dir = path.join(__dirname, "..", "..", "academy-characters", "server", "data"); for (const f of fs.readdirSync(dir)) if (f.endsWith(".json")) seed.add(f.slice(0, -5)); } catch (_) {}
    for (const k of Object.keys(roles || {})) seed.add(k);
    for (const k of Object.keys(adminRoles || {})) seed.add(k);
    for (const k of Object.keys((moderation && moderation.seen) || {})) seed.add(k);
    for (const k of seed) if (k) whitelist.allowed[key(k)] = { by: "existing player", at: new Date().toISOString() };
    save(WL_FILE, whitelist);
    console.log("[academy-whitelist] Created the whitelist with " + Object.keys(whitelist.allowed).length + " existing player(s).");
}
whitelist.pending = whitelist.pending || {};
const saveWhitelist = () => { try { save(WL_FILE, whitelist); } catch (e) { console.error("[academy-whitelist] Could not save:", e); } };

function wlIsAllowed(acct) {
    if (!acct) return false;
    if (whitelist.allowed[acct]) return true;
    return acct === ADMIN_OWNER || adminRolesOf(acct).some(r => ADMIN_STAFF.includes(r));
}
function wlCodeFor(acct, hwid) {
    const now = Date.now(), ttl = WL_CODE_DAYS * 86400000;
    for (const [code, p] of Object.entries(whitelist.pending)) {
        if (now - Date.parse(p.at) > ttl) { delete whitelist.pending[code]; continue; }
        if (p.account === acct) { p.tries = (p.tries || 1) + 1; p.last = new Date().toISOString(); if (hwid) p.hwid = hwid; return code; }
    }
    let code;
    do { code = Array.from({ length: 6 }, () => WL_CHARS[Math.floor(Math.random() * WL_CHARS.length)]).join(""); } while (whitelist.pending[code]);
    whitelist.pending[code] = { account: acct, at: new Date().toISOString(), last: new Date().toISOString(), tries: 1, hwid: hwid || "" };
    return code;
}

Events.on("playerConnecting", async (connection) => {
    if (!WHITELIST_ENABLED) return;

    const acct = key(connection.nickname);

    try {
        // Existing bans are handled before Discord verification.
        if (acct && activeBan(acct)) return;

        // Verify the player's approved Discord application and Student role.
        const apiSecret = fs.readFileSync(
            "/opt/arcanemp/academy-whitelist-api.secret",
            "utf8"
        ).trim();

        const rawSteamId = String(connection.steamId || "").trim();
        const steamId = /^\d{17}$/.test(rawSteamId) ? rawSteamId : "";

        const response = await fetch("http://127.0.0.1:3100/check", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-api-secret": apiSecret
            },
            body: JSON.stringify({
                nickname: acct,
                steamId: steamId
            }),
            signal: AbortSignal.timeout(10000)
        });

        if (!response.ok) {
            console.error("[academy-discord-gate] API returned HTTP " + response.status);
            connection.reject(
                "Discord verification is temporarily unavailable. Please try connecting again shortly."
            );
            return;
        }

        const result = await response.json();

        if (result.approved !== true) {
            if (result.verificationCode) {
                connection.reject(
                    "Your game account is not linked to an approved Discord application.\n\n" +
                    "Your verification code is: " + result.verificationCode + "\n\n" +
                    "Join our Discord: https://discord.gg/9eAY3rQUQN\n" +
                    "Submit your application if you have not already. Once approved, " +
                    "ask a member of staff to link your game account using your code.\n" +
                    "You can then reconnect."
                );
            } else {
                connection.reject(
                    "You must be a member of our Discord server and have the Student role " +
                    "to connect.\n\nJoin our Discord: https://discord.gg/9eAY3rQUQN\n" +
                    "If you have already been approved, please contact staff."
                );
            }
            return;
        }

        console.log("[academy-discord-gate] Discord verification passed: " + (connection.nickname || "?"));

        // Keep the existing local staff whitelist approval system.
        if (wlIsAllowed(acct)) return;

        const code = wlCodeFor(acct, String(connection.hardwareId || ""));
        saveWhitelist();

        console.log("[academy-whitelist] Not locally whitelisted: " + (connection.nickname || "?") + " -> code " + code);

        connection.reject(
            "Your Discord verification has passed, but your game account still needs local whitelist approval. " +
            "Your whitelist code is: " + code +
            " Send this code to a member of staff on our Discord."
        );

    } catch (error) {
        console.error("[academy-discord-gate] Verification failed:", error);

        try {
            connection.reject(
                "Discord verification is temporarily unavailable. Please try connecting again shortly."
            );
        } catch (_) {}
    }
});

// Approve by code or account name. Returns a message.
function wlApprove(input, by) {
    const raw = String(input || "").trim();
    const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const viaCode = !!whitelist.pending[code];
    const acct = viaCode ? whitelist.pending[code].account : key(raw);
    if (!acct) return { ok: false, message: "Enter a whitelist code or an account name." };
    for (const [c, p] of Object.entries(whitelist.pending)) if (p.account === acct) delete whitelist.pending[c];
    if (whitelist.allowed[acct]) { saveWhitelist(); return { ok: true, message: acct + " is already whitelisted." }; }
    whitelist.allowed[acct] = { by, at: new Date().toISOString(), via: viaCode ? "code" : "name" };
    saveWhitelist();
    console.log("[academy-whitelist] " + by + " whitelisted " + acct);
    return { ok: true, message: acct + " is whitelisted. They can connect now." };
}
function wlRemove(acct, by) {
    acct = key(acct);
    if (!whitelist.allowed[acct]) return { ok: false, message: acct + " isn't on the whitelist." };
    delete whitelist.allowed[acct]; saveWhitelist();
    console.log("[academy-whitelist] " + by + " removed " + acct + " from the whitelist");
    return { ok: true, message: acct + " was removed from the whitelist." };
}
function wlDeny(code, by) {
    const c = String(code || "").toUpperCase();
    const p = whitelist.pending[c];
    if (!p) return { ok: false, message: "That code isn't waiting any more." };
    delete whitelist.pending[c]; saveWhitelist();
    console.log("[academy-whitelist] " + by + " dismissed the request from " + p.account);
    return { ok: true, message: "Dismissed " + p.account + "'s request." };
}
function wlData() {
    const ttl = WL_CODE_DAYS * 86400000, now = Date.now();
    return {
        enabled: WHITELIST_ENABLED,
        pending: Object.entries(whitelist.pending).filter(([, p]) => now - Date.parse(p.at) <= ttl)
            .map(([code, p]) => ({ code, account: p.account, at: p.at, last: p.last || p.at, tries: p.tries || 1 }))
            .sort((a, b) => String(b.last).localeCompare(String(a.last))),
        allowed: Object.entries(whitelist.allowed).map(([account, a]) => ({ account, by: a.by, at: a.at }))
            .sort((a, b) => a.account.localeCompare(b.account)),
    };
}

Events.onClient("academy:admin:whitelist", (player, raw) => {
    try {
        if (!adminCanUse(player)) { modSend(player, false, "You don't have access to the Admin Menu."); return; }
        const d = read(raw) || {};
        const by = key(nickname(player));
        const r = d.action === "approve" ? wlApprove(d.value, by)
            : d.action === "remove" ? wlRemove(d.value, by)
            : d.action === "deny" ? wlDeny(d.value, by)
            : { ok: false, message: "Unknown action." };
        modSend(player, r.ok, r.message);
    } catch (error) {
        console.error("[academy-whitelist] ACTION ERROR:", error);
        modSend(player, false, "That didn't work. Check the server log.");
    }
});

// Staff chat commands: /whitelist <code or name>   /unwhitelist <name>
Events.on("chatCommand", (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (cmd !== "whitelist" && cmd !== "unwhitelist") return;
    const say = (t) => { try { player.sendChat("[Whitelist] " + t); } catch (_) {} };
    if (!adminCanUse(player)) { say("Only Gamemasters and Admins can do that."); return; }
    const arg = String(message || "").trim().split(/\s+/).slice(1).join(" ");
    if (!arg) { const n = wlData().pending.length; say(n + " waiting. Use /whitelist <code> or open F6 -> WHITELIST."); return; }
    say((cmd === "whitelist" ? wlApprove(arg, key(nickname(player))) : wlRemove(arg, key(nickname(player)))).message);
});

{
    const baseAdminData2 = adminData;
    adminData = function (player) { return Object.assign(baseAdminData2(player), { whitelist: wlData() }); };
}
console.log("[academy-whitelist] " + (WHITELIST_ENABLED ? "On" : "OFF") + ": " + Object.keys(whitelist.allowed).length + " whitelisted, " + wlData().pending.length + " waiting.");

// ===== WL_WEB_V1: lets the web whitelist panel use this same whitelist =====
// The panel drops requests in /opt/arcanemp/whitelist-web/inbox; they run through wlApprove/wlRemove/wlDeny here,
// exactly like the F6 -> WHITELIST tab, and the answer goes to outbox. state.json is a live copy for the panel.
{
    const WLW_DIR = "/opt/arcanemp/whitelist-web";
    const WLW_IN = path.join(WLW_DIR, "inbox"), WLW_OUT = path.join(WLW_DIR, "outbox");
    const wlwWrite = (file, text) => { const tmp = file + ".tmp"; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); };
    const wlwTick = () => {
        try {
            if (!fs.existsSync(WLW_IN)) return;
            for (const f of fs.readdirSync(WLW_IN).sort()) {
                if (!/^[A-Za-z0-9_-]+\.json$/.test(f)) continue;
                const p = path.join(WLW_IN, f);
                let d = null;
                try { d = JSON.parse(fs.readFileSync(p, "utf8")); } catch (_) { d = null; }
                try { fs.unlinkSync(p); } catch (_) {}
                if (!d) continue;
                const by = "web:" + String(d.by || "staff").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 32);
                const v = String(d.value || "").slice(0, 64);
                let r;
                try {
                    r = d.action === "approve" ? wlApprove(v, by)
                      : d.action === "remove" ? wlRemove(v, by)
                      : d.action === "deny" ? wlDeny(v, by)
                      : { ok: false, message: "Unknown action." };
                } catch (e) { console.error("[academy-whitelist] web action failed:", e); r = { ok: false, message: "That didn't work. Check the server log." }; }
                try { wlwWrite(path.join(WLW_OUT, f), JSON.stringify(r)); } catch (_) {}
            }
            wlwWrite(path.join(WLW_DIR, "state.json"), JSON.stringify(Object.assign(wlData(), { at: Date.now() })));
        } catch (e) { /* panel not installed or folder not writable */ }
    };
    setInterval(wlwTick, 1000);
    console.log("[academy-whitelist] Web panel bridge on.");
}


// HEADMASTER_V1: is this account currently playing Daemon Hawthorn?
function __hmIsDaemon(acct) {
    try {
        const f = path.join(__dirname, "..", "..", "academy-characters", "server", "data", String(acct).toLowerCase().replace(/[^a-z0-9_-]/g, "") + ".json");
        const ch = JSON.parse(fs.readFileSync(f, "utf8"));
        return String(ch.first || "").trim().toLowerCase() === "daemon" && String(ch.last || "").trim().toLowerCase() === "hawthorn";
    } catch (_) { return false; }
}

// ===== LAUNCHER_STATUS_V1: tells The Academy RP launcher how many players are online =====
{
    const __lsFs = require("fs");
    const __lsTick = () => {
        try {
            const n = (PlayerManager.getAll() || []).length;
            const f = "/opt/arcanemp/whitelist-web/status.json";
            __lsFs.writeFileSync(f + ".tmp", JSON.stringify({ online: n, at: Date.now() }));
            __lsFs.renameSync(f + ".tmp", f);
        } catch (_) { /* panel folder missing */ }
    };
    setInterval(__lsTick, 15000); setTimeout(__lsTick, 3000);
}


// TIMETABLE_HUD_V1: pick up lessons booked on the ESC timetable without a restart.
try {
    const __ttFs = require("fs"), __ttPath = require("path");
    const __ttFile = __ttPath.join(__dirname, "..", "..", "academy-ui", "data", "lessons.json");
    const __ttReload = () => { try { const fresh = JSON.parse(__ttFs.readFileSync(__ttFile, "utf8")); if (Array.isArray(fresh) && Array.isArray(lessons)) lessons.splice(0, lessons.length, ...fresh); } catch (_) {} };
    Events.on("academy:lessons:changed", __ttReload);
    setInterval(__ttReload, 30000);
} catch (_) {}

// ===== LESSON_SPELLS_BRIDGE: academy-classwork asks for a spell to be granted after a class / passed practice =====
Events.on("academy:spells:grant", (student, spellId, teacher, lesson) => {
    try {
        const ok = grantSpell(String(student || ""), String(spellId || ""), String(teacher || ""), String(lesson || "Lesson"));
        console.log("[academy-management] Lesson spell " + spellId + " -> " + student + (ok ? " granted" : " (already known or not a valid spell)"));
    } catch (e) { console.error("[academy-management] Lesson spell grant failed: " + e.message); }
});
// ===== /LESSON_SPELLS_BRIDGE =====
