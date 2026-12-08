// academy-admin: the Admin Menu (F6 or /admin).
// The server decides who may open it: this script only asks, and only shows the menu when the server says yes.
console.log("[academy-admin] Loading the Admin Menu.");

const ADMIN_URL = "fw://resources/academy-admin/ui/index.html";
let adminView = null;
let adminOpen = false;

const adminParse = (raw) => {
    if (raw && typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch (_) { return {}; }
};

try {
    adminView = Web.createView(ADMIN_URL, { width: 0, height: 0, x: 0, y: 0, zIndex: 210, visible: true, focus: false });

    function setAdminOpen(open, data) {
        adminOpen = open;
        Web.emit(adminView, "academy:admin:visibility", { visible: open });
        if (open && data) Web.emit(adminView, "academy:admin:data", data);
        Web.focusView(adminView, open);
        try { Events.emit("academy:menu:visible", open); } catch (_) {}
    }

    // Ask the server; it only answers with the menu if we're a Gamemaster or Admin.
    Key.bind("f6", () => {
        if (adminOpen) { setAdminOpen(false); return; }
        Events.emitServer("academy:admin:open-request", {});
    });

    Events.on("academy:admin:open", (raw) => setAdminOpen(true, adminParse(raw)));
    Events.on("academy:admin:data", (raw) => { if (adminOpen) Web.emit(adminView, "academy:admin:data", adminParse(raw)); });
    Events.on("academy:admin:result", (raw) => Web.emit(adminView, "academy:admin:result", adminParse(raw)));
    Events.on("academy:admin:close", () => setAdminOpen(false));

    Web.on(adminView, "academy:admin:close", () => setAdminOpen(false));
    Web.on(adminView, "academy:admin:refresh", () => Events.emitServer("academy:admin:refresh", {}));
    Web.on(adminView, "academy:admin:apply", (raw) => {
        const d = adminParse(raw);
        Events.emitServer("academy:admin:apply", {
            account: String(d.account || ""),
            roles: Array.isArray(d.roles) ? d.roles.map(String) : [],
            spells: Array.isArray(d.spells) ? d.spells.map(String) : [],
        });
    });

    Web.on(adminView, "academy:admin:moderate", (raw) => {
        const d = adminParse(raw);
        Events.emitServer("academy:admin:moderate", {
            action: String(d.action || ""), account: String(d.account || ""),
            reason: String(d.reason || "").slice(0, 200), minutes: Number(d.minutes) || 0,
        });
    });

    Web.on(adminView, "academy:admin:whitelist", (raw) => {
        const d = adminParse(raw);
        Events.emitServer("academy:admin:whitelist", { action: String(d.action || ""), value: String(d.value || "").slice(0, 64) });
    });

    // Keep the player list fresh while it's open.
    setInterval(() => { if (adminOpen) { try { Events.emitServer("academy:admin:refresh", {}); } catch (_) {} } }, 5000);

    console.log("[academy-admin] Ready. Staff press F6 (or type /admin).");
} catch (error) {
    console.log("[academy-admin] Client error: " + error);
}

// ===== OPEN ON A PLAYER (from the Alt wheel's Staff > Admin Menu) =====
let adminFocusAcct = "";
Events.on("academy:admin:focus", (acct) => {
    adminFocusAcct = String(acct || "").toLowerCase();
    if (adminOpen) { if (adminFocusAcct) Web.emit(adminView, "academy:admin:focus", { account: adminFocusAcct }); adminFocusAcct = ""; }
    else Events.emitServer("academy:admin:open-request", {});
});
Events.on("academy:admin:open", () => {
    if (!adminFocusAcct) return;
    const a = adminFocusAcct; adminFocusAcct = "";
    setTimeout(() => { try { Web.emit(adminView, "academy:admin:focus", { account: a }); } catch (_) {} }, 200);
});

// ===== ADMIN_SPAWN_V1: Animagus button + Spawn Items screen =====
try {
    if (adminView) {
        Web.on(adminView, "academy:admin:animagus", () => {
            Events.emit("academy:admin:close");
            setTimeout(() => { try { Events.emitServer("academy:animagus:open-admin", {}); } catch (_) {} }, 150);
        });
        Web.on(adminView, "academy:admin:spawn:open", () => Events.emitServer("academy:spawn:open", {}));
        Web.on(adminView, "academy:admin:spawn:search", (raw) => {
            const d = adminParse(raw);
            Events.emitServer("academy:spawn:search", { q: String(d.q || "").slice(0, 60) });
        });
        Web.on(adminView, "academy:admin:spawn:give", (raw) => {
            const d = adminParse(raw);
            Events.emitServer("academy:spawn:give", {
                to: String(d.to || "").slice(0, 64), itemId: String(d.itemId || "").slice(0, 128),
                count: Math.max(1, Math.min(999, Number(d.count) || 1)),
            });
        });
        Events.on("academy:spawn:players", (raw) => Web.emit(adminView, "academy:spawn:players", adminParse(raw)));
        Events.on("academy:spawn:items", (raw) => Web.emit(adminView, "academy:spawn:items", adminParse(raw)));
        Events.on("academy:spawn:result", (raw) => Web.emit(adminView, "academy:spawn:result", adminParse(raw)));
    }
} catch (error) {
    console.log("[academy-admin] Spawn/animagus link error: " + error);
}

// ===== APPARITION_ADMIN_V1: link the Admin Menu to academy-apparition =====
try {
    if (adminView) {
        Web.on(adminView, "academy:admin:apparition:list", () => Events.emitServer("academy:apparition:admin-list", {}));
        Web.on(adminView, "academy:admin:apparition:set", (raw) => {
            const d = adminParse(raw);
            Events.emitServer("academy:apparition:admin-set", { account: String(d.account || "").slice(0, 64), allowed: d.allowed === true });
        });
        Events.on("academy:apparition:admin-state", (raw) => Web.emit(adminView, "academy:admin:apparition:state", adminParse(raw)));
        Events.on("academy:apparition:admin-result", (raw) => Web.emit(adminView, "academy:admin:apparition:result", adminParse(raw)));
    }
} catch (error) { console.log("[academy-admin] Apparition link error: " + error); }

// ===== ADMIN_TP_V1: Teleport tab -> academy-teleport (the server checks staff) =====
try {
    if (adminView) {
        Web.on(adminView, "academy:admin:tp", (raw) => {
            const d = adminParse(raw);
            Events.emitServer("academy:tp:admin", {
                action: String(d.action || "").slice(0, 16),
                name: String(d.name || "").slice(0, 64), to: String(d.to || "").slice(0, 64),
                x: Number(d.x), y: Number(d.y), z: Number(d.z),
            });
        });
    }
} catch (error) { console.log("[academy-admin] Teleport link error: " + error); }
