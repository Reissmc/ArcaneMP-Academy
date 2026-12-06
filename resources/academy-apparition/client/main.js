const APPARITION_URL = "fw://resources/academy-apparition/ui/index.html";

let apparitionView = null;
let apparitionOpen = false;
let apparitionTyping = false;   // true while the name box has focus (so Z doesn't close the menu)
let apparitionClosedAt = 0;

const apparitionParse = raw => {
    if (raw && typeof raw === "object") return raw;
    try { return JSON.parse(raw); } catch (_) { return {}; }
};

function closeApparition() {
    if (!apparitionView || !apparitionOpen) return;
    apparitionOpen = false;
    apparitionTyping = false;
    apparitionClosedAt = Date.now();
    Web.focusView(apparitionView, false);
    Web.hideView(apparitionView);
    try { Web.emit(apparitionView, "apparition:closed", {}); } catch (_) {}
}

function openApparition() {
    if (!apparitionView || apparitionOpen) return;
    if (Date.now() - apparitionClosedAt < 300) return;
    apparitionOpen = true;
    Web.showView(apparitionView);
    Web.focusView(apparitionView, true);
    Web.emit(apparitionView, "apparition:open", null);
    Events.emitServer("academy:apparition:request-state", {});
}

try {
    apparitionView = Web.createView(APPARITION_URL, {
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        visible: false,
        focus: false,
        zIndex: 9500
    });

    // ----- menu -> server -----
    Web.on(apparitionView, "apparition:close", closeApparition);

    Web.on(apparitionView, "apparition:typing", payload => {
        apparitionTyping = !!apparitionParse(payload).on;
    });

    Web.on(apparitionView, "apparition:save", payload => {
        const d = apparitionParse(payload);
        Events.emitServer("academy:apparition:save", { name: String(d.name || "").slice(0, 48) });
    });

    Web.on(apparitionView, "apparition:delete", payload => {
        const d = apparitionParse(payload);
        const id = typeof d.id === "string" ? d.id : "";
        if (id) Events.emitServer("academy:apparition:delete", { id });
    });

    Web.on(apparitionView, "apparition:travel", payload => {
        const d = apparitionParse(payload);
        const id = typeof d.id === "string" ? d.id : "";
        if (!id) return;
        closeApparition();
        Events.emitServer("academy:apparition:travel", { id });
    });

    Web.on(apparitionView, "apparition:invite-response", payload => {
        const d = apparitionParse(payload);
        Events.emitServer("academy:apparition:invite-response", { accept: d.accept === true });
    });

    // ----- server -> menu -----
    Events.on("academy:apparition:state", raw => {
        if (apparitionView) Web.emit(apparitionView, "apparition:state", apparitionParse(raw));
    });

    Events.on("academy:apparition:result", raw => {
        if (apparitionView) Web.emit(apparitionView, "apparition:result", apparitionParse(raw));
    });

    Events.on("academy:apparition:invite", raw => {
        const data = apparitionParse(raw);
        if (!apparitionView) return;
        Web.showView(apparitionView);
        Web.focusView(apparitionView, true);
        apparitionOpen = true;
        Web.emit(apparitionView, "apparition:invite", data);
    });

    Events.on("academy:apparition:invite-closed", () => {
        if (apparitionView) Web.emit(apparitionView, "apparition:invite-closed", {});
    });

    // ----- effects -----
    Events.on("academy:apparition:fx", raw => {
        const data = apparitionParse(raw);
        if (!data || typeof data.path !== "string" ||
            !Number.isFinite(data.x) ||
            !Number.isFinite(data.y) ||
            !Number.isFinite(data.z)) {
            console.log("[academy-apparition] Invalid client FX payload.");
            return;
        }

        const handle = Fx.spawn(data.path, data.x, data.y, data.z, { scale: Number(data.scale) || 1 });
        const res = { loaded: handle !== 0, handle, path: data.path };
        console.log("[academy-apparition] Client FX result: " + JSON.stringify(res));
        Events.emitServer("academy:apparition:fx-result", res);
    });

    // ----- keys -----
    // Z opens the menu. Closing with Z is done by the menu itself, so typing a "z" in the name box is safe.
    Key.bind("z", "both", (_, state) => {
        if (state === "down" && !apparitionOpen && !apparitionTyping) openApparition();
    });

    Key.bind("escape", "both", (_, state) => {
        if (state === "down" && apparitionOpen) closeApparition();
    });

    console.log("[academy-apparition] Client loaded. Press Z to open.");
} catch (error) {
    console.log("[academy-apparition] Client error: " + String(error));
}
