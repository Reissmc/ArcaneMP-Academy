// academy-emotes: N opens the emote menu, F sits on the game's own chairs and benches.
const MENU_URL = "fw://resources/academy-emotes/ui/index.html";
const SIT_CLIP = "/Game/Animation/Human/Stations/Sitting/HUF_STN_SIT_Bench_Idle_EatingApple_ANM.HUF_STN_SIT_Bench_Idle_EatingApple_ANM";
const SEAT_RADIUS = 220;

let view = null, menuOpen = false, pageReady = false, custom = [];
let seated = false, seatExit = null, prompt = "";

function notify(text) { try { Events.sendChat("[Emotes] " + text); } catch (_) {} }
function debugLog(text) {}

/* ---------- emote menu ---------- */
try {
    view = Web.createView(MENU_URL, { visible: false, focus: false, zIndex: 6000 });
} catch (error) {
    console.log("[academy-emotes] Could not create menu: " + error);
}

function house() {
    try { const h = String(LocalPlayer.stateInfo && LocalPlayer.stateInfo.getHouse ? LocalPlayer.stateInfo.getHouse() : ""); return h; } catch (_) { return ""; }
}

function openMenu() {
    if (!view || menuOpen) return;
    menuOpen = true;
    hidePrompt();
    try { Events.emitServer("academy:emotes:request", {}); } catch (_) {}
    Web.showView(view);
    Web.focusView(view, true);
    Web.emit(view, "emotes:open", { seated, custom });
}

function closeMenu() {
    if (!view || !menuOpen) return;
    menuOpen = false;
    Web.focusView(view, false);
    Web.hideView(view);
}

function stopAll() {
    try { LocalPlayer.finishActivity(); } catch (_) {}
    try { LocalPlayer.stopEmote(); } catch (_) {}
}

function play(emote) {
    if (!emote || typeof emote !== "object") return;
    if (seated) { notify("Stand up first (press F)."); return; }
    let ok = false;
    try {
        if (emote.type === "activity") {
            try { LocalPlayer.stopEmote(); } catch (_) {}
            ok = emote.variant ? LocalPlayer.startActivity(emote.id, emote.variant) : LocalPlayer.startActivity(emote.id);
        } else if (emote.type === "clip" && /^\/Game\//.test(String(emote.path))) {
            try { LocalPlayer.finishActivity(); } catch (_) {}
            ok = LocalPlayer.playClip(emote.path, { loop: !!emote.loop, hold: !!emote.hold });
        }
    } catch (error) {
        console.log("[academy-emotes] Play error: " + error);
    }
    if (!ok) notify("You can't do that right now. Stand still, on foot and off your broom.");
}

if (view) {
    Key.bind("n", () => { if (menuOpen) closeMenu(); else openMenu(); });
    Web.on(view, "emotes:ready", () => { pageReady = true; });
    Web.on(view, "emotes:close", () => closeMenu());
    Web.on(view, "emotes:play", (emote) => { closeMenu(); play(emote); });
    Web.on(view, "emotes:stop", () => { closeMenu(); stopAll(); });
    Events.on("academy:emotes:custom", (raw) => {
        try {
            custom = typeof raw === "string" ? JSON.parse(raw) : (raw || []);
            if (menuOpen) Web.emit(view, "emotes:custom", custom);
        } catch (_) {}
    });
}

/* ---------- seating ---------- */
function seatsNearby() {
    let list = [];
    try { list = LevelObjects.interactions({ radius: SEAT_RADIUS + 200, enabled: true }) || []; } catch (_) { return []; }
    const p = LocalPlayer.getPosition();
    if (!p) return [];
    return list
        .filter(item => item && /sit/i.test(String(item.action || "")) && item.position)
        .map(item => ({ item, d: Math.hypot(item.position.x - p.x, item.position.y - p.y, (item.position.z - p.z) * 0.5) }))
        .filter(x => x.d <= SEAT_RADIUS)
        .sort((a, b) => a.d - b.d)
        .map(x => x.item);
}

function seatYaw(seat) {
    // The sit point is in front of the seat and the player faces away from it,
    // so face from the seat's centre out through the sit point.
    try {
        const info = seat.key ? LevelObjects.describe(seat.key) : null;
        const c = info && (info.position || info.location);
        if (c && Math.hypot(seat.position.x - c.x, seat.position.y - c.y) > 5) {
            return Math.atan2(seat.position.y - c.y, seat.position.x - c.x) * 180 / Math.PI;
        }
    } catch (_) {}
    if (Number.isFinite(seat.yaw)) return seat.yaw;
    // Fallback: face back towards where the player walked up from.
    const p = LocalPlayer.getPosition();
    return p ? Math.atan2(p.y - seat.position.y, p.x - seat.position.x) * 180 / Math.PI : 0;
}

function sit(seat) {
    const p = LocalPlayer.getPosition();
    const at = seat.position;
    const yaw = seatYaw(seat);
    stopAll();
    if (!LocalPlayer.anchor({ x: at.x, y: at.y, z: at.z, yaw, camera: true })) {
        notify("You can't sit down right now.");
        return;
    }
    // Stand up a little in front of the seat.
    const rad = yaw * Math.PI / 180;
    seatExit = { x: at.x + Math.cos(rad) * 70, y: at.y + Math.sin(rad) * 70, z: at.z, yaw };
    if (p && Math.hypot(p.x - at.x, p.y - at.y) < 250) seatExit = { x: p.x, y: p.y, z: p.z, yaw };
    try { LocalPlayer.playClip(SIT_CLIP, { loop: false, hold: true }); } catch (_) {}
    seated = true;
}

function stand() {
    if (!seated) return;
    seated = false;
    try { LocalPlayer.releaseAnchor(seatExit || undefined); } catch (_) {}
    try { LocalPlayer.stopEmote(); } catch (_) {}
    seatExit = null;
}

Events.on("anchorReleased", () => {
    if (!seated) return;
    seated = false;
    seatExit = null;
    try { LocalPlayer.stopEmote(); } catch (_) {}
});

Key.bind("f", () => {
    if (menuOpen) return;
    if (seated) { stand(); return; }
    const seat = seatsNearby()[0];
    if (seat) sit(seat);
});

function hidePrompt() {
    if (!prompt) return;
    try { Hud.hidePrompt(); } catch (_) {}
    prompt = "";
}

setInterval(() => {
    if (menuOpen) return;
    try {
        if (seated) {
            const a = LocalPlayer.getAnchor();
            if (a && prompt !== "stand") { Hud.showPrompt(Key.getLabel("f"), "Stand up", a.x, a.y, a.z + 120); prompt = "stand"; }
            return;
        }
        const seat = seatsNearby()[0];
        if (seat) {
            const id = "sit:" + (seat.key || seat.position.x + "," + seat.position.y);
            if (prompt !== id) { Hud.showPrompt(Key.getLabel("f"), "Sit", seat.position.x, seat.position.y, seat.position.z + 90); prompt = id; }
        } else hidePrompt();
    } catch (_) {}
}, 250);

console.log("[academy-emotes] N = emote menu, F = sit / stand.");

/* ---------- SEATS v2: Great Hall tables + chairs by mesh name ---------- */
// The game's benches are not interactables, so seats are worked out from nearby meshes.
// Great Hall: SM_HW_GH_Table actors; you sit on the bench side you're standing on, facing the table.
// While seated, arrow keys fine-tune the seat (left/right = closer/further from the table, up/down = height).
const TABLE_RE = /SM_HW_GH_Table/i;
const CHAIR_RE = /(chair|stool|armchair|sofa|couch|settee|bench|pew|seat)/i;
const NOT_SEAT_RE = /(table|desk|shadow|volume|spline|light|decal)/i;
let SEAT_IN = 130;     // distance of the sit point from the table's centre line (cm)
let SEAT_UP = 0;       // extra height for the sit point (cm)
let CHAIR_IN = 30;     // sit point distance in front of a chair's pivot (cm)
let lastSeat = null, seatCache = { t: 0, list: [] };

function boundsHalf(b) {
    // Returns half-extents {x,y} for whichever shape bounds come in, or null.
    try {
        if (!b) return null;
        if (b.extent) return { x: Math.abs(b.extent.x), y: Math.abs(b.extent.y) };
        if (b.boxExtent) return { x: Math.abs(b.boxExtent.x), y: Math.abs(b.boxExtent.y) };
        const mn = b.min || (b.box && b.box.min), mx = b.max || (b.box && b.box.max);
        if (mn && mx) return { x: Math.abs(mx.x - mn.x) / 2, y: Math.abs(mx.y - mn.y) / 2 };
    } catch (_) {}
    return null;
}

function tableSeat(obj, p) {
    const c = obj.position;
    const half = boundsHalf(obj.bounds);
    // Long axis: from bounds if we have them, otherwise Y (the Great Hall tables run along Y).
    const longIsY = half ? half.y >= half.x : true;
    const side = longIsY ? (p.x >= c.x ? 1 : -1) : (p.y >= c.y ? 1 : -1);
    let along = longIsY ? p.y : p.x;
    if (half) {
        const len = (longIsY ? half.y : half.x) - 40;
        const mid = longIsY ? c.y : c.x;
        along = Math.max(mid - len, Math.min(mid + len, along));
    }
    const z = c.z + SEAT_UP;
    const at = longIsY ? { x: c.x + side * SEAT_IN, y: along, z } : { x: along, y: c.y + side * SEAT_IN, z };
    const yaw = longIsY ? (side > 0 ? 180 : 0) : (side > 0 ? -90 : 90);
    const out = SEAT_IN + 110;
    const exit = longIsY ? { x: c.x + side * out, y: along, z: c.z, yaw: side > 0 ? 0 : 180 }
                         : { x: along, y: c.y + side * out, z: c.z, yaw: side > 0 ? 90 : -90 };
    return { key: obj.key + "#" + side + ":" + Math.round(along / 60), kind: "table", table: obj, side, longIsY, position: at, yaw, exit };
}

function chairSeat(obj, p) {
    const c = obj.position;
    const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || 1;
    const at = { x: c.x + dx / d * CHAIR_IN, y: c.y + dy / d * CHAIR_IN, z: c.z + SEAT_UP };
    const yaw = Math.atan2(dy, dx) * 180 / Math.PI;
    return { key: obj.key, kind: "chair", position: at, yaw, exit: { x: c.x + dx / d * 110, y: c.y + dy / d * 110, z: c.z, yaw } };
}

function seatsNearby() {
    const now = Date.now();
    if (now - seatCache.t < 400) return seatCache.list;
    let list = [];
    const p = LocalPlayer.getPosition();
    if (p) {
        let objs = [];
        try { objs = LevelObjects.near({ radius: 400 }) || []; } catch (_) {}
        for (const o of objs) {
            if (!o || !o.position || o.hidden) continue;
            const name = String(o.actor || "") + " " + String(o.mesh || "");
            const dist = Number.isFinite(o.distance) ? o.distance : 9999;
            if (TABLE_RE.test(name) && dist <= 160) list.push({ s: tableSeat(o, p), d: dist });
            else if (CHAIR_RE.test(name) && !NOT_SEAT_RE.test(name) && dist <= 120) list.push({ s: chairSeat(o, p), d: dist - 50 });
        }
        list = list.sort((a, b) => a.d - b.d).map(x => x.s);
    }
    seatCache = { t: now, list };
    return list;
}

function seatYaw(seat) { return seat.yaw; }

function sit(seat) {
    stopAll();
    const at = seat.position;
    if (!LocalPlayer.anchor({ x: at.x, y: at.y, z: at.z, yaw: seat.yaw, camera: true })) {
        notify("You can't sit down right now.");
        return;
    }
    seatExit = seat.exit;
    lastSeat = seat;
    try { LocalPlayer.playClip(SIT_CLIP, { loop: false, hold: true }); } catch (_) {}
    seated = true;
    debugLog("SIT " + seat.kind + " " + seat.key + " at " + JSON.stringify(at) + " yaw " + seat.yaw + " in " + SEAT_IN + " up " + SEAT_UP + " outer " + seat.outer + " back " + BENCH_BACK + " floor " + seat.floor);
}

function nudge(dIn, dUp) {
    if (!seated || !lastSeat) return;
    if (lastSeat.kind === "table") SEAT_IN += dIn; else CHAIR_IN += dIn;
    SEAT_UP += dUp;
    const p = lastSeat.kind === "table"
        ? { x: lastSeat.position.x, y: lastSeat.position.y }
        : null;
    const fresh = lastSeat.kind === "table"
        ? tableSeat(lastSeat.table, lastSeat.longIsY ? { x: lastSeat.table.position.x + lastSeat.side * 500, y: p.y } : { x: p.x, y: lastSeat.table.position.y + lastSeat.side * 500 })
        : null;
    const s = fresh || lastSeat;
    if (!fresh) { s.position.z += dUp; const r = s.yaw * Math.PI / 180; s.position.x += Math.cos(r) * dIn; s.position.y += Math.sin(r) * dIn; }
    try { LocalPlayer.anchor({ x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw, camera: false }); } catch (_) {}
    lastSeat = s; seatExit = s.exit;
    notify((s.kind === "table" ? "bench" : "chair") + " in=" + (s.kind === "table" ? SEAT_IN : CHAIR_IN) + " up=" + SEAT_UP);
    debugLog("NUDGE " + s.kind + " in=" + (s.kind === "table" ? SEAT_IN : CHAIR_IN) + " up=" + SEAT_UP);
}
Key.bind("left", () => nudge(-10, 0));
Key.bind("right", () => nudge(10, 0));
Key.bind("up", () => nudge(0, 10));
Key.bind("down", () => nudge(0, -10));

/* ---------- eating: sit at a Great Hall table while food is out ---------- */
setInterval(() => {
    if (!seated || !lastSeat || lastSeat.kind !== "table") return;
    try { Events.emitServer("academy:hunger:eat", {}); } catch (_) {}
}, 10000);

/* ---------- SEATS v3: find each bench with line traces ---------- */
// Benches aren't the same distance from every table, so we measure the bench where you stand:
// trace down along a line out from the table and find the bench's outer edge (seat height 25-70cm).
let BENCH_BACK = 50;   // sit point distance in from the bench's outer edge (cm); arrows tune this

function floorUnder(x, y, z) {
    try {
        const hit = World.lineTrace({ x, y, z: z + 50 }, { x, y, z: z - 400 }, { objectTypes: ["worldStatic"] });
        return hit && !hit.startPenetrating ? hit.location.z : null;
    } catch (_) { return null; }
}

function benchOuter(c, longIsY, side, along, floor) {
    let found = false, outer = null;
    for (let d = 40; d <= 320; d += 5) {
        const x = longIsY ? c.x + side * d : along;
        const y = longIsY ? along : c.y + side * d;
        let hit = null;
        try { hit = World.lineTrace({ x, y, z: floor + 120 }, { x, y, z: floor - 20 }, { objectTypes: ["worldStatic"] }); } catch (_) {}
        const h = hit && !hit.startPenetrating ? hit.location.z - floor : null;
        if (h !== null && h >= 25 && h <= 70) { found = true; outer = d; }
        else if (found && (h === null || h < 15)) break;
    }
    return outer;
}

function tableSeat(obj, p) {
    const c = obj.position;
    const half = boundsHalf(obj.bounds);
    const g = floorUnder(p.x, p.y, p.z);
    const floor = (g !== null && Math.abs(g - c.z) < 60) ? g : c.z;
    const axes = half ? [half.y >= half.x, !(half.y >= half.x)] : [true, false];
    for (const longIsY of axes) {
        const side = longIsY ? (p.x >= c.x ? 1 : -1) : (p.y >= c.y ? 1 : -1);
        const along = longIsY ? p.y : p.x;
        const outer = benchOuter(c, longIsY, side, along, floor);
        if (outer === null) continue;
        const dist = outer - BENCH_BACK;
        const at = longIsY ? { x: c.x + side * dist, y: along, z: floor + SEAT_UP } : { x: along, y: c.y + side * dist, z: floor + SEAT_UP };
        const yaw = longIsY ? (side > 0 ? 180 : 0) : (side > 0 ? -90 : 90);
        const ex = outer + 60;
        const exit = longIsY ? { x: c.x + side * ex, y: along, z: floor, yaw: side > 0 ? 0 : 180 }
                             : { x: along, y: c.y + side * ex, z: floor, yaw: side > 0 ? 90 : -90 };
        return { key: obj.key + "#" + side + ":" + Math.round(along / 60), kind: "table", table: obj, side, longIsY, along, outer, floor, position: at, yaw, exit };
    }
    // No bench found by tracing: fall back to the fixed distance.
    const longIsY = half ? half.y >= half.x : true;
    const side = longIsY ? (p.x >= c.x ? 1 : -1) : (p.y >= c.y ? 1 : -1);
    const along = longIsY ? p.y : p.x;
    const at = longIsY ? { x: c.x + side * SEAT_IN, y: along, z: floor + SEAT_UP } : { x: along, y: c.y + side * SEAT_IN, z: floor + SEAT_UP };
    const yaw = longIsY ? (side > 0 ? 180 : 0) : (side > 0 ? -90 : 90);
    const ex = SEAT_IN + 110;
    const exit = longIsY ? { x: c.x + side * ex, y: along, z: floor, yaw: side > 0 ? 0 : 180 } : { x: along, y: c.y + side * ex, z: floor, yaw: side > 0 ? 90 : -90 };
    return { key: obj.key + "#" + side + ":" + Math.round(along / 60), kind: "table", table: obj, side, longIsY, along, outer: null, floor, position: at, yaw, exit };
}

function nudge(dIn, dUp) {
    if (!seated || !lastSeat) return;
    SEAT_UP += dUp;
    let s = lastSeat;
    if (s.kind === "table") {
        if (s.outer !== null) BENCH_BACK -= dIn; else SEAT_IN += dIn;
        const dist = s.outer !== null ? s.outer - BENCH_BACK : SEAT_IN;
        const c = s.table.position;
        s.position = s.longIsY ? { x: c.x + s.side * dist, y: s.along, z: s.floor + SEAT_UP } : { x: s.along, y: c.y + s.side * dist, z: s.floor + SEAT_UP };
    } else {
        CHAIR_IN += dIn;
        s.position.z += dUp;
        const r = s.yaw * Math.PI / 180;
        s.position.x += Math.cos(r) * dIn; s.position.y += Math.sin(r) * dIn;
    }
    try { LocalPlayer.anchor({ x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw, camera: false }); } catch (_) {}
    const label = s.kind === "chair" ? "chair in=" + CHAIR_IN : (s.outer !== null ? "bench back=" + BENCH_BACK : "bench in=" + SEAT_IN);
    notify(label + " up=" + SEAT_UP);
    debugLog("NUDGE " + label + " up=" + SEAT_UP);
}

// Remember measured seats briefly so the Sit prompt doesn't re-trace every tick.
const tableSeatTraced = tableSeat;
const seatMemo = new Map();
tableSeat = function (obj, p) {
    const k = obj.key + "|" + Math.round(p.x / 25) + "|" + Math.round(p.y / 25);
    const m = seatMemo.get(k);
    if (m && Date.now() - m.t < 3000) return Object.assign({}, m.s, { position: Object.assign({}, m.s.position), exit: Object.assign({}, m.s.exit) });
    const s = tableSeatTraced(obj, p);
    if (seatMemo.size > 200) seatMemo.clear();
    seatMemo.set(k, { t: Date.now(), s });
    return s;
};

/* ---------- SEATS v3b: wider bench detection + diagnostics ---------- */
const TRACE_OPTS = [{ complex: true }, {}, { objectTypes: ["worldStatic"], complex: true }, { channel: "camera", complex: true }];

function traceHeight(x, y, floor, opts) {
    try {
        const hit = World.lineTrace({ x, y, z: floor + 150 }, { x, y, z: floor - 30 }, opts);
        return hit && !hit.startPenetrating ? Math.round(hit.location.z - floor) : null;
    } catch (_) { return "err"; }
}

function benchOuter(c, longIsY, side, along, floor) {
    for (const opts of TRACE_OPTS) {
        let found = false, outer = null;
        for (let d = 40; d <= 320; d += 5) {
            const x = longIsY ? c.x + side * d : along;
            const y = longIsY ? along : c.y + side * d;
            const h = traceHeight(x, y, floor, opts);
            if (typeof h === "number" && h >= 25 && h <= 70) { found = true; outer = d; }
            else if (found && (h === null || (typeof h === "number" && h < 15))) break;
        }
        if (outer !== null) return outer;
    }
    return null;
}

function seatProfile(s) {
    if (!s || s.kind !== "table" || !s.table) return;
    const c = s.table.position;
    for (let i = 0; i < TRACE_OPTS.length; i++) {
        const row = [];
        for (let d = 0; d <= 300; d += 20) {
            const x = s.longIsY ? c.x + s.side * d : s.along;
            const y = s.longIsY ? s.along : c.y + s.side * d;
            row.push(d + ":" + traceHeight(x, y, s.floor, TRACE_OPTS[i]));
        }
        debugLog("PROFILE opt" + i + " " + row.join(" "));
    }
}

const sitBeforeProfile = sit;
sit = function (seat) {
    sitBeforeProfile(seat);

};

const nudgeBeforeLog = nudge;
nudge = function (dIn, dUp) {
    nudgeBeforeLog(dIn, dUp);
    const s = lastSeat;
    if (s && s.kind === "table" && s.table) {
        const c = s.table.position;
        const dist = s.longIsY ? (s.position.x - c.x) * s.side : (s.position.y - c.y) * s.side;
        debugLog("TUNED " + s.table.key + " side " + s.side + " along " + Math.round(s.along) + " distFromCentre " + Math.round(dist) + " up " + SEAT_UP);
    }
};

/* ---------- CHAIRS_V4: chairs face their table; you sit on the chair, not where you stood ---------- */
const CHAIRV4_TABLE_RE = /(table|desk)/i;
const CHAIRV4_IGNORE_RE = /(shadow|volume|spline|light|decal|cloth|runner)/i;
const CHAIRV4_MAX = 150;   // a chair belongs to a table whose edge is within 1.5 m
let CHAIRV4_FWD = 8;       // sit point: cm from the chair's centre towards the table
function chairV4Aim(o, c) {
    const t = o.position, h = boundsHalf(o.bounds);
    if (!h) return { x: t.x, y: t.y };
    const a = { x: Math.max(t.x - h.x, Math.min(t.x + h.x, c.x)), y: Math.max(t.y - h.y, Math.min(t.y + h.y, c.y)) };
    return Math.hypot(a.x - c.x, a.y - c.y) < 15 ? { x: t.x, y: t.y } : a;   // chair inside a round table's box: aim at the centre
}
function chairV4Table(c) {
    let objs = [];
    try { objs = LevelObjects.near({ radius: 450 }) || []; } catch (_) { return null; }
    let best = null, bestD = CHAIRV4_MAX;
    for (const o of objs) {
        if (!o || !o.position || o.hidden) continue;
        const name = String(o.actor || "") + " " + String(o.mesh || "");
        if (!CHAIRV4_TABLE_RE.test(name) || CHAIRV4_IGNORE_RE.test(name)) continue;
        const a = chairV4Aim(o, c), d = Math.hypot(a.x - c.x, a.y - c.y);
        if (d > 1 && d < bestD) { best = { o, a, name }; bestD = d; }
    }
    return best;
}
const chairSeatBeforeV4 = chairSeat;
chairSeat = function (obj, p) {
    const s = chairSeatBeforeV4(obj, p);
    try {
        const c = obj.position, t = chairV4Table(c);
        if (!t) { try { debugLog("CHAIRV4 no table near " + obj.key + " - old facing"); } catch (_) {} return s; }
        const dx = t.a.x - c.x, dy = t.a.y - c.y, d = Math.hypot(dx, dy) || 1;
        const yaw = Math.atan2(dy, dx) * 180 / Math.PI;
        s.position = { x: c.x + dx / d * CHAIRV4_FWD, y: c.y + dy / d * CHAIRV4_FWD, z: s.position.z };
        s.yaw = yaw;
        s.exit = { x: c.x - dx / d * 90, y: c.y - dy / d * 90, z: c.z, yaw: yaw + 180 };   // stand up behind the chair
        try { debugLog("CHAIRV4 " + obj.key + " faces " + t.name + " yaw " + Math.round(yaw)); } catch (_) {}
    } catch (e) { try { debugLog("CHAIRV4 error " + e); } catch (_) {} }
    return s;
};
console.log("[academy-emotes] CHAIRS_V4: chairs face their table.");
