// academy-classwork: spell practice and exams.
//  Professors: /classwork opens the Professor's Desk.
//    - Spell Practice: after teaching a spell, switch on practice for that class (or chosen students).
//      Those students type /practice to do the spell-learning mini-game.
//    - Exams: write an exam for a course, open it, then mark and grade each student's paper.
//  Students: ESC > Student > Exams to sit open exams and see their grades.
"use strict";
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-classwork/server";
const RES = path.join(HERE, "..", "..");
const DATA = path.join(HERE, "..", "data");
const EXAMS_FILE = path.join(DATA, "exams.json");
const PRACTICE_FILE = path.join(DATA, "practice.json");
const UI_DATA = path.join(RES, "academy-ui", "data");
const MENU_DATA = path.join(RES, "academy-menu", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const OWNER = "reiss1892";
const GRADES = ["O", "E", "A", "P", "D", "T"];
const GRADE_NAMES = { O: "Outstanding", E: "Exceeds Expectations", A: "Acceptable", P: "Poor", D: "Dreadful", T: "Troll" };
const SPELL_NAMES = {
    Spell_Accio: "Accio", Spell_Alohomora: "Alohomora", Spell_Alohomora_L2: "Alohomora II", Spell_Alohomora_L3: "Alohomora III",
    Spell_Transformation: "Transformation", Spell_Oppugno: "Oppugno", Spell_ArrestoMomentum: "Arresto Momentum", Spell_AvadaKedavra: "Avada Kedavra",
    Spell_Expulso: "Expulso", Spell_Confringo: "Confringo", Spell_Crucio: "Crucio", Spell_Conjuration: "Conjuration", Spell_Depulso: "Depulso",
    Spell_Descendo: "Descendo", Spell_Diffindo: "Diffindo", Spell_Disillusionment: "Disillusionment", Spell_Vanishment: "Vanishment",
    Spell_Expelliarmus: "Expelliarmus", Spell_FiendFyre: "Fiendfyre", Spell_Flipendo: "Flipendo", Spell_Glacius: "Glacius", Spell_Imperius: "Imperio",
    Spell_Incendio: "Incendio", Spell_Levioso: "Levioso", Spell_Lumos: "Lumos", Spell_Petrificus: "Petrificus Totalus", Spell_Protego: "Protego",
    Spell_Reparo: "Reparo", Spell_Revelio: "Revelio", Spell_Stupefy: "Stupefy", Spell_TransformationOverland: "Transformation (Overland)",
    Spell_Wingardium: "Wingardium Leviosa",   // MODSPELLS_V1
    Spell_Tarantallegra: "Tarantallegra",
    Spell_Aguamenti: "Aguamenti",
    Spell_Obliviate: "Obliviate",
    Spell_Apparition: "Apparition",
    Spell_ProtegoDiabolica: "Protego Diabolica",
    Spell_ProtegoMaxima: "Protego Maxima",
    Spell_Avis: "Avis",
    Spell_CallTheDeath: "Call the Death",
    Spell_Morsmordre: "Morsmordre",
};

const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-classwork] save failed " + f + ": " + e.message); } }
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const findOnline = (n) => online().find(p => key(p.nickname) === key(n)) || null;
function send(p, ev, data) { try { p.emit(ev, JSON.stringify(data)); } catch (_) {} }
function say(p, t) { try { p.emit("academy:chat:local", "[Classwork] " + t); } catch (_) {} }
function charName(nick) { const c = readJson(path.join(CHAR_DIR, fileKey(nick) + ".json"), null) || {}; return [c.first, c.last].filter(Boolean).join(" ") || nick; }
function yearOf(nick) { const y = Number((readJson(path.join(MENU_DATA, "years.json"), {}) || {})[key(nick)]); return y >= 1 && y <= 7 ? y : null; }
function isProfessor(p) {
    const k = key(p.nickname);
    if (k === OWNER) return true;
    const legacy = (readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k];
    if (["admin", "headprofessor", "professor"].includes(legacy)) return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(admin|professor|head ?professor|headmaster)$/i.test(r)));
}
function courses() {
    const set = new Set();
    (readJson(path.join(UI_DATA, "lessons.json"), []) || []).forEach(l => { if (l && l.subject) set.add(String(l.subject).replace(/\s*-\s*\d+.*$/, "").trim()); });
    const cur = (readJson(path.join(MENU_DATA, "curriculum.json"), {}) || {}).years || {};
    Object.values(cur).forEach(list => (list || []).forEach(s => s && s.subject && set.add(s.subject)));
    set.add("Magical Theory");   // MC_EXAMS_V1
    return [...set].filter(Boolean).sort();
}
function lessons() { return (readJson(path.join(UI_DATA, "lessons.json"), []) || []).filter(l => l && l.id); }

// =====================================================================
// SPELL PRACTICE
// =====================================================================
const practice = Object.assign({ pending: {}, done: [] }, readJson(PRACTICE_FILE, {}));
const savePractice = () => writeJson(PRACTICE_FILE, practice);
function recentTeaching() {
    const t = readJson(path.join(UI_DATA, "teaching.json"), {}) || {};
    const groups = new Map();
    (t.history || []).slice(0, 200).forEach(h => {
        if (!h || !h.spell) return;
        const day = String(h.time || "").slice(0, 10);
        const g = h.spell + "|" + (h.lesson || "") + "|" + day;
        if (!groups.has(g)) groups.set(g, { spell: h.spell, spellName: SPELL_NAMES[h.spell] || h.spell, lesson: h.lesson || "", day, time: h.time, students: [] });
        const gg = groups.get(g); if (!gg.students.includes(key(h.student))) gg.students.push(key(h.student));
    });
    return [...groups.values()].slice(0, 25).map(g => Object.assign(g, { names: g.students.map(charName) }));
}
function enablePractice(prof, spell, students, lesson) {
    let n = 0;
    students.map(key).filter(Boolean).forEach(s => {
        const list = practice.pending[s] = (practice.pending[s] || []).filter(x => x.spell !== spell);
        list.push({ spell, name: SPELL_NAMES[spell] || spell, by: charName(prof.nickname), byNick: key(prof.nickname), lesson: lesson || "", at: new Date().toISOString() });
        n++;
        const p = findOnline(s); if (p) say(p, charName(prof.nickname) + " has opened spell practice for " + (SPELL_NAMES[spell] || spell) + ". Type /practice to begin.");
    });
    savePractice();
    return n;
}
function openPractice(player) {
    const list = practice.pending[key(player.nickname)] || [];
    if (!list.length) { say(player, "You have no spell practice waiting. Your professor turns it on after a lesson."); return; }
    send(player, "academy:classwork:practice", { spells: list.map(x => ({ spell: x.spell, name: x.name, by: x.by })) });
}
Events.onClient("academy:classwork:practice:done", (player, raw) => {
    const d = parse(raw), k = key(player.nickname);
    const list = practice.pending[k] || [], item = list.find(x => x.spell === d.spell);
    if (!item) return;
    const score = Math.max(0, Math.min(100, Math.round(Number(d.score) || 0)));
    practice.done.unshift({ student: k, spell: item.spell, by: item.byNick, at: new Date().toISOString(), score, passed: score >= LS_PASS });
    practice.done = practice.done.slice(0, 500);
    const prof = findOnline(item.byNick);
    if (score < LS_PASS) {
        savePractice();
        say(player, "Not quite: " + score + "%. You need " + LS_PASS + "% to learn " + item.name + ". Type /practice to try again.");
        if (prof) say(prof, charName(k) + " scored " + score + "% practising " + item.name + " (needs " + LS_PASS + "%).");
        return;
    }
    practice.pending[k] = list.filter(x => x !== item);
    if (!practice.pending[k].length) delete practice.pending[k];
    savePractice();
    lsGrant(k, item.spell, item.byNick, item.lesson || "Spell practice");
    say(player, "Well done! You've learned " + item.name + ". It's now in your spell book.");
    if (prof) say(prof, charName(k) + " passed " + item.name + " practice (" + score + "%) and learned the spell.");
});

// =====================================================================
// EXAMS
// =====================================================================
const db = Object.assign({ exams: [], subs: {} }, readJson(EXAMS_FILE, {}));
const saveExams = () => writeJson(EXAMS_FILE, db);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
// A question is { q } (written answer) or { q, type: "mc", options: [...], correct: index|null } (multiple choice).
function normQ(q) {
    if (typeof q === "string") { const t = clean(q, 600); return t ? { q: t } : null; }
    if (!q || typeof q !== "object") return null;
    const t = clean(q.q, 600); if (!t) return null;
    if (q.type !== "mc") return { q: t };
    const raw = Array.isArray(q.options) ? q.options.slice(0, 6) : [];
    const keep = [], map = {};
    raw.forEach((o, i) => { const v = clean(o, 200); if (v) { map[i] = keep.length; keep.push(v); } });
    const c = Number(q.correct);
    return { q: t, type: "mc", options: keep, correct: Number.isInteger(c) && map[c] !== undefined ? map[c] : null };
}

function examFor(nick) {
    const k = key(nick), y = yearOf(k);
    return db.exams.filter(e => !e.deleted && (e.open || (db.subs[e.id] || {})[k]) && (!e.year || e.year === y || (db.subs[e.id] || {})[k]));
}
function studentView(nick) {
    const k = key(nick);
    const exams = examFor(k).map(e => {
        const s = (db.subs[e.id] || {})[k];
        return {
            id: e.id, course: e.course, title: e.title, year: e.year || null, open: !!e.open, by: e.byName,
            questions: s ? [] : e.questions.map(q => q.type === "mc" ? { q: q.q, type: "mc", options: q.options } : { q: q.q }),
            status: !s ? (e.open ? "open" : "closed") : s.grade ? "graded" : "submitted",
            grade: s && s.grade ? s.grade : null, gradeName: s && s.grade ? GRADE_NAMES[s.grade] : null,
            comment: s && s.grade ? s.comment || "" : "", submittedAt: s ? s.at : null,
        };
    });
    // every graded result, newest first
    return { exams, grades: exams.filter(x => x.grade).map(x => ({ course: x.course, title: x.title, grade: x.grade, gradeName: x.gradeName })) };
}
function pushStudent(p) { if (p) send(p, "academy:exams:mine", studentView(p.nickname)); }
Events.onClient("academy:exams:request", (player) => pushStudent(player));
Events.onClient("academy:exams:submit", (player, raw) => {
    const d = parse(raw), k = key(player.nickname);
    const e = db.exams.find(x => x.id === d.id && !x.deleted);
    if (!e || !e.open) { say(player, "That exam isn't open any more."); pushStudent(player); return; }
    if (e.year && e.year !== yearOf(k)) { say(player, "That exam is for another year."); return; }
    db.subs[e.id] = db.subs[e.id] || {};
    if (db.subs[e.id][k]) { say(player, "You've already handed in this exam."); pushStudent(player); return; }
    const answers = (Array.isArray(d.answers) ? d.answers : []).slice(0, e.questions.length).map(a => clean(a, 4000));
    let mcR = 0, mcT = 0;
    e.questions.forEach((q, i) => { if (q.type === "mc" && Number.isInteger(q.correct)) { mcT++; if (String(answers[i]) === String(q.correct)) mcR++; } });
    db.subs[e.id][k] = Object.assign({ answers, at: new Date().toISOString(), name: charName(k) }, mcT ? { mc: { right: mcR, total: mcT } } : {});
    saveExams();
    say(player, "Your " + e.course + " exam has been handed in. Your professor will mark it.");
    pushStudent(player);
    const prof = findOnline(e.by); if (prof) { say(prof, charName(k) + " handed in " + e.title + "."); pushDesk(prof); }
});

// =====================================================================
// PROFESSOR'S DESK
// =====================================================================
function deskData() {
    return {
        courses: courses(),
        lessons: lessons().map(l => ({ id: l.id, subject: l.subject, students: (l.students || []).map(key), names: (l.students || []).map(charName) })),
        spells: Object.keys(SPELL_NAMES).map(id => ({ id, name: SPELL_NAMES[id] })),
        teaching: recentTeaching(),
        pending: Object.keys(practice.pending).map(s => ({ student: s, name: charName(s), spells: practice.pending[s].map(x => x.name) })),
        done: practice.done.slice(0, 15).map(x => ({ name: charName(x.student), spell: SPELL_NAMES[x.spell] || x.spell, at: x.at, score: x.score })),
        online: online().map(p => ({ nick: key(p.nickname), name: charName(p.nickname), year: yearOf(p.nickname) })),
        exams: db.exams.filter(e => !e.deleted).map(e => {
            const subs = db.subs[e.id] || {};
            return Object.assign({}, e, {
                papers: Object.keys(subs).map(n => ({ nick: n, name: subs[n].name || charName(n), at: subs[n].at, answers: subs[n].answers, grade: subs[n].grade || null, comment: subs[n].comment || "" })),
            });
        }),
        grades: GRADES.map(g => ({ g, name: GRADE_NAMES[g] })),
    };
}
function pushDesk(p) { if (p && isProfessor(p)) send(p, "academy:classwork:desk", deskData()); }
Events.onClient("academy:classwork:desk:request", (player) => pushDesk(player));

Events.onClient("academy:classwork:desk:action", (player, raw) => {
    if (!isProfessor(player)) return;
    const d = parse(raw), me = key(player.nickname);
    const reply = (msg) => { send(player, "academy:classwork:notice", { message: msg }); pushDesk(player); };
    switch (d.action) {
        case "practice": {
            const spell = String(d.spell || "");
            if (!SPELL_NAMES[spell]) return reply("Choose a spell.");
            const students = Array.isArray(d.students) ? d.students : [];
            if (!students.length) return reply("Choose at least one student.");
            const n = enablePractice(player, spell, students, clean(d.lesson, 60));
            return reply("Practice for " + SPELL_NAMES[spell] + " switched on for " + n + " student" + (n === 1 ? "" : "s") + ". They type /practice.");
        }
        case "practice:cancel": {
            const s = key(d.student);
            if (practice.pending[s]) { delete practice.pending[s]; savePractice(); }
            return reply("Practice cleared for " + charName(s) + ".");
        }
        case "exam:save": {
            const course = clean(d.course, 60), title = clean(d.title, 80);
            const questions = (Array.isArray(d.questions) ? d.questions : []).map(normQ).filter(Boolean).slice(0, 30);
            const thin = questions.findIndex(q => q.type === "mc" && q.options.length < 2);
            if (thin >= 0) return reply("Question " + (thin + 1) + " is multiple choice, so it needs at least two answers.");
            if (!course) return reply("Choose a course.");
            if (!questions.length) return reply("Add at least one question.");
            const year = Number(d.year) >= 1 && Number(d.year) <= 7 ? Number(d.year) : null;
            let e = d.id ? db.exams.find(x => x.id === d.id && !x.deleted) : null;
            if (e && Object.keys(db.subs[e.id] || {}).length && JSON.stringify(e.questions) !== JSON.stringify(questions)) return reply("Students have already handed this exam in, so its questions can't change. Make a new exam instead.");
            if (!e) { e = { id: newId(), by: me, byName: charName(me), created: new Date().toISOString(), open: false }; db.exams.unshift(e); }
            Object.assign(e, { course, title: title || course + " Exam", year, questions });
            saveExams();
            return reply("Exam saved: " + e.title + ". Press Open when you want students to sit it.");
        }
        case "exam:open": case "exam:close": {
            const e = db.exams.find(x => x.id === d.id && !x.deleted); if (!e) return reply("Exam not found.");
            e.open = d.action === "exam:open"; saveExams();
            online().forEach(p => {
                if (!e.open) return pushStudent(p);
                if (!e.year || yearOf(p.nickname) === e.year) { say(p, "The " + e.course + " exam is now open. Press ESC > Student > Exams to sit it."); pushStudent(p); }
            });
            return reply(e.title + (e.open ? " is now OPEN for students." : " is now closed."));
        }
        case "exam:delete": {
            const e = db.exams.find(x => x.id === d.id); if (!e) return reply("Exam not found.");
            e.deleted = true; e.open = false; saveExams(); online().forEach(pushStudent);
            return reply(e.title + " deleted.");
        }
        case "exam:grade": {
            const e = db.exams.find(x => x.id === d.id && !x.deleted); if (!e) return reply("Exam not found.");
            const s = (db.subs[e.id] || {})[key(d.student)]; if (!s) return reply("That paper wasn't found.");
            const g = String(d.grade || "").toUpperCase(); if (!GRADES.includes(g)) return reply("Pick a grade.");
            Object.assign(s, { grade: g, comment: clean(d.comment, 600), gradedBy: me, gradedAt: new Date().toISOString() });
            saveExams();
            const st = findOnline(d.student); if (st) { say(st, "Your " + e.course + " exam has been marked: " + GRADE_NAMES[g] + " (" + g + "). See ESC > Student > Exams."); pushStudent(st); }
            return reply(charName(d.student) + " given " + GRADE_NAMES[g] + " for " + e.title + ".");
        }
    }
});

// =====================================================================
// commands
// =====================================================================
Events.on("chatCommand", (player, message, command) => {
    const c = key(command).replace(/^\//, "");
    if (c === "practice") { openPractice(player); return; }
    if (c === "classwork" || c === "desk") {
        if (!isProfessor(player)) { say(player, "Only professors can open the Professor's Desk."); return; }
        send(player, "academy:classwork:desk:open", {}); pushDesk(player); return;
    }
});
Events.on("loadingFinished", (player) => setTimeout(() => {
    const list = practice.pending[key(player.nickname)] || [];
    if (list.length) say(player, "You have spell practice waiting (" + list.map(x => x.name).join(", ") + "). Type /practice.");
}, 8000));

console.log("[academy-classwork] Ready: " + db.exams.filter(e => !e.deleted).length + " exam(s), " + Object.keys(practice.pending).length + " student(s) with practice waiting.");

// =====================================================================
// CLASS SESSIONS (CLASS_SESSIONS_V1): live attendance, curriculum progress, tests, grades, duel switch
// =====================================================================
const CS_SESS_FILE = path.join(DATA, "sessions.json");
const CS_ATT_FILE = path.join(DATA, "attendance.json");
const CS_PROG_FILE = path.join(DATA, "progress.json");
const CS_GRADES_FILE = path.join(DATA, "grades.json");
const CS_DUEL_FILE = path.join(DATA, "duelstate.json");
const CS_CLASSES_FILE = path.join(UI_DATA, "curriculum-classes.json");
const CS_FRACTION = 0.5;       // a student must attend at least half of the class, whatever its length
const CS_RADIUS = 2500;        // cm: 25 m around the professor counts as being in the class
const CS_TICK_MS = 3000;
const CS_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

let csSess = readJson(CS_SESS_FILE, {});
if (!csSess || typeof csSess !== "object" || Array.isArray(csSess)) csSess = {};
if (!csSess.sessions || typeof csSess.sessions !== "object") csSess.sessions = {};
let csAtt = readJson(CS_ATT_FILE, []); if (!Array.isArray(csAtt)) csAtt = [];
let csProg = readJson(CS_PROG_FILE, {}); if (!csProg || typeof csProg !== "object" || Array.isArray(csProg)) csProg = {};
let csGrades = readJson(CS_GRADES_FILE, []); if (!Array.isArray(csGrades)) csGrades = [];
const csSaveSess = () => writeJson(CS_SESS_FILE, csSess);
const csSaveAtt = () => { if (csAtt.length > 5000) csAtt.length = 5000; writeJson(CS_ATT_FILE, csAtt); };
const csSaveProg = () => writeJson(CS_PROG_FILE, csProg);
const csSaveGrades = () => { if (csGrades.length > 5000) csGrades.length = 5000; writeJson(CS_GRADES_FILE, csGrades); };
const csHhmm = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
const csMins = (sec) => Math.round(sec / 6) / 10;
const csPct = (r, total) => total > 0 ? Math.min(1, r.seconds / total) : 0;
const csGradeFromPct = (p) => p >= 90 ? "O" : p >= 75 ? "E" : p >= 55 ? "A" : p >= 40 ? "P" : p >= 20 ? "D" : "T";
const csClasses = () => { const l = readJson(CS_CLASSES_FILE, []); return Array.isArray(l) ? l : []; };

function csHead(p) {
    const k = key(p.nickname);
    if (k === OWNER) return true;
    const legacy = (readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k];
    if (legacy === "admin" || legacy === "headprofessor") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => /^(admin|gamemaster|headmaster|head ?professor)$/i.test(r)));
}
function csTeaches(p, subject) {
    if (csHead(p)) return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[key(p.nickname)];
    const rs = e && Array.isArray(e.roles) ? e.roles : [];
    return rs.some(r => key(r) === key(subject) + " professor");
}
function csLessons(p) {
    if (!isProfessor(p)) return [];
    const me = key(p.nickname), head = csHead(p);
    return lessons().filter(l => (head || key(l.professor) === me || key(l.createdBy) === me) && csTeaches(p, l.subject));
}
function csIsStudent(p) {
    if (isProfessor(p)) return false;
    const occ = (readJson(path.join(MENU_DATA, "occupations.json"), {}) || {})[key(p.nickname)];
    return !occ || /^student$/i.test(String(occ));
}
function csLabel(l) {
    return (l.title ? l.title + " - " + l.subject : l.subject) + " (" + (l.days || []).map(d => CS_DAYS[Number(d)]).join("/") + " " + csHhmm(l.startMinute) + ", " + l.duration + " min)";
}
function csHasTest(l) { const e = l && l.material && l.material.exam; return !!(e && e.enabled && Array.isArray(e.questions) && e.questions.length); }

function csWriteDuel() {
    writeJson(CS_DUEL_FILE, Object.values(csSess.sessions).filter(s => s.status === "active" && !s.duel).map(s => ({ prof: s.prof, radius: s.radius, since: s.startedAt })));
}
function csOut(r, now) {
    if (!r.inRange) return;
    r.inRange = false;
    if (r.log.length < 60) r.log.push({ t: "leave", at: now });
}
function csTick() {
    const act = Object.values(csSess.sessions).filter(s => s.status === "active");
    if (!act.length) return;
    const now = Date.now(), players = online();
    const stud = new Map(players.map(p => [p.id, csIsStudent(p)]));
    act.forEach(s => {
        const dt = Math.min(Math.max(now - (s.lastTick || now), 0), 15000) / 1000;
        s.lastTick = now;
        const prof = players.find(p => key(p.nickname) === s.prof);
        const pp = prof && prof.position;
        const near = new Set();
        if (pp) {
            s.activeSeconds += dt;
            players.forEach(p => {
                if (key(p.nickname) === s.prof || !stud.get(p.id)) return;
                const q = p.position; if (!q) return;
                if (Math.hypot(q.x - pp.x, q.y - pp.y, q.z - pp.z) <= s.radius) near.add(key(p.nickname));
            });
        }
        near.forEach(k => {
            let r = s.students[k];
            if (!r) r = s.students[k] = { nick: k, name: charName(k), seconds: 0, joins: 0, inRange: false, firstSeen: null, lastSeen: null, log: [] };
            r.seconds += dt; r.lastSeen = now;
            if (!r.inRange) { r.inRange = true; r.joins++; if (!r.firstSeen) r.firstSeen = now; if (r.log.length < 60) r.log.push({ t: "join", at: now }); }
        });
        Object.keys(s.students).forEach(k => { if (!near.has(k)) csOut(s.students[k], now); });
    });
    csSaveSess();
}
const csTimer = setInterval(csTick, CS_TICK_MS);
Events.on("resourceStop", (name) => { if (name === "academy-classwork") clearInterval(csTimer); });

function csTestOf(s) { return db.exams.find(e => e.sessionId === s.id && !e.deleted) || null; }
function csTestView(s) {
    const e = csTestOf(s);
    if (!e) return null;
    const subs = db.subs[e.id] || {};
    return {
        examId: e.id, title: e.title, open: !!e.open, passMark: e.passMark || 0, questions: e.questions.length,
        papers: Object.keys(subs).map(n => {
            const sb = subs[n], mc = sb.mc || null;
            const pct = mc && mc.total ? Math.round(100 * mc.right / mc.total) : null;
            return { nick: n, name: sb.name || charName(n), at: sb.at, right: mc ? mc.right : null, total: mc ? mc.total : null, percent: pct, passed: pct == null ? null : pct >= (e.passMark || 0), suggested: pct == null ? null : csGradeFromPct(pct) };
        })
    };
}
function csView(s) {
    if (!s) return null;
    const total = s.status === "active" ? s.activeSeconds : (s.total || 0);
    const order = s.order || Object.keys(s.students).sort((a, b) => String(s.students[a].name).localeCompare(String(s.students[b].name)));
    return {
        id: s.id, status: s.status, subject: s.subject, title: s.title, classId: s.classId, lessonId: s.lessonId,
        startedAt: s.startedAt, endedAt: s.endedAt || null, scheduledMinutes: s.scheduledMinutes,
        totalSeconds: Math.round(total), requiredSeconds: Math.round(total * CS_FRACTION),
        duel: !!s.duel, radius: s.radius, hasTest: !!s.hasTest, test: csTestView(s),
        grades: csGrades.filter(g => g.sessionId === s.id).map(g => ({ nick: g.student, grade: g.grade, score: g.score })),
        students: order.map((k, i) => {
            const r = s.students[k]; if (!r) return null;
            const pct = csPct(r, total);
            return { n: i + 1, nick: k, name: r.name, seconds: Math.round(r.seconds), minutes: csMins(r.seconds), percent: Math.round(pct * 100),
                qualifies: s.status === "active" ? pct >= CS_FRACTION : !!r.qualifies, inClass: !!r.inRange, joins: r.joins, mark: r.mark || null };
        }).filter(Boolean)
    };
}
function csPush(p) {
    if (!p || !isProfessor(p)) return;
    const me = key(p.nickname);
    send(p, "academy:class:data", {
        lessons: csLessons(p).map(l => ({ id: l.id, subject: l.subject, title: l.title || "", label: csLabel(l), classId: (l.material && l.material.classId) || null, hasTest: csHasTest(l) })),
        session: csView(csSess.sessions[me]),
        ls: lsPanel(p, csSess.sessions[me]),
        history: csAtt.filter(a => a.prof === me).slice(0, 15).map(a => ({ id: a.id, subject: a.subject, title: a.title, endedAt: a.endedAt, present: a.students.filter(x => x.present).length, total: a.students.length }))
    });
}

function csStart(p, lessonId) {
    const me = key(p.nickname), cur = csSess.sessions[me];
    if (cur && cur.status === "active") return { ok: false, msg: "You already have a class running. End it first." };
    if (cur && cur.status === "ended") return { ok: false, msg: "Submit attendance for your last class first." };
    const l = csLessons(p).find(x => x.id === lessonId);
    if (!l) return { ok: false, msg: "That lesson isn't one you can run." };
    const m = l.material || {};
    csSess.sessions[me] = {
        id: "cs-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), status: "active", prof: me, profName: charName(me),
        lessonId: l.id, subject: l.subject, title: l.title || l.subject, classId: m.classId || null, years: Array.isArray(m.years) ? m.years : null,
        scheduledMinutes: l.duration, hasTest: csHasTest(l), startedAt: Date.now(), lastTick: Date.now(), activeSeconds: 0, duel: true, radius: CS_RADIUS, students: {}
    };
    lsDefaultSpell(csSess.sessions[me]);
    csSaveSess(); csWriteDuel();
    return { ok: true, msg: "Class started: " + (l.title || l.subject) + ". Students within " + (CS_RADIUS / 100) + " m of you are counted." };
}
function csCloseTests(s) {
    let changed = false;
    db.exams.forEach(e => { if (e.sessionId === s.id && e.open) { e.open = false; changed = true; } });
    if (changed) { saveExams(); online().forEach(pushStudent); }
}
function csEnd(p) {
    const me = key(p.nickname), s = csSess.sessions[me];
    if (!s || s.status !== "active") return { ok: false, msg: "You have no class running." };
    csTick();
    const now = Date.now();
    Object.values(s.students).forEach(r => csOut(r, now));
    s.status = "ended"; s.endedAt = now; s.total = s.activeSeconds;
    const roster = Object.values(s.students).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    roster.forEach(r => { r.qualifies = s.total > 0 && r.seconds >= s.total * CS_FRACTION - 0.001; r.mark = null; });
    s.order = roster.map(r => r.nick);
    csCloseTests(s);
    csSaveSess(); csWriteDuel();
    roster.forEach(r => { const sp = findOnline(r.nick); if (sp) say(sp, "Your " + s.subject + " class has ended. Your professor will now take attendance."); });
    return { ok: true, msg: "Class ended. Review attendance, mark each student, then submit." };
}
function csMark(p, targets, present) {
    const s = csSess.sessions[key(p.nickname)];
    if (!s || s.status !== "ended") return { ok: false, msg: "End your class first, then mark attendance." };
    const done = [], refused = [];
    targets.forEach(t => {
        const nick = /^\d+$/.test(String(t)) ? s.order[Number(t) - 1] : key(t);
        const r = nick && s.students[nick];
        if (!r) { refused.push(String(t) + " (not found)"); return; }
        if (present && !r.qualifies) { refused.push(r.name + " (under 50%, cannot be marked present)"); return; }
        r.mark = present ? "present" : "absent"; done.push(r.name);
    });
    csSaveSess();
    return { ok: done.length > 0, msg: (done.length ? "Marked " + (present ? "present" : "absent") + ": " + done.join(", ") + ". " : "") + (refused.length ? "Not marked: " + refused.join("; ") + "." : "") };
}
function csSubmit(p) {
    const me = key(p.nickname), s = csSess.sessions[me];
    if (!s || s.status !== "ended") return { ok: false, msg: "You have no finished class waiting for attendance." };
    const un = s.order.map(k => s.students[k]).filter(r => r && !r.mark);
    if (un.length) return { ok: false, msg: "Mark every student present or absent first. Still unmarked: " + un.map(r => r.name).join(", ") + "." };
    if (csAtt.some(a => a.id === s.id)) { delete csSess.sessions[me]; csSaveSess(); return { ok: false, msg: "Attendance for this class was already submitted." }; }
    const nowIso = new Date().toISOString(), credited = [], skipped = [];
    const students = s.order.map(k => s.students[k]).filter(Boolean).map(r => {
        const present = r.mark === "present";
        let credit = false;
        if (present && s.classId) {
            const y = yearOf(r.nick) || 1;
            if (Array.isArray(s.years) && s.years.length && !s.years.includes(y)) skipped.push(r.name);
            else {
                credit = true;
                csProg[r.nick] = csProg[r.nick] || {};
                if (!csProg[r.nick][s.classId]) csProg[r.nick][s.classId] = { at: nowIso, sessionId: s.id, lessonId: s.lessonId, subject: s.subject, title: s.title, by: s.prof };
                credited.push(r.nick);
            }
        }
        return { nick: r.nick, name: r.name, seconds: Math.round(r.seconds), percent: Math.round(csPct(r, s.total) * 100), qualifies: !!r.qualifies, present, credited: credit, joins: r.joins, log: r.log };
    });
    csSaveProg();
    csAtt.unshift({ id: s.id, lessonId: s.lessonId, classId: s.classId, subject: s.subject, title: s.title, prof: s.prof, profName: s.profName,
        startedAt: s.startedAt, endedAt: s.endedAt, submittedAt: nowIso, totalSeconds: Math.round(s.total), requiredSeconds: Math.round(s.total * CS_FRACTION), students });
    csSaveAtt();
    const lsNote = lsAfterAttendance(s, students);
    delete csSess.sessions[me]; csSaveSess(); csWriteDuel();
    students.forEach(r => {
        const sp = findOnline(r.nick); if (!sp) return;
        if (r.credited) say(sp, "You were marked present. " + s.title + " has been ticked off in your Curriculum.");
        else if (!r.present) say(sp, "You were marked absent for " + s.title + ". You will need to retake this class.");
        csPushStudent(sp);
    });
    return { ok: true, msg: "Attendance submitted. " + lsNote + credited.length + " student(s) ticked off" + (s.classId ? "" : " (this lesson has no reusable class, so nothing to tick)") + "." + (skipped.length ? " Not in this class's years: " + skipped.join(", ") + "." : "") };
}
function csDuel(p, on) {
    const s = csSess.sessions[key(p.nickname)];
    if (!s || s.status !== "active") return { ok: false, msg: "You have no class running." };
    s.duel = !!on; csSaveSess(); csWriteDuel();
    Object.values(s.students).forEach(r => { if (r.inRange) { const sp = findOnline(r.nick); if (sp) say(sp, "Dueling is now " + (on ? "ON" : "OFF") + " in this class."); } });
    return { ok: true, msg: "Dueling is " + (on ? "ON" : "OFF") + " for this class." };
}
function csTestOpen(p) {
    const s = csSess.sessions[key(p.nickname)];
    if (!s || s.status !== "active") return { ok: false, msg: "Start a class first. Tests can only be opened during a lesson." };
    const l = lessons().find(x => x.id === s.lessonId);
    const ex = l && l.material && l.material.exam;
    if (!csHasTest(l)) return { ok: false, msg: "This class has no end-of-lesson test." };
    let e = csTestOf(s);
    if (!e) {
        const questions = ex.questions.map(q => ({ q: clean(q.q, 600), type: "mc", options: (q.options || []).map(o => clean(o, 200)).filter(Boolean), correct: Number(q.answer) }))
            .filter(q => q.q && q.options.length >= 2 && Number.isInteger(q.correct) && q.correct < q.options.length);
        if (!questions.length) return { ok: false, msg: "The test has no usable questions." };
        e = { id: newId(), by: s.prof, byName: s.profName, created: new Date().toISOString(), open: false, course: s.subject, title: clean(s.title + " - Test", 80), year: null, questions, sessionId: s.id, classId: s.classId, passMark: Number(ex.passMark) || 0 };
        db.exams.unshift(e);
    }
    if (e.open) return { ok: false, msg: "The test is already open." };
    e.open = true; saveExams();
    Object.values(s.students).forEach(r => { if (r.inRange) { const sp = findOnline(r.nick); if (sp) { say(sp, "A test is open. Press ESC > Student > Exams to sit it."); pushStudent(sp); } } });
    return { ok: true, msg: "Test opened: " + e.title + ". Students sit it in ESC > Student > Exams. It closes when you end the class." };
}
function csTestClose(p) {
    const s = csSess.sessions[key(p.nickname)];
    const e = s && csTestOf(s);
    if (!e || !e.open) return { ok: false, msg: "No test is open." };
    e.open = false; saveExams(); online().forEach(pushStudent);
    return { ok: true, msg: "Test closed." };
}
function csSetGrade(p, d) {
    const me = key(p.nickname), head = csHead(p), sid = String(d.sessionId || "");
    let ctx = null, roster = null;
    const cur = csSess.sessions[me];
    if (cur && (!sid || cur.id === sid)) { ctx = cur; roster = cur.students; }
    else {
        const rec = csAtt.find(a => a.id === sid && (a.prof === me || head));
        if (rec) { ctx = rec; roster = {}; rec.students.forEach(x => { roster[x.nick] = x; }); }
    }
    if (!ctx) return { ok: false, msg: "Class not found." };
    const nick = key(d.student);
    if (!roster[nick]) return { ok: false, msg: "That student was not in this class." };
    const g = String(d.grade || "").toUpperCase();
    if (!GRADES.includes(g)) return { ok: false, msg: "Pick a grade: O, E, A, P, D or T." };
    const ex = db.exams.find(e => e.sessionId === ctx.id && !e.deleted);
    const sub = ex && (db.subs[ex.id] || {})[nick];
    const score = sub && sub.mc && sub.mc.total ? Math.round(100 * sub.mc.right / sub.mc.total) : null;
    const base = { student: nick, studentName: charName(nick), subject: ctx.subject, classId: ctx.classId || null, classTitle: ctx.title, lessonId: ctx.lessonId, sessionId: ctx.id,
        grade: g, gradeName: GRADE_NAMES[g], score, source: sub ? "test" : "manual", examId: sub ? ex.id : null, comment: clean(d.comment, 300), by: me, at: new Date().toISOString() };
    const old = csGrades.find(x => x.student === nick && x.sessionId === ctx.id);
    if (old) Object.assign(old, base); else csGrades.unshift(Object.assign({ id: newId() }, base));
    csSaveGrades();
    const sp = findOnline(nick); if (sp) { say(sp, "You received a grade for " + ctx.title + ": " + GRADE_NAMES[g] + " (" + g + ")."); csPushStudent(sp); }
    return { ok: true, msg: charName(nick) + " graded " + GRADE_NAMES[g] + " (" + g + ") for " + ctx.title + "." };
}

// ----- student side: curriculum is read-only, only the professor's submission can tick a class -----
function csCurriculum(p) {
    const k = key(p.nickname);
    if (!csIsStudent(p)) return { isStudent: false, classes: [], subjects: [], grades: [] };
    const year = yearOf(k) || 1, mine = csProg[k] || {};
    const latest = {};
    for (const a of csAtt) {
        if (!a.classId || latest[a.classId] !== undefined) continue;
        const r = a.students.find(x => x.nick === k);
        if (r) latest[a.classId] = !!r.present;
    }
    const classes = csClasses().filter(c => c && c.id && (!Array.isArray(c.years) || !c.years.length || c.years.includes(year)))
        .map(c => ({ id: c.id, title: c.title, subject: c.subject, description: c.description || "", completed: !!mine[c.id], completedAt: mine[c.id] ? mine[c.id].at : null, retake: !mine[c.id] && latest[c.id] === false }))
        .sort((a, b) => String(a.subject).localeCompare(String(b.subject)) || String(a.title).localeCompare(String(b.title)));
    const by = {};
    classes.forEach(c => { const b = by[c.subject] = by[c.subject] || { subject: c.subject, total: 0, done: 0 }; b.total++; if (c.completed) b.done++; });
    const done = classes.filter(c => c.completed).length;
    return {
        isStudent: true, year, total: classes.length, done, percent: classes.length ? Math.round(100 * done / classes.length) : 0,
        classes, subjects: Object.values(by).sort((a, b) => a.subject.localeCompare(b.subject)),
        grades: csGrades.filter(g => g.student === k).slice(0, 60).map(g => ({ subject: g.subject, classTitle: g.classTitle, grade: g.grade, gradeName: g.gradeName, score: g.score, comment: g.comment || "", at: g.at }))
    };
}
function csPushStudent(p) { if (p) send(p, "academy:curriculum:mine", csCurriculum(p)); }
Events.onClient("academy:curriculum:request", (player) => csPushStudent(player));

// ----- professor side: used by the class panel (next step) -----
Events.onClient("academy:class:action", (player, raw) => {
    if (!isProfessor(player)) return;
    const d = parse(raw);
    const reply = (r) => { if (r && r.msg) send(player, "academy:class:notice", { message: r.msg }); csPush(player); };
    switch (d.action) {
        case "start": return reply(csStart(player, String(d.lessonId || "")));
        case "end": return reply(csEnd(player));
        case "mark": return reply(csMark(player, (Array.isArray(d.nicks) ? d.nicks : []).map(String), d.present !== false));
        case "mark:eligible": {
            const s = csSess.sessions[key(player.nickname)];
            return reply(csMark(player, s && s.order ? s.order.filter(k => s.students[k] && s.students[k].qualifies) : [], true));
        }
        case "submit": return reply(csSubmit(player));
        case "duel": return reply(csDuel(player, !!d.on));
        case "spell": return reply(lsSetSpell(player, String(d.spell || "")));
        case "practice": return reply(lsSetPractice(player, !!d.on));
        case "test:open": return reply(csTestOpen(player));
        case "test:close": return reply(csTestClose(player));
        case "grade": return reply(csSetGrade(player, d));
        default: return csPush(player);
    }
});

// ----- chat commands (testing now; the panel will use the same actions) -----
const csLast = new Map();
function csReport(p, s) {
    const v = csView(s);
    say(p, v.title + ": ran " + csMins(v.totalSeconds) + " min. Students needed " + csMins(v.requiredSeconds) + " min (50%).");
    if (!v.students.length) say(p, "Nobody was in the class.");
    v.students.forEach(x => say(p, x.n + ") " + x.name + " - " + x.minutes + " min (" + x.percent + "%) - " + (x.qualifies ? "ELIGIBLE" : "under 50%") + (x.mark ? " - marked " + x.mark : "")));
}
Events.on("chatCommand", (player, message, command, args) => {
    if (key(command).replace(/^\//, "") !== "class") return;
    if (!isProfessor(player)) { say(player, "Only professors can run a class."); return; }
    const a = (args || []).map(String), sub = key(a[0]), me = key(player.nickname), s = csSess.sessions[me];
    const out = (r) => say(player, r.msg);
    if (sub === "spell" || sub === "practice") return;
    if (sub === "" || sub === "panel") { send(player, "academy:class:open", {}); return csPush(player); }
    if (sub === "list") {
        const list = csLessons(player); csLast.set(me, list.map(l => l.id));
        if (!list.length) return say(player, "You have no booked lessons. Book one in ESC > Timetable first.");
        return list.slice(0, 30).forEach((l, i) => say(player, (i + 1) + ") " + csLabel(l) + (csHasTest(l) ? " [has test]" : "")));
    }
    if (sub === "start") { const id = (csLast.get(me) || [])[Number(a[1]) - 1]; return id ? out(csStart(player, id)) : say(player, "Type /class list first, then /class start <number>."); }
    if (sub === "end") { const r = csEnd(player); out(r); if (r.ok) csReport(player, csSess.sessions[me]); return; }
    if (sub === "report") return s ? csReport(player, s) : say(player, "You have no class running or waiting for attendance.");
    if (sub === "present" || sub === "absent") {
        if (!s || s.status !== "ended") return say(player, "End your class first.");
        let t = a.slice(1);
        if (t[0] === "all") t = s.order.filter(k => sub === "absent" || s.students[k].qualifies);
        if (t[0] === "rest") t = s.order.filter(k => !s.students[k].mark);
        return out(csMark(player, t, sub === "present"));
    }
    if (sub === "submit") return out(csSubmit(player));
    if (sub === "duel") { if (a[1] !== "on" && a[1] !== "off") return say(player, "/class duel on|off"); return out(csDuel(player, a[1] === "on")); }
    if (sub === "test") return out(a[1] === "close" ? csTestClose(player) : csTestOpen(player));
    if (sub === "results") {
        const v = s && csView(s);
        if (!v || !v.test) return say(player, "No test has been opened for this class.");
        say(player, v.test.title + " (" + (v.test.open ? "open" : "closed") + "), pass mark " + v.test.passMark + "%.");
        if (!v.test.papers.length) say(player, "No papers handed in yet.");
        return v.test.papers.forEach(x => say(player, x.name + ": " + (x.percent == null ? "n/a" : x.right + "/" + x.total + " (" + x.percent + "%) - " + (x.passed ? "pass" : "below pass mark") + ", suggested grade " + x.suggested)));
    }
    if (sub === "grade") {
        if (!s) return say(player, "Grading works for your current class (before you submit attendance), or use the class panel for earlier classes.");
        const nick = /^\d+$/.test(a[1] || "") ? (s.order || [])[Number(a[1]) - 1] : key(a[1]);
        return out(csSetGrade(player, { sessionId: s.id, student: nick, grade: a[2], comment: a.slice(3).join(" ") }));
    }
    if (sub === "radius") {
        const m = Number(a[1]);
        if (!s || s.status !== "active" || !(m >= 5 && m <= 100)) return say(player, "Usage while a class is running: /class radius <5-100 metres>");
        s.radius = Math.round(m * 100); csSaveSess(); csWriteDuel(); return say(player, "Class radius is now " + m + " m.");
    }
    if (s) say(player, "Class: " + s.title + " (" + (s.status === "active" ? "running, dueling " + (s.duel ? "ON" : "OFF") : "ended, waiting for attendance") + ").");
    say(player, "/class list | start <n> | end | report | present <n..>|all | absent <n..>|all|rest | submit | duel on|off | spell <name|none> | practice on|off | test | test close | results | grade <n> <O/E/A/P/D/T> [comment] | radius <m>");
});

csWriteDuel();
console.log("[academy-classwork] Class sessions ready: " + Object.values(csSess.sessions).length + " open session(s), " + csAtt.length + " attendance record(s).");

// ===== LESSON_SPELLS_V1: classes teach spells. Practice switch ON = students must pass /practice (60%+) to learn it;
// OFF = students marked present learn it straight away. Bridge to academy-management's grantSpell via an event. =====
const LS_FILE = path.join(DATA, "lesson-spells.json");
const LS_PASS = 60;
const lsCfg = Object.assign({ practice: true, lastSpell: {} }, readJson(LS_FILE, {}) || {});
if (!lsCfg.lastSpell || typeof lsCfg.lastSpell !== "object") lsCfg.lastSpell = {};
const lsSave = () => writeJson(LS_FILE, lsCfg);
const lsName = (id) => SPELL_NAMES[id] || id;
function lsFind(text) {
    const t = key(text).replace(/[^a-z0-9]/g, "");
    if (!t) return null;
    return Object.keys(SPELL_NAMES).find(id => key(id).replace(/[^a-z0-9]/g, "") === t || key(id).replace(/^spell_/, "").replace(/[^a-z0-9]/g, "") === t || key(SPELL_NAMES[id]).replace(/[^a-z0-9]/g, "") === t) || null;
}
function lsGrant(nick, spellId, teacherNick, lessonName) {
    try { Events.emit("academy:spells:grant", key(nick), spellId, key(teacherNick), String(lessonName || "Lesson")); }
    catch (e) { console.error("[academy-classwork] spell grant failed: " + e.message); }
}
function lsDefaultSpell(s) { if (s && !s.spell) s.spell = lsCfg.lastSpell[s.classId || s.lessonId] || null; }
function lsHowText(spell) { return lsCfg.practice ? "students marked present get " + lsName(spell) + " practice and learn it when they score " + LS_PASS + "%+." : "students marked present learn " + lsName(spell) + " straight away."; }
function lsSetSpell(p, text) {
    const s = csSess.sessions[key(p.nickname)];
    if (!s) return { ok: false, msg: "Start a class first, then choose the spell it teaches." };
    if (["none", "off", "clear", "-"].includes(key(text))) { s.spell = null; delete lsCfg.lastSpell[s.classId || s.lessonId]; lsSave(); csSaveSess(); return { ok: true, msg: "This class teaches no spell." }; }
    const id = lsFind(text);
    if (!id) return { ok: false, msg: "Unknown spell '" + text + "'. Example: /class spell accio" };
    s.spell = id; lsCfg.lastSpell[s.classId || s.lessonId] = id; lsSave(); csSaveSess();
    return { ok: true, msg: "This class teaches " + lsName(id) + ". After attendance, " + lsHowText(id) };
}
function lsSetPractice(p, on) {
    if (!csHead(p)) return { ok: false, msg: "Only Head Professors and Admins can switch spell practice on or off." };
    lsCfg.practice = !!on; lsSave();
    let granted = 0;
    if (!on) {   // nobody is left stuck: waiting practice becomes the spell itself
        Object.keys(practice.pending).forEach(st => {
            (practice.pending[st] || []).forEach(it => {
                lsGrant(st, it.spell, it.byNick || p.nickname, it.lesson || "Spell practice"); granted++;
                const sp = findOnline(st); if (sp) say(sp, "You've learned " + it.name + ". It's now in your spell book.");
            });
        });
        practice.pending = {}; savePractice();
    }
    online().forEach(x => { try { if (isProfessor(x)) csPush(x); } catch (_) {} });
    return { ok: true, msg: "Spell practice is now " + (on ? "ON: students must pass the practice mini-game (" + LS_PASS + "%+) to learn a class's spell." : "OFF: students marked present learn the class's spell straight away.") + (granted ? " " + granted + " waiting practice(s) were turned into learned spells." : "") };
}
function lsAfterAttendance(s, students) {
    if (!s || !s.spell) return "";
    const present = students.filter(r => r.present).map(r => r.nick);
    if (!present.length) return "";
    if (lsCfg.practice) {
        enablePractice({ nickname: s.prof }, s.spell, present, s.title);
        return lsName(s.spell) + " practice opened for " + present.length + " student(s). ";
    }
    present.forEach(n => { lsGrant(n, s.spell, s.prof, s.title); const sp = findOnline(n); if (sp) say(sp, "You learned " + lsName(s.spell) + " in " + s.title + ". It's now in your spell book."); });
    return present.length + " student(s) learned " + lsName(s.spell) + ". ";
}
Events.on("chatCommand", (player, message, command, args) => {
    if (key(command).replace(/^\//, "") !== "class") return;
    const a = (args || String(message || "").trim().split(/\s+/).slice(1)).map(String), sub = key(a[0]);
    if (sub !== "spell" && sub !== "practice") return;
    if (sub === "practice") {
        if (a[1] === "on" || a[1] === "off") return say(player, lsSetPractice(player, a[1] === "on").msg);
        return say(player, "Spell practice is " + (lsCfg.practice ? "ON" : "OFF") + ". Head Professors: /class practice on|off");
    }
    if (!isProfessor(player)) return say(player, "Only professors can run a class.");
    if (!a[1]) { const s = csSess.sessions[key(player.nickname)]; return say(player, s && s.spell ? "This class teaches " + lsName(s.spell) + ". Change it: /class spell <name> or /class spell none" : "No spell set. Example: /class spell accio"); }
    say(player, lsSetSpell(player, a.slice(1).join(" ")).msg);
});
console.log("[academy-classwork] Lesson spells ready. Spell practice is " + (lsCfg.practice ? "ON" : "OFF") + ".");
// ===== /LESSON_SPELLS_V1 =====

// ===== CLASS_PANEL_V1 (server): extra data for the Class Controls panel =====
function lsPanel(p, s) {
    return { practice: !!lsCfg.practice, canToggle: csHead(p), pass: LS_PASS, spell: (s && s.spell) || null, spellName: s && s.spell ? lsName(s.spell) : "",
        spells: Object.keys(SPELL_NAMES).map(id => ({ id, name: SPELL_NAMES[id] })).sort((a, b) => a.name.localeCompare(b.name)) };
}
// ===== /CLASS_PANEL_V1 =====
