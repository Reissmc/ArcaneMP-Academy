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


const APPARITION_OUT = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const APPARITION_IN = "/Game/VFX/Particles/Magic/Apparition/P_Apparition_In.P_Apparition_In";
const pendingArrivals = new Map();
const pendingDepartures = new Map();

// Group Apparition invitations
const GROUP_APPARITION_RADIUS = 1000; // 10 metres in centimetre-based world coordinates
const GROUP_INVITATION_TIMEOUT = 20000;
const groupInvitations = new Map(); // invitee player ID -> invitation
const groupSessions = new Map();    // leader player ID -> session

function validPosition(player) {
    const p = player && player.position;
    if (!p) return null;
    const x = Number(p.x), y = Number(p.y), z = Number(p.z);
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
        ? { x, y, z } : null;
}

function isNearby(a, b) {
    const p1 = validPosition(a), p2 = validPosition(b);
    if (!p1 || !p2) return false;
    const dx = p1.x - p2.x, dy = p1.y - p2.y, dz = p1.z - p2.z;
    return dx * dx + dy * dy + dz * dz <=
        GROUP_APPARITION_RADIUS * GROUP_APPARITION_RADIUS;
}

function startGroupMemberDeparture(member, id, label) {
    if (!member || pendingDepartures.has(member.id) ||
        pendingArrivals.has(member.id)) return;

    pendingDepartures.set(member.id, { id, label });

    if (!sendApparitionFx(member, APPARITION_OUT, member.position, "out")) {
        member.sendChat("The Apparition effect failed. Attempting travel anyway.");
        beginPendingApparition(member);
        return;
    }

    member.sendChat("Apparating with the group to " + label + "...");
    setTimeout(() => beginPendingApparition(member), 1200);
}

function finishGroupSession(session) {
    if (!session || session.launched) return;
    session.launched = true;
    clearTimeout(session.timer);
    groupSessions.delete(session.leader.id);

    const online = PlayerManager.getAll() || [];
    const members = [session.leader, ...session.accepted.values()]
        .filter(member => online.some(p => p.id === member.id));

    for (const invitee of session.invitees.values()) {
        groupInvitations.delete(invitee.id);
        invitee.emit("academy:apparition:invite-closed", "{}");
    }

    session.leader.sendChat(
        "Group Apparition: " + (members.length - 1) +
        " player(s) accepted. Departing for " + session.label + "."
    );

    for (const member of members) {
        startGroupMemberDeparture(member, session.destination, session.label);
    }
}

function cancelGroupSession(leaderId) {
    const session = groupSessions.get(leaderId);
    if (!session) return;
    clearTimeout(session.timer);
    groupSessions.delete(leaderId);
    for (const invitee of session.invitees.values()) {
        groupInvitations.delete(invitee.id);
        invitee.emit("academy:apparition:invite-closed", "{}");
        invitee.sendChat("The Group Apparition invitation was cancelled.");
    }
}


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

    if (pendingDepartures.has(player.id) ||
        pendingArrivals.has(player.id) ||
        groupSessions.has(player.id)) return;

    let nearby = [];
    try {
        nearby = (PlayerManager.getAll() || []).filter(target =>
            target.id !== player.id &&
            !pendingDepartures.has(target.id) &&
            !pendingArrivals.has(target.id) &&
            !groupInvitations.has(target.id) &&
            isNearby(player, target)
        );
    } catch (error) {
        console.error("[academy-apparition] Nearby-player lookup failed:", error);
    }

    if (nearby.length === 0) {
        startGroupMemberDeparture(player, id, label);
        return;
    }

    const session = {
        leader: player,
        destination: id,
        label,
        invitees: new Map(),
        accepted: new Map(),
        responded: new Set(),
        launched: false,
        timer: null
    };

    groupSessions.set(player.id, session);
    player.sendChat("Inviting " + nearby.length +
        " nearby player(s) to Apparate with you. Waiting up to 20 seconds.");

    for (const target of nearby) {
        session.invitees.set(target.id, target);
        groupInvitations.set(target.id, {
            leaderId: player.id,
            expiresAt: Date.now() + GROUP_INVITATION_TIMEOUT
        });
        target.emit("academy:apparition:invite", JSON.stringify({
            leader: String(player.nickname || "A nearby wizard"),
            destination: label,
            expiresIn: GROUP_INVITATION_TIMEOUT
        }));
    }

    session.timer = setTimeout(() => finishGroupSession(session),
        GROUP_INVITATION_TIMEOUT);
});

Events.onClient("academy:apparition:invite-response", (player, raw) => {
    const data = parsePayload(raw);
    const invitation = groupInvitations.get(player.id);
    if (!invitation) return;

    const session = groupSessions.get(invitation.leaderId);
    if (!session || session.launched ||
        Date.now() > invitation.expiresAt ||
        session.responded.has(player.id)) {
        groupInvitations.delete(player.id);
        player.emit("academy:apparition:invite-closed", "{}");
        return;
    }

    session.responded.add(player.id);
    groupInvitations.delete(player.id);

    if (data.accept === true) {
        session.accepted.set(player.id, player);
        player.sendChat("You accepted the Group Apparition invitation.");
        session.leader.sendChat(player.nickname + " accepted.");
    } else {
        player.sendChat("You declined the Group Apparition invitation.");
        session.leader.sendChat(player.nickname + " declined.");
    }

    player.emit("academy:apparition:invite-closed", "{}");

    if (session.responded.size >= session.invitees.size) {
        finishGroupSession(session);
    }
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

    const invitation = groupInvitations.get(player.id);
    if (invitation) {
        const session = groupSessions.get(invitation.leaderId);
        groupInvitations.delete(player.id);
        if (session && !session.launched) {
            session.responded.add(player.id);
            if (session.responded.size >= session.invitees.size) {
                finishGroupSession(session);
            }
        }
    }

    cancelGroupSession(player.id);
});

console.log("[academy-apparition] Server resource loaded with " +
    APPARITION_DESTINATIONS.size + " destinations.");


// ===== APPARITION FX v2: everyone nearby sees and hears it =====
const APPARITION_SOUND_OUT = "spell_apparate_out";
const APPARITION_SOUND_IN = "spell_apparate_in";
const APPARITION_HEAR_RANGE = 4000;   // 40 m
const hiddenForApparition = new Map();

function apparitionWorld(player) {
    let map;
    try { const loc = player.location(); map = loc && loc.areaId ? loc.areaId : undefined; } catch (_) {}
    const vw = Number.isFinite(player.virtualWorld) ? player.virtualWorld : 0;
    return { vw, map };
}

function setApparitionHidden(player, hidden) {
    try { player.setVisible(!hidden); } catch (_) {}
    clearTimeout(hiddenForApparition.get(player.id));
    hiddenForApparition.delete(player.id);
    if (hidden) {
        hiddenForApparition.set(player.id, setTimeout(() => {
            hiddenForApparition.delete(player.id);
            try { player.setVisible(true); } catch (_) {}
        }, 15000));
    }
}

function sendApparitionFx(player, path, position, phase) {
    phase = phase === "out" ? "out" : "in";
    if (!position || !Number.isFinite(Number(position.x)) ||
        !Number.isFinite(Number(position.y)) || !Number.isFinite(Number(position.z))) {
        console.log("[academy-apparition] Invalid FX position for " + player.nickname);
        if (phase === "in") setApparitionHidden(player, false);
        return false;
    }
    const x = Number(position.x), y = Number(position.y), z = Number(position.z);
    const { vw, map } = apparitionWorld(player);
    try { player.emit("academy:apparition:fx", JSON.stringify({ path, x, y, z, scale: 1, phase: phase === "out" ? "out-local" : phase })); } catch (_) {}
    if (phase === "in") setApparitionHidden(player, false);
    try {
        const fx = Fx.create("apparition:" + player.id + ":" + phase + ":" + Date.now(), path, { x, y, z, ttl: 6 });
        if (fx && typeof fx.setVirtualWorld === "function") fx.setVirtualWorld(vw, map);
    } catch (error) {
        console.error("[academy-apparition] FX error:", error.message);
    }
    try {
        const opts = { range: APPARITION_HEAR_RANGE, virtualWorld: vw };
        if (map) opts.map = map;
        Audio.playSoundAt(phase === "out" ? APPARITION_SOUND_OUT : APPARITION_SOUND_IN, x, y, z, opts);
    } catch (error) {
        console.error("[academy-apparition] Sound error:", error.message);
    }
    if (phase === "out") {
        setTimeout(() => {
            if (pendingDepartures.has(player.id) || pendingArrivals.has(player.id)) setApparitionHidden(player, true);
        }, 700);
    }
    return true;
}

function beginPendingApparition(player) {
    const pending = pendingDepartures.get(player.id);
    if (!pending) return;
    pendingDepartures.delete(player.id);
    try {
        const requestId = player.fastTravel(pending.id);
        if (!requestId) {
            setApparitionHidden(player, false);
            player.sendChat("Apparition could not be started. Try again.");
            return;
        }
        pendingArrivals.set(player.id, requestId);
        player.sendChat("Apparating to " + pending.label + "...");
        console.log("[academy-apparition] " + player.nickname + " travelling to " + pending.label + " (request " + requestId + ")");
    } catch (error) {
        setApparitionHidden(player, false);
        player.sendChat("Apparition failed: " + error.message);
        console.error("[academy-apparition] Travel error:", error);
    }
}

Events.on("playerFastTravelComplete", (player, requestId, status) => {
    if (status !== 0 && hiddenForApparition.has(player.id)) {
        setApparitionHidden(player, false);
        try { player.sendChat("Your Apparition failed. You stay where you are."); } catch (_) {}
    }
});

Events.on("playerDisconnect", (player) => {
    clearTimeout(hiddenForApparition.get(player.id));
    hiddenForApparition.delete(player.id);
});
