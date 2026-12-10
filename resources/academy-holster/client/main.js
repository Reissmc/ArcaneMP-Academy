// academy-holster: press H to holster or draw your wand.
// Holstered: the wand is put away, the spell slots are hidden and no spell can be cast (not even the left-click cast).
// Drawn again: your spells and every spell slot come back exactly as they were.
(function () {
  const ALL = ["Spell_Accio","Spell_Alohomora","Spell_Alohomora_L2","Spell_Alohomora_L3","Spell_ArrestoMomentum","Spell_AvadaKedavra","Spell_Confringo","Spell_Conjuration",
    "Spell_Crucio","Spell_Depulso","Spell_Descendo","Spell_Diffindo","Spell_Disillusionment","Spell_Expelliarmus","Spell_Expulso","Spell_Flipendo","Spell_Glacius","Spell_Imperius","Spell_Incendio",
    "Spell_Levioso","Spell_Lumos","Spell_Oppugno","Spell_Petrificus","Spell_Protego","Spell_Reparo","Spell_Revelio","Spell_Stupefy","Spell_Transformation",
    "Spell_TransformationOverland","Spell_Vanishment","Spell_FiendFyre","Spell_Wingardium"];
  let holstered = false, groups = null, said = false, policy = null, saved = null, savedSet = null, busy = false;
  const parse = (p) => { try { return typeof p === "string" ? JSON.parse(p) : p; } catch (_) { return null; } };
  // remember the spells the server gives us, so they can be handed back
  Events.on("hogwarts-rp:spell-policy", (p) => { p = parse(p); if (!p) return; policy = p; if (holstered) setTimeout(lockAll, 400); });
  function spellGroups() {
    if (groups) return groups;
    let all = []; try { all = Hud.groups() || []; } catch (e) {}
    if (!all.length) return [];
    groups = all.filter(g => /spell|ability|abilities|quickslot|combat|tool(wheel|bar)?|loadout/i.test(g) && !/map|compass|subtitle|objective|health/i.test(g));
    if (!said) { said = true; try { Events.emitServer("academy:holster:groups", JSON.stringify({ all, hidden: groups })); } catch (_) {} }
    return groups;
  }
  const slotName = (e) => typeof e === "string" ? e : e ? (e.spellName || e.spell || e.name || null) : null;
  function saveSlots() {
    const out = [];
    for (let i = 0; i < 4; i++) {
      let l = null; try { l = Spells.loadout(i); } catch (_) {}
      const s = l && (l.slots || l.spells || l.assignments);
      out.push(Array.isArray(s) ? s.map(slotName) : null);
    }
    saved = out; try { savedSet = Spells.currentLoadout(); } catch (_) { savedSet = null; }
  }
  function restoreSlots() {
    if (!saved) return;
    saved.forEach((slots, li) => { if (!slots) return; slots.forEach((name, si) => { if (name) { try { Spells.setLoadoutSlot(si, name, li, false); } catch (_) {} } }); });
    if (savedSet != null) { try { Spells.setCurrentLoadout(savedSet); } catch (_) {} }
  }
  function lockAll() {
    const every = [...new Set([...ALL, ...((policy && policy.unlocked) || [])])];
    try { Spells.setPolicy([], (policy && policy.spellSets) || 1, every); } catch (e) {}
  }
  function unlockAgain() {
    if (!policy) return;   // never locked without a policy to give back
    try { Spells.setPolicy(policy.unlocked || [], policy.spellSets || 1, policy.revoked || []); } catch (e) {}
    setTimeout(restoreSlots, 400); setTimeout(restoreSlots, 1500);
  }
  function hud() { for (const n of spellGroups()) { try { holstered ? Hud.hideGroup(n) : Hud.showGroup(n); } catch (_) {} } }
  function toggle() {
    if (busy) return; busy = true; setTimeout(() => busy = false, 800);
    holstered = !holstered;
    if (holstered) { saveSlots(); if (policy) lockAll(); else { try { Events.emitServer("academy:holster:nopolicy", "{}"); } catch (_) {} } try { LocalPlayer.wand.unequip(); } catch (_) {} }
    else { try { LocalPlayer.wand.equip(); } catch (_) {} unlockAgain(); }
    hud();
    try { Events.emitServer("academy:holster:state", JSON.stringify({ holstered })); } catch (_) {}
  }
  Key.bind("h", toggle);
  // keep it put away after a respawn, travel or a cutscene
  setInterval(() => {
    if (!holstered) return;
    try { if (LocalPlayer.wand.isEquipped() === true) { LocalPlayer.wand.unequip(); hud(); } } catch (_) {}
  }, 3000);
})();
