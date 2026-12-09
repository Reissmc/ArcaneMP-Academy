// academy-clock: keeps the world clock (and so the HUD schedule, curfew, meals and sky) on real time.
//
// MODE = "real"  -> follow real time in TIME_ZONE
// MODE = number  -> in-game minutes per real second (1 = 24-minute days, 0.5 = 48-minute days, ...)
const MODE = "flex";   // FLEXCLOCK_V1: every timetable block lasts 30 real minutes (the whole night, 23:30-06:30, is one block)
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
} else if (MODE === "flex") {
    // FLEXCLOCK_V1: block starts (in-game minutes) - keep in step with the timetable (academy-menu TT_ROWS / academy-management weekdays)
    const STARTS = [390,420,480,510,540,570,600,630,660,690,720,750,780,810,840,870,900,930,960,990,1020,1050,1080,1140,1170,1200,1230,1260,1290,1320,1350,1380,1410];
    const REAL_MIN = 30;
    const blockAt = (m) => {
        if (m >= 1410) return [1410, 1440 + 390];
        if (m < 390) return [-30, 390];
        let i = 0; while (i + 1 < STARTS.length && STARTS[i + 1] <= m) i++;
        return [STARTS[i], STARTS[i + 1]];
    };
    let rate = null;
    const tick = () => {
        const m = (Number(World.hour) || 0) * 60 + (Number(World.minute) || 0) + (Number(World.second) || 0) / 60;
        const b = blockAt(m), r = (b[1] - b[0]) / (REAL_MIN * 60);   // in-game minutes per real second
        if (rate === null || Math.abs(r - rate) > 1e-9) { rate = r; try { World.setTimeScale(r); } catch (e) { console.error("[academy-clock] setTimeScale:", e.message); } }
    };
    setTimeout(tick, 1500); setInterval(tick, 2000);
    console.log("[academy-clock] Flexible clock: every period lasts " + REAL_MIN + " real minutes.");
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
