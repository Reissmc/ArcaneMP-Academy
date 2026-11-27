#!/usr/bin/env python3
"""Back up and disable legacy client/server entry points this resource replaces."""
import json
import shutil
from datetime import datetime
from pathlib import Path

resources = Path(__file__).resolve().parent.parent
targets = {
    "academy-ui": ("clientScripts",),
    "academy-radial": ("clientScripts",),
    "academy-characters": ("clientScripts", "serverScripts"),
}
stamp = datetime.now().strftime("%Y%m%d-%H%M%S")

for name, fields in targets.items():
    manifest = resources / name / "package.json"
    if not manifest.exists():
        print(f"SKIP {name}: no package.json")
        continue

    data = json.loads(manifest.read_text(encoding="utf-8"))
    mafia = data.get("mafiahub")
    if not isinstance(mafia, dict):
        print(f"SKIP {name}: no mafiahub manifest; inspect it manually")
        continue

    changed = [field for field in fields if isinstance(mafia.get(field), list) and mafia[field]]
    if not changed:
        print(f"OK {name}: requested scripts already empty or absent")
        continue

    backup = manifest.with_name(f"package.json.bak-hogwarts-rp-{stamp}")
    shutil.copy2(manifest, backup)
    for field in changed:
        mafia[field] = []
    manifest.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"UPDATED {name}: disabled {', '.join(changed)}; backup {backup.name}")

print("Legacy data directories are left in place. academy-whitelist and academy-management are untouched.")
