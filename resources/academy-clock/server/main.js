// academy-clock: keeps the world clock (and so the HUD schedule, curfew, meals and sky) on real time.
//
// MODE = "real"  -> follow real time in TIME_ZONE
// MODE = number  -> in-game minutes per real second (1 = 24-minute days, 0.5 = 48-minute days, ...)
const MODE = 1 / 15;   // 4 in-game days per real day (6 real hours per in-game day)   // 4-hour days
const TIME_ZONE = "Europe/London";

function realNow() {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    }).formatToParts(new Date());
    const get = (type) => Number((parts.find(p => p.type === type) || {}).value) || 0;
    return { hour: get("hour") % 24, minute: get("minute"), second: get("second") };
}

function syncToRealTime() {
    const t = realNow();
    World.setTime(t.hour, t.minute, t.second);
}

if (MODE === "real") {
    // Run at real speed (1/60 in-game minute per second); if fractions aren't accepted, freeze and step instead.
    const smooth = World.setTimeScale(1 / 60) !== false && Math.abs(Number(World.timeScale) - 1 / 60) < 0.001;
    if (!smooth) World.setTimeScale(0);
    syncToRealTime();
    setInterval(syncToRealTime, smooth ? 60000 : 15000);
    const t = realNow();
    console.log("[academy-clock] World clock locked to " + TIME_ZONE + " time (" +
        String(t.hour).padStart(2, "0") + ":" + String(t.minute).padStart(2, "0") + ", " + (smooth ? "smooth" : "stepped") + ").");
} else {
    World.setTimeScale(Number(MODE));
    console.log("[academy-clock] World time scale set to " + MODE + " in-game minutes per second.");
}

// ===== SAVE THE CLOCK ACROSS RESTARTS =====
// The game always boots at 11:00 on 12 June, so we save the time and date every 10s and put them back on start.
if (MODE !== "real") {
    const fs = require("fs");
    const path = require("path");
    const CLOCK_FILE = typeof __dirname === "string"
        ? path.join(__dirname, "..", "data", "clock.json")
        : "/opt/arcanemp/ArcaneMP-1.15.1/server-linux/resources/academy-clock/data/clock.json";

    try {
        const saved = JSON.parse(fs.readFileSync(CLOCK_FILE, "utf8"));
        if (saved && Number.isFinite(saved.hour)) {
            if (Number.isFinite(saved.day) && Number.isFinite(saved.month)) World.setDate(saved.day, saved.month, Number(saved.year) || 0);
            World.setTime(saved.hour, saved.minute || 0, saved.second || 0);
            console.log("[academy-clock] Restored clock to " + String(saved.hour).padStart(2, "0") + ":" +
                String(saved.minute || 0).padStart(2, "0") + " on " + saved.day + "/" + saved.month + "/" + saved.year + ".");
        }
    } catch (error) {
        if (error.code !== "ENOENT") console.error("[academy-clock] Could not read saved clock:", error.message);
    }

    setInterval(() => {
        try {
            const data = {
                hour: Number(World.hour), minute: Number(World.minute), second: Number(World.second),
                day: Number(World.day), month: Number(World.month), year: Number(World.year), savedAt: new Date().toISOString(),
            };
            if (!Number.isFinite(data.hour)) return;
            fs.mkdirSync(path.dirname(CLOCK_FILE), { recursive: true });
            fs.writeFileSync(CLOCK_FILE + ".tmp", JSON.stringify(data));
            fs.renameSync(CLOCK_FILE + ".tmp", CLOCK_FILE);
        } catch (error) {
            console.error("[academy-clock] Could not save clock:", error.message);
        }
    }, 10000);
}
