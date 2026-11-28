// academy-owlpost client: the Owl Post window.
(function () {
    const URL = "fw://resources/academy-owlpost/ui/index.html";
    let view = null, ready = false, queued = null;
    const parse = (v) => { try { return typeof v === "string" ? JSON.parse(v) : v; } catch (_) { return null; } };
    function close() {
        if (view === null) return;
        try { Web.destroyView(view); } catch (_) {}
        view = null; ready = false; queued = null;
    }
    function toView(ev, d) { if (view !== null && ready) Web.emit(view, ev, d); }
    function open(d) {
        if (view !== null) { if (ready) Web.emit(view, "owl:data", d); else queued = d; return; }
        queued = d;
        try { view = Web.createView(URL, { focus: true, zIndex: 65 }); } catch (e) { view = null; console.log("[academy-owlpost] view failed: " + e); return; }
        const v = view;
        Web.on(v, "owl:ready", () => { ready = true; if (queued) { Web.emit(v, "owl:data", queued); queued = null; } });
        Web.on(v, "owl:send", (d) => { try { Events.emitServer("academy:owl:send", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
        Web.on(v, "owl:read", (d) => { try { Events.emitServer("academy:owl:read", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
        Web.on(v, "owl:delete", (d) => { try { Events.emitServer("academy:owl:delete", typeof d === "string" ? d : JSON.stringify(d || {})); } catch (_) {} });
        Web.on(v, "owl:close", () => close());
    }
    Events.on("academy:owl:data", (raw) => {
        const d = parse(raw); if (!d) return;
        if (d.show) open(d); else if (view !== null) toView("owl:data", d);
    });
    Events.on("academy:owl:sent", (raw) => toView("owl:sent", parse(raw)));
    // The owl flying in when a letter lands
    const NOTICE = "fw://resources/academy-owlpost/ui/notice.html";
    let notice = null, noticeReady = false; const pending = [];
    function ensureNotice() {
        if (notice !== null) return;
        try { notice = Web.createView(NOTICE, { focus: false, zIndex: 42 }); } catch (e) { notice = null; return; }
        Web.on(notice, "notice:ready", () => { noticeReady = true; while (pending.length) Web.emit(notice, "owl", pending.shift()); });
    }
    Events.on("academy:owl:arrive", (raw) => {
        const d = parse(raw) || {};
        ensureNotice();
        if (notice !== null && noticeReady) Web.emit(notice, "owl", d); else pending.push(d);
    });
    setTimeout(ensureNotice, 3000);
    Events.on("academy:owl:open", () => { try { Events.emitServer("academy:owl:open", {}); } catch (_) {} });
    Events.on("resourceStop", (name) => { if (name === "academy-owlpost") { close(); try { if (notice !== null) Web.destroyView(notice); } catch (_) {} } });
    console.log("[academy-owlpost] Client ready.");
})();
