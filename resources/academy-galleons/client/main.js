// academy-galleons client: the "[F] Speak to Ollivander" prompt and the wand shop window.
// The server decides prices, checks you're at the counter and that you can pay.
let shopSpot = null;
let atShop = false;
let shopView = null;
let shopOpen = false;

const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

Events.on("academy:wandshop:spot", (raw) => { const d = parse(raw); if (Number.isFinite(d.x)) shopSpot = d; });

setInterval(() => {
    if (!shopSpot || shopOpen) return;
    let pos = null; try { pos = LocalPlayer.getPosition(); } catch (_) {}
    const near = !!pos && Math.hypot(pos.x - shopSpot.x, pos.y - shopSpot.y, pos.z - shopSpot.z) <= 300;
    try {
        if (near && !atShop) Hud.showPrompt(Key.getLabel("f"), "Speak to Ollivander", shopSpot.x, shopSpot.y, shopSpot.z + 120);
        if (!near && atShop) Hud.hidePrompt();
    } catch (_) {}
    atShop = near;
}, 250);

Key.bind("f", () => {
    if (atShop && !shopOpen) Events.emitServer("academy:wandshop:open", {});
});

function ensureView() {
    if (shopView !== null) return;
    shopView = Web.createView("fw://resources/academy-galleons/ui/index.html", { zIndex: 220, visible: true, focus: false });
    Web.on(shopView, "academy:wandshop:close", () => setShop(false));
    Web.on(shopView, "academy:wandshop:buy", (raw) => Events.emitServer("academy:wandshop:buy", parse(raw)));
}
function setShop(open, data) {
    ensureView();
    shopOpen = open;
    Web.emit(shopView, "academy:wandshop:visibility", { visible: open });
    if (open && data) Web.emit(shopView, "academy:wandshop:data", data);
    Web.focusView(shopView, open);
    try { Events.emit("academy:menu:visible", open); } catch (_) {}
    if (open) { try { Hud.hidePrompt(); } catch (_) {} atShop = false; }
}
Events.on("academy:wandshop:show", (raw) => setShop(true, parse(raw)));
Events.on("academy:wandshop:result", (raw) => { if (shopView !== null) Web.emit(shopView, "academy:wandshop:result", parse(raw)); });

try { Events.emitServer("academy:galleons:request", {}); } catch (_) {}
