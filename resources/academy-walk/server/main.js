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
