// academy-animagus client: hidden [F] prompts, the journal and the admin panel.
(function () {
    const URL = "fw://resources/academy-animagus/ui/index.html";
    const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };
    let spots = [], near = null, shown = "", view = null, ready = false, queued = [];

    Events.on("academy:animagus:spots", (raw) => { const d = parse(raw) || {}; spots = Array.isArray(d.spots) ? d.spots : []; });
    function hide() { if (shown) { try { Hud.hidePrompt(); } catch (_) {} shown = ""; } }
    setInterval(() => {
        if (!spots.length || view !== null) { near = null; hide(); return; }
        let p = null; try { p = LocalPlayer.getPosition(); } catch (_) {}
        if (!p) return;
        let best = null, bd = 1e12;
        for (const s of spots) { const d = Math.hypot(p.x - s.x, p.y - s.y, (p.z - s.z) * 0.6); if (d <= (s.range || 230) && d < bd) { bd = d; best = s; } }
        near = best;
        const k = best ? best.id + "|" + best.text : "";
        if (k === shown) return;
        hide();
        if (best) { try { Hud.showPrompt(Key.getLabel("f"), best.text, best.x, best.y, best.z + 40); shown = k; } catch (_) {} }
    }, 200);
    Key.bind("f", () => { if (near && view === null) { const id = near.id; near = null; hide(); try { Events.emitServer("academy:animagus:use", { id }); } catch (_) {} } });

    function close() { if (view === null) return; try { Web.destroyView(view); } catch (_) {} view = null; ready = false; queued = []; }
    function toView(ev, d) { if (view === null) return; if (ready) Web.emit(view, ev, d); else queued.push([ev, d]); }
    function open() {
        if (view !== null) return;
        try { view = Web.createView(URL, { focus: true, zIndex: 66 }); } catch (e) { view = null; console.log("[academy-animagus] view failed: " + e); return; }
        const v = view;
        const fwd = (n) => Web.on(v, "an:" + n, (d) => { try { Events.emitServer("academy:animagus:" + n, typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
        ["act", "exam", "quiz", "transform", "refresh", "admin"].forEach(fwd);
        Web.on(v, "an:ready", () => { ready = true; const q = queued; queued = []; q.forEach(([e, d]) => Web.emit(v, e, d)); });
        Web.on(v, "an:close", () => close());
    }
    Events.on("academy:animagus:journal", (raw) => {
        const d = parse(raw) || {};
        if (d.none) { if (view !== null) toView("an:journal", d); return; }
        if (d.show) open();
        toView("an:journal", d);
    });
    Events.on("academy:animagus:admin", (raw) => { open(); toView("an:admin", parse(raw)); });
    Events.on("academy:animagus:examresult", (raw) => toView("an:examresult", parse(raw)));
    Events.on("academy:animagus:reveal", (raw) => toView("an:reveal", parse(raw)));
    Events.on("academy:animagus:shudder", () => {
        try { Camera.fade({ from: 0, to: 0.85, duration: 0.25, hold: true }); setTimeout(() => { try { Camera.fade({ from: 0.85, to: 0, duration: 1.6 }); } catch (_) {} }, 700); } catch (_) {}
    });
    Events.on("resourceStop", (name) => { if (name === "academy-animagus") { close(); hide(); } });
    console.log("[academy-animagus] Client ready.");
})();
