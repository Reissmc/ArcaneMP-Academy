// academy-villagers: brings the game's own townsfolk and shopkeepers back in Hogsmeade only.
// Hogwarts and everywhere else stay empty of game NPCs, so players are the students.
let enabled = true, region = "", inVillage = null;
const VILLAGE = /^(HM_|HM$|Hogsmeade)/i;
function apply(force) {
    const want = enabled && VILLAGE.test(region || "");
    if (!force && want === inVillage) return;
    inVillage = want;
    try {
        if (want) {
            World.setPopulationExclusions({ types: ["students", "Professor"] });   // villagers and shopkeepers only
            World.setPopulationDensity(1);
            World.setAmbientPopulation(true);
        } else {
            World.setAmbientPopulation(false);
        }
    } catch (e) { console.log("[academy-villagers] " + e); }
}
Events.on("playerRegionChanged", (r) => { region = String(r || ""); apply(false); });
Events.on("academy:villagers:set", (on) => { enabled = on === true || on === "true" || on === 1; apply(true); });
Events.on("academy:villagers:where", () => { try { Events.emitServer("academy:villagers:here", JSON.stringify({ region, on: !!inVillage })); } catch (_) {} });
Events.on("resourceStop", (name) => { if (name === "academy-villagers") { try { World.setAmbientPopulation(false); } catch (_) {} } });
