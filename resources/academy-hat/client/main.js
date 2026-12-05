// academy-hat client: sits you on the stool, holds your input and shows the quiz.
const URL = "fw://resources/academy-hat/ui/index.html";
const SIT_CLIP = "/Game/Animation/Human/Stations/Sitting/HUF_STN_SIT_Bench_Idle_EatingApple_ANM.HUF_STN_SIT_Bench_Idle_EatingApple_ANM";
let view = null, active = false, held = false, lastMsg = 0;
const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };
const toServer = (name, data) => { try { Events.emitServer(name, data || {}); } catch (_) {} };

try { view = Web.createView(URL, { visible: false, focus: false, zIndex: 12000 }); }
catch (error) { console.log("[academy-hat] Could not create view: " + error); }

function hold(on) {
    if (on && !held) { try { LocalPlayer.stopPlayerInput(); } catch (_) {} held = true; }
    if (!on && held) { try { LocalPlayer.restorePlayerInput(); } catch (_) {} held = false; }
}
// Everything is put back here, whatever ended the ceremony.
function finish(message) {
    active = false;
    try { if (LocalPlayer.getAnchor()) LocalPlayer.releaseAnchor(true); } catch (_) {}
    try { LocalPlayer.stopEmote(); } catch (_) {}
    try { if (typeof LocalPlayer.stopClip === "function") LocalPlayer.stopClip(); } catch (_) {}
    hold(false);
    if (view) { try { Web.focusView(view, false); Web.emit(view, "hat:reset", {}); Web.hideView(view); } catch (_) {} }
    if (message) { try { Game.notify(message); } catch (_) {} }
}

Events.on("academy:hat:begin", (raw) => {
    const d = parse(raw) || {};
    lastMsg = Date.now();
    if (active || !d.stool) { toServer("academy:hat:seated", { ok: false }); return; }
    active = true;
    hold(true);
    let ok = false;
    try { ok = !!LocalPlayer.anchor({ x: d.stool.x, y: d.stool.y, z: Number(d.seatZ), yaw: Number(d.stool.yaw) || 0, camera: false }); } catch (_) { ok = false; }
    if (!ok) { finish(""); toServer("academy:hat:seated", { ok: false }); return; }
    try { LocalPlayer.playClip(SIT_CLIP, { loop: false, hold: true }); } catch (_) {}
    if (view) { Web.emit(view, "hat:reset", {}); Web.showView(view); Web.emit(view, "hat:wait", { text: "The Sorting Hat settles upon your head..." }); }
    toServer("academy:hat:seated", { ok: true });
});
Events.on("academy:hat:question", (raw) => {
    lastMsg = Date.now();
    if (!active || !view) return;
    Web.emit(view, "hat:question", parse(raw));
    Web.showView(view);
    Web.focusView(view, true);
});
Events.on("academy:hat:house", (raw) => { lastMsg = Date.now(); if (active && view) Web.emit(view, "hat:house", parse(raw)); });
Events.on("academy:hat:end", (raw) => { const d = parse(raw) || {}; finish(d.message || ""); });
Events.on("academy:hat:notice", (raw) => { const d = parse(raw) || {}; if (d.text) { try { Game.notify(d.text); } catch (_) {} } });

if (view) {
    Web.on(view, "hat:answer", (raw) => { const d = parse(raw) || {}; toServer("academy:hat:answer", { q: Number(d.q), option: Number(d.option) }); });
    Web.on(view, "hat:leave", () => toServer("academy:hat:cancel", {}));
}
// Safety net: if the server goes silent for 15 minutes, give the player their controls back.
setInterval(() => { if (active && Date.now() - lastMsg > 900000) finish("The ceremony timed out."); }, 10000);
Events.on("resourceStop", (name) => { if (name === "academy-hat" && active) finish(""); });
console.log("[academy-hat] Client ready.");
