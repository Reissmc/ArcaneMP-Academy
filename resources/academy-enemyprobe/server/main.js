// Temporary: /enemyprobe (stand near enemies) lists what each enemy and camp lets the server change.
const names = (o) => { try { const k = new Set(); let p = o; while (p && p !== Object.prototype) { Object.getOwnPropertyNames(p).forEach(x => k.add(x)); p = Object.getPrototypeOf(p); } return [...k].filter(x => x !== "constructor").sort(); } catch (_) { return []; } };
const r = (f) => { try { const v = f(); return v === undefined ? "ok" : JSON.stringify(v).slice(0, 200); } catch (e) { return "ERR " + String(e.message || e).slice(0, 160); } };
Events.on("chatCommand", (player, message, command) => {
    if (String(command).toLowerCase() !== "enemyprobe") return;
    const out = [];
    let npcs = []; try { npcs = NPCManager.getAll() || []; } catch (e) { out.push("NPCManager ERR " + e.message); }
    out.push("Enemies alive: " + npcs.length);
    if (npcs[0]) {
        const n = npcs[0], keys = names(n);
        out.push("Enemy has: " + keys.join(", "));
        for (const k of keys) if (typeof n[k] !== "function") out.push("  " + k + " = " + r(() => n[k]));
        for (const k of keys) if (typeof n[k] === "function" && /^(get|level|health|max|state|info|stats|difficulty)/i.test(k)) out.push("  " + k + "() = " + r(() => n[k]()));
    }
    let camps = []; try { camps = Camps.getAll() || []; } catch (e) { out.push("Camps ERR " + e.message); }
    out.push("Camps: " + camps.length + " | first: " + r(() => camps[0]) + " | respawnSeconds: " + r(() => Camps.respawnSeconds()));
    out.push("setSpellDamage(): " + r(() => Pvp.setSpellDamage()) + " | getRules(): " + r(() => Pvp.getRules()));
    out.push("NPC defaults: " + r(() => NPC.getDefaultRewardPolicy()));
    for (const l of out) { console.log("[enemyprobe] " + l.slice(0, 1500)); try { player.sendChat("[Probe] " + l.slice(0, 300)); } catch (_) {} }
});
console.log("[enemyprobe] Ready: /enemyprobe");
