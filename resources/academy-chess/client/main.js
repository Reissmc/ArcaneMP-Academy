// academy-chess client: "Play Wizard's Chess" prompt at chess tables, F to open the board.
let chessTables = [];
let chessView = null;
let chessOpen = false;
let nearTable = null;
let promptShown = false;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return null; } };

function view() {
    if (chessView !== null) return chessView;
    chessView = Web.createView("fw://resources/academy-chess/ui/index.html", { zIndex: 235, visible: true, focus: false });
    Web.on(chessView, "chess:close", () => setOpen(false));
    Web.on(chessView, "chess:sit", (raw) => Events.emitServer("academy:chess:sit", parse(raw) || {}));
    Web.on(chessView, "chess:move", (raw) => Events.emitServer("academy:chess:move", parse(raw) || {}));
    Web.on(chessView, "chess:resign", () => Events.emitServer("academy:chess:resign", {}));
    Web.on(chessView, "chess:reset", () => Events.emitServer("academy:chess:reset", {}));
    return chessView;
}
function setOpen(open, tableId) {
    view();
    if (open === chessOpen) return;
    chessOpen = open;
    Web.emit(chessView, "chess:visible", { visible: open });
    Web.focusView(chessView, open);
    try { Events.emit("academy:menu:visible", open); } catch (_) {}
    if (open) Events.emitServer("academy:chess:open", { table: tableId });
    else Events.emitServer("academy:chess:close", {});
}
Events.on("academy:chess:tables", (raw) => { chessTables = parse(raw) || []; });
Events.on("academy:chess:state", (raw) => { if (chessView !== null) Web.emit(chessView, "chess:state", parse(raw) || {}); });

setInterval(() => {
    let me = null; try { me = LocalPlayer.getPosition(); } catch (_) {}
    let best = null, bestD = 300;
    if (me) for (const t of chessTables) { const d = Math.hypot(me.x - t.x, me.y - t.y, me.z - t.z); if (d < bestD) { best = t; bestD = d; } }
    nearTable = best;
    if (best && !chessOpen) {
        try { Hud.showPrompt(Key.getLabel("f"), "Play Wizard's Chess", best.x, best.y, best.z + 40); promptShown = true; } catch (_) {}
    } else if (promptShown) { try { Hud.hidePrompt(); } catch (_) {} promptShown = false; }
    if (chessOpen && !best) setOpen(false);
}, 250);
Key.bind("f", () => { if (nearTable && !chessOpen) setOpen(true, nearTable.id); });
Events.emitServer("academy:chess:ready", {});
setTimeout(() => { try { view(); } catch (_) {} }, 3000);
