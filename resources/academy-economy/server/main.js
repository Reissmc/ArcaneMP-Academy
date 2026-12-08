// academy-economy: ways for students to earn Galleons.
//   Sell counter (herbs + potions), part-time jobs (paid shifts), daily odd-jobs board.
//   Money goes through academy-galleons ("academy:galleons:refund" adds Galleons).
//   Staff set prices, pay, caps and spots in the Admin Menu (F6) > ECONOMY.
const fs = require("fs");
const path = require("path");

const TAG = "[academy-economy]";
const RES = path.join(__dirname, "..", "..");
const DATA = path.join(__dirname, "..", "data");
const CFG_FILE = path.join(DATA, "config.json");
const STATE_FILE = path.join(DATA, "state.json");
const PAYLOG_FILE = path.join(DATA, "paylog.json");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CLERKS_FILE = path.join(RES, "academy-shops", "data", "clerks.json");

const USE_CM = 500;      // how close you must be to a counter, board or job spot (server check)
const POST_CM = 900;     // how far you may wander during a shift
const DELIVER_CM = 500;  // how close to a shop a parcel counts as delivered

function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error(TAG + " save failed " + f + ": " + e.message); } }
const key = (n) => String(n || "").trim().toLowerCase();
const today = () => new Date().toISOString().slice(0, 10);
const int = (v, lo, hi, fb) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; };
const num = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb; };
function say(p, t) { try { p.sendChat("[Jobs] " + t); } catch (_) {} }
function send(p, name, obj) { try { p.emit(name, JSON.stringify(obj)); } catch (_) {} }
function online() { try { return PlayerManager.getAll() || []; } catch (_) { return []; } }
function findOnline(nick) { const k = key(nick); return online().find(p => key(p.nickname) === k) || null; }
function where(p) { try { const q = p.position; return q && Number.isFinite(q.x) ? { x: q.x, y: q.y, z: q.z } : null; } catch (_) { return null; } }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.6); }
function near(p, spot, cm) { const q = where(p); return !!(q && spot && Number.isFinite(spot.x) && dist(q, spot) <= cm); }
function isStaff(p) {
  const k = key(p.nickname);
  if ((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] === "admin") return true;
  const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
  return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function pay(nick, amount, why) {
  amount = Math.round(amount);
  if (amount <= 0) return;
  try { Events.emit("academy:galleons:refund", nick, amount); } catch (e) { console.error(TAG + " pay failed: " + e.message); return; }
  console.log(TAG + " paid " + key(nick) + " " + amount + " G (" + why + ")");
}

// ----- prices and settings -----
const NAMES = {
  Dittany_Byproduct: "Dittany Leaves", Knotgrass_Byproduct: "Knotgrass", Mallowsweet_Byproduct: "Mallowsweet Leaves",
  Fluxweed_Byproduct: "Fluxweed Stem", Shrivelfig_Byproduct: "Shrivelfig", ChompingCabbage_Byproduct: "Chomping Cabbage",
  Mandrake_Byproduct: "Mandrake Leaf", VenomousTentacula_Byproduct: "Venomous Tentacula Leaf",
  WoundCleaning: "Wiggenweld Potion", PepperUp: "Pepper-Up Potion", Edurus: "Edurus Potion", Maxima: "Maxima Potion",
  AMFillPotion: "Focus Potion", InvisibilityPotion: "Invisibility Potion", AutoDamagePotion: "Thunderbrew Potion",
  PolyJuice_Complete: "Polyjuice Potion", FelixFelicis: "Felix Felicis"
};
const DEFAULTS = {
  sell: { dailyCap: 60, prices: {
    Dittany_Byproduct: 3, Knotgrass_Byproduct: 3, Mallowsweet_Byproduct: 4, Fluxweed_Byproduct: 5, Shrivelfig_Byproduct: 5,
    ChompingCabbage_Byproduct: 6, Mandrake_Byproduct: 8, VenomousTentacula_Byproduct: 10,
    WoundCleaning: 2, PepperUp: 2, Edurus: 4, Maxima: 4, AMFillPotion: 4, InvisibilityPotion: 5, AutoDamagePotion: 5,
    PolyJuice_Complete: 12, FelixFelicis: 15 } },
  jobs: { payPerShift: 6, shiftMinutes: 10, maxShiftsPerDay: 4, tasksPerShift: 3, taskSeconds: 60 },
  board: { tasksPerDay: 3, deliverPay: 8, gatherBonus: 1.5 }
};
const SHOPS = { pippins: "J. Pippin's Potions", zonkos: "Zonko's Joke Shop", honeydukes: "Honeydukes" };

function loadCfg() {
  const c = readJson(CFG_FILE, {}) || {};
  return {
    sell: { dailyCap: int(c.sell && c.sell.dailyCap, 0, 100000, DEFAULTS.sell.dailyCap), prices: Object.assign({}, DEFAULTS.sell.prices, (c.sell && c.sell.prices) || {}) },
    jobs: Object.assign({}, DEFAULTS.jobs, c.jobs || {}),
    board: Object.assign({}, DEFAULTS.board, c.board || {})
  };
}
let cfg = loadCfg();
const saveCfg = () => writeJson(CFG_FILE, cfg);

const state = readJson(STATE_FILE, {}) || {};
state.jobs = Array.isArray(state.jobs) ? state.jobs : [];
state.days = state.days || {};
if (!state.sellSpot) { const cl = readJson(CLERKS_FILE, {}) || {}; if (cl.pippins) state.sellSpot = { x: cl.pippins.x, y: cl.pippins.y, z: cl.pippins.z }; }
let saveTimer = null;
function saveState() { if (saveTimer) return; saveTimer = setTimeout(() => { saveTimer = null; writeJson(STATE_FILE, state); }, 500); }
if (!fs.existsSync(CFG_FILE)) saveCfg();

function day(nick) {
  const d = today();
  for (const k of Object.keys(state.days)) if (k !== d) delete state.days[k];
  const all = state.days[d] = state.days[d] || {};
  const k = key(nick);
  return all[k] = all[k] || { sold: 0, shifts: 0, tasks: {} };
}

// ----- spots for the clients -----
function spots() {
  return {
    sell: state.sellSpot || null, board: state.boardSpot || null,
    jobs: state.jobs.map(j => ({ id: j.id, name: j.name, x: j.x, y: j.y, z: j.z }))
  };
}
function broadcastSpots() { const s = spots(); for (const p of online()) send(p, "academy:econ:spots", s); }
Events.onClient("academy:econ:hello", (p) => { send(p, "academy:econ:spots", spots()); sendShift(p); });
Events.on("loadingFinished", (p) => setTimeout(() => { send(p, "academy:econ:spots", spots()); sendShift(p); }, 5000));

// ----- sell counter -----
const busy = new Set();
function counts(p) { const out = {}; let rows = []; try { rows = p.inventory.list() || []; } catch (_) {} rows.forEach(r => { if (r && r.itemId) out[r.itemId] = (out[r.itemId] || 0) + (Number(r.count) || 1); }); return out; }
function sellData(p) {
  const have = counts(p), d = day(p.nickname);
  const rows = Object.keys(cfg.sell.prices).filter(id => cfg.sell.prices[id] > 0 && have[id] > 0)
    .map(id => ({ id, name: NAMES[id] || id, count: have[id], price: cfg.sell.prices[id], kind: /_Byproduct$/.test(id) ? "herb" : "potion" }));
  send(p, "academy:econ:sell:data", { rows, earned: d.sold, cap: cfg.sell.dailyCap });
}
Events.onClient("academy:econ:sell:open", (p) => {
  if (!near(p, state.sellSpot, USE_CM)) { say(p, "Walk up to the counter first."); return; }
  sellData(p);
});
Events.onClient("academy:econ:sell", (p, raw) => {
  let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; } d = d || {};
  const k = key(p.nickname);
  if (busy.has(k)) return;
  if (!near(p, state.sellSpot, USE_CM)) { say(p, "Walk up to the counter first."); return; }
  const id = String(d.item || ""), price = Math.round(Number(cfg.sell.prices[id]) || 0);
  if (price <= 0) return;
  const have = counts(p)[id] || 0, day0 = day(p.nickname);
  let n = d.count === "all" ? have : int(d.count, 1, 999, 1);
  n = Math.min(n, have);
  const left = Math.max(0, cfg.sell.dailyCap - day0.sold);
  if (price * n > left) n = Math.floor(left / price);
  if (n < 1) { say(p, left < price ? "The counter won't buy any more from you today. Come back tomorrow." : "You don't have that any more."); sellData(p); return; }
  busy.add(k);
  try {
    p.inventory.remove(id, n, {}, (err) => {
      busy.delete(k);
      if (err) { say(p, "Couldn't take the items (" + (err.code || "error") + ")."); sellData(p); return; }
      const amount = n * price;
      day(p.nickname).sold += amount; saveState();
      pay(p.nickname, amount, "sold " + n + " " + id);
      say(p, "Sold " + n + " " + (NAMES[id] || id) + " for " + amount + " Galleons.");
      sellData(p);
    });
  } catch (e) { busy.delete(k); say(p, "Couldn't take the items."); }
});

// ----- part-time jobs -----
// During a shift the worker gets tasks at random moments. Each must be done (press F at the post)
// within taskSeconds. Miss one and the shift ends unpaid. Finish the shift with every task done to be paid.
const TASKS = ["Serve a customer", "Wipe down the counter", "Restock the shelves", "Sweep the floor", "Sort the deliveries",
  "Take an order", "Polish the glasses", "Tidy the display", "Carry boxes to the back", "Count the till"];
const shifts = new Map();   // account -> { jobId, start, warned, due: [ms], task: { text, until } | null, done, need }
const shiftMs = () => int(cfg.jobs.shiftMinutes, 1, 240, 10) * 60000;
function plan(s) {
  const n = int(cfg.jobs.tasksPerShift, 0, 10, 3), win = int(cfg.jobs.taskSeconds, 20, 300, 60) * 1000, len = shiftMs();
  const usable = Math.max(0, len - win - 15000), due = [];
  for (let i = 0; i < n; i++) {
    const lo = s.start + 15000 + usable * i / n, hi = s.start + 15000 + usable * (i + 1) / n;
    due.push(Math.round(lo + Math.random() * Math.max(0, hi - lo - 5000)));
  }
  s.due = due; s.task = null; s.done = 0; s.need = n;
}
function sendShift(p) {
  const s = shifts.get(key(p.nickname));
  send(p, "academy:econ:shift", s ? { on: true, jobId: s.jobId, endsAt: s.start + shiftMs(), task: s.task ? s.task.text : null, taskUntil: s.task ? s.task.until : 0, done: s.done, need: s.need } : { on: false });
}
function endShift(p, k, why) { shifts.delete(k); if (p) { if (why) say(p, why); sendShift(p); } }
Events.onClient("academy:econ:job:toggle", (p, raw) => {
  let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; } d = d || {};
  const k = key(p.nickname), cur = shifts.get(k);
  if (cur) {
    const job = state.jobs.find(j => j.id === cur.jobId);
    if (cur.task) {
      if (!job || !near(p, job, USE_CM)) { say(p, "Get back to your post to do the task."); return; }
      cur.task = null; cur.done += 1;
      say(p, "Done! (" + cur.done + " of " + cur.need + " tasks this shift)");
      sendShift(p); return;
    }
    endShift(p, k, "You clocked out. Only finished shifts are paid."); return;
  }
  const job = state.jobs.find(j => j.id === String(d.id || ""));
  if (!job) return;
  if (!near(p, job, USE_CM)) { say(p, "Walk up to the job first."); return; }
  const dd = day(p.nickname), max = int(cfg.jobs.maxShiftsPerDay, 0, 50, 4);
  if (dd.shifts >= max) { say(p, "You've worked " + max + " shifts today. Come back tomorrow."); return; }
  const s = { jobId: job.id, start: Date.now(), warned: false }; plan(s); shifts.set(k, s);
  const mins = int(cfg.jobs.shiftMinutes, 1, 240, 10);
  say(p, "Shift started at " + job.name + ". Stay nearby for " + mins + (mins === 1 ? " minute" : " minutes") + " to earn " + (job.pay || cfg.jobs.payPerShift) + " Galleons." +
    (s.need ? " You'll be given " + s.need + " task" + (s.need === 1 ? "" : "s") + ": press F at your post within " + int(cfg.jobs.taskSeconds, 20, 300, 60) + " seconds each time." : "") +
    " Press F with no task showing to clock out.");
  sendShift(p);
});
setInterval(() => {
  const now = Date.now();
  for (const [k, s] of Array.from(shifts.entries())) {
    const p = findOnline(k), job = state.jobs.find(j => j.id === s.jobId);
    if (!p) { shifts.delete(k); continue; }
    if (!job) { endShift(p, k, "That job no longer exists. Shift ended."); continue; }
    if (!near(p, job, POST_CM)) {
      if (s.warned && now - s.warned > 12000) { endShift(p, k, "You left your post, so your shift ended without pay."); continue; }
      if (!s.warned) { s.warned = now; say(p, "Get back to your post or your shift will end."); }
      continue;
    }
    s.warned = false;
    if (s.task && now > s.task.until) { endShift(p, k, "You missed a task (" + s.task.text + "), so this shift isn't paid."); continue; }
    if (!s.task && s.due.length && now >= s.due[0]) {
      s.due.shift();
      const win = int(cfg.jobs.taskSeconds, 20, 300, 60);
      s.task = { text: TASKS[Math.floor(Math.random() * TASKS.length)], until: now + win * 1000 };
      say(p, "Task: " + s.task.text + "! Press F at your post within " + win + " seconds.");
      sendShift(p); continue;
    }
    if (!s.task && now - s.start >= shiftMs()) {
      if (s.done < s.need) { endShift(p, k, "Shift over, but not every task was done, so it isn't paid."); continue; }
      const amount = Math.round(Number(job.pay) || cfg.jobs.payPerShift), dd = day(k);
      dd.shifts += 1; saveState();
      pay(k, amount, "shift at " + job.name);
      const max = int(cfg.jobs.maxShiftsPerDay, 0, 50, 4);
      if (dd.shifts >= max) endShift(p, k, "Shift done: +" + amount + " Galleons. That's all your shifts for today.");
      else { s.start = now; plan(s); say(p, "Shift done: +" + amount + " Galleons. Your next shift has started (" + dd.shifts + " of " + max + " today)."); sendShift(p); }
    }
  }
}, 3000);
Events.on("playerDisconnect", (p) => { try { shifts.delete(key(p.nickname)); } catch (_) {} });

// ----- odd-jobs board -----
function destinations() {
  const cl = readJson(CLERKS_FILE, {}) || {}, out = [];
  for (const id of Object.keys(SHOPS)) if (cl[id]) out.push({ id: "shop:" + id, name: SHOPS[id], x: cl[id].x, y: cl[id].y, z: cl[id].z });
  for (const j of state.jobs) out.push({ id: "job:" + j.id, name: j.name, x: j.x, y: j.y, z: j.z });
  return out;
}
function tasksFor(date) {
  let seed = 7; for (const c of date) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const herbs = Object.keys(cfg.sell.prices).filter(id => /_Byproduct$/.test(id) && cfg.sell.prices[id] > 0);
  const places = destinations(), out = [], n = int(cfg.board.tasksPerDay, 1, 6, 3);
  for (let i = 0; i < n; i++) {
    const deliver = places.length && (i % 2 === 1 || !herbs.length);
    if (deliver) {
      const pl = places[Math.floor(rnd() * places.length)];
      out.push({ id: date + "-" + i, kind: "deliver", to: pl.id, place: pl.name, title: "Deliver a parcel", text: "Take a parcel to " + pl.name + ".", pay: int(cfg.board.deliverPay, 0, 100000, 8) });
    } else if (herbs.length) {
      const h = herbs[Math.floor(rnd() * herbs.length)], q = 2 + Math.floor(rnd() * 3);
      out.push({ id: date + "-" + i, kind: "gather", item: h, qty: q, title: "Gather " + (NAMES[h] || h), text: "Bring " + q + " " + (NAMES[h] || h) + " to the board.", pay: Math.max(1, Math.round(q * cfg.sell.prices[h] * num(cfg.board.gatherBonus, 1, 10, 1.5))) });
    }
  }
  return out;
}
function boardData(p) {
  const d = day(p.nickname), have = counts(p);
  const tasks = tasksFor(today()).map(t => Object.assign({}, t, { status: d.tasks[t.id] || "open", have: t.kind === "gather" ? (have[t.item] || 0) : 0 }));
  send(p, "academy:econ:board:data", { tasks });
}
Events.onClient("academy:econ:board:open", (p) => {
  if (!near(p, state.boardSpot, USE_CM)) { say(p, "Walk up to the board first."); return; }
  boardData(p);
});
function parseTask(p, raw) {
  let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; }
  const t = tasksFor(today()).find(x => x.id === String((d || {}).id || ""));
  return t || null;
}
Events.onClient("academy:econ:board:accept", (p, raw) => {
  const t = parseTask(p, raw); if (!t) return;
  if (!near(p, state.boardSpot, USE_CM)) { say(p, "Walk up to the board first."); return; }
  const d = day(p.nickname);
  if (d.tasks[t.id]) { boardData(p); return; }
  d.tasks[t.id] = "accepted"; saveState();
  say(p, t.kind === "deliver" ? "You took a parcel for " + t.place + ". Walk it over to deliver it." : "Job taken: " + t.text);
  boardData(p);
});
Events.onClient("academy:econ:board:handin", (p, raw) => {
  const t = parseTask(p, raw); if (!t || t.kind !== "gather") return;
  const k = key(p.nickname), d = day(p.nickname);
  if (d.tasks[t.id] !== "accepted" || busy.has(k)) return;
  if (!near(p, state.boardSpot, USE_CM)) { say(p, "Walk up to the board first."); return; }
  if ((counts(p)[t.item] || 0) < t.qty) { say(p, "You need " + t.qty + " " + (NAMES[t.item] || t.item) + "."); boardData(p); return; }
  busy.add(k);
  try {
    p.inventory.remove(t.item, t.qty, {}, (err) => {
      busy.delete(k);
      if (err) { say(p, "Couldn't take the items (" + (err.code || "error") + ")."); boardData(p); return; }
      day(p.nickname).tasks[t.id] = "done"; saveState();
      pay(p.nickname, t.pay, "board " + t.id);
      say(p, "Job done: +" + t.pay + " Galleons.");
      boardData(p);
    });
  } catch (_) { busy.delete(k); }
});
setInterval(() => {
  const d0 = state.days[today()] || {}, list = tasksFor(today()), places = destinations();
  for (const p of online()) {
    const d = d0[key(p.nickname)]; if (!d) continue;
    for (const t of list) {
      if (t.kind !== "deliver" || d.tasks[t.id] !== "accepted") continue;
      const pl = places.find(x => x.id === t.to);
      if (pl && near(p, pl, DELIVER_CM)) { d.tasks[t.id] = "done"; saveState(); pay(p.nickname, t.pay, "delivery " + t.id); say(p, "Parcel delivered to " + t.place + ": +" + t.pay + " Galleons."); }
    }
  }
}, 3000);

// ----- /pay log (academy-galleons tells us about each /pay) -----
const paylog = readJson(PAYLOG_FILE, []) || [];
Events.on("academy:econ:paylog", (from, to, n) => {
  paylog.unshift({ at: new Date().toISOString(), from: key(from), to: key(to), n: Number(n) || 0 });
  paylog.length = Math.min(paylog.length, 200);
  writeJson(PAYLOG_FILE, paylog);
});

// ----- Admin Menu > ECONOMY -----
function adminState(p, msg) {
  send(p, "academy:econ:admin:state", { cfg, names: NAMES, sellSpot: state.sellSpot || null, boardSpot: state.boardSpot || null, jobs: state.jobs, paylog: paylog.slice(0, 25), msg: msg || "" });
}
Events.onClient("academy:econ:admin", (p, raw) => {
  if (!isStaff(p)) { say(p, "Only staff can change the economy."); return; }
  let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; } d = d || {};
  const act = String(d.action || "get");
  const pos = () => { const q = where(p); let vw = 0; try { vw = p.virtualWorld || 0; } catch (_) {} return q ? { x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z), vw } : null; };
  if (act === "save") {
    cfg.sell.dailyCap = int(d.sellCap, 0, 100000, cfg.sell.dailyCap);
    for (const id of Object.keys(cfg.sell.prices)) if (d.prices && d.prices[id] !== undefined) cfg.sell.prices[id] = int(d.prices[id], 0, 100000, cfg.sell.prices[id]);
    cfg.jobs.payPerShift = int(d.jobPay, 0, 100000, cfg.jobs.payPerShift);
    cfg.jobs.shiftMinutes = int(d.shiftMinutes, 1, 240, cfg.jobs.shiftMinutes);
    cfg.jobs.maxShiftsPerDay = int(d.maxShifts, 0, 50, cfg.jobs.maxShiftsPerDay);
    if (d.tasksPerShift !== undefined) cfg.jobs.tasksPerShift = int(d.tasksPerShift, 0, 10, cfg.jobs.tasksPerShift);
    if (d.taskSeconds !== undefined) cfg.jobs.taskSeconds = int(d.taskSeconds, 20, 300, cfg.jobs.taskSeconds);
    cfg.board.deliverPay = int(d.deliverPay, 0, 100000, cfg.board.deliverPay);
    cfg.board.gatherBonus = num(d.gatherBonus, 1, 10, cfg.board.gatherBonus);
    cfg.board.tasksPerDay = int(d.tasksPerDay, 1, 6, cfg.board.tasksPerDay);
    saveCfg(); console.log(TAG + " " + p.nickname + " saved economy settings");
    adminState(p, "Saved."); return;
  }
  if (act === "spot") {
    const q = pos(); if (!q) { adminState(p, "Couldn't read your position."); return; }
    if (d.which === "sell") state.sellSpot = q; else if (d.which === "board") state.boardSpot = q; else return;
    saveState(); broadcastSpots(); console.log(TAG + " " + p.nickname + " set " + d.which + " spot");
    adminState(p, (d.which === "sell" ? "Sell counter" : "Job board") + " set where you stand."); return;
  }
  if (act === "jobadd") {
    const q = pos(); if (!q) { adminState(p, "Couldn't read your position."); return; }
    const name = String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 40);
    if (!name) { adminState(p, "Give the job a name."); return; }
    state.jobs.push(Object.assign({ id: Date.now().toString(36), name, pay: int(d.pay, 0, 100000, cfg.jobs.payPerShift) }, q));
    saveState(); broadcastSpots(); console.log(TAG + " " + p.nickname + " added job " + name);
    adminState(p, "Job \"" + name + "\" added where you stand."); return;
  }
  if (act === "jobdel") {
    const before = state.jobs.length;
    state.jobs = state.jobs.filter(j => j.id !== String(d.id || ""));
    if (state.jobs.length !== before) { saveState(); broadcastSpots(); }
    adminState(p, "Job removed."); return;
  }
  adminState(p);
});

console.log(TAG + " Ready: sell counter " + (state.sellSpot ? "set" : "NOT set") + ", board " + (state.boardSpot ? "set" : "NOT set") + ", " + state.jobs.length + " job spot(s).");
