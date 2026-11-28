// academy-potions client: F at a cauldron opens the brewing screen.
const URL = "fw://resources/academy-potions/ui/index.html";
const RANGE = 170;   // cm  (PROMPT_NEAREST_V2: only the cauldron you are standing at)
let view = null, open = false, cauldrons = [], prompt = false, promptId = null;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return null; } };

try { view = Web.createView(URL, { visible: false, focus: false, zIndex: 6200 }); } catch (e) { console.log("[academy-potions] view failed: " + e); }

function near() {
    let p = null; try { p = LocalPlayer.getPosition(); } catch (_) {}
    if (!p) return null;
    let best = null, bd = Infinity;
    cauldrons.forEach(c => { const d = Math.hypot(c.x - p.x, c.y - p.y, (c.z - p.z) * 0.6); if (d < bd) { bd = d; best = c; } });
    return best && bd <= RANGE ? best : null;
}
function hidePrompt() { if (prompt) { try { Hud.hidePrompt(); } catch (_) {} prompt = false; promptId = null; } }
// BREW_CAMERA_V1: look down into the real cauldron while brewing
let camOn = false, brewTarget = null;
function autoShot() {
    let p = null, v = null, rot = null;
    try { p = LocalPlayer.getPosition(); } catch (_) {}
    try { v = Camera.capture(); } catch (_) {}
    try { rot = LocalPlayer.getControlRotation(); } catch (_) {}
    if (!p) return null;
    const yaw = (rot && Number.isFinite(rot.yaw)) ? rot.yaw : (v && v.rotation ? v.rotation.yaw : 0);
    const r = yaw * Math.PI / 180, fx = Math.cos(r), fy = Math.sin(r);
    const target = { x: p.x + fx * 85, y: p.y + fy * 85, z: p.z - 25 };
    const back = 120, up = 140;
    return { target, view: { position: { x: target.x - fx * back, y: target.y - fy * back, z: target.z + up },
        rotation: { pitch: -Math.atan2(up, back) * 180 / Math.PI + 6, yaw, roll: 0 }, lens: { fov: 64 } } };
}
function camIn(c) {
    let shot = null;
    if (c && c.cam && c.cam.position) shot = { view: { position: c.cam.position, rotation: c.cam.rotation, lens: c.cam.lens || { fov: 64 } }, target: c.cam.target || null };
    if (!shot) shot = autoShot();
    brewTarget = shot ? shot.target : null;
    try { LocalPlayer.stopPlayerInput(); } catch (_) {}
    try { LocalPlayer.setVisibility(false); } catch (_) {}
    if (shot) { try { Camera.clearLookAt(); Camera.activate(shot.view, { duration: 1, curve: "easeInOut" }); camOn = true; } catch (_) {} }
}
function camOut() {
    try { if (camOn && Camera.active) Camera.restore({ duration: 0.8 }); } catch (_) {}
    camOn = false;
    try { LocalPlayer.setVisibility(true); } catch (_) {}
    try { LocalPlayer.restorePlayerInput(); } catch (_) {}
}
Events.on("resourceStop", (name) => { if (name === "academy-potions" && camOn) camOut(); });
Events.on("academy:potions:capcam", () => {
    let v = null; try { v = Camera.capture(); } catch (_) {}
    const a = autoShot();
    try { Events.emitServer("academy:potions:camview", JSON.stringify({ view: v, target: a ? a.target : null })); } catch (_) {}
});
let openCauldron = null;
function show() {
    if (!view || open) return;
    open = true; hidePrompt();
    camIn(openCauldron || near());
    Web.showView(view); Web.focusView(view, true);
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
}
function close() {
    if (!view || !open) return;
    open = false;
    Web.focusView(view, false); Web.hideView(view);
    camOut();
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
}

Events.on("academy:potions:cauldrons", (raw) => { const l = parse(raw); if (Array.isArray(l)) cauldrons = l; });
Events.on("academy:potions:open", (raw) => { const d = parse(raw); if (!d) return; show(); Web.emit(view, "potions:open", d); });
Events.on("academy:potions:started", (raw) => { const d = parse(raw); if (d) Web.emit(view, "potions:started", d); });
Events.on("academy:potions:result", (raw) => {
    const d = parse(raw); if (!d) return;
    if (!open && d.error) { try { Game.notify("[Potions] " + d.error); } catch (_) {} return; }
    Web.emit(view, "potions:result", d);
});

if (view) {
    Web.on(view, "potions:start", (d) => { try { let o = typeof d === "string" ? JSON.parse(d) : (d || {}); o.target = brewTarget; Events.emitServer("academy:potions:start", JSON.stringify(o)); } catch (_) {} });
    Web.on(view, "potions:finish", (d) => { try { Events.emitServer("academy:potions:finish", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
    Web.on(view, "potions:close", () => { try { Events.emitServer("academy:potions:cancel", {}); } catch (_) {} close(); });
}

Key.bind("f", () => { if (open || !view) return; const c = near(); if (c) { openCauldron = c; try { Events.emitServer("academy:potions:open", {}); } catch (_) {} } });

setInterval(() => {
    if (open || !cauldrons.length) { if (!open) hidePrompt(); return; }
    const c = near();
    if (!c) { hidePrompt(); return; }
    if (promptId !== c.id) {
        try { if (prompt) Hud.hidePrompt(); Hud.showPrompt(Key.getLabel("f"), "Brew a potion", c.x, c.y, c.z + 110); prompt = true; promptId = c.id; } catch (_) {}
    }
}, 250);
