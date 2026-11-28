// academy-loot: whatever a player picks up in the world (enemy loot bags, plants, ingredients, gear)
// goes into their real inventory, so it shows in the satchel and can be used for potions.
// The game picks things up on the player's own screen; the server only keeps what it is told to adopt.
"use strict";
const key = (n) => String(n || "").trim().toLowerCase();
const recent = [];   // last pickups, for /lootlog
function note(line) { recent.push(new Date().toISOString().slice(11, 19) + " " + line); if (recent.length > 30) recent.shift(); }

let ALLOWED = null;
function allowed() {
    if (ALLOWED && ALLOWED.length) return ALLOWED;
    try { ALLOWED = (InventoryCatalog.list() || []).filter(d => d && d.kind !== "mount").map(d => d.itemId || d.id).filter(Boolean); }
    catch (_) { ALLOWED = []; }
    return ALLOWED;
}
function describe(delta) {
    try {
        const rows = delta.items || delta.rows || delta.added || [];
        if (Array.isArray(rows) && rows.length) return rows.map(r => (r.count || 1) + "x " + (r.itemId || r.id)).join(", ");
        if (delta.itemId) return (delta.count || 1) + "x " + delta.itemId;
    } catch (_) {}
    try { return JSON.stringify(delta).slice(0, 160); } catch (_) { return "?"; }
}

Events.on("playerInventoryNativeDelta", (player, delta) => {
    if (!delta || !delta.adoptionId) return;
    const who = key(player.nickname), what = describe(delta);
    const ids = allowed();
    if (!ids.length) { note(who + " picked up " + what + " - NOT KEPT (item list not loaded yet)"); return; }
    try {
        player.inventory.adoptNative(delta.adoptionId, { itemIds: ids }, (error) => {
            if (!error) { note(who + " picked up " + what); return; }
            const code = error.code || error.message || "error";
            if (code === "STALE_NATIVE_DELTA" || code === "NATIVE_DELTA_NOT_FOUND") { note(who + " picked up " + what + " (already kept)"); return; }
            note(who + " picked up " + what + " - NOT KEPT: " + code);
            console.warn("[academy-loot] couldn't keep " + what + " for " + who + ": " + code);
        });
    } catch (e) { note(who + " picked up " + what + " - NOT KEPT: " + e.message); }
});

// Staff: /lootlog shows the last pickups and whether they were kept.
Events.on("chatCommand", (player, message, command) => {
    if (key(command) !== "lootlog") return;
    const say = (t) => { try { player.emit("academy:chat:local", "[Loot] " + t); } catch (_) {} };
    if (!recent.length) { say("No pickups yet since the server started. Loot something, then try again."); return; }
    recent.slice(-12).forEach(say);
});

setTimeout(() => console.log("[academy-loot] Ready: picked-up loot goes into players' inventories (" + allowed().length + " item types)."), 3000);
