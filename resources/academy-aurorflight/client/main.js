// academy-aurorflight client: tells the server when we get on or off a broom.
// The server decides whether we're an Auror; nothing here can switch the smoke on by itself.
let afFlying = false;
setInterval(() => {
    let now = false;
    try { now = !!Broom.mounted(); } catch (_) { return; }
    if (now === afFlying) return;
    afFlying = now;
    try { Events.emitServer("academy:aurorflight:state", { flying: now }); } catch (_) {}
}, 400);

// Hide our own body on our own screen while we're smoke (the server already hides us from everyone else).
Events.on("academy:aurorflight:self", (raw) => {
    let d = {};
    try { d = typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch (_) {}
    try { LocalPlayer.setVisibility(!d.hidden); } catch (_) {}
});
