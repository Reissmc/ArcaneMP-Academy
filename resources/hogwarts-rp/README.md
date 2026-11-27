# Hogwarts RP resource bundle for ArcaneMP

This is one standalone resource ZIP for your existing ArcaneMP server. Keep the server runtime, whitelist bot, and unrelated resources. The ZIP extracts as `hogwarts-rp/` directly into `resources/`; it does not contain ArcaneMP binaries or proprietary game files.

## Included systems

- Custom transparent HUD: health, saved hunger, live four-slot spell loadout, server RP clock, current period, next period.
- TAB hold radial; release TAB to close. While held, press 1–6 to choose Spellbook, Floo, Inventory, Map, Character, or Ministry. P opens the player/house list; I opens inventory; M opens the map.
- Original house shield icons, player names tinted by house, online counts and native house-point totals.
- Persistent character name/age and appearance, character nametags, hidden server-side Sorting Hat house assignment, and a Sorting Hat NPC using the Great Hall coordinates from the existing server work.
- Remade staff Teaching panel with an online-player roster, character/account names, current granted spells, and individual spell grants. On join and after every grant, the resource unlocks only that player's recorded grants and explicitly relocks every standard spell not granted. There are no automatic starter spells. Staff can come from the existing `academy-ui/data/permissions.json` role file or the account lists in `config.json`.
- Server-side game inventory with JSON persistence, staff item grants, and a custom inventory view.
- Floo travel to configured native fast-travel IDs.
- Local map capture around the player's current area (not a complete custom world atlas).
- Great Hall seat anchoring via a nearby native Sit interaction; F stands the player. A server-side Great Hall check and cooldown govern the hunger restore.
- Scheduled Hogwarts Express service to Hogsmeade. Players explicitly board from the train panel; registered passengers are sent to the configured Hogwarts arrival point after the platform wait.
- Ministry docket: players file roleplay cases; staff review, resolve, or dismiss them.
- Configurable talking-character framework. The Sorting Hat speaks during its ceremony. Additional placed NPCs can be added to `npcs` in `config.json` with a valid allowed character id, measured coordinates, and dialogue lines.

## Before deployment

1. Set `adminAccounts` and `staffAccounts` in `config.json` to the ArcaneMP **account nicknames** that should administer the systems.
2. The train-station spawn is deliberately disabled: `spawn.enabled` is `false`. Measure the Overland train-platform coordinates on this specific map, then set `spawn.position`, `spawn.yaw`, and enable it. The pack does not guess a location.
3. Confirm the configured fast-travel IDs exist on the server's installed map/mod release. The shipped Great Hall and Hogsmeade IDs are common ArcaneMP IDs, but should be checked on the target build.
4. Set additional `npcs` positions in world centimetres. The framework can spawn only character models allowed by the server's installed ArcaneMP release.
5. Review `schedule`: it is an RP timetable driven by UTC clock time and `periodMinutes`, not a readout of the game's world clock.

## Install on the existing Ubuntu host

Upload `Hogwarts-RP-ArcaneMP-Resource.zip` to `/home/ubuntu/` using your chosen transfer method. In the Ubuntu console:

```bash
cd /opt/arcanemp/ArcaneMP-1.15.1/server-linux || exit 1
if [ -e resources/hogwarts-rp ]; then
  sudo cp -a resources/hogwarts-rp "resources/hogwarts-rp.backup-$(date +%Y%m%d-%H%M%S)"
fi
unzip -o /home/ubuntu/Hogwarts-RP-ArcaneMP-Resource.zip -d resources/
sudo chown -R arcanemp:arcanemp resources/hogwarts-rp
sudo python3 resources/hogwarts-rp/prepare-existing-resources.py
```

The helper backs up the manifests, then disables only the overlapping script entry points in `academy-ui`, `academy-radial`, and `academy-characters`. Their folders and data stay in place, so character and teaching records can be imported, and the existing management panel can still read character files. It does not touch `academy-whitelist`, `academy-management`, or other resources. If any helper line says `SKIP`, inspect that manifest before restart.

ArcaneMP discovers resource directories under `resources/` at startup. Restart the **ArcaneMP server process** after installing; there is no separate JavaScript process for this resource. Review the startup log for `[hogwarts-rp] Custom Hogwarts RP resource started.` and any errors before inviting players.

Open the custom interface with **P**, then choose **Teaching** in the staff navigation. Use this panel for spell grants. The older F7 Teaching panel remains part of `academy-management`; do not use its grant control with this resource, because it writes to a separate teaching file. The legacy management resource remains installed for lessons and Discord announcements.

## Important behavior and limits

- The resource hides the default HUD groups and locks the stock pause menu, map, inventory, collections, spell-edit screen and tool wheel while the client resource is active. It cannot permanently delete or alter the game's underlying assets. ArcaneMP releases these runtime locks when a player disconnects or the resource stops; the bundle re-applies them on the next world load.
- Health is read from the player's game. Hunger, roleplay character data, learned spells, case records, inventory snapshots, and house-point history are stored in the resource's JSON files. Back up `resources/hogwarts-rp/data/` before replacing files.
- Spell teaching is enforced by this resource's own client event. Legacy character/radial clients are disabled by the helper so they cannot reopen the full spell set. Only a server-side panel grant adds a standard spell to the saved list; all other standard locks are relocked on load and every grant.
- The custom map is a local capture around the player. A fixed whole-world map image would need a separately supplied, licensed image or map data.
- The train service controls the server's one shared Hogwarts Express. Boarding is an RP opt-in and the configured arrival uses native fast travel after the stop; it does not attach characters to train seats or script a cinematic cabin ride.
- The pack does not remove, replace, or edit files under `Phoenix/Mods`; it contains no game binaries, mod package, or third-party assets.

## Official API references used

- [ArcaneMP resources and manifests](https://docs.arcane.mp/guides/getting-started/first-resource/)
- [Events and client/server authority](https://docs.arcane.mp/guides/core-concepts/events/)
- [Web views](https://docs.arcane.mp/guides/user-interface/web-views/)
- [Keys and menus](https://docs.arcane.mp/guides/user-interface/keys-and-menus/)
- [HUD and nametags](https://docs.arcane.mp/guides/user-interface/hud-and-nametags/)
- [Inventory persistence](https://docs.arcane.mp/guides/players/inventory/)
- [Appearance and Creator API](https://docs.arcane.mp/guides/players/appearance/)
- [Spell progression and lessons](https://docs.arcane.mp/guides/players/progression/)
- [HousePoints](https://docs.arcane.mp/reference/server/variables/housepoints/)
- [Travel / Floo](https://docs.arcane.mp/guides/players/travel/)
- [Hogwarts Express](https://docs.arcane.mp/guides/world/hogwarts-express/)
- [Placed characters](https://docs.arcane.mp/guides/npcs-and-creatures/beasts-and-characters/)
