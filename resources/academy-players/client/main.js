// academy-players client: P (or /players) opens the player list; P or Esc closes it.
let plView = null;
let plOpen = false;
let plTimer = null;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };

function ensureView() {
    if (plView !== null) return;
    plView = Web.createView("fw://resources/academy-players/ui/index.html", { zIndex: 240, visible: true, focus: false });
    Web.on(plView, "academy:players:close", () => setOpen(false));
}
function setOpen(open) {
    ensureView();
    if (open === plOpen) return;
    plOpen = open;
    Web.emit(plView, "players:visibility", { visible: open });
    Web.focusView(plView, open);
    try { Events.emit("academy:menu:visible", open); } catch (_) {}
    clearInterval(plTimer);
    if (open) {
        Events.emitServer("academy:players:request", {});
        plTimer = setInterval(() => Events.emitServer("academy:players:request", {}), 5000);
    }
}
Key.bind("p", () => setOpen(!plOpen));
Events.on("academy:players:toggle", () => setOpen(!plOpen));
Events.on("academy:players:data", (raw) => { if (plView !== null) Web.emit(plView, "players:data", parse(raw)); });
setTimeout(() => { try { ensureView(); } catch (_) {} }, 3000);
