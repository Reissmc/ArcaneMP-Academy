Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() === "coords") {
        try {
            const position = player.position;
            console.log("[academy-rescue] COORDS " + player.nickname + ": " + JSON.stringify(position));
            player.sendChat("Your coordinates have been printed to the server log.");
        } catch (error) {
            player.sendChat("Could not read your coordinates.");
            console.log("[academy-rescue] COORDS ERROR: " + error.message);
        }
        return;
    }

    if (String(command).toLowerCase() !== "hall") return;

    const requestId = player.fastTravel("FT_HW_GreatHall");

    if (!requestId) {
        player.sendChat("Could not request Great Hall travel.");
        return;
    }

    player.sendChat("Travelling to the Great Hall...");
    console.log("[academy-rescue] Great Hall travel requested for " + player.nickname);
});

Events.on("playerFastTravelComplete", (player, requestId, status) => {
    if (status !== 0) {
        player.sendChat("Great Hall travel failed. Error: " + status);
        console.log("[academy-rescue] Travel failed: " + status);
    }
});


// Restricted Accio Wild Fire broom keybind request.
const ACCIO_FIREBOLT_ALLOWED = new Set([
    "reiss1892",
    "flamingdelta",
    "viking0355",
    "mortica_"
]);

Events.onClient("academy:acciofirebolt:request", (player) => {
    const nickname = String(player.nickname || "").trim().toLowerCase();

    if (!ACCIO_FIREBOLT_ALLOWED.has(nickname) && !broomIsStaff(nickname)) {
        player.sendChat("You are not authorised to summon this broom.");
        return;
    }

    const mountBroom = () => {
        player.emit("academy:acciofirebolt:mount", JSON.stringify({
            itemId: "BroomWildFire"
        }));
        player.sendChat("Accio! Your Wild Fire broom is ready.");
        console.log("[academy-rescue] Wild Fire broom summoned for " + player.nickname);
    };

    if (player.inventory.has("BroomWildFire")) {
        mountBroom();
        return;
    }

    player.inventory.give("BroomWildFire", 1, {}, (error) => {
        if (error) {
            console.error("[academy-rescue] Could not give BroomWildFire to " + player.nickname + ":", error);
            player.sendChat("The Wild Fire broom could not be summoned.");
            return;
        }

        mountBroom();
    });
});

// ===== ADMINS CAN SUMMON THE BROOM TOO =====
// Every Admin and Gamemaster (F6 Admin Menu, or "admin" in the older role list) can press J for the Wild Fire broom.
function broomIsStaff(nickname) {
    const fs = require("fs"), path = require("path");
    const dir = path.join(__dirname, "..", "..", "academy-ui", "data");
    const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch (_) { return {}; } };
    if ((read("permissions.json") || {})[nickname] === "admin") return true;
    const entry = (read("roles.json") || {})[nickname];
    return !!(entry && Array.isArray(entry.roles) && entry.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
