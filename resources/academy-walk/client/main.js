// academy-walk client: C toggles between walking and the game's normal jog. Sprint still works while walking.
let walking = false, reported = false;
const gait = () => (typeof LocalPlayer !== "undefined" && LocalPlayer.gait) || null;
function apply(on, announce) {
    const g = gait(), errors = [];
    if (!g) errors.push("gait controls not available");
    else {
        try { if (typeof g.setWalkDefault === "function") g.setWalkDefault(on); } catch (e) { errors.push("setWalkDefault: " + String(e).slice(0, 120)); }
        try { g.set(on ? "walk" : "jog"); } catch (e) { errors.push("set: " + String(e).slice(0, 120)); }
    }
    if (announce) { try { Game.notify(on ? "Walk mode on (C to run)" : "Walk mode off"); } catch (_) {} }
    if (errors.length && !reported) { reported = true; Events.emitServer("academy:walk:report", JSON.stringify({ lines: errors })); }
}
function toggle() { walking = !walking; apply(walking, true); }
Key.bind("c", toggle);
Events.on("academy:walk:toggle", toggle);
// Keep walking after things that reset the gait (respawn, loading screens), but never interrupt a sprint.
setInterval(() => {
    if (!walking) return;
    const g = gait(); if (!g) return;
    try { if (g.get() === "jog") g.set("walk"); } catch (_) {}
}, 1000);
