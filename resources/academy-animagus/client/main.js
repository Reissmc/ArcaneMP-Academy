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
        ["act", "exam", "quiz", "transform", "refresh", "admin", "track"].forEach(fwd);
        Web.on(v, "an:ready", () => { ready = true; const q = queued; queued = []; q.forEach(([e, d]) => Web.emit(v, e, d)); });
        Web.on(v, "an:close", () => close());
    }
    // Small always-on tracker in the corner (click-through).
    const TRACK = "fw://resources/academy-animagus/ui/tracker.html";
    let tv = null, tready = false, tlast = null;
    function tracker(d) {
        tlast = d;
        if (tv === null) {
            try { tv = Web.createView(TRACK, { focus: false, zIndex: 31 }); } catch (e) { tv = null; return; }
            Web.on(tv, "tr:ready", () => { tready = true; if (tlast) Web.emit(tv, "tr:data", tlast); });
        }
        if (tready) Web.emit(tv, "tr:data", d);
    }
    Events.on("academy:animagus:journal", (raw) => {
        const d = parse(raw) || {};
        tracker(d.none ? { hide: true } : { t: d.tracker || null, hide: !!d.trackerHidden || !d.tracker, now: d.now });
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
    // ===== Animal movement: run, no human dodge-roll, camera fitted to the animal, and flight for birds =====
    let form = null, flying = false, lastSpace = 0, flyT = null, lastTick = 0, hintShown = false;
    const tryDo = (f) => { try { return f(); } catch (_) { return undefined; } };
    const down = (...names) => names.some(n => tryDo(() => Key.isDown(n)));
    function notify(t) { tryDo(() => Game.notify(t)); }
    function camScale(v) { tryDo(() => Camera.setDistanceScale(v)); }
    Events.on("academy:animagus:form", (raw) => {
        const d = parse(raw) || {};
        if (d.on) {
            form = d;
            tryDo(() => LocalPlayer.gait.set("jog"));            // animals run; walk mode (C) waits until you're human again
            tryDo(() => LocalPlayer.setDodgeEnabled(false));      // the human roll looks wrong on an animal
            tryDo(() => LocalPlayer.setSprintEnabled(true));
            const sc = Number(d.scale) || 1;
            camScale(Math.max(0.55, Math.min(2.2, Math.sqrt(sc) * 1.05)));
            if (d.canFly && !hintShown) { hintShown = true; notify("Double-tap SPACE to fly. SPACE up, CTRL down, SHIFT faster, double-tap SPACE to land."); }
        } else {
            if (flying) land(true);
            form = null;
            tryDo(() => LocalPlayer.setDodgeEnabled(true));
            camScale(1);
        }
    });
    // keep the run while in animal form (other resources may switch back to walking)
    setInterval(() => { if (form && !flying) { const g = tryDo(() => LocalPlayer.gait.get()); if (g === "walk" || g === "slowwalk") tryDo(() => LocalPlayer.gait.set("jog")); } }, 500);

    function pos() { return tryDo(() => LocalPlayer.getPosition()); }
    function groundBelow(p, dist) {
        const hit = tryDo(() => World.lineTrace({ x: p.x, y: p.y, z: p.z }, { x: p.x, y: p.y, z: p.z - dist }, { channel: "camera" }));
        return hit && hit.location ? hit : null;
    }
    function takeOff() {
        if (flying || !form || !form.canFly) return;
        const p = pos(); if (!p) return;
        flying = true;
        tryDo(() => LocalPlayer.suspendGravity());
        tryDo(() => LocalPlayer.setCollision(false));
        tryDo(() => LocalPlayer.setPosition(p.x, p.y, p.z + 180));   // a hop into the air so the flight poses start
        tryDo(() => LocalPlayer.resetFall());
        lastTick = Date.now();
        flyT = setInterval(fly, 16);
    }
    function land(quiet) {
        if (!flying) return;
        flying = false; clearInterval(flyT); flyT = null;
        const p = pos();
        tryDo(() => LocalPlayer.resetFall());
        tryDo(() => LocalPlayer.setCollision(true));
        tryDo(() => LocalPlayer.restoreGravity());
        if (p) { const g = groundBelow(p, 100000); if (g) tryDo(() => LocalPlayer.setPosition(p.x, p.y, Math.max(g.location.z + 100, Math.min(p.z, g.location.z + 300)))); }
        setTimeout(() => tryDo(() => LocalPlayer.resetFall()), 150);
        setTimeout(() => tryDo(() => LocalPlayer.resetFall()), 600);
        if (!quiet) notify("You land.");
    }
    function fly() {
        if (!flying) return;
        const now = Date.now(), dt = Math.min(0.05, (now - lastTick) / 1000); lastTick = now;
        const p = pos(); if (!p) return;
        let cam = tryDo(() => Camera.capture()); if (!cam || !cam.rotation) return;
        const R = Math.PI / 180, yaw = cam.rotation.yaw * R, pitch = cam.rotation.pitch * R;
        const f = { x: Math.cos(pitch) * Math.cos(yaw), y: Math.cos(pitch) * Math.sin(yaw), z: Math.sin(pitch) };
        const r = { x: -Math.sin(yaw), y: Math.cos(yaw) };
        let vx = 0, vy = 0, vz = 0;
        if (down("w")) { vx += f.x; vy += f.y; vz += f.z; }
        if (down("s")) { vx -= f.x; vy -= f.y; vz -= f.z; }
        if (down("d")) { vx += r.x; vy += r.y; }
        if (down("a")) { vx -= r.x; vy -= r.y; }
        if (down("space")) vz += 0.8;
        if (down("ctrl", "control", "leftcontrol", "lcontrol", "lctrl")) vz -= 0.8;
        const len = Math.hypot(vx, vy, vz);
        tryDo(() => LocalPlayer.resetFall());          // the game reads a long hover as a deadly fall; tell it we're fine
        if (len < 0.01) return;
        const speed = (down("shift", "leftshift", "lshift") ? 2200 : 950) * dt;
        let nx = p.x + vx / len * speed, ny = p.y + vy / len * speed, nz = p.z + vz / len * speed;
        // don't fly through walls, floors or the ground
        const hit = tryDo(() => World.lineTrace({ x: p.x, y: p.y, z: p.z }, { x: nx + (nx - p.x) * 3, y: ny + (ny - p.y) * 3, z: nz + (nz - p.z) * 3 }, { channel: "camera" }));
        if (hit && hit.location) {
            if (vz < 0 && Math.abs(vz / len) > 0.5) return land();   // diving into the ground: touch down
            return;
        }
        tryDo(() => LocalPlayer.setPosition(nx, ny, nz));
        if (Math.hypot(vx, vy) > 0.1) tryDo(() => LocalPlayer.setRotation(Math.atan2(vy, vx) / R, { camera: false }));
    }
    Key.bind("space", () => {
        if (!form || !form.canFly) return;
        const now = Date.now();
        if (now - lastSpace < 350) { lastSpace = 0; flying ? land() : takeOff(); }
        else lastSpace = now;
    });
    Events.on("resourceStop", (name) => { if (name === "academy-animagus") { if (flying) land(true); if (form) { tryDo(() => LocalPlayer.setDodgeEnabled(true)); camScale(1); } } });
    Events.on("resourceStop", (name) => { if (name === "academy-animagus") { close(); hide(); try { if (tv !== null) Web.destroyView(tv); } catch (_) {} } });
    console.log("[academy-animagus] Client ready.");
})();
