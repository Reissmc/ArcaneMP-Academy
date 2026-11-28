// academy-shops client: [F] prompt when looking at a shop clerk, and the shop / pockets window.
(function () {
  const URL = "fw://resources/academy-shops/ui/index.html";
  const RANGE = 400, CONE = 35;
  let spots = [], cur = null, shown = "", view = null, ready = false, queued = null, openShop = "";
  const parse = (p) => { try { return typeof p === "string" ? JSON.parse(p) : p; } catch (e) { return null; } };
  Events.on("academy:shops:spots", (p) => { p = parse(p); if (p && Array.isArray(p.spots)) spots = p.spots; });
  setTimeout(() => Events.emitServer("academy:shops:sync", {}), 4000);
  setInterval(() => { if (!spots.length) Events.emitServer("academy:shops:sync", {}); }, 30000);
  const fkey = () => { try { return Key.getLabel("f") || "F"; } catch (e) { return "F"; } };
  const angle = (a) => { a = ((a % 360) + 540) % 360 - 180; return Math.abs(a); };

  setInterval(() => {
    let pos = null, cam = null; try { pos = LocalPlayer.getPosition(); cam = Camera.capture(); } catch (e) {}
    if (!pos) return;
    let best = null, bd = RANGE;
    for (const s of spots) {
      const d = Math.hypot(s.x - pos.x, s.y - pos.y); if (d > bd || Math.abs(s.z - pos.z) > 400) continue;
      if (cam && cam.rotation) { const want = Math.atan2(s.y - cam.position.y, s.x - cam.position.x) * 180 / Math.PI; if (angle(want - cam.rotation.yaw) > CONE) continue; }
      bd = d; best = s;
    }
    cur = best;
    const k = best && view === null ? best.key : "";
    if (k === shown) return; shown = k;
    try { if (k) Hud.showPrompt(fkey(), "Browse " + best.name, best.x, best.y, best.z + 30); else Hud.hidePrompt(); } catch (e) { shown = ""; }
  }, 150);
  Key.bind("f", () => { if (cur && view === null) Events.emitServer("academy:shops:open", { shop: cur.key }); });

  function close() { if (view !== null) { try { Web.destroyView(view); } catch (e) {} view = null; ready = false; shown = ""; } }
  Events.on("academy:shops:show", (p) => {
    p = parse(p); if (!p) return;
    openShop = p.shop || "";
    if (view !== null) { if (ready) Web.emit(view, "shop:data", p); else queued = p; return; }
    try { Hud.hidePrompt(); } catch (e) {}
    queued = p;
    try { view = Web.createView(URL, { focus: true, zIndex: 60 }); } catch (e) { view = null; return; }
    const v = view;
    Web.on(v, "shop:ready", () => { ready = true; if (queued) { Web.emit(v, "shop:data", queued); queued = null; } });
    Web.on(v, "shop:buy", (c) => Events.emitServer("academy:shops:buy", { shop: openShop, item: c && c.item, qty: c && c.qty }));
    Web.on(v, "shop:use", (c) => Events.emitServer("academy:shops:use", { shop: openShop, item: c && c.item }));
    Web.on(v, "shop:close", () => close());
  });
  Events.on("academy:shops:aim", () => {
    let hit = null;
    try {
      const v = Camera.capture(), R = Math.PI / 180, pi = v.rotation.pitch * R, ya = v.rotation.yaw * R, s = v.position, L = 1200;
      hit = World.lineTrace(s, { x: s.x + Math.cos(pi) * Math.cos(ya) * L, y: s.y + Math.cos(pi) * Math.sin(ya) * L, z: s.z + Math.sin(pi) * L }, { channel: "camera" });
    } catch (e) {}
    Events.emitServer("academy:shops:aimed", hit ? { x: hit.location.x, y: hit.location.y, z: hit.location.z } : {});
  });
})();
