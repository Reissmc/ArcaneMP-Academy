// academy-voice: /voice cycles Whisper / Talk / Shout (same as L).
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() === "voice") player.emit("academy:voice:cycle", "{}");
});
console.log("[academy-voice] Ready: L or /voice switches Whisper / Talk / Shout");
