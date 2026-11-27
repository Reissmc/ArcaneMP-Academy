const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const MAX_PAGES = 100;
const MAX_TITLE = 70;
const MAX_TEXT = 12000;

function accountKey(player) {
    return String(player.nickname || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "");
}

function notebookFile(player) {
    const key = accountKey(player);
    if (!key) return null;
    return path.join(DATA_DIR, key + ".json");
}

function readNotebook(player) {
    const file = notebookFile(player);
    if (!file) throw new Error("Invalid player nickname");

    try {
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        return Array.isArray(data.pages) ? data.pages : [];
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

function send(player, event, value) {
    player.emit(event, JSON.stringify(value));
}

function cleanPages(raw) {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || !Array.isArray(parsed.pages)) {
        throw new Error("Invalid notebook data");
    }
    if (parsed.pages.length > MAX_PAGES) {
        throw new Error("Notebook page limit reached");
    }

    const seen = new Set();
    const pages = [];

    for (const item of parsed.pages) {
        if (!item || typeof item !== "object") continue;

        let id = String(item.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const title = String(item.title || "Untitled page").slice(0, MAX_TITLE);
        const text = String(item.text || "").slice(0, MAX_TEXT);
        pages.push({ id, title, text });
    }

    if (!pages.length) {
        pages.push({ id: "page-1", title: "First page", text: "" });
    }

    return pages;
}

Events.onClient("academy:notebook:request", player => {
    try {
        send(player, "academy:notebook:data", { pages: readNotebook(player) });
    } catch (error) {
        console.error("[academy-radial] Notebook load failed:", error);
        send(player, "academy:notebook:error", { message: "Notebook could not be loaded" });
    }
});

Events.onClient("academy:notebook:save", (player, raw) => {
    try {
        const file = notebookFile(player);
        if (!file) throw new Error("Invalid player nickname");

        const pages = cleanPages(raw);
        fs.mkdirSync(DATA_DIR, { recursive: true });

        const temp = file + ".tmp";
        fs.writeFileSync(temp, JSON.stringify({ pages }, null, 2), "utf8");
        fs.renameSync(temp, file);

        send(player, "academy:notebook:saved", { success: true });
    } catch (error) {
        console.error("[academy-radial] Notebook save failed:", error);
        send(player, "academy:notebook:error", { message: "Notebook could not be saved" });
    }
});

console.log("[academy-radial] Notebook persistence handlers loaded.");
