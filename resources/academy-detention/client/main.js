// academy-detention client: F5 opens the Detention Panel; a banner counts down while you're in detention.
const PANEL_URL = "fw://resources/academy-detention/ui/index.html";
const BANNER_URL = "fw://resources/academy-detention/ui/banner.html";
let panel = null, banner = null, open = false;
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };

try {
    panel = Web.createView(PANEL_URL, { visible: false, focus: false, zIndex: 6200 });
    banner = Web.createView(BANNER_URL, { visible: false, focus: false, zIndex: 5200 });
} catch (error) { console.log("[academy-detention] Could not create views: " + error); }

function openPanel() {
    if (!panel || open) return;
    open = true;
    Web.emit(panel, "prefect:loading", {});
    Web.showView(panel);
    Web.focusView(panel, true);
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
    try { Events.emitServer("academy:detention:panel", {}); } catch (_) {}
}
function closePanel() {
    if (!panel || !open) return;
    open = false;
    Web.focusView(panel, false);
    Web.hideView(panel);
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
}

if (panel) {
    Key.bind("f5", () => { if (open) closePanel(); else openPanel(); });
    Web.on(panel, "prefect:close", () => closePanel());
    Web.on(panel, "prefect:refresh", () => { try { Events.emitServer("academy:detention:panel", {}); } catch (_) {} });
    Web.on(panel, "prefect:assign", (raw) => { const d = parse(raw) || {}; try { Events.emitServer("academy:detention:assign", { nick: String(d.nick || ""), minutes: Number(d.minutes), reason: String(d.reason || "") }); } catch (_) {} });
    Web.on(panel, "prefect:release", (raw) => { const d = parse(raw) || {}; try { Events.emitServer("academy:detention:release", { nick: String(d.nick || "") }); } catch (_) {} });
    Events.on("academy:detention:data", (raw) => { if (open) Web.emit(panel, "prefect:data", parse(raw)); });
    Events.on("academy:detention:result", (raw) => { if (open) Web.emit(panel, "prefect:result", parse(raw)); });
    Events.on("academy:detention:denied", () => closePanel());
}

if (banner) {
    Events.on("academy:detention:status", (raw) => {
        const d = parse(raw) || {};
        if (d.active) { Web.showView(banner); Web.emit(banner, "detention:status", d); }
        else { Web.emit(banner, "detention:status", d); Web.hideView(banner); }
    });
    Web.on(banner, "detention:ready", () => { try { Events.emitServer("academy:detention:status:request", {}); } catch (_) {} });
}

console.log("[academy-detention] F5 = Detention Panel.");

// ===== DETENTION ROOM DOOR (finder for /setdetentiondoor) =====
Events.on("academy:detention:finddoor", () => {
    let list = [];
    try { list = (Doors.list(600) || []).slice().sort((a, b) => a.dist - b.dist); } catch (_) {}
    try {
        Events.emitServer("academy:detention:door", { doors: list.slice(0, 5).map(d => ({
            name: String(d.name || ""), id: String(d.id || ""), path: String(d.path || ""), dist: Math.round(Number(d.dist) || 0),
        })) });
    } catch (_) {}
});

// ===== HOUSE POINTS (Detention Panel) =====
if (panel) {
    Web.on(panel, "prefect:points", (raw) => {
        const d = parse(raw) || {};
        try { Events.emitServer("academy:detention:points", { nick: String(d.nick || ""), amount: Number(d.amount), reason: String(d.reason || "") }); } catch (_) {}
    });
}


// ===== INCARCEROUS_V1 (client) =====
(function () {
    const URL = "fw://resources/academy-detention/ui/incarcerous.html";
    const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };
    let view = null, ready = false, pending = null, bound = false;
    // the spell itself: if the server misses the cast, the client tells it
    Events.on("spellCast", (path) => { try { if (/incarcerous/i.test(String(path || ""))) Events.emitServer("academy:incarcerous:fired", {}); } catch (_) {} });
    setTimeout(() => { try { Events.emitServer("academy:spells:extra:ask", {}); } catch (_) {} }, 4000);
    Events.on("academy:incarcerous:aim", () => {
        try { const c = Camera.capture(); Events.emitServer("academy:incarcerous:cast", { x: c.position.x, y: c.position.y, z: c.position.z, pitch: c.rotation.pitch, yaw: c.rotation.yaw }); } catch (_) {}
    });
    function close() {
        if (view === null) return;
        try { Web.destroyView(view); } catch (_) {}
        view = null; ready = false; pending = null;
        try { Events.emit("academy:menu:visible", false); } catch (_) {}
    }
    Events.on("academy:incarcerous:open", (raw) => {
        const d = parse(raw); if (!d) return;
        close();
        pending = d;
        try { view = Web.createView(URL, { focus: true, zIndex: 6300 }); } catch (e) { view = null; return; }
        try { Events.emit("academy:menu:visible", true); } catch (_) {}
        const v = view;
        Web.on(v, "inc:ready", () => { ready = true; if (pending) Web.emit(v, "inc:open", pending); });
        Web.on(v, "inc:send", (r) => { const x = parse(r) || {}; try { Events.emitServer("academy:incarcerous:send", { nick: String(x.nick || ""), minutes: Number(x.minutes), reason: String(x.reason || "") }); } catch (_) {} });
        Web.on(v, "inc:cancel", (r) => { const x = parse(r) || {}; try { Events.emitServer("academy:incarcerous:cancel", { nick: String(x.nick || "") }); } catch (_) {} close(); });
        Web.on(v, "inc:close", () => close());
    });
    Events.on("academy:incarcerous:result", (raw) => { const d = parse(raw) || {}; if (view !== null && ready) Web.emit(view, "inc:result", d); if (d.ok) setTimeout(close, 1600); });
    // the student being bound
    Events.on("academy:incarcerous:bound", (raw) => {
        const d = parse(raw) || {};
        if (!bound) { bound = true; try { LocalPlayer.stopPlayerInput(); } catch (_) {} }
        try { Game.notify("Ropes bind you! " + (d.by || "Someone") + " cast Incarcerous."); } catch (_) {}
    });
    Events.on("academy:incarcerous:free", () => { if (bound) { bound = false; try { LocalPlayer.restorePlayerInput(); } catch (_) {} } });
    // three rings of light circling a frozen student (everyone sees them)
    const rings = new Map();   // entity -> { keys, t }
    const RING = [{ z: -70, r: 58 }, { z: -10, r: 50 }, { z: 50, r: 44 }];
    function drawRings(entity, phase) {
        const r = rings.get(entity); if (!r) return;
        r.keys.forEach(k => { try { Shapes.destroy(k); } catch (_) {} }); r.keys = [];
        RING.forEach((g, i) => {
            const k = "incarc:" + entity + ":" + i, bob = Math.sin(phase + i * 2.1) * 6, glow = 0.65 + 0.35 * Math.sin(phase * 1.7 + i);
            try { Shapes.create(k, { type: "cylinder", center: { x: 0, y: 0, z: g.z + bob }, radius: g.r, height: 3, segments: 48,
                color: { r: 1, g: 0.78 * glow + 0.1, b: 0.3 * glow, a: 1 }, fill: { r: 0.9, g: 0.6, b: 0.2, a: 0.12 }, attachTo: entity }); r.keys.push(k); } catch (_) {}
        });
    }
    Events.on("academy:incarcerous:rings", (raw) => {
        const d = parse(raw) || {}, e = d.entity;
        const old = rings.get(e);
        if (old) { clearInterval(old.t); old.keys.forEach(k => { try { Shapes.destroy(k); } catch (_) {} }); rings.delete(e); }
        if (!d.on) return;
        const r = { keys: [], t: null, phase: 0 }; rings.set(e, r);
        drawRings(e, 0);
        r.t = setInterval(() => { r.phase += 0.35; drawRings(e, r.phase); }, 120);
        setTimeout(() => { const x = rings.get(e); if (x === r) { clearInterval(r.t); r.keys.forEach(k => { try { Shapes.destroy(k); } catch (_) {} }); rings.delete(e); } }, 95000);
    });
    Events.on("resourceStop", (name) => { if (name === "academy-detention") { rings.forEach(r => { clearInterval(r.t); r.keys.forEach(k => { try { Shapes.destroy(k); } catch (_) {} }); }); rings.clear(); close(); if (bound) { try { LocalPlayer.restorePlayerInput(); } catch (_) {} } } });
})();
// ===== /INCARCEROUS_V1 =====
