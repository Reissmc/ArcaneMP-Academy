// academy-economy client: "press F" spots for the sell counter, the odd-jobs board and job posts.
const ECON_URL = "fw://resources/academy-economy/ui/index.html";
const ECON_RADIUS = 300;   // cm

let econView = null, econOpen = false, econPrompt = "", econShift = null;
let econSpots = { sell: null, board: null, jobs: [] };
const econParse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };

try { econView = Web.createView(ECON_URL, { visible: false, focus: false, zIndex: 6150 }); }
catch (error) { console.log("[academy-economy] Could not create view: " + error); }

function econNear() {
    let p = null; try { p = LocalPlayer.getPosition(); } catch (_) {}
    if (!p) return null;
    let best = null, bestD = ECON_RADIUS;
    const test = (s, kind, extra) => {
        if (!s || !Number.isFinite(s.x)) return;
        const d = Math.hypot(s.x - p.x, s.y - p.y, (s.z - p.z) * 0.6);
        if (d < bestD) { bestD = d; best = Object.assign({ kind, x: s.x, y: s.y, z: s.z }, extra || {}); }
    };
    test(econSpots.sell, "sell");
    test(econSpots.board, "board");
    (econSpots.jobs || []).forEach(j => test(j, "job", { id: j.id, name: j.name }));
    return best;
}
function econLabel(n) {
    if (n.kind === "sell") return "Sell herbs & potions";
    if (n.kind === "board") return "Odd-jobs board";
    if (econShift && econShift.jobId === n.id) {
        if (econShift.task) return "Task: " + econShift.task + " (" + Math.max(0, Math.ceil((econShift.taskUntil - Date.now()) / 1000)) + "s)";
        return "Clock out: " + n.name + " (" + (econShift.done || 0) + "/" + (econShift.need || 0) + " tasks)";
    }
    return "Start a shift: " + n.name;
}
function econHidePrompt() { if (econPrompt) { try { Hud.hidePrompt(); } catch (_) {} econPrompt = ""; } }

setInterval(() => {
    if (econOpen) { econHidePrompt(); return; }
    try { if (LocalPlayer.getAnchor()) { econHidePrompt(); return; } } catch (_) {}
    const n = econNear();
    if (!n) { econHidePrompt(); return; }
    const text = econLabel(n), k = n.kind + ":" + (n.id || "") + ":" + text;
    if (econPrompt !== k) {
        try { Hud.showPrompt(Key.getLabel("f"), text, n.x, n.y, n.z + 60); econPrompt = k; } catch (_) {}
    }
}, 300);

Key.bind("f", () => {
    if (econOpen) return;
    try { if (LocalPlayer.getAnchor()) return; } catch (_) {}
    const n = econNear();
    if (!n) return;
    try {
        if (n.kind === "sell") Events.emitServer("academy:econ:sell:open", {});
        else if (n.kind === "board") Events.emitServer("academy:econ:board:open", {});
        else Events.emitServer("academy:econ:job:toggle", { id: n.id });
    } catch (_) {}
});

function econShow(mode, data) {
    if (!econView) return;
    Web.emit(econView, "econ:data", { mode, data });
    if (econOpen) return;
    econOpen = true; econHidePrompt();
    Web.showView(econView);
    Web.focusView(econView, true);
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
}
function econClose() {
    if (!econView || !econOpen) return;
    econOpen = false;
    Web.focusView(econView, false);
    Web.hideView(econView);
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
}

Events.on("academy:econ:spots", (raw) => { const d = econParse(raw); if (d) econSpots = d; econPrompt = econPrompt ? "refresh" : ""; });
Events.on("academy:econ:shift", (raw) => {
    const d = econParse(raw) || {}, had = econShift && econShift.task;
    econShift = d.on ? d : null; econPrompt = econPrompt ? "refresh" : "";
    if (econShift && econShift.task && econShift.task !== had) { try { Game.notify("Task: " + econShift.task + " - press F at your post"); } catch (_) {} }
});
Events.on("academy:econ:sell:data", (raw) => econShow("sell", econParse(raw) || {}));
Events.on("academy:econ:board:data", (raw) => econShow("board", econParse(raw) || {}));

if (econView) {
    Web.on(econView, "econ:close", () => econClose());
    Web.on(econView, "econ:sell", (raw) => { try { Events.emitServer("academy:econ:sell", econParse(raw) || {}); } catch (_) {} });
    Web.on(econView, "econ:accept", (raw) => { try { Events.emitServer("academy:econ:board:accept", econParse(raw) || {}); } catch (_) {} });
    Web.on(econView, "econ:handin", (raw) => { try { Events.emitServer("academy:econ:board:handin", econParse(raw) || {}); } catch (_) {} });
}

setTimeout(() => { try { Events.emitServer("academy:econ:hello", {}); } catch (_) {} }, 6000);
console.log("[academy-economy] client ready");
