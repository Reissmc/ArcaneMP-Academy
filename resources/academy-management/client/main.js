console.log("[academy-management] Initialising management interface.");

let managementView = null;
let managementOpen = false;

try {
    managementView = Web.createView(
        "fw://resources/academy-management/ui/index.html",
        {
            width: 0,
            height: 0,
            x: 0,
            y: 0,
            zIndex: 200,
            visible: true,
            focus: false
        }
    );

    function setManagementOpen(open) {
        managementOpen = open;
        Web.emit(managementView, "academy:management:visibility", {
            visible: open
        });
        Web.focusView(managementView, open);
        try { Events.emit("academy:menu:visible", open); } catch (_) {}

        if (open) {
            Events.emitServer("academy:management:schedule:request", {});
            Events.emitServer("academy:management:teaching:request", {});
        }

        console.log("[academy-management] Management window " +
            (open ? "opened." : "closed."));
    }

    Key.bind("f7", () => setManagementOpen(!managementOpen));

    Web.on(managementView, "academy:management:close", () =>
        setManagementOpen(false));

    Events.on("academy:schedule:data", raw => {
        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(managementView, "academy:schedule:data", data);
        } catch (error) {
            console.log("[academy-management] Schedule data error: " + error);
        }
    });

    Events.on("academy:teaching:data", raw => {
        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(managementView, "academy:teaching:data", data);
        } catch (error) {
            console.log("[academy-management] Teaching data error: " + error);
        }
    });

    Events.on("academy:notice", raw => {
        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(managementView, "academy:notice", data);
        } catch (_) {}
    });

    Web.on(managementView, "academy:management:lesson:create", data =>
        Events.emitServer("academy:management:lesson:create", data));

    Web.on(managementView, "academy:management:lesson:edit", data =>
        Events.emitServer("academy:management:lesson:edit", data));

    Web.on(managementView, "academy:management:cclass:request", () =>
        Events.emitServer("academy:management:cclass:request", {}));

    Web.on(managementView, "academy:management:cclass:save", data =>
        Events.emitServer("academy:management:cclass:save", data));

    Web.on(managementView, "academy:management:cclass:delete", data =>
        Events.emitServer("academy:management:cclass:delete", data));

    Events.on("academy:curriculum:data", raw => {
        try {
            const data = typeof raw === "string" ? JSON.parse(raw) : raw;
            Web.emit(managementView, "academy:curriculum:data", data);
        } catch (error) {
            console.log("[academy-management] Curriculum data error: " + error);
        }
    });

    Web.on(managementView, "academy:management:lesson:delete", data =>
        Events.emitServer("academy:management:lesson:delete", data));

    Web.on(managementView, "academy:management:role:set", data =>
        Events.emitServer("academy:management:role:set", data));

    Web.on(managementView, "academy:management:teaching:revoke", data =>
        Events.emitServer("academy:management:teaching:revoke", data));

    Web.on(managementView, "academy:management:student:update", data =>
        Events.emitServer("academy:management:student:update", data));

    Web.on(managementView, "academy:management:teaching:request", () =>
        Events.emitServer("academy:management:teaching:request", {}));

    Web.on(managementView, "academy:management:teaching:roster:add", data =>
        Events.emitServer("academy:management:teaching:roster:add", data));

    Web.on(managementView, "academy:management:teaching:roster:remove", data =>
        Events.emitServer("academy:management:teaching:roster:remove", data));

    Web.on(managementView, "academy:management:teaching:grant:individual", data =>
        Events.emitServer("academy:management:teaching:grant:individual", data));

    Web.on(managementView, "academy:management:teaching:grant:class", data =>
        Events.emitServer("academy:management:teaching:grant:class", data));

    setInterval(() => {
        if (!managementOpen) return;
        try {
            Events.emitServer("academy:management:schedule:request", {});
        } catch (_) {}
    }, 3000);

    console.log("[academy-management] Client interface bridge loaded.");
    console.log("[academy-management] Press F7 to open management.");

} catch (error) {
    console.log("[academy-management] Client initialisation error: " + error);
}

// ===== HOUSE POINTS PAGE BRIDGE =====
try {
    const hpParse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : (v || {}); } catch (_) { return {}; } };
    Web.on(managementView, "academy:management:points:request", () => {
        try { Events.emitServer("academy:housepoints:request", {}); } catch (_) {}
    });
    Web.on(managementView, "academy:management:points:award", (raw) => {
        const d = hpParse(raw);
        try { Events.emitServer("academy:housepoints:award", { house: String(d.house || ""), nick: String(d.nick || ""), amount: Number(d.amount), reason: String(d.reason || "") }); } catch (_) {}
    });
    Events.on("academy:housepoints:data", (raw) => {
        try { Web.emit(managementView, "academy:housepoints:data", hpParse(raw)); } catch (_) {}
    });
} catch (error) {
    console.log("[academy-management] House points bridge error: " + error);
}
