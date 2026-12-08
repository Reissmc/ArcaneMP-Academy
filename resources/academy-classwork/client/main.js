// academy-classwork client: the Professor's Desk (/classwork) and the spell practice mini-game (/practice).
const BASE = "fw://resources/academy-classwork/ui/";
let desk = null, prac = null, deskOpen = false, pracOpen = false;
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const str = (d) => typeof d === "string" ? d : JSON.stringify(d || {});
try { desk = Web.createView(BASE + "desk.html", { visible: false, focus: false, zIndex: 6300 }); } catch (e) { console.log("[academy-classwork] desk view failed: " + e); }
try { prac = Web.createView(BASE + "practice.html", { visible: false, focus: false, zIndex: 6310 }); } catch (e) { console.log("[academy-classwork] practice view failed: " + e); }

function menuVisible(v) { try { Events.emit("academy:menu:visible", v); } catch (_) {} }
function openView(v) { Web.showView(v); Web.focusView(v, true); menuVisible(true); }
function closeView(v) { Web.focusView(v, false); Web.hideView(v); if (!deskOpen && !pracOpen) menuVisible(false); }

if (desk) {
    Events.on("academy:classwork:desk:open", () => { deskOpen = true; openView(desk); Web.emit(desk, "desk:open", {}); });
    Events.on("academy:classwork:desk", (raw) => Web.emit(desk, "desk:data", parse(raw)));
    Events.on("academy:classwork:notice", (raw) => Web.emit(desk, "desk:notice", parse(raw)));
    Web.on(desk, "desk:action", (d) => { try { Events.emitServer("academy:classwork:desk:action", str(d)); } catch (_) {} });
    Web.on(desk, "desk:refresh", () => { try { Events.emitServer("academy:classwork:desk:request", {}); } catch (_) {} });
    Web.on(desk, "desk:close", () => { deskOpen = false; closeView(desk); });
}
if (prac) {
    Events.on("academy:classwork:practice", (raw) => { pracOpen = true; openView(prac); Web.emit(prac, "practice:open", parse(raw)); });
    Web.on(prac, "practice:done", (d) => { try { Events.emitServer("academy:classwork:practice:done", str(d)); } catch (_) {} });
    Web.on(prac, "practice:close", () => { pracOpen = false; closeView(prac); });
}

// ===== CLASS_PANEL_V1: Class Controls panel (/class or /class panel) =====
let cpanel = null, cpOpen = false, cpTimer = null;
try { cpanel = Web.createView(BASE + "class.html", { visible: false, focus: false, zIndex: 6305 }); } catch (e) { console.log("[academy-classwork] class panel view failed: " + e); }
if (cpanel) {
    const cpAsk = () => { try { Events.emitServer("academy:class:action", str({ action: "refresh" })); } catch (_) {} };
    Events.on("academy:class:open", () => { cpOpen = true; openView(cpanel); Web.emit(cpanel, "class:open", {}); cpAsk(); if (!cpTimer) cpTimer = setInterval(() => { if (cpOpen) cpAsk(); }, 3000); });
    Events.on("academy:class:data", (raw) => { if (cpOpen) Web.emit(cpanel, "class:data", parse(raw)); });
    Events.on("academy:class:notice", (raw) => { if (cpOpen) Web.emit(cpanel, "class:notice", parse(raw)); });
    Web.on(cpanel, "class:action", (d) => { try { Events.emitServer("academy:class:action", str(d)); } catch (_) {} });
    Web.on(cpanel, "class:close", () => { cpOpen = false; if (cpTimer) { clearInterval(cpTimer); cpTimer = null; } Web.focusView(cpanel, false); Web.hideView(cpanel); if (!deskOpen && !pracOpen) menuVisible(false); });
}
// ===== /CLASS_PANEL_V1 =====
