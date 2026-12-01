// academy-world: changes to the game's own world.

// ===== NO BASE-GAME CHESTS =====
// Hides every chest the game places in the world (prompt and all). Room of Requirement storage and quest containers are untouched.
const SUPPRESS = { chests: true };
// LOOT_116: 1.16.0 renamed or moved the chest switch, so find it rather than assume it
(function () {
    const roots = {}; for (const g of ["World", "Game", "Loot", "Chests", "Server", "Interactables", "Collectables"]) { try { if (typeof globalThis[g] !== "undefined" && globalThis[g]) roots[g] = globalThis[g]; } catch (_) {} }
    const found = [];
    for (const [rn, o] of Object.entries(roots)) { let p = o; const seen = new Set(); while (p && p !== Object.prototype) { for (const n of Object.getOwnPropertyNames(p)) if (/loot|chest|container|suppress/i.test(n) && !seen.has(n)) { seen.add(n); found.push(rn + "." + n + (typeof o[n] === "function" ? "()" : "")); } p = Object.getPrototypeOf(p); } }
    console.log("[academy-world] 1.16 loot API: " + (found.join(", ") || "nothing found"));
    const tries = [["World", "suppressLoot", [SUPPRESS]], ["World", "setLootSuppressed", [SUPPRESS]], ["World", "setLootPolicy", [SUPPRESS]], ["World", "suppressChests", [true]], ["World", "setChestsEnabled", [false]], ["Game", "suppressLoot", [SUPPRESS]], ["Loot", "suppress", [SUPPRESS]], ["Loot", "setPolicy", [SUPPRESS]]];
    for (const [r, f, a] of tries) { try { if (roots[r] && typeof roots[r][f] === "function") { roots[r][f](...a); console.log("[academy-world] Base-game chests switched off with " + r + "." + f); return; } } catch (e) { console.log("[academy-world] " + r + "." + f + " refused: " + (e.message || e)); } }
    console.log("[academy-world] Chest switch not found yet - see the loot API line above.");
})();

// ===== NO REVELIO PAGES =====
// Each player's game marks every page collected when they load in (see client/main.js). It reports how that went here.
const pageReports = new Set();
Events.onClient("academy:world:pages", (player, data) => {
    const k = String(player.nickname || "").toLowerCase();
    if (pageReports.has(k)) return;   // once per player per server run is plenty
    pageReports.add(k);
    console.log("[academy-world] PAGES for " + player.nickname + ": " + String((data && data.text) || ""));
});
