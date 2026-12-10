// academy-floo: walk up to one of the game's Floo Flames and press F to open the Floo Network.
const FLOO_URL = "fw://resources/academy-floo/ui/index.html";
const USE_RADIUS = 300;            // cm from a flame's map icon

let view = null, open = false, prompt = "", here = null;
let icons = [], iconsAt = 0;

const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };
function notify(text) { try { Events.sendChat("[Floo] " + text); } catch (_) {} }

// FLOO_CURSOR_V1: after a trip the loading screen could leave the window holding the mouse, so the cursor stayed on screen.
// Now the window is thrown away after every trip (a fresh one is made for the next) and the mouse is handed back a few times.
function makeView() {
    try { view = Web.createView(FLOO_URL, { visible: false, focus: false, zIndex: 6100 }); }
    catch (error) { view = null; console.log("[academy-floo] Could not create view: " + error); return; }
    const v = view;
    Web.on(v, "floo:close", () => closeFloo());
    Web.on(v, "floo:travel", (raw) => {
        const d = parse(raw) || {};
        if (!d.to) return;
        try { Events.emitServer("academy:floo:travel", { from: here, to: String(d.to) }); } catch (_) {}
    });
}
function releaseMouse() {
    if (open) return;
    try { if (view) { Web.focusView(view, false); Web.hideView(view); } } catch (_) {}
}
function afterTrip() {
    closeFloo();
    const old = view; view = null;
    try { if (old) { Web.focusView(old, false); Web.destroyView(old); } } catch (_) {}
    makeView();
    for (const t of [500, 1500, 3000, 6000, 10000]) setTimeout(releaseMouse, t);
}
makeView();

function flames() {
    const now = Date.now();
    if (now - iconsAt > 3000) {
        iconsAt = now;
        try { icons = (MapIcons.list("fasttravel") || []).filter(i => i && i.id && i.position); } catch (_) { icons = []; }
    }
    return icons;
}

function nearestFlame() {
    const p = LocalPlayer.getPosition();
    if (!p) return null;
    let best = null, bestD = USE_RADIUS;
    for (const i of flames()) {
        const d = Math.hypot(i.position.x - p.x, i.position.y - p.y, (i.position.z - p.z) * 0.6);
        if (d < bestD) { best = i; bestD = d; }
    }
    return best;
}

function hidePrompt() { if (prompt) { try { Hud.hidePrompt(); } catch (_) {} prompt = ""; } }

function openFloo(flame) {
    if (!view || open) return;
    open = true; here = flame.id;
    hidePrompt();
    const known = flames().map(i => ({ id: i.id, title: i.title || i.label || null, position: i.position, state: i.state }));
    try { Events.emitServer("academy:floo:open", { at: flame.id, icons: known }); } catch (_) {}
    Web.emit(view, "floo:loading", { here: flame.title || flame.id });
    Web.showView(view);
    Web.focusView(view, true);
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
}

function closeFloo() {
    if (!view || !open) return;
    open = false;
    Web.focusView(view, false);
    Web.hideView(view);
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
}

Key.bind("f", () => {
    if (open) return;
    try { if (LocalPlayer.getAnchor()) return; } catch (_) {}
    const flame = nearestFlame();
    if (flame) openFloo(flame);
});

Events.on("academy:floo:list", (raw) => { if (open && view) Web.emit(view, "floo:list", parse(raw)); });
Events.on("academy:floo:result", (raw) => {
    const d = parse(raw) || {};
    if (d.ok) setTimeout(afterTrip, 900);
    else { if (open && view) Web.emit(view, "floo:error", d); notify(d.message || "The Floo Network couldn't take you there."); }
});

setInterval(() => {
    if (open) return;
    try {
        if (LocalPlayer.getAnchor()) { hidePrompt(); return; }
        const flame = nearestFlame();
        if (flame) {
            if (prompt !== flame.id) {
                Hud.showPrompt(Key.getLabel("f"), "Use the Floo Network", flame.position.x, flame.position.y, flame.position.z + 60);
                prompt = flame.id;
            }
        } else hidePrompt();
    } catch (_) {}
}, 300);

console.log("[academy-floo] Floo Network ready: press F at a Floo Flame.");
