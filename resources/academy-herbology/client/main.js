// academy-herbology client: reports greenhouse pots and forwards what the player does at them.
(function () {
  const sent = new Set();
  setInterval(() => {
    let plots; try { plots = Herbology.plots(); } catch (e) { return; }
    const out = [];
    for (const q of plots || []) {
      if (q.template || q.state !== null || !Number.isFinite(q.x) || !/Greenhouse/i.test(q.path || "")) continue;
      const key = Math.round(q.x) + "," + Math.round(q.y) + "," + Math.round(q.z);
      if (sent.has(key)) continue;
      sent.add(key); setTimeout(() => sent.delete(key), 30000);
      out.push({ x: q.x, y: q.y, z: q.z, dbId: q.dbId, plotUid: q.plotUid, path: q.path });
    }
    if (out.length) Events.emitServer("academy:herb:seen", { plots: out });
  }, 4000);
  Events.on("herbInput", (j) => {
    let p = j; try { if (typeof j === "string") p = JSON.parse(j); } catch (e) { return; }
    if (p && p.plotUid != null) Events.emitServer("academy:herb:input", { action: p.action, plotUid: Number(p.plotUid), plantId: p.plantId, fertilizerId: p.fertilizerId, state: p.state });
  });
})();
