// academy-voice: voice overlay (top left) and L to switch Whisper / Talk / Shout.
// Uses the game's own proximity voice tiers: 0 = whisper, 1 = talk, 2 = shout.
const TIERS = 3;
let view = null, hidden = false;
const pretty = (k) => { const s = String(k || ""); const m = /^mouse(\d)$/i.exec(s); return m ? "Mouse " + m[1] : s.length === 1 ? s.toUpperCase() : s.replace(/^\w/, c => c.toUpperCase()); };
const v = (f, fb) => { try { const x = f(); return x === undefined ? fb : x; } catch (_) { return fb; } };
function state() {
    return {
        hidden, tier: v(() => Voice.getTier(), 1), range: v(() => Voice.getRange(), 0), talking: !!v(() => Voice.isTalking(), false),
        level: v(() => Voice.getInputLevel(), 0), enabled: !!v(() => Voice.isEnabled(), true), mic: !!v(() => Voice.hasMicrophone(), true),
        mode: v(() => Voice.getTransmitMode(), ""), ptt: pretty(v(() => Voice.getPushToTalkKey(), ""))
    };
}
function ensure() {
    if (view !== null) return;
    try { view = Web.createView("fw://resources/academy-voice/ui/index.html", { zIndex: 160, visible: true, focus: false }); } catch (e) { console.log("[academy-voice] view failed: " + e); }
}
function push() { if (view !== null) { try { Web.emit(view, "academy:voice:state", state()); } catch (_) {} } }
function cycle() {
    const now = v(() => Voice.getTier(), 1), next = (now + 1) % TIERS;
    try { Voice.setTier(next); } catch (_) { try { Voice.setTier(0); } catch (_) {} }
    push();
    const names = ["Whisper", "Talk", "Shout"], t = v(() => Voice.getTier(), next);
    try { Game.notify("Voice: " + (names[t] || "Tier " + t) + " (heard up to " + Math.round(v(() => Voice.getRange(), 0) / 100) + " m)"); } catch (_) {}
}
Key.bind("l", cycle);
Events.on("academy:voice:cycle", cycle);
Events.on("academy:menu:visible", (open) => { hidden = !!open; push(); });   // tuck away while menus are open
setTimeout(() => { ensure(); setInterval(push, 120); }, 4000);
