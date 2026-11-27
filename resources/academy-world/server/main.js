// academy-world: changes to the game's own world.

// ===== NO BASE-GAME CHESTS =====
// Hides every chest the game places in the world (prompt and all). Room of Requirement storage and quest containers are untouched.
const SUPPRESS = { chests: true };
try {
    World.suppressLoot(SUPPRESS);
    console.log("[academy-world] Base-game chests switched off: " + JSON.stringify(World.lootSuppressed));
} catch (error) {
    console.error("[academy-world] Could not switch chests off:", error.message || error);
}

// ===== NO REVELIO PAGES =====
// Each player's game marks every page collected when they load in (see client/main.js). It reports how that went here.
const pageReports = new Set();
Events.onClient("academy:world:pages", (player, data) => {
    const k = String(player.nickname || "").toLowerCase();
    if (pageReports.has(k)) return;   // once per player per server run is plenty
    pageReports.add(k);
    console.log("[academy-world] PAGES for " + player.nickname + ": " + String((data && data.text) || ""));
});
