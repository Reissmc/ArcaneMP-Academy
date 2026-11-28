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
    Spell_Wingardium: "Wingardium Leviosa",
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
    practice.pending[k] = list.filter(x => x !== item);
    if (!practice.pending[k].length) delete practice.pending[k];
    practice.done.unshift({ student: k, spell: item.spell, by: item.byNick, at: new Date().toISOString(), score: Math.max(0, Math.min(100, Math.round(Number(d.score) || 0))) });
    practice.done = practice.done.slice(0, 500);
    savePractice();
    say(player, "Well done! You've practised " + item.name + ".");
    const prof = findOnline(item.byNick); if (prof) say(prof, charName(k) + " finished practising " + item.name + ".");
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
