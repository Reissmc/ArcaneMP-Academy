// academy-owlpost server: letters between characters, professors, houses and the whole school.
// Every character has its own mailbox (keyed by "first last"), so alts never share letters.
// /owl or /mail opens it; the Tab menu has an OWL POST button.
const fs = require("fs");
const path = require("path");
const HERE = typeof __dirname === "string" ? __dirname : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-owlpost/server";
const RES = path.join(HERE, "..", "..");
const DATA = path.join(HERE, "..", "data");
const MAIL = path.join(DATA, "mail.json");
const CHARS = path.join(RES, "academy-characters", "server", "data");
const UI_DATA = path.join(RES, "academy-ui", "data");
const MENU_DATA = path.join(RES, "academy-menu", "data");
const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
const MAX_BOX = 200, MAX_BODY = 2000, MAX_SUBJECT = 80, COOLDOWN = 15000;
const FLIGHT_SECONDS = [20, 60];   // how long the owl takes to get there

function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v)); fs.renameSync(f + ".tmp", f); }
const key = (n) => String(n || "").trim().toLowerCase();
const fileKey = (n) => key(n).replace(/[^a-z0-9_-]/g, "");
const online = () => { try { return (PlayerManager.getAll() || []).filter(p => p && p.connected !== false); } catch (_) { return []; } };
const say = (p, t) => { try { p.sendChat("[Owl Post] " + t); } catch (_) {} };
const notice = (p, t) => { try { p.emit("academy:notice", JSON.stringify({ message: t })); } catch (_) {} };
const send = (p, ev, d) => { try { p.emit(ev, JSON.stringify(d || {})); } catch (_) {} };

const mail = Object.assign({ seq: 0, letters: {}, box: {}, sent: {} }, readJson(MAIL, {}) || {});
let saveT = null;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { writeJson(MAIL, mail); } catch (e) { console.error("[academy-owlpost] save failed:", e.message); } }, 300); };

// ---------- who is who ----------
function rolesOf(nick) {
    const k = key(nick), out = [];
    const perm = String((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] || "").toLowerCase();
    if (perm === "admin") out.push("Admin");
    if (perm === "professor" || perm === "headprofessor") out.push("Professor");
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    if (e && Array.isArray(e.roles)) out.push(...e.roles);
    return out;
}
const isStaff = (nick) => rolesOf(nick).some(r => ["Admin", "Gamemaster", "Headmaster", "Professor", "Deputy Headmaster"].includes(r));
const charName = (c) => (c && c.first) ? (String(c.first).trim() + " " + String(c.last || "").trim()).trim() : "";
const houseOf = (c) => (c && c.sorting && c.sorting.ceremonyCompleted && HOUSES.includes(c.sorting.house)) ? c.sorting.house : null;

let dirCache = null, dirAt = 0;
function directory() {
    if (dirCache && Date.now() - dirAt < 20000) return dirCache;
    const occ = readJson(path.join(MENU_DATA, "occupations.json"), {}) || {};
    const list = [], seen = new Set();
    const add = (c, nick, active, occupation) => {
        const name = charName(c); if (!name || !c.look || seen.has(key(name))) return;
        seen.add(key(name));
        const prof = /professor|headmaster/i.test(String(occupation || c.occupation || "")) || (active && rolesOf(nick).some(r => /Professor|Headmaster/.test(r)));
        list.push({ name, nick: key(nick), house: houseOf(c), prof: !!prof, active });
    };
    let files = []; try { files = fs.readdirSync(CHARS); } catch (_) {}
    for (const f of files) {
        if (!f.endsWith(".json")) continue;
        const nick = f.slice(0, -5);
        add(readJson(path.join(CHARS, f), null), nick, true, occ[fileKey(nick)]);
    }
    let alts = []; try { alts = fs.readdirSync(path.join(CHARS, "alts")); } catch (_) {}
    for (const nick of alts) {
        let slots = []; try { slots = fs.readdirSync(path.join(CHARS, "alts", nick)); } catch (_) {}
        for (const s of slots) {
            if (!/^slot\d+\.json$/.test(s)) continue;
            const b = readJson(path.join(CHARS, "alts", nick, s), null);
            if (b && b.character) add(b.character, nick, false, b.occupation);
        }
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    dirCache = list; dirAt = Date.now();
    return list;
}
function current(player) {
    const c = readJson(path.join(CHARS, fileKey(player.nickname) + ".json"), null);
    return { name: charName(c) || player.nickname, house: houseOf(c) };
}
function playerFor(name) {
    const k = key(name);
    return online().find(p => key(current(p).name) === k) || null;
}

// ---------- mailbox ----------
const boxOf = (name) => (mail.box[key(name)] = mail.box[key(name)] || []);
const sentOf = (name) => (mail.sent[key(name)] = mail.sent[key(name)] || []);
const landed = (x) => !x.due || x.due <= Date.now();
const unread = (name) => (mail.box[key(name)] || []).filter(x => landed(x) && !x.read && mail.letters[x.id]).length;
function view(id, extra) { const l = mail.letters[id]; return l ? Object.assign({ id, from: l.from, fromHouse: l.fromHouse, to: l.to, subject: l.subject, body: l.body, at: l.at }, extra || {}) : null; }
function payload(player, show) {
    const me = current(player);
    return {
        show: !!show, me: me.name, house: me.house, staff: isStaff(player.nickname),
        inbox: (mail.box[key(me.name)] || []).filter(landed).map(x => view(x.id, { read: !!x.read })).filter(Boolean),
        sent: (mail.sent[key(me.name)] || []).map(id => view(id)).filter(Boolean),
        directory: directory().filter(d => key(d.name) !== key(me.name)).map(d => ({ name: d.name, house: d.house, prof: d.prof })),
        houses: HOUSES,
    };
}
function push(player, show) { send(player, "academy:owl:data", payload(player, show)); send(player, "academy:owl:unread", { n: unread(current(player).name) }); }
function prune() {
    const used = new Set();
    for (const k of Object.keys(mail.box)) { mail.box[k] = mail.box[k].slice(0, MAX_BOX); mail.box[k].forEach(x => used.add(x.id)); }
    for (const k of Object.keys(mail.sent)) { mail.sent[k] = mail.sent[k].slice(0, MAX_BOX); mail.sent[k].forEach(id => used.add(id)); }
    for (const id of Object.keys(mail.letters)) if (!used.has(Number(id)) && !used.has(id)) delete mail.letters[id];
}

const lastSent = new Map();
function deliver(player, data) {
    const me = current(player), staff = isStaff(player.nickname);
    const subject = String(data.subject || "").replace(/\s+/g, " ").trim().slice(0, MAX_SUBJECT) || "(no subject)";
    const body = String(data.body || "").replace(/\r/g, "").trim().slice(0, MAX_BODY);
    if (!body) return "Your letter is empty.";
    if (Date.now() - (lastSent.get(player.id) || 0) < COOLDOWN) return "Your owl is still catching its breath. Try again in a few seconds.";
    const dir = directory(), names = new Map(), labels = [];
    for (const n of (Array.isArray(data.to) ? data.to : []).slice(0, 30)) {
        const d = dir.find(x => key(x.name) === key(n)); if (d) { names.set(key(d.name), d.name); labels.push(d.name); }
    }
    for (const g of (Array.isArray(data.groups) ? data.groups : [])) {
        if (g === "professors") { dir.filter(d => d.prof).forEach(d => names.set(key(d.name), d.name)); labels.push("All Professors"); }
        else if (g === "everyone") { if (!staff) return "Only staff can write to the whole school."; dir.forEach(d => names.set(key(d.name), d.name)); labels.push("The Whole School"); }
        else if (/^house:/.test(g)) {
            const h = g.slice(6); if (!HOUSES.includes(h)) continue;
            if (!staff && h !== me.house) return "You can only write to your own house.";
            dir.filter(d => d.house === h).forEach(d => names.set(key(d.name), d.name)); labels.push("House " + h);
        }
    }
    names.delete(key(me.name));
    if (!names.size) return "Choose who the letter is for.";
    const id = ++mail.seq;
    mail.letters[id] = { from: me.name, fromHouse: me.house, fromNick: key(player.nickname), to: labels.join(", "), subject, body, at: Date.now() };
    const due = Date.now() + Math.round((FLIGHT_SECONDS[0] + Math.random() * (FLIGHT_SECONDS[1] - FLIGHT_SECONDS[0])) * 1000);
    for (const [, name] of names) boxOf(name).unshift({ id, read: false, due, told: false });
    sentOf(me.name).unshift(id);
    prune(); save(); lastSent.set(player.id, Date.now());
    console.log("[academy-owlpost] " + me.name + " -> " + names.size + " (" + labels.join(", ") + ")");
    return null;
}

// ---------- from the game ----------
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : (v || {}); } catch (_) { return {}; } };
Events.onClient("academy:owl:open", (player) => push(player, true));
Events.onClient("academy:owl:refresh", (player) => push(player, false));
Events.onClient("academy:owl:send", (player, raw) => {
    const err = deliver(player, parse(raw));
    send(player, "academy:owl:sent", { ok: !err, error: err || null });
    if (!err) push(player, false);
});
Events.onClient("academy:owl:read", (player, raw) => {
    const id = Number(parse(raw).id), box = mail.box[key(current(player).name)] || [];
    const x = box.find(b => Number(b.id) === id); if (x && !x.read) { x.read = true; save(); }
    send(player, "academy:owl:unread", { n: unread(current(player).name) });
});
Events.onClient("academy:owl:delete", (player, raw) => {
    const d = parse(raw), id = Number(d.id), me = key(current(player).name);
    if (d.box === "sent") mail.sent[me] = (mail.sent[me] || []).filter(x => Number(x) !== id);
    else mail.box[me] = (mail.box[me] || []).filter(x => Number(x.id) !== id);
    prune(); save(); push(player, false);
});
Events.on("chatCommand", (player, message, command) => {
    const c = key(command); if (c !== "owl" && c !== "mail") return;
    push(player, true);
});
function greet(nick, delay) {
    setTimeout(() => {
        const p = online().find(x => key(x.nickname) === key(nick)); if (!p) return;
        dirCache = null;
        const n = unread(current(p).name);
        send(p, "academy:owl:unread", { n });
        const fresh = (mail.box[key(current(p).name)] || []).filter(x => landed(x) && !x.told);
        fresh.forEach(x => { x.told = true; }); if (fresh.length) save();
        if (n) { send(p, "academy:owl:arrive", { from: [...new Set(fresh.map(x => (mail.letters[x.id] || {}).from).filter(Boolean))], count: n, waiting: true });
            say(p, "You have " + n + " unread letter" + (n === 1 ? "" : "s") + " waiting. Open OWL POST in the Tab menu (or /owl)."); }
    }, delay);
}
Events.on("academy:player:entered", (nick) => greet(nick, 5000));
Events.on("academy:alt:switch", (nick) => greet(nick, 3000));
Events.on("academy:character:created", () => { dirCache = null; });
console.log("[academy-owlpost] Ready. " + Object.keys(mail.letters).length + " letters stored.");

// Owls land after their flight time: tell whoever is online.
setInterval(() => {
    for (const p of online()) {
        const me = current(p), fresh = (mail.box[key(me.name)] || []).filter(x => landed(x) && !x.told && mail.letters[x.id]);
        if (!fresh.length) continue;
        fresh.forEach(x => { x.told = true; }); save();
        const from = [...new Set(fresh.map(x => mail.letters[x.id].from))];
        send(p, "academy:owl:arrive", { from, count: fresh.length });
        say(p, (fresh.length > 1 ? "An owl drops " + fresh.length + " letters at your feet, from " + from.slice(0, 3).join(", ") : "An owl arrives with a letter from " + from[0]) + ". Open OWL POST in the Tab menu (or /owl).");
        push(p, false);
    }
}, 5000);
