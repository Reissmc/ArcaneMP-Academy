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

  function close() {
    if (view === null) return;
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

// WANDPROBE (temporary)
Events.on("academy:wandmaker:probe", () => {
  const out = {};
  try { out.ready = FieldGuide.ready(); const c = FieldGuide.collections("WandStyle") || []; out.count = c.length; out.items = c.map(x => x.id + ":" + x.state + (x.subcategory ? ":" + x.subcategory : "")); } catch (e) { out.err = String(e); }
  try { out.localLook = (LocalPlayer.getLook && (LocalPlayer.getLook() || {}).wandStyle) || null; } catch (e) { out.localLookErr = String(e); }
  const t = JSON.stringify(out); for (let i = 0; i < t.length; i += 700) Events.emitServer("academy:wandmaker:probed", { i, t: t.slice(i, i + 700) });
});
