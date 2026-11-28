console.log("[academy-characters] CLIENT SCRIPT STARTED");


// Sorting ceremony bridge to the Hogwarts RP interface.
Events.on("academy:sorting:question", payload => {
    Events.emit("hogwarts-rp:sorting-question",
        typeof payload === "string" ? JSON.parse(payload) : payload);
});

Events.on("academy:sorting:completed", payload => {
    Events.emit("hogwarts-rp:sorting-completed",
        typeof payload === "string" ? JSON.parse(payload) : payload);
});

Events.on("academy:sorting:result", payload => {
    Events.emit("hogwarts-rp:sorting-result",
        typeof payload === "string" ? JSON.parse(payload) : payload);
});



const CREATOR_URL = "fw://resources/academy-characters/ui/index.html";

let creatorView = null;
let creatorActive = false;

function sendData() {
    if (!creatorView) return;

    const schema = Creator.getSchema();
    const state = Creator.getState();
    try { creatorMergeClothes(state); } catch (_) {}

    if (schema && state) {
        Web.emit(creatorView, "academy:characters:data", {
            schema: creatorLockSchema(schema),
            state
        });
    }
}

Events.on("creatorChanged", (state) => {
    if (!creatorActive) return;

    console.log("[academy-characters] CREATOR CHANGED: " +
        JSON.stringify(state?.change ?? state));

    if (state?.change?.ok !== true) return;

    console.log("[academy-characters] CREATOR EXPORTED LOOK: " +
        JSON.stringify(Creator.exportLook()));

    sendData();
});

function closeMenu() {
    if (creatorActive) {
        Creator.cancel();
        creatorActive = false;
    }

    acPanRestore(0); CreatorPreview.restoreCamera();
    creatorShowHud();

    if (creatorView !== null) {
        Web.destroyView(creatorView);
        creatorView = null;
    }
}

Events.on("academy:characters:inspect", () => {
    console.log("[academy-characters] INSPECT EVENT RECEIVED");
    if (creatorView !== null) return;

    const caps = Creator.getCapabilities();
    console.log("[academy-characters] CREATOR HOLDER: " + String(caps?.sessionHolder));
    console.log("[academy-characters] CREATOR ACTIVE: " + String(Creator.isActive()));
    console.log("[academy-characters] CREATOR VERSION: " + String(caps?.version));

    if (!Creator.begin()) {
        console.log("[academy-characters] CREATOR BUSY");
        return;
    }

    creatorActive = true;
    creatorLocks = null;
    creatorGear = null;
    try { Events.emitServer("academy:creator:perms:request", {}); } catch (_) {}
    try { Events.emitServer("academy:creator:clothes:request", {}); } catch (_) {}
    CreatorPreview.setCamera({ fov: 100 }); setTimeout(() => { try { Camera.setLens({ fov: 100 }); } catch (_) {} }, 150);
    creatorHideHud();

    try {
        creatorView = Web.createView(CREATOR_URL, {
            focus: true,
            zIndex: 100
        });

        Web.on(creatorView, "academy:characters:rotate", (data) => {
            if (!creatorActive) return;

            const deltaYaw = Number(data?.deltaYaw);
            if (!Number.isFinite(deltaYaw) || deltaYaw === 0) return;

            CreatorPreview.rotate(deltaYaw);
        });

        // CREATOR_ZOOM_V1: scroll wheel / + - buttons zoom the preview camera (lower field of view = closer)
        Web.on(creatorView, "academy:characters:zoom", (data) => {
            if (!creatorActive) return;
            let d = data; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = {}; } }
            const level = Math.max(0, Math.min(1, Number(d && d.level) || 0));
            const fov = Math.round(100 - level * 65);
            try { CreatorPreview.setCamera({ fov }); } catch (_) {}
            try { Camera.setLens({ fov }); } catch (_) {}
        });

        // CREATOR_PAN_V1: right-drag (or shift-drag) moves the preview camera; double-click or ⟲ puts it back
        Web.on(creatorView, "academy:characters:pan", (data) => {
            if (!creatorActive) return;
            let d = data; if (typeof d === "string") { try { d = JSON.parse(d); } catch (_) { d = {}; } }
            acPanMove(Number(d && d.dx) || 0, Number(d && d.dy) || 0);
        });
        Web.on(creatorView, "academy:characters:panreset", () => { if (creatorActive) acPanRestore(0.3, true); });

        Web.on(creatorView, "academy:characters:ready", () => {
            console.log("[academy-characters] MENU READY");
            sendData();
            Web.emit(creatorView, "academy:characters:refresh", {});
            if (creatorEditMode) Web.emit(creatorView, "academy:characters:edit", creatorEditData || {});
        });

        Web.on(creatorView, "academy:characters:patch", (patch) => {
            if (!creatorActive || !patch || typeof patch !== "object") return;

            const schema = Creator.getSchema();
            if (!schema) return;

            const safePatch = {};
            try { creatorTakeClothes(patch); } catch (_) {}

            for (const [category, value] of Object.entries(patch)) {
                if (creatorLocked(category)) continue;
                const options = schema.categories?.[category]?.options;

                if (typeof value !== "string" || !options) continue;

                if (options.includes(value) || value === "") {
                    safePatch[category] = value;
                }
            }

            if (Object.keys(safePatch).length) {
                Creator.applyPatch(safePatch);

                setTimeout(() => {
                    sendData();
                }, 700);
            }
        });

        Web.on(creatorView, "academy:characters:gender", (data) => {
            if (!creatorActive) return;

            const gender = Number(data?.gender);
            if (gender !== 0 && gender !== 1) return;

            const schema = Creator.getSchema();
            const presets = schema?.categories?.preset?.options || [];

            const prefix = gender === 0 ? "BodyMale" : "BodyFemale";
            const preset = presets.find(id => id.startsWith(prefix));

            if (!preset) return;

            Creator.applyPatch({ preset });

            setTimeout(() => {
                sendData();
            }, 1000);
        });

        Web.on(creatorView, "academy:characters:name", (data) => {
            if (!creatorActive) return;

            const first = String(data?.first || "").trim().slice(0, 24);
            const last = String(data?.last || "").trim().slice(0, 24);

            if (first) Creator.setName(first, last);
        });

        Web.on(creatorView, "academy:characters:confirm", (data) => {
            if (!creatorActive) return;

            const first = String(data?.first || "").trim();
            const last = String(data?.last || "").trim();
            const age = Number(data?.age);

            if (!first || !last || !Number.isInteger(age) || age < 11 || age > 100) {
                Web.emit(creatorView, "academy:characters:state", Creator.getState());
                return;
            }

            Creator.setName(first, last);

            const look = Creator.exportLook();

            if (!look) {
                console.log("[academy-characters] COULD NOT EXPORT LOOK");
                return;
            }

            try { if (creatorGear) look.gear = creatorGear.slice(); } catch (_) {}

            if (creatorEditMode) {
                creatorEditMode = false;
                if (!Creator.commit()) { console.log("[academy-characters] COULD NOT COMMIT EDIT"); return; }
                creatorActive = false;
                Events.emitServer("academy:characters:edit-save", { first, last, age, look, backstory: String(data?.backstory || "").slice(0, 1200) });
                acPanRestore(0); CreatorPreview.restoreCamera();
                creatorShowHud();
                Web.destroyView(creatorView);
                creatorView = null;
                return;
            }

            if (!Creator.commit()) {
                console.log("[academy-characters] COULD NOT COMMIT CREATOR");
                return;
            }

            creatorActive = false;

            Events.emitServer("academy:characters:profile", {
                occupation: String(data?.occupation || "Student").slice(0, 40),
                formerHouse: String(data?.formerHouse || "").slice(0, 20),
                backstory: String(data?.backstory || "").slice(0, 1200)
            });
            Events.emitServer("academy:characters:save", {
                first,
                last,
                age,
                look
            });

            acPanRestore(0); CreatorPreview.restoreCamera();

            Web.destroyView(creatorView);
            creatorView = null;

            console.log("[academy-characters] CHARACTER SENT FOR SAVING");
        });

        Web.on(creatorView, "academy:characters:cancel", () => {
            closeMenu();
            try { Events.emitServer(creatorEditMode ? "academy:characters:edit-cancel" : "academy:characters:create-cancel", {}); } catch (_) {}
            creatorEditMode = false;
        });

        console.log("[academy-characters] CHARACTER MENU OPENING");

    } catch (error) {
        console.log("[academy-characters] MENU ERROR: " + String(error));
        closeMenu();
    }
});



/* SAVED CHARACTER SELECTION */
let selectionView = null;

function closeSelection() {
    if (selectionView !== null) {
        Web.destroyView(selectionView);
        selectionView = null;
    }
    LocalPlayer.restorePlayerInput();
}

Events.on("academy:characters:select", (payload) => {
    if (selectionView !== null) return;

    try {
        const character = typeof payload === "string" ? JSON.parse(payload) : payload;
        LocalPlayer.stopPlayerInput();

        selectionView = Web.createView(
            "fw://resources/academy-characters/ui/selection.html",
            { visible: true, focus: true, zIndex: 9000 }
        );

        Web.on(selectionView, "academy:selection:ready", () => {
            if (selectionView !== null) {
                Web.emit(selectionView, "academy:selection:data", character);
            }
        });

        Web.on(selectionView, "academy:selection:play", (raw) => {
            let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; }
            Events.emitServer("academy:characters:choose", { slot: Number(d && d.slot) || 0 });
        });
        Web.on(selectionView, "academy:selection:create", () => {
            Events.emitServer("academy:characters:create-alt", {});
        });

        console.log("[academy-characters] SELECTION VIEW CREATED");
    } catch (error) {
        console.log("[academy-characters] SELECTION VIEW ERROR: " + String(error));
        closeSelection();
    }
});

Events.on("academy:characters:entered", closeSelection);

Events.on("resourceStop", (resourceName) => {
    if (resourceName !== "academy-characters") return;

    console.log("[academy-characters] CLEANING UP CREATOR");
    closeMenu();
});


 // DAEMON SPELL POLICY RECEIVER
Events.on("spells:policy", (payload) => {
    let policy;
    try {
        policy = typeof payload === "string" ? JSON.parse(payload) : payload;
    } catch (error) {
        console.log("[academy-characters] Invalid spell policy JSON: " + String(error));
        return;
    }
    if (!policy || !Array.isArray(policy.unlocked)) return;

    Spells.setPolicy(
        policy.unlocked,
        policy.spellSets ?? 1,
        policy.revoked || []
    );

    const loadouts = [
        ["Accio", "Confringo", "Incendio", "Levioso"],
        ["Expelliarmus", "Diffindo", "Depulso", "Glacius"],
        ["Crucio", "Imperio", "AvadaKedavra", "Expulso"],
        ["Lumos", "Revelio", "Protego", "Wingardium"]
    ];

    const learnedSet = new Set(policy.unlocked);

    for (let set = 0; set < loadouts.length; set++) {
        for (let slot = 0; slot < 4; slot++) {
            const spell = loadouts[set][slot];
            const spellId = "Spell_" + spell;

            if (!learnedSet.has(spellId)) {
                continue;
            }

            const success = Spells.setLoadoutSlot(slot, spell, set);
            console.log(
                "[SPELL DEBUG] LEARNED SPELL " + spell +
                " assigned to loadout " + set +
                " slot " + slot + ": " + success
            );
        }
    }

    console.log("[academy-characters] SPELL POLICY APPLIED");
});

// ===== CHARACTER SLOTS (proceed / creating) =====
Events.on("academy:characters:proceed", () => {
    try { Events.emitServer("academy:characters:play", {}); } catch (_) {}
});
Events.on("academy:characters:creating", () => {
    try { if (typeof closeSelection === "function") closeSelection(); } catch (_) {}
});

// ===== CREATOR: HIDE THE HUD WHILE EDITING =====
let creatorHiddenGroups = [];
function creatorHideHud() {
    try { Events.emitServer("academy:characters:privacy", { on: true }); } catch (_) {}
    try { Events.emit("academy:menu:visible", true); } catch (_) {}
    try {
        for (const g of (Hud.groups() || [])) {
            if (creatorHiddenGroups.includes(g)) continue;
            try { Hud.hideGroup(g); creatorHiddenGroups.push(g); } catch (_) {}
        }
    } catch (_) {}
}
function creatorShowHud() {
    try { Events.emitServer("academy:characters:privacy", { on: false }); } catch (_) {}
    try { Events.emit("academy:menu:visible", false); } catch (_) {}
    for (const g of creatorHiddenGroups) { try { Hud.showGroup(g); } catch (_) {} }
    creatorHiddenGroups = [];
}

// ===== ROLE-LOCKED FACIAL HAIR =====
// Locked by default; the server says whether this player is a Graduate or above (see the role ranks in the server script).
const FACIAL_HAIR = /facial|beard|stubble|moustache|mustache/i;
let creatorLocks = null;   // null = not heard yet = locked
function creatorLocked(category) { return FACIAL_HAIR.test(category) && !(creatorLocks && creatorLocks.facialHair); }
function creatorLockSchema(schema) {
    try {
        const copy = Object.assign({}, schema, { categories: Object.assign({}, schema.categories), locked: {} });
        for (const k of Object.keys(copy.categories)) if (creatorLocked(k)) copy.locked[k] = "Graduates and staff only";
        return copy;
    } catch (_) { return schema; }
}
function creatorClearLocked() {
    try {
        const schema = Creator.getSchema();
        const clear = {};
        for (const k of Object.keys((schema && schema.categories) || {})) if (creatorLocked(k) && /facialhair$|beard|stubble|moustache|mustache/i.test(k)) clear[k] = "";
        if (Object.keys(clear).length) Creator.applyPatch(clear);
    } catch (_) {}
}
Events.on("academy:creator:perms", (raw) => {
    try { creatorLocks = typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch (_) { creatorLocks = {}; }
    if (!creatorLocks.facialHair) creatorClearLocked();
    try { setTimeout(() => sendData(), 400); } catch (_) {}
});
// Give the mouse back to the selection screen or creator once the welcome screen is gone.
Events.on("academy:welcome:closed", () => {
    try { if (typeof selectionView !== "undefined" && selectionView !== null) Web.focusView(selectionView, true); } catch (_) {}
    try { if (creatorView !== null) Web.focusView(creatorView, true); } catch (_) {}
});


// ===== EDIT_CHARACTER_V1: /editcharacter, the Clothing tab, and no mod-only hairstyles =====
let creatorEditMode = false;
let creatorEditData = null;
let creatorGear = null;          // clothing worn in the creator, e.g. ["GA_Back_014", "GA_Outfit_002"]
let creatorClothes = null;       // { Outfit: [...], Back: [...], Head: [...], Neck: [...], Hand: [...] } from the server
const CLOTH_KEYS = { cloOutfit: "Outfit", cloRobe: "Back", cloHat: "Head", cloScarf: "Neck", cloGloves: "Hand" };
const CLOTH_OPTIONAL = ["cloRobe", "cloHat", "cloScarf", "cloGloves"];
const BLOCKED_HAIR = /^KH2-/i;   // mod hairstyles the server can't load

function creatorCurrentGear() {
    if (creatorGear === null) {
        try { const l = Creator.exportLook(); creatorGear = Array.isArray(l && l.gear) ? l.gear.slice() : []; } catch (_) { creatorGear = []; }
    }
    return creatorGear;
}
const gearSlotOf = (id) => { const m = /^GA_([A-Za-z]+)_/.exec(String(id || "")); return m ? m[1] : ""; };

// Adds the clothing choices to the creator's option lists and takes out the mod hairstyles.
const creatorLockSchemaBase = creatorLockSchema;
creatorLockSchema = function (schema) {
    const copy = creatorLockSchemaBase(schema);
    try {
        copy.categories = Object.assign({}, copy.categories);
        const hair = copy.categories.hairStyle;
        if (hair && Array.isArray(hair.options)) copy.categories.hairStyle = Object.assign({}, hair, { options: hair.options.filter(o => !BLOCKED_HAIR.test(o)) });
        if (creatorClothes) {
            for (const [key, slot] of Object.entries(CLOTH_KEYS)) {
                const list = creatorClothes[slot] || [];
                if (list.length) copy.categories[key] = { options: list.slice() };
            }
        }
    } catch (_) {}
    return copy;
};
function creatorMergeClothes(state) {
    if (!state || !creatorClothes) return;
    state.selections = Object.assign({}, state.selections || {});
    const gear = creatorCurrentGear();
    for (const [key, slot] of Object.entries(CLOTH_KEYS)) state.selections[key] = gear.find(g => gearSlotOf(g) === slot) || "";
}
// Clothing changes from the creator page (and blocks mod hairstyles).
function creatorTakeClothes(patch) {
    if (!patch || typeof patch !== "object") return;
    if (typeof patch.hairStyle === "string" && BLOCKED_HAIR.test(patch.hairStyle)) delete patch.hairStyle;
    let changed = false;
    for (const [key, slot] of Object.entries(CLOTH_KEYS)) {
        if (!(key in patch)) continue;
        const value = String(patch[key] || "");
        delete patch[key];
        const allowed = (creatorClothes && creatorClothes[slot]) || [];
        if (value && !allowed.includes(value)) continue;
        if (!value && !CLOTH_OPTIONAL.includes(key)) continue;
        const gear = creatorCurrentGear().filter(g => gearSlotOf(g) !== slot);
        if (value) gear.push(value);
        creatorGear = gear;
        changed = true;
    }
    if (changed) {
        try {
            const look = Creator.exportLook();
            if (look) { look.gear = creatorGear.slice(); Creator.importLook(look); }
        } catch (error) { console.log("[academy-characters] clothing preview: " + String(error)); }
        setTimeout(() => { try { sendData(); } catch (_) {} }, 700);
    }
}
Events.on("academy:creator:clothes", (raw) => {
    try { creatorClothes = typeof raw === "string" ? JSON.parse(raw) : (raw || null); } catch (_) { creatorClothes = null; }
    if (creatorClothes && creatorClothes.wearing && creatorGear === null) creatorGear = creatorClothes.wearing.slice();
    try { setTimeout(() => sendData(), 300); } catch (_) {}
});
// /editcharacter: the server sends this first, then opens the creator on your current character.
Events.on("academy:characters:edit-mode", (raw) => {
    try { creatorEditData = typeof raw === "string" ? JSON.parse(raw) : (raw || {}); } catch (_) { creatorEditData = {}; }
    creatorEditMode = true;
});

// ===== CREATOR_PAN_V1: moving the character-creator camera =====
var acPan = { base: null, x: 0, y: 0, failed: false };
function acPanRot(r) {
    if (!r) return null;
    if (Number.isFinite(r.yaw)) return { pitch: Number(r.pitch) || 0, yaw: r.yaw, roll: Number(r.roll) || 0 };
    try { const e = r.toEuler && r.toEuler(); if (e && Number.isFinite(e.z)) return { pitch: (e.y || 0) * 180 / Math.PI, yaw: e.z * 180 / Math.PI, roll: (e.x || 0) * 180 / Math.PI }; } catch (_) {}
    if (Number.isFinite(r.z) && Number.isFinite(r.y)) return { pitch: r.y, yaw: r.z, roll: r.x || 0 };
    return null;
}
function acPanMove(dx, dy) {
    if (acPan.failed) return;
    if (!acPan.base) {
        let cap = null; try { cap = Camera.capture(); } catch (e) { console.log("[academy-characters] pan: capture failed " + e); }
        const p = cap && cap.position, r = acPanRot(cap && cap.rotation);
        if (!p || !Number.isFinite(p.x) || !r) { acPan.failed = true; console.log("[academy-characters] pan: camera not readable, pan disabled"); try { Game.notify("Moving the camera isn't supported here - drag to turn and scroll to zoom instead."); } catch (_) {} return; }
        acPan.base = { position: { x: p.x, y: p.y, z: p.z }, rotation: r };
    }
    acPan.x = Math.max(-90, Math.min(90, acPan.x - dx * 0.35));
    acPan.y = Math.max(-110, Math.min(110, acPan.y + dy * 0.35));
    const b = acPan.base, yaw = b.rotation.yaw * Math.PI / 180;
    const pos = { x: b.position.x - Math.sin(yaw) * acPan.x, y: b.position.y + Math.cos(yaw) * acPan.x, z: b.position.z + acPan.y };
    try { Camera.activate({ position: pos, rotation: b.rotation }, { duration: 0 }); } catch (e) { console.log("[academy-characters] pan: " + e); }
}
function acPanRestore(duration, keepCreator) {
    if (!acPan.base) return;
    acPan.base = null; acPan.x = 0; acPan.y = 0;
    try { Camera.clearLookAt(); } catch (_) {}
    try { if (Camera.active) Camera.restore({ duration: duration == null ? 0 : duration }); } catch (_) {}
    if (keepCreator) setTimeout(() => { try { CreatorPreview.setCamera({ fov: 100 }); Camera.setLens({ fov: 100 }); } catch (_) {} }, ((duration || 0) * 1000) + 60);
}
// ===== /CREATOR_PAN_V1 =====
