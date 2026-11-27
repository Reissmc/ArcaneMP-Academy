// Press B to request the Wild Fire broom.
Key.bind("j", () => {
    Events.emitServer("academy:acciofirebolt:request");
});

// Equip and mount after the server approves the request.
Events.on("academy:acciofirebolt:mount", (payload) => {
    try {
        const itemId = payload && payload.itemId === "BroomWildFire"
            ? payload.itemId
            : "BroomWildFire";

        if (Broom.mounted()) {
            console.log("[academy-rescue] Already mounted; not interrupting current broom ride.");
            return;
        }

        if (!Broom.isEquipped() && !Broom.equip(itemId)) {
            console.log("[academy-rescue] Could not equip " + itemId);
            return;
        }

        let attempts = 0;
        const timer = setInterval(() => {
            try {
                const state = Broom.state();

                if (state.mountSettled || ++attempts > 10) {
                    clearInterval(timer);
                    if (!state.mountSettled) {
                        console.log("[academy-rescue] Wild Fire mount timed out; press B to try again.");
                    }
                    return;
                }

                if (!Broom.mounted()) Broom.mount();
            } catch (error) {
                clearInterval(timer);
                console.log("[academy-rescue] Broom mount error: " + String(error));
            }
        }, 500);
    } catch (error) {
        console.log("[academy-rescue] Accio client error: " + String(error));
    }
});

console.log("[academy-rescue] Wild Fire B keybind loaded.");

// Hide the native Hogwarts HUD while riding the Wild Fire broom.
const accioHudGroups = Hud.groups();
let accioHudHidden = false;

setInterval(() => {
    try {
        const riding = Broom.mounted();

        if (riding && !accioHudHidden) {
            for (const group of accioHudGroups) {
                Hud.hideGroup(group);
            }
            accioHudHidden = true;
            console.log("[academy-rescue] Native HUD hidden while riding.");
        } else if (!riding && accioHudHidden) {
            for (const group of accioHudGroups) {
                Hud.showGroup(group);
            }
            accioHudHidden = false;
            console.log("[academy-rescue] Native HUD restored after dismount.");
        }
    } catch (error) {
        console.log("[academy-rescue] HUD visibility error: " + String(error));
    }
}, 250);
