// temporary: /tm <item> sets the transmog then reloads your look; /tm clear removes it. Owner only.
Events.on("chatCommand", (player, message, command, args) => {
    if (String(command).toLowerCase() !== "tm" || String(player.nickname).toLowerCase() !== "reiss1892") return;
    const id = String((args || []).join(" ") || "").trim();
    try {
        player.setTransmog(id === "clear" ? "" : id);
        const look = player.getLook();
        player.setLook(look, (err) => player.sendChat("[tm] '" + id + "' set, look reloaded " + (err ? "with error " + (err.code || err) : "OK") + ". Now: " + JSON.stringify(player.getTransmog())));
    } catch (e) { player.sendChat("[tm] error: " + e); }
});
console.log("[academy-tm] Ready: /tm <item>");
