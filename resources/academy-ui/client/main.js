console.log("[academy-ui] New Magical Academy HUD starting.");

const ACADEMY_HUD_URL = "fw://resources/academy-ui/ui/index.html";
let hudView = null;
let hudMouseUnlocked = false;
let academyMapAnchor = null;

try {
    Game.setActionScreenEnabled(true);
    Game.setToolWheelEnabled(true);

    const hiddenGroups = Hud.groups().filter(group =>
        /minimap|quickheal|quickitem|brewing/i.test(String(group))
    );

    hiddenGroups.forEach(group => Hud.hideGroup(group));

    Game.setMenuPageEnabled("map", false);
    Game.setMenuPageEnabled("inventory", false);

    hudView = Web.createView(ACADEMY_HUD_URL, {
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        zIndex: 100,
        visible: true,
        focus: false
    });

    function updateHealth() {
        if (!hudView) return;

        try {
            const current = LocalPlayer.stateInfo.getHealth();
            const maximum = LocalPlayer.stateInfo.getMaxHealth();

            if (current == null || maximum == null || maximum <= 0) return;

            Web.emit(hudView, "academy:health", {
                current,
                maximum,
                percentage: Math.max(0, Math.min(100, current / maximum * 100))
            });
        } catch (error) {
            console.log("[academy-ui] Health update error: " + error);
        }
    }

    Key.bind("f6", () => {
        if (hudMouseUnlocked) return;
        hudMouseUnlocked = true;
        Web.focusView(hudView, true);
    });

    Web.on(hudView, "academy:mouse:lock", () => {
        hudMouseUnlocked = false;
        Web.focusView(hudView, false);
    });

    Web.on(hudView, "academy:ready", () => {
        updateHealth();
        try {
            Events.emitServer("academy:management:schedule:request", {});
            Events.emitServer("academy:hunger:request", {});
        } catch (_) {}
    });

    Events.on("mapCaptured", result => {
        if (!result || result.name !== "academy_minimap" || !result.ok) return;

        try {
            const image = MapCapture.lastImage();
            if (!image) return;

            academyMapAnchor = {
                x: result.x,
                y: result.y,
                extent: result.extent
            };

            Web.emit(hudView, "academy:minimap", {
                image,
                anchor: academyMapAnchor
            });
        } catch (error) {
            console.log("[academy-ui] Minimap image error: " + error);
        }
    });

    function captureAcademyMap() {
        try {
            if (MapCapture.busy()) return;

            const position = LocalPlayer.getPosition();
            if (!position) return;

            MapCapture.capture({
                name: "academy_minimap",
                x: position.x,
                y: position.y,
                    yaw: 0,
                size: 512,
                extent: 10000,
                fog: false
            });
        } catch (error) {
            console.log("[academy-ui] Map capture error: " + error);
        }
    }

    function updateAcademyMapPosition() {
        try {
            if (!academyMapAnchor) return;

            const position = LocalPlayer.getPosition();
            const rotation = LocalPlayer.getRotation();
            if (!position) return;

            Web.emit(hudView, "academy:minimap:position", {
                x: position.x,
                y: position.y,
                yaw: rotation ? rotation.yaw : 0
            });
        } catch (error) {
            console.log("[academy-ui] Minimap movement error: " + error);
        }
    }

    Events.on("academy:hunger", raw => {
    if (!hudView) return;
    try {
        const data = typeof raw === "string" ? JSON.parse(raw) : raw;
        Web.emit(hudView, "academy:hunger", data);
    } catch (error) {
        console.log("[academy-ui] Hunger data error: " + error);
    }
});

Events.on("academy:schedule:data", raw => {
        if (!hudView) return;

        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(hudView, "academy:schedule:data", data);
        } catch (error) {
            console.log("[academy-ui] Schedule data error: " + error);
        }
    });

    Events.on("academy:notice", raw => {
        if (!hudView) return;

        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(hudView, "academy:notice", data);
        } catch (_) {}
    });

    captureAcademyMap();

    setInterval(captureAcademyMap, 1500);
    setInterval(updateAcademyMapPosition, 50);
    setInterval(updateHealth, 500);

    setInterval(() => {
        try {
            Events.emitServer("academy:management:schedule:request", {});
        } catch (_) {}
    }, 2000);

    setInterval(() => {
        try {
            Game.setActionScreenEnabled(false);
            Game.setToolWheelEnabled(false);

            Hud.groups().filter(group =>
                /minimap|quickheal|quickitem|brewing|spell|actionring/i.test(String(group))
            ).forEach(group => Hud.hideGroup(group));
        } catch (_) {}
    }, 1000);

    console.log("[academy-ui] New HUD client and minimap systems loaded.");

} catch (error) {
    console.log("[academy-ui] Client startup error: " + error);
}


// EQUIPPED SPELLS -> HUD SLOTS
const SPELL_INFO = {
    Accio: ["Accio", "force"], Depulso: ["Depulso", "force"], Descendo: ["Descendo", "force"], Flipendo: ["Flipendo", "force"],
    Confringo: ["Confringo", "damage"], Diffindo: ["Diffindo", "damage"], Expulso: ["Bombarda", "damage"], Incendio: ["Incendio", "damage"],
    Levioso: ["Levioso", "control"], ArrestoMomentum: ["Arresto Momentum", "control"], Glacius: ["Glacius", "control"], Transformation: ["Altering", "transfiguration"],
    AvadaKedavra: ["Avada Kedavra", "unforgivable"], Crucio: ["Crucio", "unforgivable"], Imperius: ["Imperio", "unforgivable"], Imperio: ["Imperio", "unforgivable"],
    Wingardium: ["Wingardium", "transfiguration"], Conjuration: ["Conjuring", "transfiguration"], Vanishment: ["Evanesco", "transfiguration"], TransformationOverland: ["Transformation", "transfiguration"],
    Lumos: ["Lumos", "essential"], Revelio: ["Revelio", "essential"], Protego: ["Protego", "essential"], Expelliarmus: ["Expelliarmus", "essential"],
    Petrificus: ["Petrificus", "essential"], Reparo: ["Reparo", "essential"], Disillusionment: ["Disillusion", "essential"], Oppugno: ["Oppugno", "essential"],
    Alohomora: ["Alohomora", "essential"], FiendFyre: ["Fiendfyre", "damage"], Stupefy: ["Stupefy", "essential"],
};

function spellShort(name) {
    const words = String(name).split(/\s+/);
    return words.length > 1 ? (words[0][0] + words[1][0]).toUpperCase() : (name[0] + (name[1] || "")).replace(/^./, c => c.toUpperCase());
}

let lastSpellPayload = "";

function pushSpellSlots() {
    if (!hudView) return;
    try {
        const set = Spells.currentLoadout();
        const loadout = set === null || set === undefined ? null : Spells.loadout(set);
        const raw = loadout && Array.isArray(loadout.slots) ? loadout.slots : [];

        const cooling = new Map();
        try {
            for (const c of Spells.cooldowns() || []) {
                if (c && c.spell && c.total > 0) cooling.set(String(c.spell), c);
            }
        } catch (_) {}

        const slots = [0, 1, 2, 3].map(i => {
            const id = raw[i] ? String(raw[i]).replace(/^Spell_/, "") : "";
            if (!id) return null;
            const key = id.replace(/_L\d$/, "");
            const info = SPELL_INFO[key] || [key.replace(/([a-z])([A-Z])/g, "$1 $2"), "essential"];
            const cd = cooling.get(id);
            return {
                id,
                name: info[0],
                short: spellShort(info[0]),
                category: info[1],
                cooldown: cd ? Math.round((cd.remaining / cd.total) * 100) / 100 : 0,
                remaining: cd ? Math.ceil(cd.remaining) : 0,
            };
        });

        const payload = { set: Number.isInteger(set) ? set : null, slots };
        const text = JSON.stringify(payload);
        if (text === lastSpellPayload) return;
        lastSpellPayload = text;
        Web.emit(hudView, "academy:spells", payload);
    } catch (error) {
        console.log("[academy-ui] Spell slot update error: " + error);
    }
}

Events.on("spellLoadoutChanged", () => pushSpellSlots());
if (hudView) Web.on(hudView, "academy:ready", () => { lastSpellPayload = ""; pushSpellSlots(); });
setInterval(pushSpellSlots, 250);


// ACADEMY_MENU_VISIBILITY: hide the HUD while the Academy menu is open
Events.on("academy:menu:visible", (open) => {
    try { if (open) Web.hideView(hudView); else Web.showView(hudView); } catch (_) {}
});

// ===== LEVEL / XP BRIDGE =====
Events.on("academy:xp", (raw) => {
    try { const d = typeof raw === "string" ? JSON.parse(raw) : raw; if (hudView && d) Web.emit(hudView, "academy:xp", d); } catch (_) {}
});
if (hudView) Web.on(hudView, "academy:ready", () => { try { Events.emitServer("academy:xp:request", {}); } catch (_) {} });
try { Events.emitServer("academy:xp:request", {}); } catch (_) {}

// ===== GALLEONS BRIDGE =====
Events.on("academy:galleons", (raw) => {
    try { const d = typeof raw === "string" ? JSON.parse(raw) : raw; if (hudView && d) Web.emit(hudView, "academy:galleons", d); } catch (_) {}
});
if (hudView) Web.on(hudView, "academy:ready", () => { try { Events.emitServer("academy:galleons:request", {}); } catch (_) {} });

// ===== HOUSE CREST BRIDGE (Wrought Filigree HUD) =====
Events.on("academy:house", (raw) => {
    try { const d = typeof raw === "string" ? JSON.parse(raw) : raw; if (hudView && d) Web.emit(hudView, "academy:house", d); } catch (_) {}
});
setTimeout(() => { try { Events.emitServer("academy:house:request", {}); } catch (_) {} }, 4000);
