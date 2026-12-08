const URL = "fw://resources/hogwarts-rp/ui/index.html";
let view = null, focused = false, radial = false, mapImage = "";
let seated = false, nextMealAt = 0;
const hiddenGroups = [];
function applyDefaultControls(cfg) {
  try {
    if (cfg.hideDefaultHudGroups) {
      for (const group of Hud.groups()) if (Hud.hideGroup(group) && !hiddenGroups.includes(group)) hiddenGroups.push(group);
    } else {
      for (const group of hiddenGroups.splice(0)) Hud.showGroup(group);
    }
    Game.setToolWheelEnabled(!cfg.disableToolWheel);
    Game.setActionScreenEnabled(!cfg.disableActionScreen);
    Game.setPauseMenuEnabled(!cfg.disablePauseMenu);
    Game.setMenuPageEnabled("map", !(cfg.disableFastTravelMap));
    Game.setMenuPageEnabled("inventory", !cfg.disableDefaultInventory);
    Game.setMenuPageEnabled("collections", !cfg.disableDefaultGuideCollections);
  } catch (error) { console.log("[hogwarts-rp] default HUD controls", error); }
}

function emit(name, data) { try { Events.emitServer("hrp:" + name, data || {}); } catch (_) {} }
function showApp(section, focus) {
  if (!view) return;
  radial = section === "radial";
  focused = !!focus;
  Web.showView(view);
  Web.focusView(view, focused);
  Web.emit(view, "hrp:open", { section });
  emit("request");
}
function hideApp() {
  if (!view) return;
  focused = false; radial = false; Web.emit(view, "hrp:close-ui", {});
}
function mapCapture() {
  try {
    const p = LocalPlayer.getPosition();
    if (!p) return;
    MapCapture.capture({ name: "hogwarts-rp", x: p.x, y: p.y, z: p.z, yaw: 0, extent: 4500, size: 512 });
  } catch (error) { console.log("[hogwarts-rp] map capture failed", error); }
}

Events.on("browserDocumentReady", event => {
  console.log("[hogwarts-rp] WebView document ready: " + event.url);
  emit("diag", {type:"document-ready", url:event.url});
});
Events.on("browserLoadingFailed", event => {
  console.log("[hogwarts-rp] WebView load failed: " + JSON.stringify(event));
  emit("diag", {type:"loading-failed", detail:event.description, code:event.errorCode, url:event.url});
});
Events.on("browserConsoleMessage", event => {
  if (event.severity === "error") {
    console.log("[hogwarts-rp] WebView JS error: " + event.message);
    emit("diag", {type:"page-error", message:event.message, source:event.source, line:event.line});
  }
});

Events.on("worldReady", () => {
  applyDefaultControls({ hideDefaultHudGroups:false, disableToolWheel:false, disableActionScreen:false,
    disablePauseMenu:false, disableFastTravelMap:false, disableDefaultInventory:false, disableDefaultGuideCollections:false });
  if (!view) {
    view = Web.createView(URL, { visible: true, focus: false, zIndex: 9000 });
    Web.on(view, "hrp:ready", () => {
      showApp("character", true);
      emit("request");
    });
    Web.on(view, "hrp:close", hideApp);
    Web.on(view, "hrp:request", name => emit(name, {}));
    Web.on(view, "hrp:character", data => emit("character:create", data));
    Web.on(view, "hrp:sorting", () => {
      Events.emitServer("academy:sorting:start", {});
    });
    Web.on(view, "hrp:sorting:answer", data => {
      Events.emitServer("academy:sorting:answer", data || {});
    });
    Web.on(view, "hrp:floo", data => emit("floo", data));
    Web.on(view, "hrp:meal", () => emit("meal"));
    Web.on(view, "hrp:spell", data => emit("spell:grant", data));
    Web.on(view, "hrp:item", data => emit("inventory:grant", data));
    Web.on(view, "hrp:points", data => emit("points:change", data));
    Web.on(view, "hrp:case", data => emit("case:file", data));
    Web.on(view, "hrp:case:update", data => emit("case:update", data));
    Web.on(view, "hrp:admin:sort", data => emit("admin:sort", data));
    Web.on(view, "hrp:map", mapCapture);
    Web.on(view, "hrp:train", () => emit("train:board"));
    Web.on(view, "hrp:creator:open", () => {
      try {
        if (!Creator.begin()) return Game.notify("Another resource is using the character creator.");
        const schema = Creator.getSchema();
        Web.emit(view, "hrp:creator-schema", { categories: schema && schema.categories || {}, state: Creator.getState() });
      } catch (error) { Game.notify("Character creator unavailable: " + error.message); }
    });
    Web.on(view, "hrp:creator:patch", patch => { try { Creator.applyPatch(patch); } catch (error) { Game.notify("Appearance option was rejected."); } });
    Web.on(view, "hrp:creator:commit", () => { try { Creator.commit(); Web.emit(view, "hrp:creator-finished", { saved: true }); } catch (_) {} });
    Web.on(view, "hrp:creator:cancel", () => { try { Creator.cancel(); Web.emit(view, "hrp:creator-finished", { saved: false }); } catch (_) {} });
  }
});

let sceneState = null;

function sortingPayload(payload) {
  try { return typeof payload === "string" ? JSON.parse(payload) : payload; }
  catch (_) { return null; }
}
Events.on("hogwarts-rp:sorting-question", payload => {
  if (!view) return;
  Web.showView(view);
  Web.focusView(view, true);
  Web.emit(view, "hrp:sorting-question", sortingPayload(payload));
});
Events.on("hogwarts-rp:sorting-completed", payload => {
  if (!view) return;
  Web.showView(view);
  Web.focusView(view, true);
  Web.emit(view, "hrp:sorting-completed", sortingPayload(payload));
});
Events.on("hogwarts-rp:sorting-result", payload => {
  if (!view) return;
  Web.showView(view);
  Web.focusView(view, true);
  Web.emit(view, "hrp:sorting-result", sortingPayload(payload));
});

Events.on("hrp:state", payload => { sceneState = payload; if (payload && payload.defaults) applyDefaultControls(payload.defaults); if (view) Web.emit(view, "hrp:state", payload); });
Events.on("hrp:players", payload => { if (view) Web.emit(view, "hrp:players", payload); });
Events.on("hrp:notice", payload => { if (view) Web.emit(view, "hrp:notice", payload); });
Events.on("hrp:points", payload => { if (view) Web.emit(view, "hrp:points", payload); });
Events.on("mapCaptured", result => {
  if (!result || result.name !== "hogwarts-rp" || !result.ok) return;
  try { mapImage = MapCapture.lastImage(); if (view) Web.emit(view, "hrp:map-image", mapImage); } catch (_) {}
});
Events.on("hogwarts-rp:spell-policy", policy => { try { __xsLast = policy; __xsApply(); } catch (error) { console.log("[hogwarts-rp] spell policy failed", error); } });
Events.on("creatorChanged", current => { if (view && Creator.isActive()) Web.emit(view, "hrp:creator-state", current); });

Key.bind("tab", "both", (_, state) => {
  if (state === "down") showApp("radial", false);
  else if (radial) hideApp();
});
Key.bind("p", () => showApp("players", true));
Key.bind("i", () => showApp("inventory", true));
Key.bind("m", () => showApp("map", true));
Key.bind("escape", () => { if (focused) hideApp(); });
for (const [key, page] of [["1","spellbook"],["2","floo"],["3","inventory"],["4","map"],["5","character"],["6","ministry"]]) {
  Key.bind(key, () => { if (radial) showApp(page, true); });
}
Key.bind("f", "both", (_, state) => {
  if (state !== "down") return;
  if (seated) { seated = false; LocalPlayer.releaseAnchor(); LocalPlayer.stopEmote(); return; }
  const p = LocalPlayer.getPosition(); if (!p) return;
  const hat = sceneState && sceneState.sortingHatPosition;
  if (hat && Math.hypot(p.x-hat.x,p.y-hat.y,p.z-hat.z) < 450) { Events.emitServer("academy:sorting:start", {}); return; }
  const npc = (sceneState && sceneState.npcs || []).find(n => n.position && Math.hypot(p.x-n.position.x,p.y-n.position.y,p.z-n.position.z) < (Number(n.radius)||300));
  if (npc) emit("npc:talk", { key:npc.key });
});

Events.on("objectInteracted", interaction => {
  try {
    if (seated || LocalPlayer.getAnchor() || !interaction || !interaction.levelObject) return;
    const sit = LevelObjects.interactions({ radius: 400, enabled: true }).find(item => item.key === interaction.levelObject && /sit/i.test(String(item.action || "")));
    if (!sit) return;
    const point = sit.position || interaction.position;
    if (!point || !LocalPlayer.anchor({ x: point.x, y: point.y, z: point.z, yaw: LocalPlayer.getRotation()?.yaw || 0, camera: false })) return;
    seated = true; nextMealAt = 0;
    Game.notify("Seated. Press F to stand; meals arrive while seated in the Great Hall.");
  } catch (error) { console.log("[hogwarts-rp] seating interaction failed", error); }
});
Events.on("anchorReleased", () => { if (seated) { seated = false; LocalPlayer.stopEmote(); } });
setInterval(() => {
  if (!seated || Date.now() < nextMealAt) return;
  nextMealAt = Date.now() + 8000; emit("meal");
}, 500);
let promptTarget = "";
setInterval(() => {
  const p = LocalPlayer.getPosition(), s = sceneState;
  if (!p || !s) return;
  const hat = s.sortingHatPosition;
  let candidate = hat && Math.hypot(p.x-hat.x,p.y-hat.y,p.z-hat.z) < 350 ? { key:"sorting-hat", position:hat, label:"The Sorting Hat" } : null;
  if (!candidate) candidate = (s.npcs||[]).find(n => n.position && Math.hypot(p.x-n.position.x,p.y-n.position.y,p.z-n.position.z) < (Number(n.radius)||300));
  if (!candidate) { if (promptTarget) Hud.hidePrompt(); promptTarget=""; return; }
  const target = candidate.key || candidate.label;
  if (target !== promptTarget) { Hud.showPrompt(Key.getLabel("f"), candidate.label || "Speak", candidate.position.x,candidate.position.y,candidate.position.z+100); promptTarget=target; }
}, 250);

setInterval(() => {
  if (!view) return;
  const health = LocalPlayer.stateInfo.getHealth(), max = LocalPlayer.stateInfo.getMaxHealth();
  Web.emit(view, "hrp:health", { health: health || 0, maxHealth: max || 100 });
  try {
    const index = Spells.currentLoadout(), loadout = index === null ? null : Spells.loadout(index);
    if (loadout) Web.emit(view, "hrp:spell-slots", loadout.slots || []);
  } catch (_) {}
}, 1000);

// ===== INCSPELL_V1: extra spells other resources grant (e.g. Incarcerous for staff + prefects) =====
var __xsLast = null, __xsGrant = {}, __xsRevoke = {}, __xsSig = "";
function __xsApply() {
    if (!__xsLast) return;
    const g = [].concat(...Object.values(__xsGrant)), r = [].concat(...Object.values(__xsRevoke));
    const unlocked = [...new Set([...(__xsLast.unlocked || []).filter(x => !r.includes(x)), ...g])];
    const revoked = [...new Set([...(__xsLast.revoked || []).filter(x => !g.includes(x)), ...r])];
    try { Spells.setPolicy(unlocked, __xsLast.spellSets || 1, revoked); } catch (error) { console.log("[hogwarts-rp] spell policy: " + (error && error.message || error)); }
}
Events.on("academy:spells:extra", raw => {
    let d = raw; try { if (typeof raw === "string") d = JSON.parse(raw); } catch (_) { return; }
    if (!d || !d.from) return;
    const sig = JSON.stringify(d); if (sig === __xsSig) return; __xsSig = sig;
    __xsGrant[d.from] = d.grant || []; __xsRevoke[d.from] = d.revoke || [];
    __xsApply();
});
// ===== /INCSPELL_V1 =====
