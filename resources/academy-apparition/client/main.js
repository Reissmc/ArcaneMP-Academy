const APPARITION_URL = "fw://resources/academy-apparition/ui/index.html";

let apparitionView = null;
let apparitionOpen = false;

function closeApparition() {
    if (!apparitionView || !apparitionOpen) return;
    apparitionOpen = false;
    Web.focusView(apparitionView, false);
    Web.hideView(apparitionView);
}

function toggleApparition() {
    if (!apparitionView) return;

    if (apparitionOpen) {
        closeApparition();
        return;
    }

    apparitionOpen = true;
    Web.showView(apparitionView);
    Web.focusView(apparitionView, true);
    Web.emit(apparitionView, "apparition:open", null);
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

    Web.on(apparitionView, "apparition:close", closeApparition);

    Events.on("academy:apparition:invite", raw => {
        let data = raw;
        try {
            if (typeof data === "string") data = JSON.parse(data);
        } catch (_) {
            data = null;
        }
        if (!data || !apparitionView) return;
        Web.showView(apparitionView);
        Web.focusView(apparitionView, true);
        apparitionOpen = true;
        Web.emit(apparitionView, "apparition:invite", data);
    });

    Events.on("academy:apparition:invite-closed", () => {
        if (apparitionView) {
            Web.emit(apparitionView, "apparition:invite-closed", {});
        }
    });

    Web.on(apparitionView, "apparition:invite-response", payload => {
        let data = payload;
        try {
            if (typeof data === "string") data = JSON.parse(data);
        } catch (_) {
            data = {};
        }
        Events.emitServer("academy:apparition:invite-response", {
            accept: !!(data && data.accept === true)
        });
    });



    Events.on("academy:apparition:fx", raw => {
        let data = raw;
        try {
            if (typeof data === "string") data = JSON.parse(data);
        } catch (_) {
            data = null;
        }

        if (!data || typeof data.path !== "string" ||
            !Number.isFinite(data.x) ||
            !Number.isFinite(data.y) ||
            !Number.isFinite(data.z)) {
            console.log("[academy-apparition] Invalid client FX payload.");
            return;
        }

        const handle = Fx.spawn(
            data.path,
            data.x,
            data.y,
            data.z,
            { scale: Number(data.scale) || 1 }
        );

        const result = {
            loaded: handle !== 0,
            handle,
            path: data.path
        };
        console.log("[academy-apparition] Client FX result: " + JSON.stringify(result));
        Events.emitServer("academy:apparition:fx-result", result);

        if (data.phase === "out") {
            setTimeout(() => {
                Events.emitServer("academy:apparition:departure-ready", {});
            }, 1500);
        }
    });


    Web.on(apparitionView, "apparition:travel", payload => {
        let data = payload;
        try {
            if (typeof data === "string") data = JSON.parse(data);
        } catch (_) {
            data = {};
        }

        const id = data && typeof data.id === "string" ? data.id : "";
        if (!id) return;

        closeApparition();
        Events.emitServer("academy:apparition:travel", { id });
    });

    Key.bind("z", "both", (_, state) => {
        if (state === "down") toggleApparition();
    });

    Key.bind("escape", "both", (_, state) => {
        if (state === "down" && apparitionOpen) closeApparition();
    });

    console.log("[academy-apparition] Client loaded. Press Z to open.");
} catch (error) {
    console.log("[academy-apparition] Client error: " + String(error));
}
