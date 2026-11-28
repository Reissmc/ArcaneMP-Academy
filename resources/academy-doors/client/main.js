// academy-doors: unlocks every door (super-Alohomora + every loaded door, every 10 s).
// Stands back completely while anyone is serving detention, so the detention door stays locked.
let reported = false, first = true, hold = true;   // held until the server says otherwise
Events.on("academy:doors:hold", (raw) => {
    let d = raw; try { if (typeof d === "string") d = JSON.parse(d); } catch (_) { d = {}; }
    hold = !!(d && d.hold);
    if (hold) { try { Doors.superAlohomora(false); } catch (_) {} }
    else unlockAll();
});
function unlockAll() {
    if (hold || typeof Doors === "undefined") return;
    const errors = [];
    try { if (!Doors.isSuperAlohomora || !Doors.isSuperAlohomora()) Doors.superAlohomora(true); } catch (e) { errors.push("superAlohomora: " + String(e).slice(0, 120)); }
    let list = []; try { list = Doors.list() || []; } catch (e) { errors.push("list: " + String(e).slice(0, 120)); }
    let done = 0, failed = 0;
    for (const d of list) {
        const id = d && typeof d === "object" ? (d.id ?? d.doorId ?? d.name ?? d) : d;
        try { if (Doors.isUnlocked && Doors.isUnlocked(id)) continue; } catch (_) {}
        let ok = false;
        for (const tryIt of [() => Doors.setLocked(id, false), () => Doors.setLock(id, false), () => Doors.setLocked(d, false)]) {
            try { tryIt(); ok = true; break; } catch (e) { if (errors.length < 4) errors.push("door " + JSON.stringify(id).slice(0, 60) + ": " + String(e).slice(0, 120)); }
        }
        if (ok) done++; else failed++;
    }
    if (first || (errors.length && !reported)) {
        first = false; if (errors.length) reported = true;
        try { Events.emitServer("academy:doors:report", JSON.stringify({ doors: list.length, unlocked: done, failed, errors })); } catch (_) {}
    }
}
setTimeout(() => { try { Events.emitServer("academy:doors:ask", {}); } catch (_) {} }, 4000);
setInterval(unlockAll, 10000);
