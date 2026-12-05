// academy-sorting client: cameras, seating and the dialogue/question screen for the Sorting Ceremony.
const URL = "fw://resources/academy-sorting/ui/index.html";
const SIT_CLIP = "/Game/Animation/Human/Stations/Sitting/HUF_STN_SIT_Bench_Idle_EatingApple_ANM.HUF_STN_SIT_Bench_Idle_EatingApple_ANM";
let view = null, active = false, free = false, seated = false, stool = null, promptOn = false, held = false, tourPrompt = null, seatZ = null, watchT = null;
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };

try { view = Web.createView(URL, { visible: false, focus: false, zIndex: 7000 }); }
catch (error) { console.log("[academy-sorting] Could not create view: " + error); }

function hold(on) {
    if (on && !held) { try { LocalPlayer.stopPlayerInput(); } catch (_) {} held = true; }
    if (!on && held) { try { LocalPlayer.restorePlayerInput(); } catch (_) {} held = false; }
    if (view) Web.emit(view, "ceremony:cine", { on: !!on });
}
function rot(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    return { pitch: Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI, yaw: Math.atan2(dy, dx) * 180 / Math.PI, roll: 0 };
}
function aim(position, target, duration) {
    try {
        Camera.clearLookAt();
        Camera.activate({ position, rotation: rot(position, target) }, { duration: duration == null ? 1.2 : duration, curve: "easeInOut" });
    } catch (error) { console.log("[academy-sorting] Camera: " + error); }
}
function restoreCamera(duration) {
    try { if (Camera.stop) Camera.stop(); } catch (_) {}
    try { Camera.clearLookAt(); if (Camera.active) Camera.restore({ duration: duration == null ? 1 : duration }); } catch (_) {}
}
function hidePrompt() { if (promptOn) { try { Hud.hidePrompt(); } catch (_) {} promptOn = false; } }

function seat() {
    if (!stool || seated) return;
    seated = true; free = false;
    hidePrompt();
    hold(true);
    const yaw = Number(stool.yaw) || 0;
    try { LocalPlayer.anchor({ x: stool.x, y: stool.y, z: Number.isFinite(seatZ) ? seatZ : stool.z - 90, yaw, camera: false }); } catch (_) {}
    try { LocalPlayer.playClip(SIT_CLIP, { loop: false, hold: true }); } catch (_) {}
}

function finish() {
    clearTimeout(filmT);
    active = false; free = false; seated = false; tourPrompt = null;
    hidePrompt();
    try { if (LocalPlayer.getAnchor()) LocalPlayer.releaseAnchor(true); } catch (_) {}
    try { LocalPlayer.stopEmote(); } catch (_) {}
    restoreCamera(1);
    hold(false);
    if (view) { Web.focusView(view, false); Web.emit(view, "ceremony:reset", {}); Web.hideView(view); }
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
}

Events.on("academy:ceremony:begin", (raw) => {
    const d = parse(raw) || {};
    active = true; seated = false; free = false; stool = d.stool || null;
    hold(true);
    try { Camera.fade({ to: 1, duration: 0.8, hold: true }); } catch (_) {}
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
    if (view) { Web.emit(view, "ceremony:reset", {}); Web.showView(view); }
});

Events.on("academy:ceremony:fade", (raw) => {
    const d = parse(raw) || {};
    try {
        if (d.to === 1) Camera.fade({ from: 0, to: 1, duration: 1, hold: true });
        else Camera.fade({ from: 1, to: 0, duration: 1.2 });
    } catch (_) {}
});

Events.on("academy:ceremony:camera", (raw) => {
    const d = parse(raw) || {};
    if (d.shot === "talk" && d.a && d.b) {
        const mid = { x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2, z: (d.a.z + d.b.z) / 2 + 50 };
        const dx = d.b.x - d.a.x, dy = d.b.y - d.a.y, len = Math.hypot(dx, dy) || 1;
        const px = -dy / len, py = dx / len;
        aim({ x: mid.x + px * 340 - dx / len * 80, y: mid.y + py * 340 - dy / len * 80, z: mid.z + 40 }, mid, 0);
    } else if (d.shot === "follow") {
        restoreCamera(1.2);
    } else if (d.shot === "hall" && d.from && d.stool) {
        const s = d.stool, f = d.from;
        aim({ x: f.x + (s.x - f.x) * 0.1, y: f.y + (s.y - f.y) * 0.1, z: f.z + 380 }, { x: s.x, y: s.y, z: s.z + 60 }, 1.5);
    } else if (d.shot === "hat" && d.stool) {
        const s = d.stool, r = (Number(s.yaw) || 0) * Math.PI / 180;
        const head = { x: s.x, y: s.y, z: s.z + 55 };
        aim({ x: s.x + Math.cos(r) * 240 + Math.sin(r) * 60, y: s.y + Math.sin(r) * 240 - Math.cos(r) * 60, z: s.z + 75 }, head, 1.5);
    }
});

Events.on("academy:ceremony:line", (raw) => { if (view) Web.emit(view, "ceremony:line", parse(raw)); });
Events.on("academy:ceremony:house", (raw) => { if (view) Web.emit(view, "ceremony:house", parse(raw)); });

Events.on("academy:ceremony:free", (raw) => {
    const d = parse(raw) || {};
    stool = d.stool || stool;
    restoreCamera(1);
    hold(false);
    free = true;
    if (view) Web.emit(view, "ceremony:hint", { text: "Walk to the Sorting Hat and press F to sit." });
});
Events.on("academy:ceremony:seat", (raw) => { const d = parse(raw) || {}; stool = d.stool || stool; seatZ = Number(d.z); seat(); });

Events.on("academy:ceremony:question", (raw) => {
    if (!view) return;
    Web.emit(view, "ceremony:question", parse(raw));
    Web.focusView(view, true);
});
if (view) {
    Web.on(view, "ceremony:answer", (raw) => {
        const d = parse(raw) || {};
        Web.focusView(view, false);
        try { Events.emitServer("academy:ceremony:answer", { index: Number(d.index) }); } catch (_) {}
    });
}

Events.on("academy:ceremony:end", () => finish());

// ===== ARRIVAL_V2: things to press F on, held/free control, items, the Hall watching =====
Events.on("academy:tour:hold", (raw) => { const d = parse(raw) || {}; hold(!!d.on); if (!d.on) restoreCamera(0.8); });
Events.on("academy:tour:prompt", (raw) => { const d = parse(raw) || {}; tourPrompt = d.id ? d : null; hidePrompt(); });
Events.on("academy:tour:item", (raw) => { if (view) Web.emit(view, "ceremony:item", parse(raw)); });
Events.on("academy:ceremony:hint", (raw) => { if (view) Web.emit(view, "ceremony:hint", parse(raw)); });
function nearPrompt() {
    if (!tourPrompt) return false;
    const p = LocalPlayer.getPosition();
    return !!(p && Math.hypot(p.x - tourPrompt.x, p.y - tourPrompt.y, (p.z - tourPrompt.z) * 0.5) <= (tourPrompt.range || 350));
}
Key.bind("f", () => {
    if (!active || held || !nearPrompt()) return;
    const id = tourPrompt.id; tourPrompt = null; hidePrompt();
    try { Events.emitServer("academy:tour:use", { id }); } catch (_) {}
});
setInterval(() => {
    if (!active || held || !tourPrompt) { if (!(active && free)) hidePrompt(); return; }
    const near = nearPrompt();
    if (near && !promptOn) { try { Hud.showPrompt(Key.getLabel("f"), tourPrompt.text || "Interact", tourPrompt.x, tourPrompt.y, tourPrompt.z + 60); promptOn = true; } catch (_) {} }
    else if (!near && promptOn) hidePrompt();
}, 250);
// Players in the Great Hall see the Sorting's lines and the house as it happens.
function watchShow(ms) {
    if (!view || active) return;
    Web.showView(view); clearTimeout(watchT);
    watchT = setTimeout(() => { if (!active && view) { Web.emit(view, "ceremony:reset", {}); Web.hideView(view); } }, ms);
}
Events.on("academy:ceremony:watch", (raw) => { const d = parse(raw) || {}; if (!view || active) return; Web.emit(view, "ceremony:line", d); watchShow((d.ms || 4000) + 300); });
Events.on("academy:ceremony:watchhouse", (raw) => { if (!view || active) return; Web.emit(view, "ceremony:house", parse(raw)); watchShow(7000); });
// ===== /ARRIVAL_V2 =====

Key.bind("f", () => {
    if (!active || !free || seated || !stool) return;
    const p = LocalPlayer.getPosition();
    if (!p || Math.hypot(p.x - stool.x, p.y - stool.y) > 300) return;
    seat();
    try { Events.emitServer("academy:ceremony:sit", {}); } catch (_) {}
});
Key.bind("space", () => { if (active && held) { try { Events.emitServer("academy:ceremony:skip", {}); } catch (_) {} } });

setInterval(() => {
    if (!active || !free || seated || !stool) { hidePrompt(); return; }
    const p = LocalPlayer.getPosition();
    const near = p && Math.hypot(p.x - stool.x, p.y - stool.y) <= 300;
    if (near && !promptOn) { try { Hud.showPrompt(Key.getLabel("f"), "Sit beneath the Sorting Hat", stool.x, stool.y, stool.z + 130); promptOn = true; } catch (_) {} }
    else if (!near) hidePrompt();
}, 250);

// ===== SORT_CINE_V1: film shots for the Great Hall =====
function filmView(pos, target, fov) { const v = { position: pos, rotation: rot(pos, target) }; if (fov) v.lens = { fov }; return v; }
function filmGo(v, dur) { try { Camera.activate(v, { duration: dur, curve: "easeInOut" }); } catch (_) { try { delete v.lens; Camera.activate(v, { duration: dur, curve: "easeInOut" }); } catch (e) { console.log("[academy-sorting] film: " + e); } } }
function filmMove(v, dur, ease) {
    try { if (Camera.animateTo) { Camera.animateTo(v, { duration: dur, easing: ease || "easeInOut" }); return; } } catch (_) {}
    filmGo(v, dur);
}
let filmT = null;
Events.on("academy:ceremony:camera", (raw) => {
    const d = parse(raw) || {};
    if (d.shot !== "film") return;
    clearTimeout(filmT);
    try { if (Camera.stop) Camera.stop(); Camera.clearLookAt(); } catch (_) {}
    const st = d.stool;
    if (d.type === "establish" && st && d.door) {
        // high and wide from behind the stool, looking back down the Hall at the doors, then a slow drift
        const e = d.door, back = Math.atan2(e.y - st.y, e.x - st.x);
        const a = { x: st.x + Math.cos(back) * 300, y: st.y + Math.sin(back) * 300, z: st.z + 750 };
        const b = { x: st.x + Math.cos(back) * 900, y: st.y + Math.sin(back) * 900, z: st.z + 520 };
        filmGo(filmView(a, e, 70), 0);
        filmT = setTimeout(() => filmMove(filmView(b, e, 60), 3.4), 60);
    } else if (d.type === "track" && Array.isArray(d.points) && d.points.length > 1) {
        // dolly alongside Cornelius as he walks up the aisle
        const [p0, p1] = d.points, dir = Math.atan2(p1.y - p0.y, p1.x - p0.x), side = dir + Math.PI / 2;
        const cam = (p) => ({ x: p.x + Math.cos(side) * 380 + Math.cos(dir) * 120, y: p.y + Math.sin(side) * 380 + Math.sin(dir) * 120, z: p.z + 90 });
        const secs = Math.max(2.5, Math.hypot(p1.x - p0.x, p1.y - p0.y) / (d.speed || 150));
        filmGo(filmView(cam(p0), { x: p0.x, y: p0.y, z: p0.z + 40 }, 55), 0.8);
        filmT = setTimeout(() => filmMove(filmView(cam(p1), { x: p1.x, y: p1.y, z: p1.z + 40 }, 55), secs, "linear"), 800);
    } else if (d.type === "shoulder" && d.from && d.at) {
        // over the student's shoulder, looking at Cornelius
        const e = d.from, p = d.at, a = Math.atan2(p.y - e.y, p.x - e.x);
        const pos = { x: e.x - Math.cos(a) * 170 + Math.cos(a + Math.PI / 2) * 45, y: e.y - Math.sin(a) * 170 + Math.sin(a + Math.PI / 2) * 45, z: e.z + 70 };
        filmGo(filmView(pos, { x: p.x, y: p.y, z: p.z + 65 }, 45), 0.8);
    } else if (d.type === "stool" && st) {
        // low in front of the stool, slow push-in while the Hat thinks
        const f = (Number(st.yaw) || 0) * Math.PI / 180, head = { x: st.x, y: st.y, z: st.z + 55 };
        filmGo(filmView({ x: st.x + Math.cos(f) * 420, y: st.y + Math.sin(f) * 420, z: st.z + 90 }, head, 45), 1.0);
        filmT = setTimeout(() => filmMove(filmView({ x: st.x + Math.cos(f) * 250, y: st.y + Math.sin(f) * 250, z: st.z + 75 }, head, 38), 20, "easeOut"), 1000);
    }
});
// ===== /SORT_CINE_V1 =====

// ===== INTRO_EXPRESS_V1: optional boarding animation =====
Events.on("academy:ceremony:clip", (raw) => { const d = parse(raw) || {}; if (!d.path) return; try { LocalPlayer.playClip(d.path, { loop: false }); } catch (_) {} });
Events.on("academy:ceremony:clipstop", () => { try { LocalPlayer.stopEmote(); } catch (_) {} });
// ===== /INTRO_EXPRESS_V1 =====
Events.on("resourceStop", (name) => { if (name === "academy-sorting" && active) finish(); });
console.log("[academy-sorting] Client ready.");
