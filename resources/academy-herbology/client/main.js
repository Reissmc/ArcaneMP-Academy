// academy-herbology v2 client: [F] prompt on pots, seed picker.
(function () {
  const PICKER = "fw://resources/academy-herbology/ui/picker.html";
  let plots = [], cur = null, shown = "", view = null;
  Events.on("academy:herb:plots", (p) => { try { if (typeof p === "string") p = JSON.parse(p); } catch (e) {} if (p && Array.isArray(p.plots)) plots = p.plots; });
  setTimeout(() => Events.emitServer("academy:herb:sync", {}), 5000);
  setInterval(() => { if (!plots.length) Events.emitServer("academy:herb:sync", {}); }, 60000);

  setInterval(() => {
    let pos; try { pos = LocalPlayer.getPosition(); } catch (e) {} if (!pos) return;
    let best = null, bd = 260;
    for (const q of plots) { const d = Math.hypot(q.x - pos.x, q.y - pos.y); if (d < bd && Math.abs(q.z - pos.z) < 300) { bd = d; best = q; } }
    cur = best;
    const label = !best ? "" : !best.plant ? "Plant a seed" : best.ready ? "Harvest " + best.plant : best.plant + " growing " + best.pct + "%";
    const key = best ? best.uid + "|" + label : "";
    if (key === shown) return; shown = key;
    try { if (best && view === null) Hud.showPrompt(Key.getLabel("f"), label, best.x, best.y, best.z + 40); else Hud.hidePrompt(); } catch (e) {}
  }, 200);

  Key.bind("f", () => { if (cur && view === null) Events.emitServer("academy:herb:use", { uid: cur.uid }); });

  const close = () => { if (view !== null) { try { Web.destroyView(view); } catch (e) {} view = null; shown = ""; } };
  Events.on("academy:herb:pick", (p) => {
    try { if (typeof p === "string") p = JSON.parse(p); } catch (e) { return; }
    if (view !== null) return;
    try { Hud.hidePrompt(); } catch (e) {}
    const v = Web.createView(PICKER, { focus: true, zIndex: 50 }); view = v;
    Web.on(v, "herb:ready", () => Web.emit(v, "herb:seeds", p.seeds));
    Web.on(v, "herb:choose", (c) => { Events.emitServer("academy:herb:plant", { uid: p.uid, seed: c && c.seed }); close(); });
    Web.on(v, "herb:close", () => close());
  });

  Events.on("academy:herb:aim", () => {
    let hit = null;
    try {
      const v = Camera.capture(), R = Math.PI / 180, pi = v.rotation.pitch * R, ya = v.rotation.yaw * R, s = v.position, L = 1500;
      hit = World.lineTrace(s, { x: s.x + Math.cos(pi) * Math.cos(ya) * L, y: s.y + Math.cos(pi) * Math.sin(ya) * L, z: s.z + Math.sin(pi) * L }, { channel: "camera", complex: true });
    } catch (e) {}
    Events.emitServer("academy:herb:aimed", hit ? { x: hit.location.x, y: hit.location.y, z: hit.location.z } : {});
  });
})();
