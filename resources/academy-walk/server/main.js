// academy-walk: C (or /walk) toggles walk mode. Problems are logged and shown in chat.
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() === "walk") player.emit("academy:walk:toggle", "{}");
});
Events.onClient("academy:walk:report", (player, raw) => {
    let d = raw; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = { lines: [d] }; } }
    console.log("[academy-walk] " + player.nickname + " " + JSON.stringify(d).slice(0, 2000));
    for (const line of (d.lines || [])) player.sendChat("[Walk] " + String(line).slice(0, 300));
});
console.log("[academy-walk] Ready: C or /walk toggles walk mode");

// VOICEPROBE: /voiceprobe lists voice chat controls on the server and the game (diagnostic)
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() !== "voiceprobe") return;
    const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
    const RE = /voice|talk|mic|speak|proxim|radio|whisper|shout|audio/i, lines = [];
    for (const g of names(globalThis)) if (RE.test(g)) lines.push("server " + g + ": " + names(globalThis[g]).join(", "));
    lines.push("player voice-ish: " + names(player).filter(n => RE.test(n)).join(", "));
    for (const l of lines) console.log("[academy-walk] VOICE " + l.slice(0, 1500));
    player.emit("academy:walk:voiceprobe", "{}");
});

// DOORPROBE: /doorprobe lists the door controls (diagnostic)
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() !== "doorprobe") return;
    const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
    const r = (f) => { try { const v = f(); return v === undefined ? "ok" : JSON.stringify(v).slice(0, 400); } catch (e) { return "ERR " + String(e.message || e).slice(0, 160); } };
    const lines = [];
    if (typeof Doors === "undefined") lines.push("server: no Doors");
    else {
        lines.push("server Doors: " + names(Doors).join(", "));
        for (const k of names(Doors)) if (typeof Doors[k] === "function" && /^(get|list|count|all|state|locked|policy|is)/i.test(k)) lines.push("  " + k + "() = " + r(() => Doors[k]()));
    }
    for (const l of lines) console.log("[academy-walk] DOOR " + l.slice(0, 1500));
    player.emit("academy:walk:doorprobe", "{}");
});
