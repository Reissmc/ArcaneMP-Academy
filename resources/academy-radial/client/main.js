const RADIAL_URL = "fw://resources/academy-radial/ui/index.html";

let radialView = null;
let radialOpen = false;
let avatarPreview = 0;
let pageReady = false;
let pendingInventory = null;

// CUSTOM ACADEMY SPELLBOOK
let pendingSpellData = null;
let unlockedSpells = [];
let activeSpellLoadout = 0;

function sendSpellData() {
    if (!radialView || !pageReady) return;

    const loadouts = [];

    for (let i = 0; i < 4; i++) {
        const loadout = Spells.loadout(i);
        loadouts.push(loadout || {
            index: i,
            slots: []
        });
    }

    const current = Spells.currentLoadout();
    activeSpellLoadout = Number.isInteger(current) ? current : 0;

    const data = {
        unlocked: unlockedSpells,
        currentLoadout: activeSpellLoadout,
        loadouts: loadouts
    };

    Web.emit(radialView, "spellbook:data", JSON.stringify(data));
}

function destroyAvatarPreview() {
    if (avatarPreview) {
        AvatarPreview.destroy(avatarPreview);
        avatarPreview = 0;
    }
}

function closeRadial() {
    if (!radialView || !radialOpen) return;

    destroyAvatarPreview();
    radialOpen = false;
    Web.focusView(radialView, false);
    Web.hideView(radialView);
}

function openRadial() {
    if (!radialView || radialOpen) return;

    radialOpen = true;
    Web.showView(radialView);
    Web.focusView(radialView, true);
    Web.emit(radialView, "radial:show-menu", null);
}

// ACADEMY_PAUSE_MENU
function openPauseMenu() {
    if (!radialView) return;
    if (!radialOpen) openRadial();
    Web.emit(radialView, "pause:show", null);
}

function createAvatarPreview() {
    destroyAvatarPreview();

    avatarPreview = AvatarPreview.create({
        anchor: {
            view: radialView,
            rect: { x: 0, y: 0, w: 0, h: 0, visible: false }
        },
        camera: {
            framing: "full",
            yaw: -8
        },
        backdrop: {
            color: "#17111f",
            gradient: "#0d0915",
            match: true
        },
        world: {
            scale: 0.45
        }
    });

    if (!avatarPreview) {
        console.log(
            "[academy-radial] Avatar preview unavailable: " +
            AvatarPreview.state(0).status
        );
    } else {
        console.log("[academy-radial] Live character preview created.");
    }
}

try {
    radialView = Web.createView(RADIAL_URL, {
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        visible: false,
        focus: false
    });

    Web.on(radialView, "radial:close", closeRadial);

    Web.on(radialView, "radial:select", (choice) => {
        // ONE_INVENTORY: inventory and potions open the academy-inventory bag
        if (choice === "inventory" || choice === "potions") {
            closeRadial();
            try { Events.emit("academy:inv:show", choice === "potions" ? "belongings" : "wardrobe"); } catch (_) {}
            return;
        }
        console.log("[academy-radial] Selected: " + choice);

        if (choice === "spellbook") {
            Web.emit(radialView, "radial:show-spellbook", null);
            return;
        }

        if (choice === "inventory") {
            createAvatarPreview();
            Web.emit(radialView, "radial:show-inventory", null);
            Web.emit(radialView, "radial:inventory-loading", null);
            Events.emitServer("academy:inventory:request", {});
            return;
        }
        if (choice === "notebook") {
            Web.emit(radialView, "radial:show-notebook", null);
            return;
        }
        if (choice === "potions") {
            createAvatarPreview();
            Web.emit(radialView, "radial:show-inventory", null);
            Web.emit(radialView, "radial:inventory-loading", null);
            Events.emitServer("academy:inventory:request", {});
            return;
        }
        Web.emit(
            radialView,
            "radial:message",
            choice + " will be available in a future update."
        );
    });

    Web.on(radialView, "pause:select", (choice) => {
        // ONE_INVENTORY: inventory and potions open the academy-inventory bag
        if (choice === "inventory" || choice === "potions") {
            closeRadial();
            try { Events.emit("academy:inv:show", choice === "potions" ? "belongings" : "wardrobe"); } catch (_) {}
            return;
        }
        if (choice === "resume") {
            closeRadial();
            return;
        }

        if (choice === "spellbook") {
            Web.emit(radialView, "radial:show-spellbook", null);
            return;
        }

        if (choice === "inventory" || choice === "potions") {
            createAvatarPreview();
            Web.emit(radialView, "radial:show-inventory", null);
            Web.emit(radialView, "radial:inventory-loading", null);
            Events.emitServer("academy:inventory:request", {});
            return;
        }

        if (choice === "notebook") {
            Web.emit(radialView, "radial:show-notebook", null);
            return;
        }

        Web.emit(radialView, "radial:message",
            choice.toUpperCase() + " will be available soon.");
    });

    Web.on(radialView, "gear:hole", (hole) => {
        if (!avatarPreview) return;

        try {
            const rect = typeof hole === "string" ? JSON.parse(hole) : hole;

            AvatarPreview.update(avatarPreview, {
                anchor: {
                    view: radialView,
                    rect: {
                        x: rect.x,
                        y: rect.y,
                        w: rect.w,
                        h: rect.h,
                        visible: rect.visible
                    }
                }
            });
        } catch (error) {
            console.log("[academy-radial] Avatar anchor error: " + String(error));
        }
    });

    Web.on(radialView, "radial:back", () => {
        destroyAvatarPreview();
        Web.emit(radialView, "radial:show-menu", null);
    });

    Web.on(radialView, "notebook:request", () => {
        Events.emitServer("academy:notebook:request", {});
    });

    Web.on(radialView, "notebook:save", (payload) => {
        Events.emitServer("academy:notebook:save", payload);
    });

    Events.on("academy:notebook:data", (payload) => {
        Web.emit(radialView, "notebook:data", payload);
    });

    Events.on("academy:notebook:saved", () => {
        Web.emit(radialView, "notebook:saved", null);
    });

    Events.on("academy:notebook:error", (payload) => {
        Web.emit(radialView, "notebook:error", payload);
    });

    Web.on(radialView, "radial:ready", () => {
        pageReady = true;
        console.log("[academy-radial] Academy page is ready.");

        if (pendingInventory !== null) {
            Web.emit(radialView, "radial:inventory:data", pendingInventory);
            pendingInventory = null;
        }

        sendSpellData();
    });

    Events.on("spells:policy", (payload) => {
        let policy;
        try {
            policy = typeof payload === "string" ? JSON.parse(payload) : payload;
        } catch (error) {
            console.log("[academy-radial] Invalid spell policy JSON: " + String(error));
            return;
        }
        if (!policy || !Array.isArray(policy.unlocked)) return;

        unlockedSpells = policy.unlocked;
        console.log("[academy-radial] Spell policy received: " + unlockedSpells.length + " spells.");
        sendSpellData();
    });

    Web.on(radialView, "spellbook:assign", (payload) => {
        try {
            const assignment = typeof payload === "string"
                ? JSON.parse(payload)
                : payload;

            const slot = Number(assignment.slot);
            const loadout = Number(assignment.loadout);
            const spell = String(assignment.spell || "");

            if (
                !Number.isInteger(slot) || slot < 0 || slot > 3 ||
                !Number.isInteger(loadout) || loadout < 0 || loadout > 3 ||
                !spell || !unlockedSpells.includes(spell)
            ) {
                return;
            }

            const currentLoadout = Spells.currentLoadout();
            if (currentLoadout !== loadout) {
                console.log("[academy-radial] Assignment rejected: loadout is no longer active.");
                return;
            }

            // Spell locks use the Spell_ prefix; the loadout API takes the spell name.
            const spellName = spell.replace(/^Spell_/, "");
            const success = Spells.setLoadoutSlot(slot, spellName);

            console.log(
                "[academy-radial] Spell assignment: " +
                spell + " | Set " + (loadout + 1) +
                " | Slot " + (slot + 1) +
                " | Success: " + success
            );

            sendSpellData();
        } catch (error) {
            console.log("[academy-radial] Spell assignment error: " + String(error));
        }
    });

    Events.on("academy:inventory:data", (payload) => {
        console.log("[academy-radial] Inventory response received.");

        if (!pageReady) {
            pendingInventory = payload;
            return;
        }

        Web.emit(radialView, "radial:inventory:data", payload);
    });

    // Keep F10 as a backup and use ESC for the custom pause menu.
    Game.setPauseMenuEnabled(false);

    Key.bind("escape", () => {
        if (!radialOpen) openPauseMenu();
    });

    Key.bind("f10", () => {
        openPauseMenu();
    });

    Key.bind("tab", () => {
        if (radialOpen) closeRadial();
        else { openRadial(); watchTabHold(); }
    });

    console.log("[academy-radial] Academy interface loaded.");
} catch (error) {
    console.log("[academy-radial] ERROR: " + String(error));
}

Events.on("academy:inventory:data", (payload) => {
    console.log(
        "[academy-radial] INVENTORY DATA RECEIVED: " +
        JSON.stringify(payload)
    );
});


// ACADEMY_NATIVE_UI_CONTROLS
try {
    Game.setMenuPageEnabled("inventory", false);
    Game.setMenuPageEnabled("map", false);
    Game.setToolWheelEnabled(false);
    Game.setActionScreenEnabled(false);

    console.log("[academy-radial] Native inventory, map and tool wheel disabled.");
    Hud.groups().forEach(group => Game.notify("HUD GROUP: " + group));
} catch (error) {
    console.log("[academy-radial] Native UI control error: " + String(error));
}


// ACADEMY_HIDE_DEFAULT_HUD_GROUPS
try {
    Hud.hideGroup("Minimap");
    Hud.hideGroup("QuickHealActions");
    Hud.hideGroup("QuickItemHud");

    console.log("[academy-radial] Default minimap and quick-item HUD hidden.");
} catch (error) {
    console.log("[academy-radial] HUD hiding error: " + String(error));
}


// ACADEMY_FULL_MENU (client): data + live character preview for the full-screen menu
try {
    Web.on(radialView, "menu:request", () => {
        try { Events.emitServer("academy:menu:request", {}); } catch (_) {}
    });

    Events.on("academy:menu:data", (payload) => {
        Web.emit(radialView, "menu:data", payload);
    });

    Web.on(radialView, "menu:preview", (on) => {
        if (on) { if (!avatarPreview) createAvatarPreview(); }
        else destroyAvatarPreview();
    });
} catch (error) {
    console.log("[academy-radial] Full menu bridge error: " + String(error));
}


// ACADEMY_MENU_VISIBILITY: tell other resources (HUD, chat) when the Academy menu is open
let academyMenuWasOpen = false;
setInterval(() => {
    if (radialOpen === academyMenuWasOpen) return;
    academyMenuWasOpen = radialOpen;
    try { Events.emit("academy:menu:visible", radialOpen); } catch (_) {}
}, 100);


// TAB_HOLD: tell the wheel when Tab is let go (works alongside the page's own key-up)
let tabWatch = null;
function watchTabHold() {
    clearInterval(tabWatch);
    let seen = false, ticks = 0;
    tabWatch = setInterval(() => {
        if (!radialOpen || ++ticks > 1500) { clearInterval(tabWatch); return; }
        let down = false;
        try { down = Key.isDown("tab"); } catch (_) {}
        if (down) seen = true;
        else if (seen) { clearInterval(tabWatch); try { Web.emit(radialView, "radial:tab-up", null); } catch (_) {} }
    }, 40);
}

// WARDROBE_V1: lets academy-wardrobe open the game's own Gear screen, then relock the pause menu.
Events.on("academy:wardrobe:unlock", () => { try { Game.setPauseMenuEnabled(true); } catch (_) {} });
Events.on("academy:wardrobe:relock", () => { try { Game.setPauseMenuEnabled(false); } catch (_) {} });
// /WARDROBE_V1


// ===== EXAMS_BRIDGE_V1: ESC > Student > Exams talks to academy-classwork =====
try {
    Web.on(radialView, "exams:request", () => { try { Events.emitServer("academy:exams:request", {}); } catch (_) {} });
    Web.on(radialView, "exams:submit", (d) => { try { Events.emitServer("academy:exams:submit", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
    Events.on("academy:exams:mine", (payload) => { try { Web.emit(radialView, "exams:mine", payload); } catch (_) {} });
} catch (error) {
    console.log("[academy-radial] exams bridge failed: " + error);
}
// ===== /EXAMS_BRIDGE_V1 =====

// ===== TIMETABLE_BRIDGE_V1: ESC timetable talks to academy-menu =====
try {
    Web.on(radialView, "tt:request", () => { try { Events.emitServer("academy:timetable:request", {}); } catch (_) {} });
    Web.on(radialView, "tt:save", (d) => { try { Events.emitServer("academy:timetable:save", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
    Web.on(radialView, "tt:remove", (d) => { try { Events.emitServer("academy:timetable:remove", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
    Events.on("academy:timetable:data", (payload) => { try { Web.emit(radialView, "tt:data", payload); } catch (_) {} });
} catch (error) { console.log("[academy-radial] timetable bridge failed: " + error); }

// ===== OWLPOST_BRIDGE_V1: OWL POST button in the Tab menu =====
try {
    Web.on(radialView, "owl:open", () => { try { Events.emitServer("academy:owl:open", {}); } catch (_) {} });
    Events.on("academy:owl:unread", (payload) => { try { Web.emit(radialView, "owl:unread", payload); } catch (_) {} });
} catch (error) { console.log("[academy-radial] owl post bridge failed: " + error); }
// ===== /OWLPOST_BRIDGE_V1 =====


// ===== CURRICULUM_BRIDGE_V1: ESC > Student > Curriculum talks to academy-classwork =====
try {
    Web.on(radialView, "curr:request", () => { try { Events.emitServer("academy:curriculum:request", {}); } catch (_) {} });
    Events.on("academy:curriculum:mine", (payload) => { try { Web.emit(radialView, "curr:mine", payload); } catch (_) {} });
} catch (error) { console.log("[academy-radial] curriculum bridge failed: " + error); }
// ===== /CURRICULUM_BRIDGE_V1 =====
