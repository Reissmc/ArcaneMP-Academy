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
    if (!walking || animalForm) return;   // ANIMAGUS_PAUSE_V1: animals run
    const g = gait(); if (!g) return;
    try { if (g.get() === "jog") g.set("walk"); } catch (_) {}
}, 1000);

// VOICEPROBE (client half)
Events.on("academy:walk:voiceprobe", () => {
    const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
    const RE = /voice|talk|mic|speak|proxim|radio|whisper|shout/i, lines = [];
    for (const g of names(globalThis)) if (RE.test(g)) lines.push("game " + g + ": " + names(globalThis[g]).join(", "));
    lines.push("LocalPlayer voice-ish: " + names(LocalPlayer).filter(n => RE.test(n)).join(", "));
    if (typeof Audio !== "undefined") lines.push("Audio: " + names(Audio).join(", "));
    lines.push("all game globals: " + names(globalThis).filter(n => /^[A-Z]/.test(n)).join(", "));
    Events.emitServer("academy:walk:report", JSON.stringify({ lines: lines.map(l => "VOICE " + l) }));
});

// VOICEPROBE2: the full Voice list and its current settings
Events.on("academy:walk:voiceprobe", () => {
    const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
    const r = (f) => { try { const v = f(); return v === undefined ? "ok" : JSON.stringify(v).slice(0, 240); } catch (e) { return "ERR " + String(e).slice(0, 160); } };
    const all = names(Voice), lines = [];
    for (let i = 0; i < all.length; i += 12) lines.push("V2 Voice: " + all.slice(i, i + 12).join(", "));
    for (const k of all) if (/^(get|is|has|list|tiers)/.test(k) && typeof Voice[k] === "function") lines.push("V2   " + k + "() = " + r(() => Voice[k]()));
    lines.push("V2 _speakerProbe: " + r(() => LocalPlayer._speakerProbe()));
    Events.emitServer("academy:walk:report", JSON.stringify({ lines }));
});

// DOORPROBE (game side)
Events.on("academy:walk:doorprobe", () => {
    const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
    Events.emitServer("academy:walk:report", JSON.stringify({ lines: ["DOOR game Doors: " + (typeof Doors === "undefined" ? "none" : names(Doors).join(", "))] }));
});

// ANIMAGUS_PAUSE_V1: walk mode waits while you are in animal form
let animalForm = false;
Events.on("academy:animagus:form", (raw) => { try { const d = typeof raw === "string" ? JSON.parse(raw) : raw; animalForm = !!(d && d.on); if (!animalForm && walking) apply(true, false); } catch (_) {} });
