// academy-world client: no Revelio Field Guide pages.
// The pages live in each player's own game, so we tell it every page has already been collected:
// the page spots then stay empty and Revelio has nothing to show. Nothing is paid out (no XP), as the game loads it like a save.
(function () {
    let tries = 0;
    const report = (text) => { try { Events.emitServer("academy:world:pages", { text: String(text).slice(0, 3500) }); } catch (_) {} };
    const timer = setInterval(() => {
        tries++;
        let ready = false;
        try { ready = FieldGuide.ready(); } catch (_) { clearInterval(timer); return; }
        if (!ready) { if (tries > 180) clearInterval(timer); return; }
        clearInterval(timer);
        try {
            const snap = FieldGuide.snapshot();
            if (!snap || !Array.isArray(snap.collections)) { report("no snapshot"); return; }
            const pageIds = [];
            for (const c of snap.collections) {
                if (String(c.category).toLowerCase() !== "exploration") continue;
                c.state = "Obtained";
                pageIds.push(c.id);
            }
            const pages = snap.pages || {};
            const before = Array.isArray(pages.investigated) ? pages.investigated.slice() : [];
            // First try: also mark every page spot as investigated (the game wants objects with an id).
            const have = new Set(before.map(e => e && e.id));
            pages.investigated = before.concat(pageIds.filter(id => !have.has(id)).map(id => ({ id })));
            snap.pages = pages;
            let result = FieldGuide.restore(snap);
            let how = "pages+spots";
            if (!result || !result.ok) {
                // The spots list wanted something else: fall back to the collected pages alone.
                const first = result ? (result.reason || JSON.stringify(result.mismatches || []).slice(0, 300)) : "no result";
                pages.investigated = before;
                result = FieldGuide.restore(snap);
                how = "pages only (spots refused: " + first + ")";
            }
            const states = {};
            (pages.beacons || []).forEach(b => { states[b.state] = (states[b.state] || 0) + 1; });
            report("marked " + pageIds.length + " pages collected via " + how + " -> ok=" + (result && result.ok) +
                " reason=" + (result && result.reason) + " needsTravel=" + (result && result.needsTravel) +
                " mismatches=" + JSON.stringify((result && result.mismatches || []).slice(0, 3)) + " beaconStates=" + JSON.stringify(states));
        } catch (error) {
            report("error: " + error);
        }
    }, 1000);
})();

// ===== FIELDGUIDE_DIAG_V1 (read-only, temporary) =====
(function () {
    let tries = 0;
    const rep = (s) => { try { Events.emitServer("academy:world:pages", { text: "DIAG " + String(s).slice(0, 3400) }); } catch (_) {} };
    const timer = setInterval(() => {
        tries++;
        let ready = false;
        try { ready = FieldGuide.ready(); } catch (_) { clearInterval(timer); return; }
        if (!ready) { if (tries > 180) clearInterval(timer); return; }
        clearInterval(timer);
        setTimeout(() => {
            try {
                const s = FieldGuide.snapshot();
                const pg = s.pages || {};
                rep("top=" + Object.keys(s).join(",") + " pages=" + Object.keys(pg).map(k => k + ":" + (Array.isArray(pg[k]) ? pg[k].length : typeof pg[k])).join(","));
                const cats = {};
                for (const c of (s.collections || [])) {
                    const k = String(c.category);
                    if (!cats[k]) cats[k] = { n: 0, states: {}, sample: c.id, fields: Object.keys(c).join("/") };
                    cats[k].n++; cats[k].states[c.state] = (cats[k].states[c.state] || 0) + 1;
                }
                rep("categories=" + JSON.stringify(cats));
                const j = JSON.stringify(s), hits = [], re = /demiguise|flying/gi; let m;
                while ((m = re.exec(j)) && hits.length < 6) hits.push(j.slice(Math.max(0, m.index - 60), m.index + 90));
                rep("hits=" + hits.length + " " + hits.join(" || "));
                rep("beaconSample=" + JSON.stringify((pg.beacons || []).slice(0, 3)));
            } catch (e) { rep("error: " + e); }
        }, 8000);
    }, 1000);
})();
