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
