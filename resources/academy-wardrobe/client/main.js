const t = (f) => { try { const v = f(); return v === undefined ? "ok" : v; } catch (e) { return "ERR " + String(e).slice(0, 110); } };
const s = (v, n) => String(typeof v === "string" ? v : JSON.stringify(v)).slice(0, n || 200);
const send = (lines) => Events.emitServer("academy:wardrobe:report", JSON.stringify({ lines }));
const st = () => { try { return Game._menuPagesState() || {}; } catch (_) { return {}; } };
const TRIES = [() => Game._menuTabToggle("gear", true), () => Game._menuTabToggle("Gear", true),
    () => Game._menuTabToggle("inventory", true), () => Game._menuTabToggle("gear", false)];
let watching = null;
const relock = () => { if (watching) { clearInterval(watching); watching = null; } Events.emit("academy:wardrobe:relock"); };
Events.on("academy:wardrobe:check", () => {
    if (watching) { clearInterval(watching); watching = null; }
    Events.emit("academy:wardrobe:unlock");
    t(() => Game.setMenuPageEnabled("gear", true));
    const log = [];
    const attempt = (i) => {
        if (st().open) return watch(log);
        if (i >= TRIES.length) {
            log.push("Could not open the Gear screen. Pause: " + s(t(() => Game.pauseMenuState()), 120));
            log.push("State: " + s(st(), 250)); send(log); return relock();
        }
        log.push("Try " + (i + 1) + ": " + s(t(TRIES[i]), 90));
        setTimeout(() => attempt(i + 1), 700);
    };
    const watch = () => {
        send(["Gear screen open (tab " + s(st().activeMenu, 30) + "). Close the menu when you're done.", ...log]);
        watching = setInterval(() => { if (!st().open) relock(); }, 500);
    };
    setTimeout(() => attempt(0), 300);
});
// GEARPROBE: calls each hidden gear function with no item so the game reports what it expects.
Events.on("academy:wardrobe:probe", () => {
    const r = (f) => { try { return JSON.stringify(f()).slice(0, 160); } catch (e) { return "ERR " + String(e).slice(0, 160); } };
    const names = ["_gearApplied", "_lookProbe", "_ghostLookProbe", "_appearanceDigest", "equipProp", "_setGearStat"];
    const lines = names.map((n) => n + ": " + r(() => LocalPlayer[n]()));
    lines.push("equipped: " + r(() => LocalPlayer.equippedGear()));
    Events.emitServer("academy:wardrobe:report", JSON.stringify({ lines }));
});
// MODCHECK: which mods the game has loaded, and whether it knows the Auror pieces.
Events.on("academy:wardrobe:modcheck", () => {
    const r = (f) => { try { const v = f(); return JSON.stringify(v === undefined ? "ok" : v).slice(0, 300); } catch (e) { return "ERR " + String(e).slice(0, 200); } };
    const lines = ["Mods loaded: " + r(() => Mods.list())];
    for (const id of ["AurorUniform_M_Common", "AurorCoat_Belt_M_Common"]) lines.push(id + ": " + r(() => LocalPlayer._rollGear(id, true)));
    Events.emitServer("academy:wardrobe:report", JSON.stringify({ lines }));
});
