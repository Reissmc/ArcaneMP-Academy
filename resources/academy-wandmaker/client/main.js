// academy-wandmaker client: [F] at the shop counter and the crafting table, and the shop window.
(function () {
  const URL = "fw://resources/academy-wandmaker/ui/index.html";
  const RANGE = 380, CONE = 40;
  let S = null, cur = null, shown = "", view = null, ready = false, queued = null, mode = "";
  const parse = (p) => { try { return typeof p === "string" ? JSON.parse(p) : p; } catch (e) { return null; } };
  Events.on("academy:wandmaker:spots", (p) => { p = parse(p); if (p) S = p; });
  setTimeout(() => Events.emitServer("academy:wandmaker:sync", {}), 4500);
  setInterval(() => { if (!S) Events.emitServer("academy:wandmaker:sync", {}); }, 30000);
  const fkey = () => { try { return Key.getLabel("f") || "F"; } catch (e) { return "F"; } };
  const off = (a) => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a); };
  function looking(spot, pos, cam) {
    if (!spot) return false;
    if (Math.hypot(spot.x - pos.x, spot.y - pos.y) > RANGE || Math.abs(spot.z - pos.z) > 350) return false;
    if (!cam || !cam.rotation) return true;
    return off(Math.atan2(spot.y - cam.position.y, spot.x - cam.position.x) * 180 / Math.PI - cam.rotation.yaw) <= CONE;
  }
  setInterval(() => {
    if (!S) return;
    let pos = null, cam = null; try { pos = LocalPlayer.getPosition(); cam = Camera.capture(); } catch (e) {}
    if (!pos) return;
    cur = looking(S.counter, pos, cam) ? "counter" : (S.owner && looking(S.bench, pos, cam)) ? "bench" : null;
    const k = cur && view === null ? cur : "";
    if (k === shown) return; shown = k;
    try {
      if (k === "counter") Hud.showPrompt(fkey(), "Browse " + (S.ownerName || "the") + "'s Wands", S.counter.x, S.counter.y, S.counter.z + 30);
      else if (k === "bench") Hud.showPrompt(fkey(), "Wand crafting table", S.bench.x, S.bench.y, S.bench.z + 30);
      else Hud.hidePrompt();
    } catch (e) { shown = ""; }
  }, 150);
  Key.bind("f", () => { if (cur && view === null) Events.emitServer("academy:wandmaker:open", { where: cur }); });

  // WAND_LIVE_V1: camera close-up on the wand hand while the crafting table is open
  let camState = null;
  function camApply(first) {
    const s = camState; if (!s) return;
    let p = null; try { p = LocalPlayer.getPosition(); } catch (e) {} if (!p) return;
    const R = Math.PI / 180, y = s.yaw * R, F = { x: Math.cos(y), y: Math.sin(y) }, Rt = { x: Math.cos(y + Math.PI / 2), y: Math.sin(y + Math.PI / 2) };
    const hand = { x: p.x + F.x * s.hf + Rt.x * s.hr, y: p.y + F.y * s.hf + Rt.y * s.hr, z: p.z + s.hz };
    const a = (s.yaw + 150 + s.orbit) * R, el = s.pitch * R;
    const cp = { x: hand.x + Math.cos(a) * Math.cos(el) * s.dist, y: hand.y + Math.sin(a) * Math.cos(el) * s.dist, z: hand.z + Math.sin(el) * s.dist };
    const ly = Math.atan2(hand.y - cp.y, hand.x - cp.x), sh = s.dist * 0.36;
    const tgt = { x: hand.x + Math.cos(ly + Math.PI / 2) * sh, y: hand.y + Math.sin(ly + Math.PI / 2) * sh, z: hand.z };
    const dx = tgt.x - cp.x, dy = tgt.y - cp.y, dz = tgt.z - cp.z;
    const rot = { pitch: Math.atan2(dz, Math.hypot(dx, dy)) / R, yaw: Math.atan2(dy, dx) / R, roll: 0 };
    try { Camera.activate({ position: cp, rotation: rot, lens: { fov: 40 } }, { duration: first ? 0.7 : 0.12, curve: "easeInOut" }); }
    catch (e) { try { Camera.activate({ position: cp, rotation: rot }, { duration: first ? 0.7 : 0.12 }); } catch (e2) {} }
  }
  function cam(c) {
    c = parse(c) || {};
    if (c.on === true) {
      if (camState) return;
      let yaw = 0; try { yaw = Camera.capture().rotation.yaw; } catch (e) {}
      camState = { yaw, orbit: 0, pitch: 10, dist: 70, hf: 20, hr: 20, hz: -10 };
      try { LocalPlayer.setRotation(yaw, { camera: false }); } catch (e) {}
      setTimeout(() => camApply(true), 150); return;
    }
    if (c.on === false) { camEnd(); return; }
    if (!camState) return;
    if (c.dx) camState.orbit += c.dx * 0.4;
    if (c.dy) camState.pitch = Math.max(-40, Math.min(70, camState.pitch + c.dy * 0.25));
    if (c.zoom) camState.dist = Math.max(25, Math.min(220, camState.dist * (c.zoom > 0 ? 1.12 : 0.89)));
    camApply(false);
  }
  function camEnd() {
    if (!camState) return; camState = null;
    try { if (Camera.stop) Camera.stop(); } catch (e) {} try { Camera.clearLookAt(); } catch (e) {}
    try { Camera.restore({ duration: 0.5 }); } catch (e) {}
  }
  function close() {
    if (view === null) return;
    camEnd();
    try { Web.destroyView(view); } catch (e) {}
    view = null; ready = false; shown = "";
    Events.emitServer("academy:wandmaker:closed", { mode });
  }
  Events.on("academy:wandmaker:show", (p) => {
    p = parse(p); if (!p) return; mode = p.mode;
    if (view !== null) { if (ready) Web.emit(view, "wm:data", p); else queued = p; return; }
    try { Hud.hidePrompt(); } catch (e) {}
    queued = p;
    try { view = Web.createView(URL, { focus: true, zIndex: 60 }); } catch (e) { view = null; return; }
    const v = view;
    Web.on(v, "wm:ready", () => { ready = true; if (queued) { Web.emit(v, "wm:data", queued); queued = null; } });
    Web.on(v, "wm:buy", (c) => Events.emitServer("academy:wandmaker:buy", { id: c && c.id }));
    Web.on(v, "wm:try", (c) => Events.emitServer("academy:wandmaker:try", c || {}));
    Web.on(v, "wm:cam", (c) => cam(c));   // WAND_LIVE_V1
    Web.on(v, "wm:craft", (c) => Events.emitServer("academy:wandmaker:craft", c || {}));
    Web.on(v, "wm:manage", (c) => Events.emitServer("academy:wandmaker:manage", Object.assign({ from: mode }, c || {})));
    Web.on(v, "wm:close", () => close());
  });
  Events.on("academy:wandmaker:aim", () => {
    let hit = null;
    try {
      const v = Camera.capture(), R = Math.PI / 180, pi = v.rotation.pitch * R, ya = v.rotation.yaw * R, s = v.position, L = 1200;
      hit = World.lineTrace(s, { x: s.x + Math.cos(pi) * Math.cos(ya) * L, y: s.y + Math.cos(pi) * Math.sin(ya) * L, z: s.z + Math.sin(pi) * L }, { channel: "camera" });
    } catch (e) {}
    Events.emitServer("academy:wandmaker:aimed", hit ? { x: hit.location.x, y: hit.location.y, z: hit.location.z } : {});
  });
})();

// ===== WAND_HANDLES_V1: the game only draws a wand whose handle is collected in the Field Guide, so collect them all =====
(function () {
  function unlock(cb) {
    try {
      if (!FieldGuide.ready()) return setTimeout(() => unlock(cb), 1000);
      const snap = FieldGuide.snapshot(); if (!snap || !Array.isArray(snap.collections)) return cb && cb(false, "no snapshot");
      let changed = 0;
      for (const c of snap.collections) {
        const isWand = /wandstyle/i.test(String(c.category || "")) || /^H\d{3}_M\d{2}$/.test(String(c.id || ""));
        if (isWand && c.state !== "Obtained") { c.state = "Obtained"; changed++; }
      }
      if (!changed) return cb && cb(true, "already");
      const r = FieldGuide.restore(snap);
      cb && cb(!!(r && r.ok), r && r.ok ? "unlocked " + changed : (r && (r.reason || (r.mismatches || []).join("; "))) || "restore failed");
    } catch (e) { cb && cb(false, String(e)); }
  }
  const report = (ok, why) => { try { Events.emitServer("academy:wandmaker:unlocked", { ok, why }); } catch (_) {} };
  Events.on("academy:wandmaker:unlock", () => unlock(report));
  setTimeout(() => unlock(report), 20000);          // after joining (and after any other Field Guide restore)
  setInterval(() => unlock((ok, why) => { if (why !== "already") report(ok, why); }), 120000);
})();
