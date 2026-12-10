// academy-holster server: notes which HUD groups the holster hides (once), for checking.
"use strict";
let logged = false;
Events.onClient("academy:holster:groups", (player, raw) => {
    if (logged) return; logged = true;
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) {}
    console.log("[academy-holster] HUD groups: " + JSON.stringify((d && d.all) || []).slice(0, 3000));
    console.log("[academy-holster] hidden while holstered: " + JSON.stringify((d && d.hidden) || []));
});
Events.onClient("academy:holster:state", () => {});
Events.onClient("academy:holster:nopolicy", (p) => console.log("[academy-holster] " + p.nickname + " holstered before their spell list arrived, so spells were not locked that time."));
console.log("[academy-holster] Ready: H holsters or draws the wand.");
