// academy-emotes: serves the editable list of extra body emotes (data/emotes.json).
const fs = require("fs");
const path = require("path");
const FILE = path.join(__dirname, "..", "data", "emotes.json");

function customEmotes() {
    try {
        const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
        return (Array.isArray(data.emotes) ? data.emotes : [])
            .filter(e => e && typeof e.name === "string" && /^\/Game\/[\w\/.\-]+$/.test(String(e.path || "")))
            .slice(0, 100)
            .map(e => ({
                name: e.name.slice(0, 40),
                category: String(e.category || "Poses").slice(0, 24),
                icon: String(e.icon || "✦").slice(0, 2),
                path: e.path,
                loop: !!e.loop,
                hold: e.hold !== false && !e.loop,
            }));
    } catch (error) {
        console.error("[academy-emotes] Could not read data/emotes.json:", error.message);
        return [];
    }
}

Events.onClient("academy:emotes:request", (player) => {
    try { player.emit("academy:emotes:custom", JSON.stringify(customEmotes())); } catch (_) {}
});

console.log("[academy-emotes] Emote menu loaded with " + customEmotes().length + " extra body emotes.");

Events.onClient("academy:emotes:debug", (player, text) => {
    console.log("[academy-emotes] DEBUG " + player.nickname + ": " + String(text && typeof text === "object" ? text.text : text).slice(0, 600));
});
