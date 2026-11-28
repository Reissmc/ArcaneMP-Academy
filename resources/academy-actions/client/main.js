// academy-actions client: hold Left Alt while looking at someone -> a white text list of actions.
// Scroll to move, F to choose, let go of Alt (or Esc) to close.
let listView = null;
let listOpen = false;
let altWasDown = false;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

function ensureView() {
    if (listView !== null) return;
    listView = Web.createView("fw://resources/academy-actions/ui/index.html", { zIndex: 240, visible: true, focus: false });
    Web.on(listView, "academy:actions:close", () => setOpen(false));
    Web.on(listView, "academy:actions:do", (raw) => {
        const d = parse(raw);
        if (d.action === "satchel") { setOpen(false); try { Events.emit("academy:inv:toggle"); } catch (_) {} return; }
        if (d.action === "admin") { setOpen(false); try { Events.emit("academy:admin:focus", String(d.target || "")); } catch (_) {} return; }
        if (d.action === "stop") { try { LocalPlayer.finishActivity(); } catch (_) {} }
        Events.emitServer("academy:actions:do", d);
        setOpen(false);
    });
}
function __ahSetOpenOrig(open) {
    ensureView();
    if (open === listOpen) return;
    listOpen = open;
    Web.emit(listView, "academy:actions:visibility", { visible: open });
    Web.focusView(listView, open);
    if (!open) return;
    let cam = null; try { cam = Camera.capture(); } catch (_) {}
    Events.emitServer("academy:actions:target", cam ? { position: cam.position, rotation: cam.rotation } : {});
}
function altHeld() {
    try { if (Key.isDown("lalt")) return true; } catch (_) {}
    try { if (Key.isDown("alt")) return true; } catch (_) {}
    return false;
}
// Key.bind ignores Alt, so watch the key's state instead.
setInterval(() => {
    if (listOpen) return;
    const down = altHeld();
    if (down && !altWasDown) { try { Events.emitServer("academy:actions:key", { src: "alt" }); } catch (_) {} setOpen(true); }
    altWasDown = down;
}, 40);
Events.on("academy:actions:toggle", () => setOpen(!listOpen));
Events.on("academy:actions:list", (raw) => { if (listView !== null) Web.emit(listView, "academy:actions:list", parse(raw)); });
Events.on("academy:actions:inspect", (raw) => {
    const d = parse(raw);
    try { Game.notify("[Inspect] " + d.name + (d.lines && d.lines.length ? " - " + d.lines.join(" ") : " - nothing stands out.")); } catch (_) {}
});
Events.on("academy:actions:result", (raw) => { const d = parse(raw); if (d.message) { try { Game.notify(d.message); } catch (_) {} } });
Events.on("academy:intro:met", (raw) => {
    const d = parse(raw);
    try { Game.notify(d.fresh ? d.name + " introduces themselves to you." : d.name + " reminds you who they are."); } catch (_) {}
});
setTimeout(() => { try { ensureView(); } catch (_) {} }, 3000);

// ===== NAMES OF PEOPLE YOU KNOW (drawn on your own screen only) =====
const introShown = new Map();
Events.on("academy:intro:labels", (raw) => {
    let list = []; try { list = typeof raw === "string" ? JSON.parse(raw) : (raw || []); } catch (_) {}
    const keep = new Set();
    for (const e of list) {
        keep.add(e.id);
        if (introShown.get(e.id) === e.text) continue;
        try { Nametags.setLabel(e.id, e.text, 0, 0xFFFFFFFF); introShown.set(e.id, e.text); } catch (_) {}
    }
    for (const id of Array.from(introShown.keys())) if (!keep.has(id)) { try { Nametags.clearLabel(id); } catch (_) {} introShown.delete(id); }
});

// ALT_HOLD_V2: tap does nothing, menu only stays while Alt is held
var __ahOpen = false, __ahOpenedAt = 0, __ahPhase = 0, __ahMiss = 0;
function setOpen(v) {
    __ahOpen = !!v; __ahMiss = 0;
    const r = __ahSetOpenOrig.apply(this, arguments);
    if (v) {
        __ahOpenedAt = Date.now(); __ahPhase = 1;
        try { Web.focusView(listView, false); } catch (_) {}   // keep keys with the game while we check for a tap
    } else __ahPhase = 0;
    return r;
}
setInterval(() => {
    try {
        if (!__ahOpen) return;
        const held = altHeld();
        if (__ahPhase === 1) { if (!held) { if (++__ahMiss >= 2) { setOpen(false); return; } } else __ahMiss = 0; }
        if (__ahPhase === 1 && Date.now() - __ahOpenedAt > 300) {
            __ahPhase = 2;
            try { Web.focusView(listView, true); } catch (_) {}  // still held: hand control to the menu
        }
    } catch (_) {}
}, 30);
