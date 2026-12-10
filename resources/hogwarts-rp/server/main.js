const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DATA = path.join(ROOT, "data");
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const ALL_STANDARD_SPELLS = [
  "Spell_Accio", "Spell_Alohomora", "Spell_Alohomora_L2", "Spell_Alohomora_L3",
  "Spell_ArrestoMomentum", "Spell_AvadaKedavra", "Spell_Confringo", "Spell_Conjuration",
  "Spell_Crucio", "Spell_Depulso", "Spell_Descendo", "Spell_Diffindo", "Spell_Disillusionment",
  "Spell_Expelliarmus", "Spell_Expulso", "Spell_Flipendo", "Spell_Glacius", "Spell_Imperius", "Spell_Incendio",
  "Spell_Levioso", "Spell_Lumos", "Spell_Oppugno", "Spell_Petrificus", "Spell_Protego",
  "Spell_Reparo", "Spell_Revelio", "Spell_Stupefy", "Spell_Transformation",
  "Spell_TransformationOverland", "Spell_Vanishment", "Spell_FiendFyre", "Spell_Wingardium"
];
const files = {
  characters: path.join(DATA, "characters.json"), teaching: path.join(DATA, "teaching.json"),
  inventory: path.join(DATA, "inventory.json"), cases: path.join(DATA, "cases.json"), ledger: path.join(DATA, "points-ledger.json"), points: path.join(DATA, "points.json")
};
const state = {};
const mealCooldown = new Map();
const trainPassengers = new Set();
for (const [name, file] of Object.entries(files)) {
  try { state[name] = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (_) { state[name] = name === "cases" || name === "ledger" ? [] : {}; }
}
let legacyRoles = {};
try { legacyRoles = JSON.parse(fs.readFileSync(path.join(ROOT, "../academy-ui/data/permissions.json"), "utf8")); } catch (_) {}
if (Object.keys(state.points).length) {
  try { HousePoints.setAll(state.points); } catch (error) { console.warn("[hogwarts-rp] saved house points were not restored", error.message); }
}
const key = value => String(value || "").trim().toLowerCase();
const account = player => key(player && player.nickname);
const safeAccount = value => key(value).replace(/[^a-z0-9_-]/g, "");
const legacyRole = player => key(legacyRoles[account(player)] || legacyRoles.roles?.[account(player)]);
const save = name => {
  const target = files[name], temporary = target + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(state[name], null, 2));
  fs.renameSync(temporary, target);
};
const send = (player, event, payload) => player.emit(event, JSON.stringify(payload));
const isAdmin = player => CONFIG.adminAccounts.map(key).includes(account(player)) || ["admin", "headprofessor"].includes(legacyRole(player));
const isStaff = player => isAdmin(player) || CONFIG.staffAccounts.map(key).includes(account(player)) || legacyRole(player) === "professor";
const validHouse = value => CONFIG.houses.find(h => key(h) === key(value));
function info(player) {
  const k = account(player);
  if (state.characters[k]) return state.characters[k];
  const legacyFile = path.join(ROOT, "../academy-characters/server/data", safeAccount(player && player.nickname) + ".json");
  try {
    const old = JSON.parse(fs.readFileSync(legacyFile, "utf8"));
    if (!old.first || !old.last) return null;
    const oldHouse = old.sorting && validHouse(old.sorting.house);
    const c = { first: String(old.first).slice(0,24), last: String(old.last).slice(0,24), age: Number(old.age)||17,
      house: old.sorting && old.sorting.ceremonyCompleted && oldHouse ? oldHouse : null,
      sortingProfile: oldHouse ? (CONFIG.houses.indexOf(oldHouse)+0.25)/CONFIG.houses.length : Math.random(),
      hunger: Number.isFinite(old.hunger) ? old.hunger : CONFIG.hunger.max, look: old.look || null,
      createdAt: old.createdAt || new Date().toISOString(), migratedFrom: "academy-characters" };
    state.characters[k] = c; save("characters");
    return c;
  } catch (_) { return null; }
}

if (!Object.values(state.teaching).some(Array.isArray)) {
  try {
    const legacy = JSON.parse(fs.readFileSync(path.join(ROOT, "../academy-ui/data/teaching.json"), "utf8"));
    const learned = legacy.learned || legacy;
    for (const [name, spells] of Object.entries(learned)) if (Array.isArray(spells)) state.teaching[key(name)] = [...new Set(spells.filter(x => ALL_STANDARD_SPELLS.includes(x)))];
    save("teaching");
  } catch (_) {}
}

function notice(player, message) { send(player, "hrp:notice", { message: String(message).slice(0, 240) }); }
function pushPlayerList() {
  const players = PlayerManager.getAll().map(p => ({ account: p.nickname, name: p.getNametagText() || p.nickname, house: p.house || null }));
  const standings = {};
  for (const house of CONFIG.houses) standings[house] = HousePoints.get(house);
  Events.emitAllClients("hrp:players", { players, standings });
}
function scheduleNow() {
  const cfg = CONFIG.schedule, epochMinute = Math.floor(Date.now() / 60000);
  const index = Math.floor(epochMinute / cfg.periodMinutes) % cfg.periods.length;
  return { clock: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC",
    current: cfg.periods[index], next: cfg.periods[(index + 1) % cfg.periods.length], period: index + 1 };
}
function payloadFor(player) {
  const c = info(player) || {};
  const learned = state.teaching[account(player)] || [];
  const teachingRoster = isStaff(player) ? PlayerManager.getAll()
    .map(target => {
      const targetCharacter = info(target);
      return { account: target.nickname, name: targetCharacter ? `${targetCharacter.first} ${targetCharacter.last}` : target.nickname,
        house: target.house || targetCharacter?.house || null, staff: isStaff(target), spells: state.teaching[account(target)] || [] };
    }) : undefined;
  return { character: c, hunger: c.hunger ?? CONFIG.hunger.max, schedule: scheduleNow(), house: player.house || c.house || null,
    spells: [...new Set(learned)], inventory: player.inventory.list(),
    standings: Object.fromEntries(CONFIG.houses.map(h => [h, HousePoints.get(h)])), staff: isStaff(player), admin: isAdmin(player),
    npcs: CONFIG.npcs || [], sortingHatPosition: CONFIG.sortingHat.npcPosition, defaults: CONFIG.defaults,
    teachingRoster,
    cases: isStaff(player) ? state.cases.slice(-30).reverse() : state.cases.filter(x => key(x.accused) === account(player)).slice(-15).reverse(),
    floo: CONFIG.flooDestinations };
}
function update(player) { if (player && player.connected) send(player, "hrp:state", payloadFor(player)); }
function setCharacterName(player) {
  const c = info(player);
  if (c && c.first && c.last) player.setNametagText((c.first + " " + c.last).slice(0, 64));
  if (c && validHouse(c.house)) player.house = c.house;
}
function isAurorForSpells(player) {
  try {
    const occ = JSON.parse(fs.readFileSync(path.join(ROOT, "../academy-menu/data/occupations.json"), "utf8"))[account(player)];
    const name = typeof occ === "string" ? occ : (occ && (occ.name || occ.occupation)) || "";
    return /auror/i.test(name);
  } catch (_) { return false; }
}
function applySpellPolicy(player) {
  // UNFORGIVABLES_V1: Aurors (and staff) have all three Unforgivable Curses unlocked.
  const curses = (isAurorForSpells(player) || isStaff(player)) ? ["Spell_AvadaKedavra", "Spell_Crucio", "Spell_Imperius"] : [];
  const learned = [...new Set(["Spell_Stupefy", ...curses, ...(state.teaching[account(player)] || []), ...mgmtLearned(player)])];   // SPELL_SYNC_V1
  const unlocked = new Set(learned);
  send(player, "hogwarts-rp:spell-policy", {
    unlocked: learned,
    spellSets: CONFIG.spellSets,
    revoked: ALL_STANDARD_SPELLS.filter(spell => !unlocked.has(spell))
  });
}
function canonicalSpell(value) {
  const spell = String(value || "").trim();
  return /^Spell_[A-Za-z0-9_]{1,64}$/.test(spell) ? spell : null;
}
function getLocation(player) {
  try { return player.location(); } catch (_) { return null; }
}
function near(player, point, radius) {
  const pos = getLocation(player);
  return !!pos && Number.isFinite(pos.x) && Math.hypot(pos.x - point.x, pos.y - point.y, pos.z - point.z) <= radius;
}
function spawnScriptedPeople() {
  if (CONFIG.sortingHat.enabled && CONFIG.sortingHat.npcEnabled) {
    const p = CONFIG.sortingHat.npcPosition;
    try {
      if (Character.isAllowed("SortingHat")) Character.create("hogwarts-rp-sorting-hat", "SortingHat", {
        x: p.x, y: p.y, z: p.z + 45, yaw: p.yaw, label: "The Sorting Hat",
        promptText: "Press F to begin your ceremony", promptRange: 350
      });
    } catch (error) { console.warn("[hogwarts-rp] Sorting Hat spawn failed", error.message); }
  }
  for (const npc of CONFIG.npcs || []) {
    if (!npc || !npc.key || !npc.characterId || !npc.position) continue;
    try {
      if (!Character.isAllowed(npc.characterId)) {
        console.warn("[hogwarts-rp] NPC character ID is not allowed:", npc.characterId);
        continue;
      }
      const options = {
        ...npc.position, label: npc.label || npc.key,
        promptText: "Press F to speak", promptRange: 300
      };
      if (npc.key === "daemon-hawthorn") {
        const saved = JSON.parse(fs.readFileSync(
          path.join(ROOT, "../academy-characters/server/data/reiss1892.json"), "utf8"
        ));
        const look = saved.look;
        if (!look || !Object.keys(look.presets || {}).length ||
            !Array.isArray(look.gear) || !look.gear.length) {
          throw new Error("Daemon's saved look is incomplete");
        }
        options.look = look;
      }
      Character.create("hogwarts-rp-" + npc.key, npc.characterId, options);
    } catch (error) {
      console.warn("[hogwarts-rp] NPC spawn failed", npc.key, error.message);
    }
  }
}
Events.once("worldReady", spawnScriptedPeople);

Events.on("playerConnect", player => {
  // setSpawn must be synchronous inside playerConnect. Coordinates intentionally ship disabled
  // until the actual Overland platform has been measured on this map.
  if (CONFIG.spawn.enabled) player.setSpawn({ position: CONFIG.spawn.position, yaw: CONFIG.spawn.yaw });
  if (CONFIG.defaults.disableFastTravelMap) player.setFastTravelEnabled(false);
});

Events.on("loadingFinished", player => {
  setCharacterName(player);
  const savedLook = info(player) && info(player).look;
  if (savedLook) player.setLook(savedLook, error => { if (error) console.warn("[hogwarts-rp] appearance restore failed", error.code); setCharacterName(player); });
  applySpellPolicy(player);
  const savedItems = state.inventory[account(player)];
  if (savedItems && savedItems.length) player.inventory.replace(savedItems, error => { if (error) console.warn("[hogwarts-rp] inventory restore failed", error.code); });
  update(player); pushPlayerList();
});
Events.on("playerAppearanceChanged", (player, look) => {
  if (!look || !info(player) || !look.presets || !Object.keys(look.presets).length) return;
  state.characters[account(player)].look = look; save("characters"); setCharacterName(player);
});
Events.on("playerDisconnect", () => pushPlayerList());
Events.on("playerInventoryUpdated", (player, items) => {
  if (bagGuardSkip(player, items)) return;   // BAG_GUARD_V1
  state.inventory[account(player)] = items; save("inventory"); update(player);
});
Events.on("housePointsChange", (house, points) => {
  state.points = HousePoints.all(); save("points"); pushPlayerList(); Events.emitAllClients("hrp:points", { house, points });
});
Events.on("playerRegionChanged", () => {});

Events.onClient("hrp:diag", (player, payload) => {
  console.log("[hogwarts-rp] CLIENT WEBVIEW " + player.nickname + ": " + JSON.stringify(payload));
});

Events.onClient("hrp:request", player => update(player));
Events.onClient("hrp:train:board", player => {
  trainPassengers.add(account(player));
  notice(player, "You are on the passenger list for the next Hogwarts Express arrival.");
});
Events.onClient("hrp:character:create", (player, raw) => {
  const first = String(raw && raw.first || "").trim(), last = String(raw && raw.last || "").trim(), age = Number(raw && raw.age);
  if (!first || first.length > 24 || !last || last.length > 24 || !Number.isInteger(age) || age < 11 || age > 100) return notice(player, "Enter a valid first name, surname, and age (11–100).");
  if (info(player)) return notice(player, "A character is already saved for this account.");
  state.characters[account(player)] = { first, last, age, house: null, hunger: CONFIG.hunger.max, createdAt: new Date().toISOString(), sortingProfile: Math.random() };
  save("characters"); player.setNametagText(first + " " + last); notice(player, "Character created. Visit the Sorting Hat for your house ceremony."); update(player);
});
Events.onClient("hrp:sorting", player => {
  notice(player, "The Sorting Hat now uses the question-based Academy ceremony.");
});
Events.onClient("hrp:npc:talk", (player, raw) => {
  const npc = (CONFIG.npcs || []).find(x => x.key === String(raw && raw.key));
  if (!npc || !npc.position || !near(player, npc.position, Number(npc.radius) || 350)) return;
  const lines = Array.isArray(npc.dialogue) ? npc.dialogue : [];
  if (!lines.length) return notice(player, String(npc.label || npc.key) + " has nothing to say just now.");
  const c = info(player), line = lines[Math.floor(Math.random() * lines.length)];
  player.sendChat(String(npc.label || npc.key) + ": " + String(line).replaceAll("{name}", c ? c.first : player.nickname).slice(0, 220));
});
Events.onClient("hrp:floo", (player, raw) => {
    if (flooCurfewBlocked(player)) return;
  const item = CONFIG.flooDestinations.find(x => x.id === String(raw && raw.id));
  if (!item) return notice(player, "That Floo destination is not available.");
  try { player.fastTravel(item.id); } catch (error) { notice(player, "Floo travel failed: " + error.message); }
});
Events.onClient("hrp:meal", player => {
  // Server checks Hogwarts location and rate limits the client seat signal.
  const where = getLocation(player), zones = CONFIG.diningZones || [];
  if (!(where && where.regionId === "HOG_GreatHall") && !zones.some(zone => near(player, zone, Number(zone.radius) || 350))) return notice(player, "Meals are served in the Great Hall.");
  if (Date.now() - (mealCooldown.get(account(player)) || 0) < 7000) return;
  mealCooldown.set(account(player), Date.now());
  const c = info(player); if (!c) return notice(player, "Create a character first.");
  c.hunger = Math.min(CONFIG.hunger.max, Number(c.hunger || 0) + CONFIG.hunger.mealRestore); save("characters"); update(player);
});
Events.onClient("hrp:spell:grant", (player, raw) => {
  if (!isStaff(player)) return notice(player, "Staff permission required.");
  const target = PlayerManager.getAll().find(p => account(p) === key(raw && raw.account));
  const spell = canonicalSpell(raw && raw.spell);
  if (!target || !spell || !ALL_STANDARD_SPELLS.includes(spell)) return notice(player, "Choose an online player and a supported spell.");
  const list = state.teaching[account(target)] || [];
  if (!list.includes(spell)) list.push(spell);
  state.teaching[account(target)] = list; save("teaching"); applySpellPolicy(target); update(target); update(player); notice(player, "Granted " + spell + " to " + target.nickname + ".");
});
Events.onClient("hrp:inventory:grant", (player, raw) => {
  if (!isStaff(player)) return notice(player, "Staff permission required.");
  const target = PlayerManager.getAll().find(p => account(p) === key(raw && raw.account));
  const itemId = String(raw && raw.itemId || ""), count = Math.max(1, Math.min(20, Math.floor(Number(raw && raw.count) || 1)));
  if (!target || !/^[A-Za-z0-9_]{1,80}$/.test(itemId)) return notice(player, "Choose a player and valid game inventory item.");
  target.inventory.give(itemId, count, {}, error => { if (error) notice(player, "Inventory grant failed: " + error.code); else notice(player, "Item grant sent."); });
});
Events.onClient("hrp:points:change", (player, raw) => {
  if (!isStaff(player)) return notice(player, "Staff permission required.");
  const house = validHouse(raw && raw.house), delta = Math.trunc(Number(raw && raw.delta)), reason = String(raw && raw.reason || "").trim().slice(0, CONFIG.limits.maxReasonLength);
  if (!house || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000 || !reason) return notice(player, "Choose a house, points from 1 to 1000, and a reason.");
  const signed = raw.delta < 0 ? -Math.abs(delta) : Math.abs(delta), total = HousePoints.add(house, signed);
  state.ledger.push({ at: new Date().toISOString(), by: player.nickname, house, delta: signed, total, reason }); state.ledger = state.ledger.slice(-2000); save("ledger");
  notice(player, house + " points updated to " + total + ".");
});
Events.onClient("hrp:case:file", (player, raw) => {
  const accused = String(raw && raw.accused || "").trim(), summary = String(raw && raw.summary || "").trim();
  if (!accused || accused.length > 64 || !summary || summary.length > CONFIG.limits.maxCaseText) return notice(player, "Enter an account name and case summary.");
  state.cases.push({ id: "case-" + Date.now() + "-" + Math.floor(Math.random() * 9999), accused, summary, filedBy: player.nickname, status: "Open", createdAt: new Date().toISOString(), officer: null });
  save("cases"); notice(player, "Case filed for Ministry review."); update(player);
});
Events.onClient("hrp:case:update", (player, raw) => {
  if (!isStaff(player)) return notice(player, "Ministry staff permission required.");
  const item = state.cases.find(x => x.id === String(raw && raw.id));
  if (!item || !["Open", "Under review", "Resolved", "Dismissed"].includes(String(raw && raw.status))) return notice(player, "That case update is invalid.");
  item.status = String(raw.status); item.officer = player.nickname; item.updatedAt = new Date().toISOString(); save("cases");
  for (const p of PlayerManager.getAll()) update(p);
});
Events.onClient("hrp:admin:sort", (player, raw) => {
  if (!isAdmin(player)) return notice(player, "Administrator permission required.");
  const target = PlayerManager.getAll().find(p => account(p) === key(raw && raw.account)), house = validHouse(raw && raw.house);
  if (!target || !house) return notice(player, "Choose a connected player and house.");
  const c = info(target); if (!c) return notice(player, "Player needs a character first.");
  c.house = house; c.sortedAt = c.sortedAt || new Date().toISOString(); save("characters"); target.house = house; update(target); pushPlayerList();
});

// Persistent hunger decays independently of client input. The period clock is a configurable RP clock.
setInterval(() => {
  let changed = false;
  for (const c of Object.values(state.characters)) if (Number.isFinite(c.hunger)) { c.hunger = Math.max(0, c.hunger - CONFIG.hunger.decayPerMinute); changed = true; }
  if (changed) save("characters");
  for (const player of PlayerManager.getAll()) update(player);
}, 60000);
setInterval(() => {
  if (!CONFIG.train.enabled) return;
  const train = World.hogwartsExpress;
  if (!train.get().spawned) { train.spawn(0); train.moveTo(CONFIG.train.stationStop); }
}, 900000);
Events.on("trainStopped", t => {
  const express = World.hogwartsExpress, stop = express.stops.find(x => x.id === CONFIG.train.stationStop);
  if (!stop || Math.abs(t - stop.t) > 0.001) return;
  Chat.sendToAll("The Hogwarts Express has arrived at Hogsmeade station.");
  setTimeout(() => {
    for (const player of PlayerManager.getAll()) {
      if (!trainPassengers.has(account(player))) continue;
      trainPassengers.delete(account(player));
      try { player.fastTravel(CONFIG.train.arrivalDestination); } catch (_) {}
    }
    express.depart();
  }, CONFIG.train.platformWaitMs);
});

console.log("[hogwarts-rp] Custom Hogwarts RP resource started.");


// ===== FLOO CLOSED DURING CURFEW (set by academy-trace: /floo on|off, /trace hours) =====
function flooCurfewBlocked(player) {
    try {
        const fs = require("fs"), path = require("path");
        const res = path.join(__dirname, "..", "..");
        const rd = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch (_) { return {}; } };
        const cfg = Object.assign({ enabled: true, start: 21, end: 6, flooClosure: true }, rd(path.join(res, "academy-trace", "data", "trace.json")));
        if (cfg.enabled === false || !cfg.flooClosure) return false;
        const h = Number(World.hour);
        const night = cfg.start > cfg.end ? (h >= cfg.start || h < cfg.end) : (h >= cfg.start && h < cfg.end);
        if (!night) return false;
        const k = String(player.nickname || "").trim().toLowerCase();
        if (k === "reiss1892") return false;
        const e = rd(path.join(res, "academy-ui", "data", "roles.json"))[k];
        if (e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster")) return false;
        if (String(rd(path.join(res, "academy-ui", "data", "permissions.json"))[k] || "").toLowerCase() === "admin") return false;
        try { player.sendChat("[Floo] The Floo Network is closed until morning."); } catch (_) {}
        return true;
    } catch (_) { return false; }
}

// ===== ALT_BAGS_V1: each character keeps their own satchel (swapped when you change character) =====
Events.on("academy:alt:switch", (nick, fromSlot, toSlot) => {
  try {
    const n = String(nick || "").trim().toLowerCase();
    const p = PlayerManager.getAll().find(x => String(x.nickname || "").trim().toLowerCase() === n);
    const acc = p ? account(p) : n;
    let current = state.inventory[acc];
    if (p) { try { const live = p.inventory.list(); if (Array.isArray(live) && (live.length || !(Array.isArray(current) && current.length))) current = live; } catch (_) {} }   // BAG_GUARD_V1
    if (Array.isArray(current)) state.inventory[acc + "#slot" + fromSlot] = current; else delete state.inventory[acc + "#slot" + fromSlot];
    const next = state.inventory[acc + "#slot" + toSlot];
    state.inventory[acc] = Array.isArray(next) ? next : [];
    delete state.inventory[acc + "#slot" + toSlot];
    save("inventory");
    if (p) p.inventory.replace(state.inventory[acc], e => { if (e) console.warn("[hogwarts-rp] alt bag swap failed", e.code); });
    console.log("[hogwarts-rp] satchel swapped for " + acc + ": slot " + fromSlot + " -> " + toSlot);
  } catch (e) { console.warn("[hogwarts-rp] alt bag swap error", e && e.message); }
});

// ===== BAG_GUARD_V1: never let an empty or half-loaded bag overwrite a saved one =====
const bagReady = new Map();
Events.on("loadingFinished", (player) => { bagReady.set(player.id, Date.now() + 8000); });
Events.on("playerDisconnect", (player) => { if (player) bagReady.delete(player.id); });
function bagGuardSkip(player, items) {
  try {
    const t = bagReady.get(player.id);
    if (!t || Date.now() < t) return true;   // still loading: the saved bag is being put back
    const saved = state.inventory[account(player)];
    if (Array.isArray(items) && items.length === 0 && Array.isArray(saved) && saved.length > 0) {
      console.warn("[hogwarts-rp] BAG_GUARD kept " + account(player) + "'s saved bag (" + saved.length + " stacks) - the game reported it empty");
      return true;
    }
  } catch (_) {}
  return false;
}
console.log("[hogwarts-rp] BAG_GUARD_V1 ready");

// ===== SPELL_SYNC_V1: use the learned spells academy-management keeps (per character), so both send the same list =====
function mgmtLearned(player) {
  try {
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, "../academy-ui/data/teaching.json"), "utf8"));
    const l = (t && t.learned) || {};
    const list = l[account(player)] || l[String(player.nickname || "").trim().toLowerCase()] || [];
    return Array.isArray(list) ? list.filter(x => /^Spell_/.test(String(x))) : [];
  } catch (_) { return []; }
}
console.log("[hogwarts-rp] SPELL_SYNC_V1 ready");

// ===== WIPEINV_V1: /wipeinv <account> [all] [yes] - admins empty a player's satchel from in game =====
Events.on("chatCommand", (player, message, command) => {
  if (key(command) !== "wipeinv") return;
  const say = (t) => { try { player.sendChat("[Inventory] " + t); } catch (_) {} };
  if (!isAdmin(player)) return say("Only admins can wipe inventories.");
  const a = String(message || "").trim().split(/\s+/).slice(1);
  const who = key(a[0]), all = a.some(x => key(x) === "all"), yes = a.some(x => key(x) === "yes");
  if (!who) return say("Use /wipeinv <account> to empty their current character's satchel, or /wipeinv <account> all for every character.");
  const live = PlayerManager.getAll().find(p => account(p) === who || key(p.getNametagText && p.getNametagText()) === who);
  const acc = live ? account(live) : who;
  const keys = Object.keys(state.inventory).filter(k => k === acc || (all && k.startsWith(acc + "#slot")));
  if (!live && !keys.length) return say("No saved inventory for '" + acc + "'. Use their account name (e.g. mortica_).");
  const count = keys.reduce((n, k) => n + (Array.isArray(state.inventory[k]) ? state.inventory[k].length : 0), 0);
  const what = all ? "every character of " + acc : acc + "'s current character";
  if (!yes) return say("This empties the satchel of " + what + " (" + count + " item stacks). Type /wipeinv " + acc + (all ? " all" : "") + " yes to do it.");
  for (const k of keys) { if (k === acc) state.inventory[k] = []; else delete state.inventory[k]; }
  if (live) state.inventory[acc] = [];
  save("inventory");
  if (live) { try { live.inventory.replace([], e => { if (e) say("The game refused to clear the live bag: " + e.code); }); } catch (e) { say("Couldn't clear the live bag: " + e.message); } }
  console.log("[hogwarts-rp] " + player.nickname + " wiped the inventory of " + what + " (" + count + " stacks)");
  say("Done: emptied the satchel of " + what + ".");
});
