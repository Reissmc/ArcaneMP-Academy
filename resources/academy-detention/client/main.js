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
