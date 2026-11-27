// academy-clothes client: the "[F] Browse Gladrags Wizardwear" prompt and the shop window.
let spot = null, near = false, view = null, open = false;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

Events.on("academy:clothes:spot", (raw) => { const d = parse(raw); if (Number.isFinite(d.x)) spot = d; });

setInterval(() => {
    if (!spot || open) return;
    let pos = null; try { pos = LocalPlayer.getPosition(); } catch (_) {}
    const now = !!pos && Math.hypot(pos.x - spot.x, pos.y - spot.y, pos.z - spot.z) <= 300;
    try {
        if (now && !near) Hud.showPrompt(Key.getLabel("f"), "Browse Gladrags Wizardwear", spot.x, spot.y, spot.z + 120);
        if (!now && near) Hud.hidePrompt();
    } catch (_) {}
    near = now;
}, 250);
Key.bind("f", () => { if (near && !open) Events.emitServer("academy:clothes:open", {}); });

function ensureView() {
    if (view !== null) return;
    view = Web.createView("fw://resources/academy-clothes/ui/index.html", { zIndex: 225, visible: true, focus: false });
    Web.on(view, "academy:clothes:close", () => setOpen(false));
    Web.on(view, "academy:clothes:buy", (raw) => Events.emitServer("academy:clothes:buy", parse(raw)));
    Web.on(view, "academy:clothes:bag", () => { setOpen(false); setTimeout(() => Events.emit("academy:inv:show", "wardrobe"), 150); });
}
function setOpen(o, data) {
    ensureView();
    open = o;
    Web.emit(view, "academy:clothes:visibility", { visible: o });
    if (o && data) Web.emit(view, "academy:clothes:data", data);
    Web.focusView(view, o);
    try { Events.emit("academy:menu:visible", o); } catch (_) {}
    if (o) { try { Hud.hidePrompt(); } catch (_) {} near = false; }
    else Events.emitServer("academy:clothes:closed", {});
}
Events.on("academy:clothes:show", (raw) => setOpen(true, parse(raw)));
Events.on("academy:clothes:result", (raw) => {
    const d = parse(raw);
    if (view !== null && open) Web.emit(view, "academy:clothes:result", d);
    else if (d.message) { try { Game.notify("[Gladrags] " + d.message); } catch (_) {} }
});
// When the server inventory won't take gear, the game itself hands the piece over.
Events.on("academy:clothes:roll", (raw) => {
    const d = parse(raw);
    let ok = false, error = "";
    try { const r = LocalPlayer._rollGear(String(d.id || ""), true); ok = !!r; if (!ok) error = "NOT_GIVEN"; }
    catch (e) { error = String(e).slice(0, 80); }
    Events.emitServer("academy:clothes:rolled", JSON.stringify({ ok, error }));
});

try { Events.emitServer("academy:clothes:request", {}); } catch (_) {}
