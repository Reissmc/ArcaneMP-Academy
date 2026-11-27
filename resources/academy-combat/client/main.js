// academy-combat client: the "knocked unconscious" screen, the light, and waking in the hospital wing.
// While unconscious the player is held crouched on the floor and can't move.
let downView = null;
let holdTimer = null;
const DOWN_CLIP = "/Game/Animation/Human/Hu_Crouch_RF_Idle_anm.Hu_Crouch_RF_Idle_anm";
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
function view() {
    if (downView === null) downView = Web.createView("fw://resources/academy-combat/ui/downed.html", { zIndex: 320, visible: true, focus: false });
    return downView;
}
function hud(show) { try { Events.emit("academy:menu:visible", !show); } catch (_) {} }
function pose() { try { LocalPlayer.playClip(DOWN_CLIP, { loop: true }); } catch (_) {} }
function holdDown() {
    try { LocalPlayer.stopPlayerInput(); } catch (_) {}
    try { LocalPlayer.setJumpEnabled(false); LocalPlayer.setDodgeEnabled(false); LocalPlayer.setSprintEnabled(false); } catch (_) {}
    pose();
    clearInterval(holdTimer);
    holdTimer = setInterval(() => { try { LocalPlayer.stopPlayerInput(); } catch (_) {} }, 1000);
}
function release() {
    clearInterval(holdTimer); holdTimer = null;
    try { LocalPlayer.stopEmote(); } catch (_) {}
    try { LocalPlayer.restorePlayerInput(); } catch (_) {}
    try { LocalPlayer.setJumpEnabled(true); LocalPlayer.setDodgeEnabled(true); LocalPlayer.setSprintEnabled(true); } catch (_) {}
}
Events.on("academy:downed:start", (raw) => { Web.emit(view(), "downed:start", parse(raw)); hud(false); holdDown(); setTimeout(pose, 1200); });
Events.on("academy:downed:light", () => { Web.emit(view(), "downed:light", {}); });
Events.on("academy:downed:end", (raw) => { release(); Web.emit(view(), "downed:end", parse(raw)); setTimeout(() => hud(true), 2500); });
setTimeout(() => { try { view(); } catch (_) {} }, 3000);
