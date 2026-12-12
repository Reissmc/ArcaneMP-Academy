const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");

const DATA_DIR = path.join(__dirname, "data");

console.log("[academy-characters] SERVER SCRIPT STARTED");

function getCharacterFile(nickname) {
    const safeName = String(nickname || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "");

    if (!safeName) return null;

    return path.join(DATA_DIR, safeName + ".json");
}

async function loadCharacter(nickname) {
    const file = getCharacterFile(nickname);
    if (!file) return null;

    try {
        return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("[academy-characters] LOAD ERROR:", error);
        }
        return null;
    }
}

async function saveCharacter(nickname, character) {
    const file = getCharacterFile(nickname);
    if (!file) throw new Error("Invalid player nickname");

    await fs.mkdir(DATA_DIR, { recursive: true });

    const temporaryFile = file + ".tmp";

    await fs.writeFile(
        temporaryFile,
        JSON.stringify(character, null, 2),
        "utf8"
    );

    await fs.rename(temporaryFile, file);
}

const HUNGER_MAX = 100;
const HUNGER_PER_MEAL = 10;
const HUNGER_EAT_COOLDOWN_MS = 8000;
const hungerEatCooldowns = new Map();

function clampHunger(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(HUNGER_MAX, number)) : 0;
}

function sendHunger(player, value) {
    if (!player || !player.connected) return;
    const current = clampHunger(value);
    player.emit("academy:hunger", JSON.stringify({
        current,
        percentage: current
    }));
}

function foodIsServed() {
    const meal = World.meal;
    if (["breakfast", "lunch", "dinner", "dessert"].includes(meal)) return true;
    if (meal !== "game") return false;

    const minuteOfDay = Number(World.hour) * 60 + Number(World.minute);
    return Number.isFinite(minuteOfDay) && minuteOfDay >= 360 && minuteOfDay < 1200;
}

function createSortingProfile() {
    return {
        personality: {
            courage: 0,
            ambition: 0,
            loyalty: 0,
            curiosity: 0
        },
        house: null,
        ceremonyCompleted: false,
        assignedAt: new Date().toISOString()
    };
}



// SERVER-AUTHORITATIVE HOGWARTS SORTING CEREMONY
const sortingSessions = new Map();
const SORTING_HOUSES = {
    courage: "Gryffindor",
    loyalty: "Hufflepuff",
    curiosity: "Ravenclaw",
    ambition: "Slytherin"
};

const SORTING_QUESTIONS = [
    {
        prompt: "You discover a hidden passage after curfew. What do you do?",
        answers: [
            ["a", "Explore it, whatever may be waiting inside.", "courage"],
            ["b", "Consider what secrets or advantages it might hold.", "ambition"],
            ["c", "Tell a trusted friend and explore together.", "loyalty"],
            ["d", "Study its markings before taking a step.", "curiosity"]
        ]
    },
    {
        prompt: "A fellow student is blamed for something they did not do.",
        answers: [
            ["a", "Speak up, even if it puts you in trouble.", "courage"],
            ["b", "Find the evidence that will prove the truth.", "curiosity"],
            ["c", "Stand beside them and make sure they are not alone.", "loyalty"],
            ["d", "Find the person responsible and make them answer.", "ambition"]
        ]
    },
    {
        prompt: "Which reward would mean the most to you?",
        answers: [
            ["a", "Knowing you faced a fear and overcame it.", "courage"],
            ["b", "Achieving something few others thought possible.", "ambition"],
            ["c", "Knowing your friends can always rely on you.", "loyalty"],
            ["d", "Discovering something nobody understood before.", "curiosity"]
        ]
    },
    {
        prompt: "You are given access to a room full of magical secrets.",
        answers: [
            ["a", "Look for something that could help protect others.", "loyalty"],
            ["b", "Search for knowledge that has been lost to time.", "curiosity"],
            ["c", "Seek the rarest and most powerful discovery.", "ambition"],
            ["d", "Test yourself against its greatest challenge.", "courage"]
        ]
    },
    {
        prompt: "Your greatest strength is tested during a difficult moment.",
        answers: [
            ["a", "You act before fear can hold you back.", "courage"],
            ["b", "You adapt and find a way to succeed.", "ambition"],
            ["c", "You make sure nobody is left behind.", "loyalty"],
            ["d", "You search for another way to understand the problem.", "curiosity"]
        ]
    },
    {
        prompt: "What would you most want your classmates to remember?",
        answers: [
            ["a", "That you were brave when it mattered.", "courage"],
            ["b", "That you achieved something remarkable.", "ambition"],
            ["c", "That you were always there for them.", "loyalty"],
            ["d", "That you asked questions others never thought to ask.", "curiosity"]
        ]
    },
    {
        prompt: "A difficult choice could change your future.",
        answers: [
            ["a", "Choose the path that demands the most courage.", "courage"],
            ["b", "Choose the path with the greatest possibilities.", "ambition"],
            ["c", "Choose the path that keeps your promises.", "loyalty"],
            ["d", "Choose the path that teaches you the most.", "curiosity"]
        ]
    },
    {
        prompt: "Deep down, what do you value most?",
        answers: [
            ["a", "Bravery in the face of uncertainty.", "courage"],
            ["b", "The determination to shape your own future.", "ambition"],
            ["c", "Friendship, trust, and standing together.", "loyalty"],
            ["d", "Wisdom, discovery, and understanding.", "curiosity"]
        ]
    }
];

function sendSortingQuestion(player, session) {
    const q = SORTING_QUESTIONS[session.index];
    if (!q || !player.connected) return;

    player.emit("academy:sorting:question", JSON.stringify({
        index: session.index,
        total: SORTING_QUESTIONS.length,
        prompt: q.prompt,
        answers: q.answers.map(([id, label]) => ({ id, label }))
    }));
}

Events.onClient("academy:sorting:start-retired", async (player) => {
    try {
        const saved = await loadCharacter(player.nickname);
        if (!player.connected || !saved?.look) return;
        if (saved.sorting?.ceremonyCompleted === true) {
            player.emit("academy:sorting:completed", JSON.stringify({
                house: saved.sorting.house
            }));
            return;
        }

        const account = String(player.nickname || "").trim().toLowerCase();
        if (!account) return;

        const session = {
            index: 0,
            scores: { courage: 0, ambition: 0, loyalty: 0, curiosity: 0 }
        };
        sortingSessions.set(account, session);
        sendSortingQuestion(player, session);
    } catch (error) {
        console.error("[academy-characters] SORTING START ERROR:", error);
    }
});

Events.onClient("academy:sorting:answer-retired", async (player, raw) => {
    try {
        const account = String(player.nickname || "").trim().toLowerCase();
        const session = sortingSessions.get(account);
        if (!player.connected || !session || !raw || typeof raw.answer !== "string" || Number(raw.index) !== session.index) return;

        const question = SORTING_QUESTIONS[session.index];
        if (!question) return;

        const answer = question.answers.find(option => option[0] === raw.answer);
        if (!answer) return;

        session.scores[answer[2]] += 1;
        session.index += 1;

        if (session.index < SORTING_QUESTIONS.length) {
            sendSortingQuestion(player, session);
            return;
        }

        const saved = await loadCharacter(player.nickname);
        if (!saved?.look || saved.sorting?.ceremonyCompleted === true) {
            sortingSessions.delete(account);
            if (saved?.sorting?.ceremonyCompleted) {
                player.emit("academy:sorting:completed", JSON.stringify({
                    house: saved.sorting.house
                }));
            }
            return;
        }

        const highest = Math.max(...Object.values(session.scores));
        const tiedTraits = Object.keys(session.scores).filter(
            trait => session.scores[trait] === highest
        );
        const chosenTrait = tiedTraits[Math.floor(Math.random() * tiedTraits.length)];
        const house = SORTING_HOUSES[chosenTrait];

        saved.sorting = {
            personality: { ...session.scores },
            house,
            ceremonyCompleted: true,
            assignedAt: new Date().toISOString()
        };

        await saveCharacter(player.nickname, saved);
        sortingSessions.delete(account);

        player.house = house;
        updateHouseNameplate(player, saved);

        player.emit("academy:sorting:result", JSON.stringify({
            house,
            scores: session.scores
        }));

        console.log("[academy-characters] SORTING CEREMONY COMPLETED:", player.nickname, house);
    } catch (error) {
        console.error("[academy-characters] SORTING ANSWER ERROR:", error);
    }
});

Events.on("playerDisconnect", player => {
    sortingSessions.delete(String(player.nickname || "").trim().toLowerCase());
});

// HOGWARTS HOUSE NAMEPLATES
const houseNameplates = new Map();

const HOUSE_PLATE_STYLES = {
    Gryffindor: {
        crest: "[G]",
        accent: "#E0483A",
        plate: "#401A19"
    },
    Slytherin: {
        crest: "[S]",
        accent: "#A9C9B5",
        plate: "#102B25"
    },
    Ravenclaw: {
        crest: "[R]",
        accent: "#83B8D9",
        plate: "#14283E"
    },
    Hufflepuff: {
        crest: "[H]",
        accent: "#E6C45E",
        plate: "#382B13"
    }
};

function updateHouseNameplate(player, character) {
    if (!player || !player.connected || !character) return;

    const first = String(character.first || "").trim();
    const last = String(character.last || "").trim();
    const fullName = `${first} ${last}`.trim().slice(0, 64);
    if (!fullName) return;

    const assignedHouse =
        character.sorting?.ceremonyCompleted === true &&
        HOUSE_PLATE_STYLES[character.sorting.house]
            ? character.sorting.house
            : null;

    const isAuror = /Auror/.test(nameplateTitle(player.nickname) || "");

    const accent = isAuror
        ? "#FFFFFF"
        : assignedHouse
            ? HOUSE_PLATE_STYLES[assignedHouse].accent
            : "#B9A77D";

    const plate = isAuror
        ? "#202020"
        : assignedHouse
            ? HOUSE_PLATE_STYLES[assignedHouse].plate
            : "#25232A";

    const staffTitle = nameplateTitle(player.nickname);
    const heading = isAuror
        ? (staffTitle || "AUROR")
        : staffTitle || assignedHouse || "AWAITING SORTING";

    const safeName = fullName.replaceAll("{", "{{");
    const created = [];

    try {
        // Small heading above the main name plaque.
        const headingLabel = TextLabel.create(0, 0, 0, heading, {
            markup: false,
            attachTo: player,
            offset: { x: 0, y: 0, z: 54 },
            anchor: "bottom",
            fontSize: 13,
            color: accent,
            style: "none",
            shadow: {
                offsetX: 1,
                offsetY: 2,
                blur: 2,
                color: "#99000000"
            },
            drawDistance: 3500,
            fadeDistance: 2600,
            occlusion: true
        });
        created.push(headingLabel);

        // Main character name plaque.
        const nameLabel = TextLabel.create(0, 0, 0, safeName, {
            markup: true,
            attachTo: player,
            offset: { x: 0, y: 0, z: 48 },
            anchor: "bottom",
            fontSize: 18,
            color: "#FFFFFF",
            style: "none",
            shadow: {
                offsetX: 1,
                offsetY: 2,
                blur: 2,
                color: "#99000000"
            },
            drawDistance: 3500,
            fadeDistance: 2600,
            occlusion: true
        });
        created.push(nameLabel);

        const previous = houseNameplates.get(player.id);
        if (Array.isArray(previous)) {
            previous.forEach(label => label?.destroy());
        } else {
            previous?.destroy();
        }

        houseNameplates.set(player.id, created);

        player.setNametagVisible(false);
        player.setNametagHealthVisible(false);

        console.log(
            "[academy-characters] TWO-PART NAMEPLATE UPDATED:",
            player.nickname,
            heading
        );
    } catch (error) {
        created.forEach(label => label?.destroy());
        console.error(
            "[academy-characters] NAMEPLATE ERROR:",
            player.nickname,
            error
        );
    }
}


// RESTORE LAST OVERLAND SPAWN BEFORE THE JOINING LOAD BEGINS
const pendingCharacterSpawns = new Map();

Events.on("playerConnecting", async (connection) => {
    const account = String(connection.nickname || "").trim().toLowerCase();
    const file = getCharacterFile(account);
    if (!file) return;

    try {
        const saved = JSON.parse(await fs.readFile(file, "utf8"));
        const last = saved?.lastLocation;

        if (
            last?.areaId === "Overland" &&
            [last.x, last.y, last.z, last.yaw].every(Number.isFinite) &&
            !(last.x === 0 && last.y === 0 && last.z === 0)
        ) {
            pendingCharacterSpawns.set(account, last);
        } else if (last?.areaId === "Overland") {
            console.warn("[academy-characters] INVALID SAVED SPAWN IGNORED:", account, JSON.stringify(last));
        }
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("[academy-characters] LAST SPAWN LOAD ERROR:", error);
        }
    }
});

Events.on("playerConnect", (player) => {
    const account = String(player.nickname || "").trim().toLowerCase();
    const last = pendingCharacterSpawns.get(account);
    pendingCharacterSpawns.delete(account);

    if (!last) return;

    try {
        player.setSpawn({
            position: { x: last.x, y: last.y, z: last.z },
            yaw: last.yaw
        });
        console.log("[academy-characters] LAST LOCATION SPAWN SET:", account);
    } catch (error) {
        console.error("[academy-characters] LAST SPAWN SET ERROR:", error);
    }
});

Events.on("playerDisconnect", async (player) => {
    const nickname = String(player.nickname || "").trim();
    const labels = houseNameplates.get(player.id);

    if (Array.isArray(labels)) {
        labels.forEach(label => label?.destroy());
    } else {
        labels?.destroy();
    }

    houseNameplates.delete(player.id);

    try {
        const position = player.position;
        const location = player.location();
        const rotation = player.rotation;
        const euler = rotation?.toEuler?.();

        const yaw = Number.isFinite(location?.yaw)
            ? location.yaw
            : Number.isFinite(euler?.z)
                ? euler.z * (180 / Math.PI)
                : null;

        console.log(
            "[academy-characters] DISCONNECT SPAWN DATA:",
            nickname,
            "LOCATION:", JSON.stringify(location),
            "POSITION:", JSON.stringify(position),
            "ROTATION:", JSON.stringify(rotation),
            "EULER:", JSON.stringify(euler),
            "YAW:", yaw
        );

        if (
            position &&
            [position.x, position.y, position.z].every(Number.isFinite) && Math.abs(position.x) + Math.abs(position.y) + Math.abs(position.z) > 1 &&
            yaw !== null
        ) {
            const saved = await loadCharacter(nickname);

            if (saved?.look) {
                saved.lastLocation = {
                    areaId: location?.areaId || "Overland",
                    x: position.x,
                    y: position.y,
                    z: position.z,
                    yaw
                };

                await saveCharacter(nickname, saved);

                console.log(
                    "[academy-characters] LAST LOCATION SAVED:",
                    nickname,
                    JSON.stringify(saved.lastLocation)
                );
            }
        }
    } catch (error) {
        console.error(
            "[academy-characters] LAST LOCATION SAVE ERROR:",
            error?.stack || error?.message || String(error),
            JSON.stringify(error)
        );
    }
});

Events.on("loadingFinished", async (player) => {
    console.log("[academy-characters] CHECKING CHARACTER:", player.nickname);
    if (academyEntered.has(player.id)) { try { const s = await loadCharacter(player.nickname); if (player.connected) sendHunger(player, s ? s.hunger : 0); } catch (_) {} return; }


    const saved = await loadCharacter(player.nickname);

    if (!player.connected) return;
    sendHunger(player, saved ? saved.hunger : 0);

    if (saved && saved.look) {
        player.emit("academy:characters:select", JSON.stringify({
            first: saved.first || "",
            last: saved.last || "",
            age: saved.age || null,
            house: saved.sorting?.ceremonyCompleted ? saved.sorting.house : "Unaffiliated",
            lastLocation: saved.lastLocation || null,
            ...altSelectExtras(player.nickname, saved)
        }));
        console.log("[academy-characters] CHARACTER SELECTION OPENED:", player.nickname);
        return;
    }

    console.log("[academy-characters] NEW CHARACTER REQUIRED:", player.nickname);

    player.emit("academy:characters:inspect", "{}");
});


Events.onClient("academy:characters:play", async (player) => {
    try {
        const saved = await loadCharacter(player.nickname);

        if (!player.connected || !saved?.look) {
            if (player.connected) {
                player.sendChat("Your saved character could not be loaded. Contact staff.");
            }
            return;
        }

        player.setLook(houseLook(saved), (error) => {
            if (!player.connected) return;

            if (error) {
                console.error("[academy-characters] SELECTED CHARACTER RESTORE FAILED:", error.code);
                player.sendChat("Your character appearance could not be restored.");
                return;
            }

            if (saved.first && saved.last) {
                player.setNametagText(`${saved.first} ${saved.last}`);
            }

            if (
                saved.sorting?.ceremonyCompleted &&
                ["Gryffindor", "Slytherin", "Hufflepuff", "Ravenclaw"].includes(saved.sorting.house)
            ) {
                player.house = saved.sorting.house;
            }

            updateHouseNameplate(player, saved);
            academyEntered.add(player.id);
            try { Events.emit("academy:player:entered", player.nickname); } catch (_) {}
            player.emit("academy:characters:entered", "{}");
            console.log("[academy-characters] PLAYER ENTERED AS:", player.nickname);
        });
    } catch (error) {
        console.error("[academy-characters] CHARACTER SELECTION ERROR:", error);
    }
});

Events.onClient("academy:characters:save", async (player, data) => {
    try {
        if (!data || typeof data !== "object") return;

        const first = String(data.first || "").trim();
        const last = String(data.last || "").trim();
        const age = Number(data.age);
        const look = data.look;

        if (!first || first.length > 24) return;
        if (!last || last.length > 24) return;
        if (!Number.isInteger(age) || age < 11 || age > 100) return;

        if (!look || typeof look !== "object") return;
        if (look.format !== "arcanemp-look") return;
        if (!look.presets || typeof look.presets !== "object") return;
        if (Object.keys(look.presets).length === 0) return;

        try { look.gear = clothesSanitize(player.nickname, look.gear); } catch (_) {}

        // Never overwrite an existing character or generate a replacement house.
        const existing = await loadCharacter(player.nickname);

        if (existing && existing.look) {
            console.log("[academy-characters] EXISTING CHARACTER PROTECTED:", player.nickname);
            return;
        }

        const sorting = createSortingProfile();

        await saveCharacter(player.nickname, {
            first,
            last,
            age,
            look,
            sorting,
            hunger: 0,
            createdAt: new Date().toISOString()
        });

        updateHouseNameplate(player, {
            first,
            last,
            sorting,
        });
        console.log("[academy-characters] CHARACTER NAMEPLATE SET:", first, last);
        console.log("[academy-characters] CHARACTER SAVED:", player.nickname);
        try { Events.emit("academy:character:created", player.nickname); } catch (_) {}

    } catch (error) {
        console.error("[academy-characters] SAVE ERROR:", error);
    }
});


Events.onClient("academy:hunger:request", async (player) => {
    try {
        const saved = await loadCharacter(player.nickname);
        sendHunger(player, saved ? saved.hunger : 0);
    } catch (error) {
        console.error("[academy-characters] HUNGER LOAD ERROR:", error);
    }
});

Events.onClient("academy:hunger:eat", async (player) => {
    try {
        if (!player.connected || player.location()?.regionId !== "HOG_GreatHall") return;

        if (!foodIsServed()) {
            if (Date.now() - ((globalThis.__noFood || (globalThis.__noFood = {}))[player.id] || 0) > 60000) { globalThis.__noFood[player.id] = Date.now(); player.sendChat("There is no food being served in the Great Hall right now."); }
            return;
        }

        const account = String(player.nickname || "").trim().toLowerCase();
        const now = Date.now();
        const lastMeal = hungerEatCooldowns.get(account) || 0;
        if (!account || now - lastMeal < HUNGER_EAT_COOLDOWN_MS) return;

        const saved = await loadCharacter(player.nickname);
        if (!saved) {
            sendHunger(player, 0);
            return;
        }

        const current = clampHunger(saved.hunger);
        if (current >= HUNGER_MAX) {
            sendHunger(player, current);
            player.sendChat("You are full.");
            return;
        }

        hungerEatCooldowns.set(account, now);
        saved.hunger = Math.min(HUNGER_MAX, current + HUNGER_PER_MEAL);
        await saveCharacter(player.nickname, saved);

        sendHunger(player, saved.hunger);
        if (saved.hunger >= HUNGER_MAX) player.sendChat("You've eaten your fill.");
    } catch (error) {
        console.error("[academy-characters] HUNGER UPDATE ERROR:", error);
    }
});


// PERIODIC LAST-LOCATION SAVE (survives restarts and crashes)
const lastLocationOnline = new Map();
const LAST_LOCATION_SAVE_MS = 30000;
const LAST_LOCATION_MIN_MOVE = 100;

Events.on("playerConnect", (player) => {
    lastLocationOnline.set(player.id, { player, lastSaved: null });
});

Events.on("playerDisconnect", (player) => {
    lastLocationOnline.delete(player.id);
});

setInterval(async () => {
    for (const [id, entry] of lastLocationOnline) {
        const player = entry.player;
        try {
            if (!player || player.connected === false) {
                lastLocationOnline.delete(id);
                continue;
            }

            const p = player.position;
            if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) continue;
            if (Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) <= 1) continue;

            const prev = entry.lastSaved;
            if (prev && Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) < LAST_LOCATION_MIN_MOVE) continue;

            const euler = player.rotation?.toEuler?.();
            const yaw = Number.isFinite(euler?.z) ? euler.z * (180 / Math.PI) : 0;
            const nickname = String(player.nickname || "").trim();

            const saved = await loadCharacter(nickname);
            if (!saved?.look) continue;

            saved.lastLocation = { areaId: "Overland", x: p.x, y: p.y, z: p.z, yaw };
            await saveCharacter(nickname, saved);
            entry.lastSaved = { x: p.x, y: p.y, z: p.z };
        } catch (error) {
            console.error("[academy-characters] PERIODIC LOCATION SAVE ERROR:", error);
        }
    }
}, LAST_LOCATION_SAVE_MS);


// ===== HUNGER DRAIN + MEALS FOLLOW THE SCHEDULE =====
const HUNGER_DRAIN_PER_MIN = 1;
const HUNGER_DRAIN_MS = 60000;
const hungerOnline = new Map();
// MEALS_V3: the same times as the timetable - Breakfast 07:00, Lunch 12:30, Dinner 18:00 (dessert for the last quarter hour)
const MEAL_WEEKDAY = [[360, 540, "breakfast"], [720, 900, "lunch"], [1080, 1215, "dinner"], [1215, 1260, "dessert"]];   // MEALS_6X_V1: food out for the whole meal period
const MEAL_WEEKEND = MEAL_WEEKDAY;

Events.on("playerConnect", (player) => { hungerOnline.set(player.id, player); });
Events.on("playerDisconnect", (player) => { hungerOnline.delete(player.id); });

setInterval(async () => {
    for (const [id, player] of hungerOnline) {
        try {
            if (!player || player.connected === false) { hungerOnline.delete(id); continue; }
            const nickname = String(player.nickname || "").trim();
            const saved = await loadCharacter(nickname);
            if (!saved || !saved.look) continue;
            const current = clampHunger(saved.hunger);
            if (current <= 0) continue;
            saved.hunger = Math.max(0, current - HUNGER_DRAIN_PER_MIN);
            await saveCharacter(nickname, saved);
            sendHunger(player, saved.hunger);
        } catch (error) {
            console.error("[academy-characters] HUNGER DRAIN ERROR:", error);
        }
    }
}, HUNGER_DRAIN_MS);

function mealWeekday() {
    const year = Number(World.year) || 1892;
    const month = Math.max(1, Number(World.month) || 1);
    const day = Math.max(1, Number(World.day) || 1);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

// FEAST_V1: staff feast/food override, written by academy-menu (/feast, /food)
const FEASTV1_FILE = "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-menu/feast-state.json";
const FEASTV1_MEALS = ["breakfast", "lunch", "dinner", "dessert", "prep", "none"];
let feastV1Fs = null;
import("fs").then(m => { feastV1Fs = m.default || m; }).catch(e => console.error("[academy-characters] FEAST FS ERROR:", e));
function feastOverrideMeal() {
    if (!feastV1Fs) return null;
    try {
        if (!feastV1Fs.existsSync(FEASTV1_FILE)) return null;
        const st = JSON.parse(feastV1Fs.readFileSync(FEASTV1_FILE, "utf8"));
        if (!st || !(Date.now() < Number(st.until)) || !FEASTV1_MEALS.includes(st.meal)) return null;
        return st.meal;
    } catch (_) { return null; }
}

function scheduledMeal() {
    const now = (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0);
    const d = mealWeekday();
    const list = (d === 0 || d === 6) ? MEAL_WEEKEND : MEAL_WEEKDAY;
    const hit = list.find(m => now >= m[0] && now < m[1]);
    if (hit) return hit[2];
    return (now >= 360 && now < 1200) ? "prep" : "none";
}

setInterval(() => {
    try {
        const want = feastOverrideMeal() || scheduledMeal();   // FEAST_V1
        if (World.meal !== want) {
            World.setMeal(want);
            console.log("[academy-characters] Great Hall tables: " + want);
        }
    } catch (error) {
        console.error("[academy-characters] MEAL SCHEDULE ERROR:", error);
    }
}, 5000);

// ===== SELECTION SCREEN ONLY ONCE PER VISIT =====
// After "Enter the Academy", later loads (apparition, Floo, map changes) skip the selection screen.
var academyEntered = new Set();
Events.on("playerDisconnect", (player) => { academyEntered.delete(player.id); });

// ===== SORTING CEREMONY (academy-sorting saves the house here) =====
Events.on("academy:sorting:finalize", async (nick, house) => {
    try {
        if (!["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"].includes(house)) return;
        const saved = await loadCharacter(nick);
        if (!saved || !saved.look) return;
        saved.sorting = Object.assign({}, saved.sorting || {}, { house, ceremonyCompleted: true, completedAt: new Date().toISOString() });
        try { houseRobes(saved, house); } catch (_) {}
        await saveCharacter(nick, saved);
        const player = (PlayerManager.getAll() || []).find(p => String(p.nickname || "").toLowerCase() === String(nick || "").toLowerCase());
        if (player) {
            try { player.house = house; } catch (_) {}
            updateHouseNameplate(player, saved);
            try { player.setLook(saved.look, () => {}); } catch (_) {}
        }
        console.log("[academy-characters] SORTED BY CEREMONY:", nick, house);
    } catch (error) {
        console.error("[academy-characters] SORTING FINALIZE ERROR:", error);
    }
});

// ===== CHARACTER PROFILES + SECOND CHARACTERS FOR ADMINS =====
// The active character always lives in data/<account>.json, so every other resource keeps working.
// An admin's other character is stored in data/alts/<account>/slot<N>.json and swapped in on the selection screen.
// Other resources keep their own per-character progress by listening for "academy:alt:switch".
const ALT_MAX_SLOTS = 2;
const ALT_DIR = path.join(DATA_DIR, "alts");
const ALT_RES = path.join(__dirname, "..", "..");
const ALT_MENU = path.join(ALT_RES, "academy-menu", "data");
const ALT_PERMS = path.join(ALT_RES, "academy-ui", "data", "permissions.json");
const ALT_OCCUPATIONS = ["Student", "Professor", "Hogsmeade Shopkeeper", "Innkeeper", "Ministry Official", "Auror", "Healer",
    "Daily Prophet Journalist", "Gringotts Curse-Breaker", "Magizoologist", "Hogsmeade Resident"];
const ALT_HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
const pendingProfiles = new Map();

function altRead(f, fb) { try { return JSON.parse(fsSync.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function altWrite(f, v) { fsSync.mkdirSync(path.dirname(f), { recursive: true }); fsSync.writeFileSync(f + ".tmp", JSON.stringify(v, null, 2)); fsSync.renameSync(f + ".tmp", f); }
const altKey = (n) => String(n || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
function altIsAdmin(nick) { return String((altRead(ALT_PERMS, {}) || {})[altKey(nick)] || "").toLowerCase() === "admin"; }
function altFolder(nick) { return path.join(ALT_DIR, altKey(nick)); }
function altMeta(nick) { return Object.assign({ active: 1, creating: null }, altRead(path.join(altFolder(nick), "meta.json"), {})); }
function altSaveMeta(nick, meta) { altWrite(path.join(altFolder(nick), "meta.json"), meta); }
function altBundleFile(nick, slot) { return path.join(altFolder(nick), "slot" + slot + ".json"); }
function altMenuGet(file, nick) { return (altRead(path.join(ALT_MENU, file), {}) || {})[altKey(nick)]; }
function altMenuSet(file, nick, value) {
    const f = path.join(ALT_MENU, file), d = altRead(f, {}) || {};
    if (value === undefined || value === null || value === "") delete d[altKey(nick)]; else d[altKey(nick)] = value;
    altWrite(f, d);
}
function altFindOnline(nick) { try { return (PlayerManager.getAll() || []).find(p => altKey(p.nickname) === altKey(nick)) || null; } catch (_) { return null; } }

// Put the active character (and its year and occupation) away in its slot file.
function altStash(nick, slot) {
    const file = getCharacterFile(nick);
    const character = altRead(file, null);
    if (character) {
        altWrite(altBundleFile(nick, slot), { character, year: altMenuGet("years.json", nick), occupation: altMenuGet("occupations.json", nick) });
        fsSync.unlinkSync(file);
    }
    altMenuSet("years.json", nick, null);
    altMenuSet("occupations.json", nick, null);
}
// Bring a stored character back as the active one.
function altRestore(nick, slot) {
    const bundle = altRead(altBundleFile(nick, slot), null);
    if (!bundle || !bundle.character) return false;
    altWrite(getCharacterFile(nick), bundle.character);
    altMenuSet("years.json", nick, bundle.year);
    altMenuSet("occupations.json", nick, bundle.occupation);
    fsSync.unlinkSync(altBundleFile(nick, slot));
    return true;
}

function altSlots(nick, activeSaved) {
    const meta = altMeta(nick), out = [];
    const describe = (c, slot, active, occupation) => ({
        slot, active,
        first: c.first || "", last: c.last || "", age: c.age || null,
        house: c.sorting && c.sorting.ceremonyCompleted ? (c.sorting.house || "No house") : "Unsorted",
        occupation: occupation || c.occupation || "",
    });
    if (activeSaved && activeSaved.look) out.push(describe(activeSaved, meta.active, true, altMenuGet("occupations.json", nick)));
    for (let s = 1; s <= ALT_MAX_SLOTS; s++) {
        if (s === meta.active) continue;
        const b = altRead(altBundleFile(nick, s), null);
        if (b && b.character && b.character.look) out.push(describe(b.character, s, false, b.occupation));
    }
    return out.sort((a, b) => a.slot - b.slot);
}

function altSelectExtras(nick, saved) {
    const admin = altIsAdmin(nick);
    const slots = altSlots(nick, saved);
    return {
        occupation: altMenuGet("occupations.json", nick) || (saved && saved.occupation) || "",
        activeSlot: altMeta(nick).active,
        slots: admin ? slots : slots.filter(s => s.active),
        canCreate: admin && slots.length < ALT_MAX_SLOTS,
    };
}

async function altSendSelect(player) {
    const saved = await loadCharacter(player.nickname);
    if (!player.connected) return;
    if (!saved || !saved.look) { player.emit("academy:characters:inspect", "{}"); return; }
    player.emit("academy:characters:select", JSON.stringify(Object.assign({
        first: saved.first || "", last: saved.last || "", age: saved.age || null,
        house: saved.sorting?.ceremonyCompleted ? saved.sorting.house : "Unaffiliated",
        lastLocation: saved.lastLocation || null,
    }, altSelectExtras(player.nickname, saved))));
}

// Picking a character on the selection screen.
Events.onClient("academy:characters:choose", async (player, data) => {
    try {
        const nick = player.nickname, slot = Number(data && data.slot) || 0;
        const meta = altMeta(nick);
        if (slot && slot !== meta.active && altIsAdmin(nick) && altRead(altBundleFile(nick, slot), null)) {
            const from = meta.active;
            altStash(nick, from);
            altRestore(nick, slot);
            meta.active = slot; meta.creating = null;
            altSaveMeta(nick, meta);
            try { await Events.emit("academy:alt:switch", nick, from, slot); } catch (_) {}
            const now = await loadCharacter(nick);
            sendHunger(player, now ? now.hunger : 0);
            console.log("[academy-characters] " + nick + " switched to character slot " + slot);
        }
        player.emit("academy:characters:proceed", "{}");
    } catch (error) {
        console.error("[academy-characters] CHOOSE ERROR:", error);
        player.emit("academy:characters:proceed", "{}");
    }
});

// An admin starts a second character.
Events.onClient("academy:characters:create-alt", async (player) => {
    try {
        const nick = player.nickname;
        if (!altIsAdmin(nick)) return;
        const meta = altMeta(nick);
        const used = altSlots(nick, await loadCharacter(nick)).map(s => s.slot);
        if (used.length >= ALT_MAX_SLOTS) return;
        let slot = 1; while (used.includes(slot) || slot === meta.active) slot++;
        const from = meta.active;
        altStash(nick, from);
        meta.creating = { from }; meta.active = slot;
        altSaveMeta(nick, meta);
        try { await Events.emit("academy:alt:switch", nick, from, slot); } catch (_) {}
        player.emit("academy:characters:creating", "{}");
        setTimeout(() => { if (player.connected) player.emit("academy:characters:inspect", "{}"); }, 300);
        console.log("[academy-characters] " + nick + " is creating character slot " + slot);
    } catch (error) {
        console.error("[academy-characters] CREATE ALT ERROR:", error);
    }
});

// They backed out of creating it: put their other character back.
Events.onClient("academy:characters:create-cancel", async (player) => {
    try {
        const nick = player.nickname, meta = altMeta(nick);
        if (!meta.creating) return;
        const from = meta.creating.from, slot = meta.active;
        if (fsSync.existsSync(getCharacterFile(nick))) return; // they finished after all
        altRestore(nick, from);
        meta.active = from; meta.creating = null;
        altSaveMeta(nick, meta);
        try { await Events.emit("academy:alt:switch", nick, slot, from); } catch (_) {}
        await altSendSelect(player);
    } catch (error) {
        console.error("[academy-characters] CREATE CANCEL ERROR:", error);
    }
});

// Occupation, old house and backstory from the new creator.
Events.onClient("academy:characters:profile", (player, data) => {
    data = data || {};
    pendingProfiles.set(altKey(player.nickname), {
        occupation: ALT_OCCUPATIONS.includes(data.occupation) ? data.occupation : "Student",
        formerHouse: String(data.formerHouse || ""),
        backstory: String(data.backstory || "").replace(/\r/g, "").slice(0, 1200),
    });
});

Events.on("academy:character:created", async (nick) => {
    try {
        const meta = altMeta(nick);
        if (meta.creating) { meta.creating = null; altSaveMeta(nick, meta); }
        const profile = pendingProfiles.get(altKey(nick));
        pendingProfiles.delete(altKey(nick));
        const saved = await loadCharacter(nick);
        if (!saved) return;
        const p = profile || { occupation: "Student", formerHouse: "", backstory: "" };
        saved.occupation = p.occupation;
        saved.backstory = p.backstory;
        if (p.occupation !== "Student") {
            const house = ALT_HOUSES.includes(p.formerHouse) ? p.formerHouse : null;
            saved.sorting = Object.assign({}, saved.sorting || {}, { house, ceremonyCompleted: true, formerStudent: true, completedAt: new Date().toISOString() });
        }
        await saveCharacter(nick, saved);
        altMenuSet("occupations.json", nick, p.occupation);
        if (p.occupation === "Student") altMenuSet("years.json", nick, 1);
        const player = altFindOnline(nick);
        if (player) {
            try { if (saved.sorting?.ceremonyCompleted && saved.sorting.house) player.house = saved.sorting.house; } catch (_) {}
            try { updateHouseNameplate(player, saved); } catch (_) {}
        }
        console.log("[academy-characters] PROFILE SAVED: " + nick + " (" + p.occupation + ")");
    } catch (error) {
        console.error("[academy-characters] PROFILE ERROR:", error);
    }
});

// ===== CREATOR PRIVACY: everyone in the creator gets their own world =====
const CREATOR_WORLD_BASE = 60000;
let creatorWorldNext = 0;
const creatorWorlds = new Map();
function creatorPrivate(player, on) {
    try {
        const k = altKey(player.nickname);
        if (on) {
            if (!creatorWorlds.has(k)) creatorWorlds.set(k, CREATOR_WORLD_BASE + (creatorWorldNext++ % 5000));
            player.setVirtualWorld(creatorWorlds.get(k));
        } else {
            const w = creatorWorlds.get(k);
            creatorWorlds.delete(k);
            // Only bring them back if nothing else (like the Sorting Ceremony) has moved them since.
            if (w !== undefined && player.virtualWorld === w) player.setVirtualWorld(0);
        }
    } catch (error) {
        console.error("[academy-characters] CREATOR PRIVACY ERROR:", error);
    }
}
Events.onClient("academy:characters:privacy", (player, data) => creatorPrivate(player, !!(data && data.on)));
Events.on("academy:character:created", (nick) => { const p = altFindOnline(nick); if (p) creatorPrivate(p, false); });

// ===== ROLE RANKS: who counts as an adult (facial hair in the creator) =====
// Every role has a rank. Anyone holding a role at ADULT_RANK or above counts as an adult.
// A role that isn't listed here and isn't a "Year N" role counts as an adult automatically,
// so new staff or career roles added to the Admin Menu later get facial hair without any changes.
const ROLE_RANKS = {
    "Year 1": 10, "Year 2": 11, "Year 3": 12, "Year 4": 13, "Year 5": 14, "Year 6": 15, "Year 7": 16,
    "Prefect": 20, "Graduate": 50,
    "Auror": 60, "Professor": 60,
    "Head Auror": 70, "Head of Auror Office": 75,
    "Admin": 90, "Gamemaster": 100,
};
const ADULT_RANK = 50;
const RANK_UI = path.join(__dirname, "..", "..", "academy-ui", "data");
function roleRank(role) {
    if (Object.prototype.hasOwnProperty.call(ROLE_RANKS, role)) return ROLE_RANKS[role];
    return /^year\s*\d+$/i.test(String(role)) ? 10 : ADULT_RANK;
}
function rolesOf(nick) {
    const k = String(nick || "").trim().toLowerCase();
    const read = (f) => { try { return JSON.parse(fsSync.readFileSync(path.join(RANK_UI, f), "utf8")); } catch (_) { return {}; } };
    const entry = (read("roles.json") || {})[k];
    const list = entry && Array.isArray(entry.roles) ? entry.roles.slice() : [];
    const legacy = (read("permissions.json") || {})[k];           // older single-role system still counts
    if (legacy === "admin") list.push("Admin");
    if (legacy === "professor" || legacy === "headprofessor") list.push("Professor");
    return list;
}
function isAdultOrAbove(nick) { return rolesOf(nick).some(r => roleRank(r) >= ADULT_RANK); }

Events.onClient("academy:creator:perms:request", (player) => {
    try { player.emit("academy:creator:perms", JSON.stringify({ facialHair: isAdultOrAbove(player.nickname) })); }
    catch (error) { console.error("[academy-characters] CREATOR PERMS ERROR:", error); }
});

// ===== NAMEPLATE TITLES: show who's a professor =====
// Read from the roles in the F6 Admin Menu and the F7 panel. Shown above the name instead of the house.
const TITLE_UI = path.join(__dirname, "..", "..", "academy-ui", "data");
function nameplateTitle(nick) {
    const k = String(nick || "").trim().toLowerCase();
    const read = (f) => { try { return JSON.parse(fsSync.readFileSync(path.join(TITLE_UI, f), "utf8")); } catch (_) { return {}; } };
    const legacy = (read("permissions.json") || {})[k];
    const entry = (read("roles.json") || {})[k];
    const roles = entry && Array.isArray(entry.roles) ? entry.roles : [];
    // CHAR_TITLES_V1: a title saved for the character being played wins over the account's F6 roles.
    try { const ch = JSON.parse(fsSync.readFileSync(getCharacterFile(k), "utf8")); const t = __charTitles()[(String(ch.first || "") + " " + String(ch.last || "")).trim().toLowerCase()]; if (t) return t; } catch (_) {}
    if (roles.includes("Headmaster")) {   // HEADMASTER_V1: only while playing Daemon Hawthorn
        try { const ch = JSON.parse(fsSync.readFileSync(getCharacterFile(k), "utf8")); if (String(ch.first || "").toLowerCase() === "daemon" && String(ch.last || "").toLowerCase() === "hawthorn") return "Headmaster"; } catch (_) {}
    }
    if (legacy === "headprofessor") return "Head Professor";
    if (roles.includes("Deputy Headmaster")) return "Deputy Headmaster";   // DEPUTY_V1
    if (legacy === "professor" || roles.includes("Professor")) return "Professor";
    if (roles.includes("Head of Auror Office")) return "Head of Auror Office";
    if (roles.includes("Head Auror")) return "Head Auror";
    if (roles.includes("Auror")) return "Auror";
    return null;
}
// Change someone's role in F6 or F7 and their nameplate updates straight away.
function refreshNameplateFor(nick) {
    try {
        const p = (PlayerManager.getAll() || []).find(x => String(x.nickname).toLowerCase() === String(nick).toLowerCase());
        if (!p) return;
        const file = path.join(__dirname, "data", String(nick).trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") + ".json");
        const character = JSON.parse(fsSync.readFileSync(file, "utf8"));
        updateHouseNameplate(p, character);
    } catch (_) {}
}
Events.on("academy:roles:changed", (nick) => setTimeout(() => refreshNameplateFor(nick), 300));
setInterval(() => {   // also catches professors set in the F7 panel
    try {
        const now = fsSync.statSync(path.join(TITLE_UI, "permissions.json")).mtimeMs;
        if (refreshNameplateFor.last && now !== refreshNameplateFor.last) for (const p of PlayerManager.getAll() || []) refreshNameplateFor(p.nickname);
        refreshNameplateFor.last = now;
    } catch (_) {}
}, 5000);

// ===== INTRODUCTIONS: you only see the names of people who have introduced themselves =====
// Native nametags are hidden for everyone. The house nameplate made above is shown only to its owner;
// everyone the owner has introduced themselves to gets a private copy of it (Alt menu -> Introduce yourself).
// Who knows whom is saved per character in data/intros.json. Staff can toggle "See all names" in the Alt menu.
const INTRO_FILE = path.join(DATA_DIR, "intros.json");
const INTRO_RANGE_CM = 4000;
const introKey = (n) => String(n || "").trim().toLowerCase();
function introRead(f, fb) { try { return JSON.parse(fsSync.readFileSync(f, "utf8")); } catch (_) { return fb; } }
let introDb = introRead(INTRO_FILE, {}) || {};
let introSaveT = null;
function introSave() {
    if (introSaveT) return;
    introSaveT = setTimeout(() => {
        introSaveT = null;
        try { fsSync.writeFileSync(INTRO_FILE + ".tmp", JSON.stringify(introDb)); fsSync.renameSync(INTRO_FILE + ".tmp", INTRO_FILE); }
        catch (e) { console.error("[academy-characters] intro save failed:", e.message); }
    }, 800);
}
function introCharId(nick) {
    let slot = 1;
    try { if (typeof altMeta === "function") slot = Number(altMeta(nick).active) || 1; } catch (_) {}
    return introKey(nick) + "#" + slot;
}
function introKnows(viewerNick, subjectNick) {
    const v = introDb[introCharId(viewerNick)];
    return !!(v && v[introCharId(subjectNick)]);
}
const introSeeAll = new Set();    // staff accounts with "See all names" on

// Catch every label this resource hangs on a player (the nameplate) so it can be made private.
const introPlates = new Map();    // subject player id -> Set of labels
const introRealCreate = TextLabel.create;
const introStackOk = /academy-characters/.test(String(new Error().stack || ""));
TextLabel.create = function () {   // INTROFIX3: plates are drawn on each player's own screen instead
    const args = Array.prototype.slice.call(arguments);
    const label = introRealCreate.apply(TextLabel, args);
    try {
        const opts = args.length >= 5 && args[4] && typeof args[4] === "object" ? args[4] : null;
        const target = opts && opts.attachTo;
        if (target && args[3] && (!introStackOk || /academy-characters/.test(String(new Error().stack || "")))) {
            const subject = typeof target === "object" ? target : (PlayerManager.getAll() || []).find(p => p.id === target);
            if (subject && subject.nickname !== undefined) {
                try { label.update({ opacity: 0 }); } catch (_) {}
                let set = introPlates.get(subject.id); if (!set) { set = new Set(); introPlates.set(subject.id, set); }
                set.add(label);
            }
        }
    } catch (_) {}
    return label;
};
const introHooked = TextLabel.create !== introRealCreate;
console.log("[INTRODBG] hooked=" + introHooked + " stackOk=" + introStackOk);
if (!introHooked) console.warn("[academy-characters] INTRO: couldn't take over nameplates - names stay visible to everyone.");

// Each viewer is sent the names of the people they know; their own game draws them over those heads.
function introPlateText(subject) {
    const set = introPlates.get(subject.id); if (!set) return "";
    const parts = [];
    for (const l of Array.from(set)) {
        let o = null; try { o = l.getOptions(); } catch (_) {}
        if (!o) { set.delete(l); continue; }
        if (o.opacity !== 0) { try { l.update({ opacity: 0 }); } catch (_) {} }
        if (o.text) parts.push(o);
    }
    parts.sort((x, y) => ((y.offset && y.offset.z) || 0) - ((x.offset && x.offset.z) || 0));
    return parts.map(o => String(o.text).replace(/\{\{/g, "\u0001").replace(/\{[^}]*\}/g, "").replace(/\u0001/g, "{")).join("\n");
}
function introDist(a, b) { try { const p = a.position, q = b.position; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); } catch (_) { return Infinity; } }
const introSent = new Map();   // viewer id -> signature of what we last sent
function introTick() {
    let all = []; try { all = PlayerManager.getAll() || []; } catch (_) { return; }
    const texts = new Map();
    for (const s of all) {
        try { if (!s.isNametagVisible()) s.setNametagVisible(true); } catch (_) {}
        try { if (s.getNametagText() !== " ") s.setNametagText(" "); } catch (_) {}
        try { if (s.isNametagHealthVisible()) s.setNametagHealthVisible(false); } catch (_) {}
        texts.set(s.id, introPlateText(s));
    }
    for (const v of all) {
        const entries = [];
        for (const s of all) {
            if (s.id === v.id || introDist(s, v) > INTRO_RANGE_CM) continue;
            if (!introProfSee(v) && !introKnows(v.nickname, s.nickname)) continue;
            const t = texts.get(s.id); if (t) entries.push({ id: s.id, text: t });
        }
        const sig = JSON.stringify(entries);
        if (introSent.get(v.id) === sig) continue;
        introSent.set(v.id, sig);
        try { v.emit("academy:intro:labels", sig); } catch (_) {}
    }
}
const introTimer = setInterval(introTick, 1000);
Events.on("playerDisconnect", (p) => {
    introPlates.delete(p.id); introSent.delete(p.id);
    introSeeAll.delete(introKey(p.nickname));
});
Events.on("playerConnect", (p) => { try { p.setNametagVisible(false); } catch (_) {} });

// From the Alt menu (academy-actions): fromNick introduces themselves to each account in toList.
Events.on("academy:intro:do", (fromNick, toList) => {
    try {
        const list = typeof toList === "string" ? JSON.parse(toList) : (toList || []);
        const from = (PlayerManager.getAll() || []).find(p => introKey(p.nickname) === introKey(fromNick));
        if (!from) return;
        const me = introCharId(fromNick);
        let saved = null; try { saved = introRead(getCharacterFile(fromNick), null); } catch (_) {}
        const name = saved && saved.first ? (saved.first + " " + (saved.last || "")).trim() : String(fromNick);
        for (const acct of list) {
            const to = (PlayerManager.getAll() || []).find(p => introKey(p.nickname) === introKey(acct));
            if (!to || to.id === from.id) continue;
            const row = introDb[introCharId(to.nickname)] || (introDb[introCharId(to.nickname)] = {});
            const fresh = !row[me];
            row[me] = Date.now();
            try { to.emit("academy:intro:met", JSON.stringify({ name, fresh, account: introKey(from.nickname) })); } catch (_) {}
        }
        introSave();
        introTick();
    } catch (e) { console.error("[academy-characters] INTRO ERROR:", e); }
});
Events.on("academy:intro:seeall", (nick, on) => {
    if (on === true || on === "true") introSeeAll.add(introKey(nick)); else introSeeAll.delete(introKey(nick));
    introTick();
});
Events.on("academy:intro:forget", (viewerNick, subjectNick) => {
    const row = introDb[introCharId(viewerNick)]; if (row) { delete row[introCharId(subjectNick)]; introSave(); introTick(); }
});
console.log("[academy-characters] Introductions on: names show only to people you've introduced yourself to.");


// ===== EDIT_CHARACTER_V1: /editcharacter, clothing, house robes, role-locked clothing =====
// Clothing rules live in academy-characters/server/data/clothing.json:
//   { "restricted": { "GA_Outfit_123": ["Auror", "Head Auror", "Head of Auror Office"] }, "blockedHair": ["^KH2-"] }
// A restricted piece only shows for characters whose occupation or role is in its list.
const CLOTHES_FILE = path.join(DATA_DIR, "clothing.json");
const SCHOOL_ROBE = "GA_Back_014", SCHOOL_UNIFORM = "GA_Outfit_002";
const VALID_HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];
function clothesRules() {
    const d = altRead(CLOTHES_FILE, null);
    if (!d) { try { altWrite(CLOTHES_FILE, { restricted: {}, blockedHair: ["^KH2-"] }); } catch (_) {} return { restricted: {}, blockedHair: ["^KH2-"] }; }
    return { restricted: d.restricted || {}, blockedHair: Array.isArray(d.blockedHair) ? d.blockedHair : ["^KH2-"] };
}
let clothesCache = null;
function clothesCatalog() {
    if (clothesCache) return clothesCache;
    const out = { Outfit: new Set(), Back: new Set(), Head: new Set(), Neck: new Set(), Hand: new Set() };
    try {
        for (const d of InventoryCatalog.list() || []) {
            if (!d || d.kind !== "gear") continue;
            const base = String(d.itemId || "").replace(/_(Basic|Common|Uncommon|Rare|Epic|Legendary|Superb|Extraordinary)$/i, "");
            const slot = base.split("_")[0];
            if (out[slot]) out[slot].add("GA_" + base);
        }
    } catch (error) { console.error("[academy-characters] clothing catalog error:", error); }
    clothesCache = {};
    for (const k of Object.keys(out)) clothesCache[k] = [...out[k]].sort();
    return clothesCache;
}
function clothesIdentity(nick) {
    const k = altKey(nick);
    const list = rolesOf(nick).slice();
    const pending = pendingProfiles.get(k);
    const occ = (pending && pending.occupation) || altMenuGet("occupations.json", nick);
    if (occ) list.push(occ);
    try { const c = JSON.parse(fsSync.readFileSync(getCharacterFile(nick), "utf8")); if (c && c.occupation) list.push(c.occupation); } catch (_) {}
    return list.map(x => String(x).toLowerCase());
}
function clothesAllowed(nick, id) {
    const who = clothesRules().restricted[id];
    if (!who || !who.length) return true;
    const mine = clothesIdentity(nick);
    return who.some(r => mine.includes(String(r).toLowerCase()));
}
function clothesSanitize(nick, gear) {
    return (Array.isArray(gear) ? gear : []).filter(g => typeof g === "string" && clothesAllowed(nick, g));
}
function hairBlocked(look) {
    const h = String((look && look.presets && look.presets.hairStyle) || "");
    return clothesRules().blockedHair.some(p => { try { return new RegExp(p, "i").test(h); } catch (_) { return false; } });
}
// The look to wear: robes take the colours of the house you were sorted into.
function houseLook(saved) {
    const look = Object.assign({}, saved.look);
    const h = saved.sorting && saved.sorting.ceremonyCompleted ? saved.sorting.house : null;
    if (VALID_HOUSES.includes(h)) look.house = h;
    return look;
}
// Newly sorted students are dressed in the school uniform and their house robe.
function houseRobes(saved, house) {
    if (!saved.look) return;
    const gear = (Array.isArray(saved.look.gear) ? saved.look.gear : []).filter(g => !/^GA_(Back|Outfit)_/.test(g));
    gear.push(SCHOOL_ROBE, SCHOOL_UNIFORM);
    saved.look = Object.assign({}, saved.look, { gear, house });
}

Events.onClient("academy:creator:clothes:request", async (player) => {
    try {
        const cat = clothesCatalog(), out = {};
        for (const slot of Object.keys(cat)) out[slot] = cat[slot].filter(id => clothesAllowed(player.nickname, id));
        const saved = await loadCharacter(player.nickname);
        if (saved && saved.look && Array.isArray(saved.look.gear)) out.wearing = saved.look.gear;
        player.emit("academy:creator:clothes", JSON.stringify(out));
    } catch (error) { console.error("[academy-characters] clothes request error:", error); }
});

const editingNow = new Set();
Events.on("chatCommand", async (player, message, command) => {
    const cmd = String(command || "").toLowerCase();
    if (cmd !== "editcharacter" && cmd !== "editchar") return;
    try {
        const saved = await loadCharacter(player.nickname);
        if (!saved || !saved.look) { player.sendChat("You don't have a character to edit yet."); return; }
        if (editingNow.has(player.id)) { player.sendChat("You're already editing your character."); return; }
        editingNow.add(player.id);
        const occupation = saved.occupation || altMenuGet("occupations.json", player.nickname) || "Student";
        const house = saved.sorting && saved.sorting.house ? saved.sorting.house : (saved.sorting && saved.sorting.formerStudent ? "None" : "");
        player.emit("academy:characters:edit-mode", JSON.stringify({ first: saved.first || "", last: saved.last || "", age: saved.age || 18, backstory: saved.backstory || "", occupation, house }));
        player.emit("academy:characters:inspect", "{}");
        console.log("[academy-characters] EDITING CHARACTER:", player.nickname);
    } catch (error) { console.error("[academy-characters] editcharacter error:", error); }
});
Events.on("playerDisconnect", (player) => { try { editingNow.delete(player.id); } catch (_) {} });

Events.onClient("academy:characters:edit-save", async (player, data) => {
    editingNow.delete(player.id);
    const back = () => { try { creatorPrivate(player, false); } catch (_) {} };
    try {
        data = data || {};
        const saved = await loadCharacter(player.nickname);
        if (!saved || !saved.look) { back(); return; }
        const first = String(data.first || "").trim(), last = String(data.last || "").trim(), age = Number(data.age);
        const look = data.look;
        const fail = (why) => { try { player.setLook(houseLook(saved), () => {}); } catch (_) {} back(); player.sendChat("Your changes weren't saved: " + why); };
        if (!first || first.length > 24 || !last || last.length > 24) return fail("check the names.");
        if (!Number.isInteger(age) || age < 11 || age > 100) return fail("check the age.");
        if (!look || typeof look !== "object" || look.format !== "arcanemp-look" || !look.presets || !Object.keys(look.presets).length) return fail("the appearance didn't come through.");
        if (hairBlocked(look)) return fail("that hairstyle comes from a mod the server can't load. Pick another one.");
        look.gear = clothesSanitize(player.nickname, look.gear);
        const next = Object.assign({}, saved, { first, last, age, look, backstory: String(data.backstory || "").replace(/\r/g, "").slice(0, 1200) });
        player.setLook(houseLook(next), async (error) => {
            if (!player.connected) return;
            if (error) { console.error("[academy-characters] EDIT REJECTED:", player.nickname, error.code); return fail("the game rejected that look (" + (error.code || "error") + "). Nothing was changed."); }
            await saveCharacter(player.nickname, next);
            try { player.setNametagText(first + " " + last); } catch (_) {}
            try { updateHouseNameplate(player, next); } catch (_) {}
            back();
            player.sendChat("Your character has been updated.");
            try { Events.emit("academy:character:edited", player.nickname); } catch (_) {}
            console.log("[academy-characters] CHARACTER EDITED:", player.nickname);
        });
    } catch (error) { console.error("[academy-characters] edit-save error:", error); back(); }
});
Events.onClient("academy:characters:edit-cancel", async (player) => {
    editingNow.delete(player.id);
    try { const saved = await loadCharacter(player.nickname); if (saved && saved.look) player.setLook(houseLook(saved), () => {}); } catch (_) {}
    try { creatorPrivate(player, false); } catch (_) {}
});
console.log("[academy-characters] /editcharacter, clothing and house robes ready.");

// ===== LOGOUT_V1: /logout (admins only) goes back to the character selection screen =====
{
    const __loFs = require("fs"), __loPath = require("path");
    const __loUi = __loPath.join(__dirname, "..", "..", "academy-ui", "data");
    const __loRead = (f) => { try { return JSON.parse(__loFs.readFileSync(__loPath.join(__loUi, f), "utf8")) || {}; } catch (_) { return {}; } };
    const __loIsAdmin = (player) => {
        const k = String(player.nickname || "").trim().toLowerCase();
        if (__loRead("permissions.json")[k] === "admin") return true;
        const e = __loRead("roles.json")[k];
        return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Headmaster"));
    };
    const __loHidden = new Set();
    Events.on("chatCommand", async (player, message, command) => {
        if (String(command || "").toLowerCase() !== "logout") return;
        if (!__loIsAdmin(player)) { player.sendChat("Only admins can use /logout."); return; }
        try {
            const saved = await loadCharacter(player.nickname);
            if (!player.connected) return;
            if (!saved || !saved.look) { player.sendChat("You don't have a character to log out of."); return; }
            try {
                const p = player.position, eul = player.rotation?.toEuler?.();
                if (p && [p.x, p.y, p.z].every(Number.isFinite) && Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) > 1) {
                    saved.lastLocation = { areaId: (player.location?.()?.areaId) || "Overland", x: p.x, y: p.y, z: p.z, yaw: Number.isFinite(eul?.z) ? eul.z * 180 / Math.PI : 0 };
                    await saveCharacter(player.nickname, saved);
                }
            } catch (_) {}
            academyEntered.delete(player.id);
            try { player.setVisible(false); __loHidden.add(player.id); } catch (_) {}
            player.emit("academy:characters:select", JSON.stringify({
                first: saved.first || "", last: saved.last || "", age: saved.age || null,
                house: saved.sorting?.ceremonyCompleted ? saved.sorting.house : "Unaffiliated",
                lastLocation: saved.lastLocation || null,
                ...altSelectExtras(player.nickname, saved)
            }));
            console.log("[academy-characters] LOGOUT to selection:", player.nickname);
        } catch (e) { console.error("[academy-characters] LOGOUT failed:", e); player.sendChat("Couldn't log out. Try again."); }
    });
    const __loShow = (nick) => {
        for (const p of (PlayerManager.getAll() || [])) if (p.nickname === nick && __loHidden.has(p.id)) { try { p.setVisible(true); } catch (_) {} __loHidden.delete(p.id); }
    };
    Events.on("academy:player:entered", __loShow);
    Events.on("academy:character:created", __loShow);
    Events.on("playerDisconnect", (p) => __loHidden.delete(p.id));
}

// ===== LOGOUT_V1: /logout (admins only) goes back to the character selection screen =====
{
    const __loFs = require("fs"), __loPath = require("path");
    const __loUi = __loPath.join(__dirname, "..", "..", "academy-ui", "data");
    const __loRead = (f) => { try { return JSON.parse(__loFs.readFileSync(__loPath.join(__loUi, f), "utf8")) || {}; } catch (_) { return {}; } };
    const __loIsAdmin = (player) => {
        const k = String(player.nickname || "").trim().toLowerCase();
        if (__loRead("permissions.json")[k] === "admin") return true;
        const e = __loRead("roles.json")[k];
        return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Headmaster"));
    };
    const __loHidden = new Set();
    Events.on("chatCommand", async (player, message, command) => {
        if (String(command || "").toLowerCase() !== "logout") return;
        if (!__loIsAdmin(player)) { player.sendChat("Only admins can use /logout."); return; }
        try {
            const saved = await loadCharacter(player.nickname);
            if (!player.connected) return;
            if (!saved || !saved.look) { player.sendChat("You don't have a character to log out of."); return; }
            try {
                const p = player.position, eul = player.rotation?.toEuler?.();
                if (p && [p.x, p.y, p.z].every(Number.isFinite) && Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) > 1) {
                    saved.lastLocation = { areaId: (player.location?.()?.areaId) || "Overland", x: p.x, y: p.y, z: p.z, yaw: Number.isFinite(eul?.z) ? eul.z * 180 / Math.PI : 0 };
                    await saveCharacter(player.nickname, saved);
                }
            } catch (_) {}
            academyEntered.delete(player.id);
            try { player.setVisible(false); __loHidden.add(player.id); } catch (_) {}
            player.emit("academy:characters:select", JSON.stringify({
                first: saved.first || "", last: saved.last || "", age: saved.age || null,
                house: saved.sorting?.ceremonyCompleted ? saved.sorting.house : "Unaffiliated",
                lastLocation: saved.lastLocation || null,
                ...altSelectExtras(player.nickname, saved)
            }));
            console.log("[academy-characters] LOGOUT to selection:", player.nickname);
        } catch (e) { console.error("[academy-characters] LOGOUT failed:", e); player.sendChat("Couldn't log out. Try again."); }
    });
    const __loShow = (nick) => {
        for (const p of (PlayerManager.getAll() || [])) if (p.nickname === nick && __loHidden.has(p.id)) { try { p.setVisible(true); } catch (_) {} __loHidden.delete(p.id); }
    };
    Events.on("academy:player:entered", __loShow);
    Events.on("academy:character:created", __loShow);
    Events.on("playerDisconnect", (p) => __loHidden.delete(p.id));
}


// ===== CHAR_TITLES_V1: nameplate titles per character (not per account) =====
const __CT_FILE = path.join(__dirname, "data", "character-titles.json");
function __charTitles() {
    try { return JSON.parse(fsSync.readFileSync(__CT_FILE, "utf8")) || {}; }
    catch (_) { const d = { "cornelius blackthorne": "Auror", "daemon hawthorn": "Headmaster" }; try { fsSync.writeFileSync(__CT_FILE, JSON.stringify(d, null, 1)); } catch (_) {} return d; }
}
Events.on("chatCommand", (player, message, command, argsIn) => {
    if (String(command || "").toLowerCase() !== "chartitle") return;
    const k = String(player.nickname || "").trim().toLowerCase();
    const read = (f) => { try { return JSON.parse(fsSync.readFileSync(path.join(TITLE_UI, f), "utf8")) || {}; } catch (_) { return {}; } };
    const e = read("roles.json")[k];
    const admin = read("permissions.json")[k] === "admin" || !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Headmaster"));
    if (!admin) { player.sendChat("Only admins can use /chartitle."); return; }
    const parts = String(message || "").trim().split(/\s+/).filter(Boolean);
    const args = (Array.isArray(argsIn) && argsIn.length) ? argsIn.map(String) : (parts.length && /^\/?chartitle$/i.test(parts[0]) ? parts.slice(1) : parts);
    let ch; try { ch = JSON.parse(fsSync.readFileSync(getCharacterFile(k), "utf8")); } catch (_) { player.sendChat("Couldn't read your character."); return; }
    const full = (String(ch.first || "") + " " + String(ch.last || "")).trim().toLowerCase();
    const t = __charTitles(), title = args.join(" ").replace(/[<>]/g, "").trim().slice(0, 32);
    if (!title) { player.sendChat(ch.first + " " + ch.last + "'s title: " + (t[full] || "none (uses your F6 roles)") + ". Use /chartitle <title> or /chartitle clear."); return; }
    if (title.toLowerCase() === "clear") delete t[full]; else t[full] = title;
    try { fsSync.writeFileSync(__CT_FILE, JSON.stringify(t, null, 1)); } catch (_) {}
    refreshNameplateFor(player.nickname);
    player.sendChat(title.toLowerCase() === "clear" ? "Title removed - " + ch.first + " uses your F6 roles again." : ch.first + " " + ch.last + " is now titled " + title + ".");
});

// ===== PROFSEE_V1: only Professors / Deputy Headmaster / Headmaster (of the character being played) see every name =====
var __profRolesCache = { t: 0, db: {} };
function introProfSee(p) {
    try {
        const now = Date.now();
        if (now - __profRolesCache.t > 5000) __profRolesCache = { t: now, db: introRead("/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-ui/data/roles.json", {}) || {} };
        const e = __profRolesCache.db[introKey(p.nickname)];
        const roles = (e && Array.isArray(e.roles)) ? e.roles : [];
        return roles.some(r => /^(professor|deputy headmaster|headmaster)$/i.test(r) || / professor$/i.test(r));
    } catch (_) { return false; }
}
