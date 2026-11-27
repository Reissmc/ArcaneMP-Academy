// /wardrobe or /clothes: opens the game's own Gear screen so players can change clothes.
Events.on("chatCommand", (player, message, command) => {
    const c = String(command).toLowerCase();
    if (c !== "wardrobe" && c !== "clothes") return;
    player.emit("academy:wardrobe:check", "{}");
});
Events.onClient("academy:wardrobe:report", (player, raw) => {
    let d = raw;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = { lines: [d] }; } }
    console.log("[academy-wardrobe] " + player.nickname + " " + JSON.stringify(d).slice(0, 6000));
    for (const line of ((d && d.lines) || [])) player.sendChat("[Wardrobe] " + String(line));
});
console.log("[academy-wardrobe] Ready: /wardrobe /clothes");
// GEARPROBE
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() === "gearprobe") player.emit("academy:wardrobe:probe", "{}");
});
// MODCHECK
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() === "modcheck") player.emit("academy:wardrobe:modcheck", "{}");
});
