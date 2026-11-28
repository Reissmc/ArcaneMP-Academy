// academy-inventory client: the one inventory. I (or /inv, or the Tab wheel) opens it; I or Esc closes it.
// Your character is drawn live on the left; the game's own inventory page stays shut.
let invView = null;
let invOpen = false;
let preview = 0;
let hole = { x: 0, y: 0, w: 0, h: 0, visible: false };
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

try { Game.setMenuPageEnabled("inventory", false); } catch (_) {}

function makePreview() {
    if (preview) return;
    try {
        preview = AvatarPreview.create({
            anchor: { view: invView, rect: hole },
            camera: { framing: "full", yaw: -8 },
            backdrop: { color: "rgba(0,0,0,0)", gradient: "rgba(0,0,0,0)", match: true },
            world: { scale: 0.45 }
        }) || 0;
    } catch (e) { preview = 0; console.log("[academy-inventory] preview unavailable: " + String(e)); }
}
function dropPreview() {
    if (!preview) return;
    try { AvatarPreview.destroy(preview); } catch (_) {}
    preview = 0;
}
function ensureView() {
    if (invView !== null) return;
    invView = Web.createView("fw://resources/academy-inventory/ui/index.html", { zIndex: 230, visible: true, focus: false });
    Web.on(invView, "academy:inv:close", () => setOpen(false));
    Web.on(invView, "academy:inv:hole", (raw) => {
        hole = Object.assign({ x: 0, y: 0, w: 0, h: 0, visible: false }, parse(raw));
        if (preview) { try { AvatarPreview.update(preview, { anchor: { view: invView, rect: hole } }); } catch (_) {} }
    });
    Web.on(invView, "academy:inv:action", (raw) => {
        const req = parse(raw);
        if (req.action === "tool") { let ok = false; try { ok = LocalPlayer.useTool(req.itemId); } catch (_) {} if (ok) setOpen(false); return; }
        Events.emitServer("academy:inv:action", req);
    });
}
function setOpen(open, tab) {
    ensureView();
    if (open === invOpen) { if (open && tab) Web.emit(invView, "academy:inv:visibility", { visible: true, tab }); return; }
    invOpen = open;
    Web.emit(invView, "academy:inv:visibility", { visible: open, tab: tab || "" });
    Web.focusView(invView, open);
    dropPreview();   // SATCHEL_V3: the new satchel screen has no live character preview
    try { Events.emit("academy:menu:visible", open); } catch (_) {}
    Events.emitServer(open ? "academy:inv:open" : "academy:inv:closed", {});
}
Key.bind("i", () => setOpen(!invOpen));
Events.on("academy:inv:toggle", () => setOpen(!invOpen));
Events.on("academy:inv:show", (tab) => setOpen(true, typeof tab === "string" ? tab : ""));   // from the Tab wheel / Academy menu
Events.on("academy:inv:data", (raw) => { if (invView !== null) Web.emit(invView, "academy:inv:data", parse(raw)); });
Events.on("academy:inv:result", (raw) => {
    const d = parse(raw);
    if (invOpen && invView !== null) Web.emit(invView, "academy:inv:result", d);
    else if (d.message) { try { Game.notify("[Bag] " + d.message); } catch (_) {} }
});
setTimeout(() => { try { ensureView(); } catch (_) {} }, 3000);
