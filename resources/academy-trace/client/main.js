// academy-trace client: watchers see traced students on the map and minimap; traced students get a reminder.
const traceKeys = new Set();
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return null; } };
Events.on("academy:trace:list", (raw) => {
    const list = parse(raw) || [];
    const keep = new Set();
    for (const e of list) {
        const k = "trace:" + e.id; keep.add(k);
        try { Blips.setMarker(k, e.x, e.y, e.z, undefined, "Out after curfew: " + e.name); } catch (_) {}
        try { Blips.setPlayerColor(e.id, 0.9, 0.15, 0.15, 1); } catch (_) {}
    }
    for (const k of Array.from(traceKeys)) if (!keep.has(k)) {
        try { Blips.remove(k); } catch (_) {}
        try { Blips.setPlayerColor(Number(k.slice(6))); } catch (_) {}
        traceKeys.delete(k);
    }
    for (const k of keep) traceKeys.add(k);
});
Events.on("academy:trace:self", (raw) => {
    const d = parse(raw) || {};
    try { Game.notify(d.on ? "The Trace is on you - staff and prefects can see you on their map." : "The Trace has lifted."); } catch (_) {}
});
