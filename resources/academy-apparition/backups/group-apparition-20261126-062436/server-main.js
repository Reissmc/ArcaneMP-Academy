const APPARITION_DESTINATIONS = new Map([
    // Common rooms
    ["FT_HW_GryffindorCommonRoom", "Gryffindor Common Room"],
    ["FT_HW_SlytherinCommonRoom", "Slytherin Common Room"],
    ["FT_HW_RavenclawCommonRoom", "Ravenclaw Common Room"],
    ["FT_HW_HufflepuffCommonRoom", "Hufflepuff Common Room"],

    // Classrooms and lessons
    ["FT_HW_CharmsClass", "Charms Classroom"],
    ["FT_HW_DadaClass", "Defence Against the Dark Arts"],
    ["FT_HW_DivinationClass", "Divination Classroom"],
    ["FT_HW_PotionsClass", "Potions Classroom"],
    ["FT_HW_TransfigurationClass", "Transfiguration Classroom"],
    ["FT_HW_FlyingClass", "Flying Class"],
    ["FT_HW_FigClass", "Professor Fig's Classroom"],
    ["FT_HW_Greenhouses", "Greenhouses"],

    // Hogwarts locations
    ["FT_HW_GreatHall", "Great Hall"],
    ["FT_HW_Library", "Library"],
    ["FT_HW_HospitalWing", "Hospital Wing"],
    ["FT_HW_AstronomyTower", "Astronomy Tower"],
    ["FT_HW_BellTowerCourtyard", "Bell Tower Courtyard"],
    ["FT_HW_Boathouse", "Boathouse"],
    ["FT_HW_CentralTower", "Central Tower"],
    ["FT_HW_ClockTowerCourtyard", "Clock Tower Courtyard"],
    ["FT_HW_DADATower", "Defence Against the Dark Arts Tower"],
    ["FT_HW_FacultyTower", "Faculty Tower"],
    ["FT_HW_Grandstaircase", "Grand Staircase"],
    ["FT_HW_GrandStaircaseTower", "Grand Staircase Tower"],
    ["FT_HW_HogwartsDungeon", "Hogwarts Dungeon"],
    ["FT_HW_LowerGrandstaircase", "Lower Grand Staircase"],
    ["FT_HW_MagicalCreatures", "Magical Creatures"],
    ["FT_HW_NorthTower", "North Tower"],
    ["FT_HW_QuadCourtyard", "Quad Courtyard"],
    ["FT_HW_RavenclawTower", "Ravenclaw Tower"],
    ["FT_HW_RoomOfRequirement", "Room of Requirement"],
    ["FT_HW_TransfigurationCourtyard", "Transfiguration Courtyard"],
    ["FT_HW_TrophyRoom", "Trophy Room"],
    ["FT_HW_ViaductCourtyard", "Viaduct Courtyard"],
    ["FT_HW_NorthExitHogwarts", "North Exit"],
    ["FT_HW_SouthExitHogwarts", "South Exit"],

    // Hogsmeade
    ["FT_CentralHogsmeade", "Central Hogsmeade"],
    ["FT_Hogsmeade_North", "Hogsmeade North"],
    ["FT_Hogsmeade_South", "Hogsmeade South"],
    ["FT_Hogsmeade_West", "Hogsmeade West"]
]);

function parsePayload(raw) {
    if (typeof raw === "string") {
        try { return JSON.parse(raw); } catch (_) { return {}; }
    }
    return raw && typeof raw === "object" ? raw : {};
}


const APPARITION_OUT = "/Game/VFX/Particles/Magic/Apparition/P_Disapparate.P_Disapparate";
const APPARITION_IN = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const pendingArrivals = new Map();
const pendingDepartures = new Map();

function sendApparitionFx(player, path, position, phase) {
    if (!position || !Number.isFinite(position.x) ||
        !Number.isFinite(position.y) || !Number.isFinite(position.z)) {
        console.log("[academy-apparition] Invalid FX position for " + player.nickname);
        return false;
    }

    player.emit("academy:apparition:fx", JSON.stringify({
        path,
        x: position.x,
        y: position.y,
        z: position.z,
        scale: 1,
        phase: phase || "in"
    }));
    return true;
}

function beginPendingApparition(player) {
    const pending = pendingDepartures.get(player.id);
    if (!pending) return;

    pendingDepartures.delete(player.id);

    try {
        const requestId = player.fastTravel(pending.id);
        if (!requestId) {
            player.sendChat("Apparition could not be started. Try again.");
            return;
        }

        pendingArrivals.set(player.id, requestId);
        player.sendChat("Apparating to " + pending.label + "...");

        console.log("[academy-apparition] " + player.nickname +
            " travelling to " + pending.label + " (request " + requestId + ")");
    } catch (error) {
        player.sendChat("Apparition failed: " + error.message);
        console.error("[academy-apparition] Travel error:", error);
    }
}

Events.onClient("academy:apparition:travel", (player, raw) => {
    const data = parsePayload(raw);
    const id = String(data.id || "");
    const label = APPARITION_DESTINATIONS.get(id);

    if (!label) {
        player.sendChat("That Apparition destination is unavailable.");
        return;
    }

    if (pendingDepartures.has(player.id)) return;

    const departurePosition = player.position;
    if (!sendApparitionFx(player, APPARITION_OUT, departurePosition, "out")) {
        player.sendChat("Could not prepare the Apparition effect.");
        return;
    }

    pendingDepartures.set(player.id, { id, label });
    player.sendChat("Preparing to apparate to " + label + "...");

    // Fallback if the client never confirms the departure effect.
    setTimeout(() => beginPendingApparition(player), 2800);
});

Events.onClient("academy:apparition:departure-ready", player => {
    if (!pendingDepartures.has(player.id)) return;

    console.log("[academy-apparition] Departure effect confirmed by " +
        player.nickname);
    beginPendingApparition(player);
});
Events.on("playerFastTravelComplete", (player, requestId, status) => {
    if (pendingArrivals.get(player.id) !== requestId) return;

    if (status !== 0) {
        pendingArrivals.delete(player.id);
        console.log("[academy-apparition] Travel failed with status " + status);
    }
});

Events.on("playerLocationChanged", (player, current) => {
    if (!pendingArrivals.has(player.id) || !current) return;

    pendingArrivals.delete(player.id);
    sendApparitionFx(player, APPARITION_IN, player.position);

    console.log("[academy-apparition] Location changed; sending arrival FX to " +
        player.nickname + ": " + JSON.stringify(current));
});

Events.onClient("academy:apparition:fx-result", (player, result) => {
    console.log("[academy-apparition] Client FX result from " +
        player.nickname + ": " + JSON.stringify(result));
});

Events.on("playerDisconnect", player => {
    pendingArrivals.delete(player.id);
    pendingDepartures.delete(player.id);
});

console.log("[academy-apparition] Server resource loaded with " +
    APPARITION_DESTINATIONS.size + " destinations.");
