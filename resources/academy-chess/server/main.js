// academy-chess: Wizard's Chess. Rules engine first, then tables and games.
// Small, complete chess rules engine. Squares 0..63, a8 = 0 ... h1 = 63. Pieces: "wP","bK", ... or null.
"use strict";
const FILES = "abcdefgh";
const sq = (name) => (8 - Number(name[1])) * 8 + FILES.indexOf(name[0]);
const nameOf = (i) => FILES[i % 8] + (8 - Math.floor(i / 8));
function initial() {
    const b = new Array(64).fill(null), back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
    for (let f = 0; f < 8; f++) { b[f] = "b" + back[f]; b[8 + f] = "bP"; b[48 + f] = "wP"; b[56 + f] = "w" + back[f]; }
    return { board: b, turn: "w", castling: "KQkq", ep: -1, half: 0, full: 1 };
}
function fromFEN(fen) {
    const [pos, turn, cast, ep, half, full] = fen.split(" ");
    const b = []; for (const ch of pos) { if (ch === "/") continue; if (/\d/.test(ch)) { for (let i = 0; i < +ch; i++) b.push(null); } else b.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase()); }
    return { board: b, turn, castling: cast === "-" ? "" : cast, ep: ep === "-" ? -1 : sq(ep), half: +half || 0, full: +full || 1 };
}
const clone = (s) => ({ board: s.board.slice(), turn: s.turn, castling: s.castling, ep: s.ep, half: s.half, full: s.full });
const rc = (i) => [Math.floor(i / 8), i % 8];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
function attacked(s, i, by) {
    const b = s.board, [r, c] = rc(i);
    const pr = by === "w" ? r + 1 : r - 1;   // pawn of colour `by` attacking i sits one rank "behind"
    for (const dc of [-1, 1]) if (on(pr, c + dc) && b[pr * 8 + c + dc] === by + "P") return true;
    for (const [dr, dc] of KN) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === by + "N") return true;
    for (const [dr, dc] of KG) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === by + "K") return true;
    for (const [dirs, kinds] of [[DIAG, "BQ"], [ORTH, "RQ"]]) for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (on(rr, cc)) { const p = b[rr * 8 + cc]; if (p) { if (p[0] === by && kinds.includes(p[1])) return true; break; } rr += dr; cc += dc; }
    }
    return false;
}
const kingSq = (s, col) => s.board.indexOf(col + "K");
const inCheck = (s, col) => attacked(s, kingSq(s, col), col === "w" ? "b" : "w");
function pseudo(s) {
    const b = s.board, me = s.turn, op = me === "w" ? "b" : "w", out = [];
    const add = (f, t, extra) => out.push(Object.assign({ from: f, to: t }, extra || {}));
    for (let i = 0; i < 64; i++) {
        const p = b[i]; if (!p || p[0] !== me) continue;
        const [r, c] = rc(i), k = p[1];
        if (k === "P") {
            const d = me === "w" ? -1 : 1, start = me === "w" ? 6 : 1, last = me === "w" ? 0 : 7;
            const push = (f, t, ex) => { if (Math.floor(t / 8) === last) for (const pr of "QRBN") add(f, t, Object.assign({ promo: pr }, ex)); else add(f, t, ex); };
            if (on(r + d, c) && !b[(r + d) * 8 + c]) {
                push(i, (r + d) * 8 + c);
                if (r === start && !b[(r + 2 * d) * 8 + c]) add(i, (r + 2 * d) * 8 + c, { double: true });
            }
            for (const dc of [-1, 1]) {
                if (!on(r + d, c + dc)) continue; const t = (r + d) * 8 + c + dc;
                if (b[t] && b[t][0] === op) push(i, t);
                else if (t === s.ep) add(i, t, { enpassant: true });
            }
        } else if (k === "N" || k === "K") {
            for (const [dr, dc] of (k === "N" ? KN : KG)) {
                if (!on(r + dr, c + dc)) continue; const t = (r + dr) * 8 + c + dc;
                if (!b[t] || b[t][0] === op) add(i, t);
            }
            if (k === "K") {
                const home = me === "w" ? 60 : 4;
                if (i === home && !inCheck(s, me)) {
                    const ks = me === "w" ? "K" : "k", qs = me === "w" ? "Q" : "q";
                    if (s.castling.includes(ks) && !b[i + 1] && !b[i + 2] && b[i + 3] === me + "R" && !attacked(s, i + 1, op) && !attacked(s, i + 2, op)) add(i, i + 2, { castle: "K" });
                    if (s.castling.includes(qs) && !b[i - 1] && !b[i - 2] && !b[i - 3] && b[i - 4] === me + "R" && !attacked(s, i - 1, op) && !attacked(s, i - 2, op)) add(i, i - 2, { castle: "Q" });
                }
            }
        } else {
            const dirs = k === "B" ? DIAG : k === "R" ? ORTH : DIAG.concat(ORTH);
            for (const [dr, dc] of dirs) {
                let rr = r + dr, cc = c + dc;
                while (on(rr, cc)) { const t = rr * 8 + cc; if (b[t]) { if (b[t][0] === op) add(i, t); break; } add(i, t); rr += dr; cc += dc; }
            }
        }
    }
    return out;
}
function apply(s, m) {
    const n = clone(s), b = n.board, p = b[m.from], me = s.turn;
    let captured = b[m.to];
    if (m.enpassant) { const cap = m.to + (me === "w" ? 8 : -8); captured = b[cap]; b[cap] = null; }
    b[m.to] = m.promo ? me + m.promo : p; b[m.from] = null;
    if (m.castle === "K") { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; }
    if (m.castle === "Q") { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; }
    let cr = n.castling;
    const strip = (chars) => { for (const ch of chars) cr = cr.replace(ch, ""); };
    if (p[1] === "K") strip(me === "w" ? "KQ" : "kq");
    for (const [i, ch] of [[63, "K"], [56, "Q"], [7, "k"], [0, "q"]]) if (m.from === i || m.to === i) strip(ch);
    n.castling = cr;
    n.ep = m.double ? (m.from + m.to) / 2 : -1;
    n.half = (p[1] === "P" || captured) ? 0 : s.half + 1;
    if (me === "b") n.full = s.full + 1;
    n.turn = me === "w" ? "b" : "w";
    return { state: n, captured };
}
function legal(s) { return pseudo(s).filter(m => !inCheck(apply(s, m).state, s.turn)); }
function status(s, history) {
    const moves = legal(s);
    if (!moves.length) return inCheck(s, s.turn) ? { over: true, result: s.turn === "w" ? "black" : "white", reason: "checkmate" } : { over: true, result: "draw", reason: "stalemate" };
    if (s.half >= 100) return { over: true, result: "draw", reason: "fifty-move rule" };
    const left = s.board.filter(Boolean).map(p => p[1]).sort().join("");
    if (["KK", "BKK", "KKN"].includes(left)) return { over: true, result: "draw", reason: "insufficient material" };
    if (history) { const key = posKey(s); if (history.filter(h => h === key).length >= 3) return { over: true, result: "draw", reason: "threefold repetition" }; }
    return { over: false, check: inCheck(s, s.turn) };
}
const posKey = (s) => s.board.map(p => p || "-").join("") + s.turn + s.castling + s.ep;
function perft(s, d) { if (d === 0) return 1; let n = 0; for (const m of legal(s)) n += perft(apply(s, m).state, d - 1); return n; }

// ===================== academy-chess: Wizard's Chess tables =====================
const fs = require("fs");
const path = require("path");
const DATA = path.join(__dirname, "..", "data");
const TABLES_FILE = path.join(DATA, "tables.json");
const RES = path.join(__dirname, "..", "..");
const UI_DATA = path.join(RES, "academy-ui", "data");
const CHAR_DIR = path.join(RES, "academy-characters", "server", "data");
const OWNER = "reiss1892";
const REACH_CM = 450;         // how close you must be to a table to use it
const WATCH_CM = 1500;        // spectators further than this stop getting updates

const key = (n) => String(n || "").trim().toLowerCase();
function readJson(f, fb) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
function writeJson(f, v) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + ".tmp", JSON.stringify(v, null, 1)); fs.renameSync(f + ".tmp", f); } catch (e) { console.error("[academy-chess] save failed:", e.message); } }
const parse = (raw) => { if (raw && typeof raw === "object") return raw; try { return JSON.parse(raw); } catch (_) { return {}; } };
const online = () => { try { return PlayerManager.getAll() || []; } catch (_) { return []; } };
const byKey = (k) => online().find(p => key(p.nickname) === k) || null;
const say = (p, t) => { try { p.sendChat("[Chess] " + t); } catch (_) {} };
function dist(p, t) { try { const q = p.position; return Math.hypot(q.x - t.x, q.y - t.y, q.z - t.z); } catch (_) { return Infinity; } }
function isStaff(p) {
    const k = key(p.nickname); if (k === OWNER) return true;
    if (String((readJson(path.join(UI_DATA, "permissions.json"), {}) || {})[k] || "").toLowerCase() === "admin") return true;
    const e = (readJson(path.join(UI_DATA, "roles.json"), {}) || {})[k];
    return !!(e && Array.isArray(e.roles) && e.roles.some(r => r === "Admin" || r === "Gamemaster"));
}
function charName(k) { const c = readJson(path.join(CHAR_DIR, k.replace(/[^a-z0-9_-]/g, "") + ".json"), null) || {}; return c.first ? (c.first + " " + (c.last || "")).trim() : k; }

let tables = readJson(TABLES_FILE, []) || [];
const saveTables = () => writeJson(TABLES_FILE, tables);
const games = new Map();      // table id -> game
const viewers = new Map();    // player id -> table id

const PIECE = { K: "King", Q: "Queen", R: "Rook", B: "Bishop", N: "Knight", P: "Pawn" };
const SMASH = ["is smashed to pieces!", "shatters across the board!", "is hurled from the board!", "crumbles to rubble!", "is cut down where it stands!"];
function newGame(tableId) {
    const s = initial();
    return { table: tableId, state: s, white: null, black: null, log: [], last: null, history: [posKey(s)], over: null, captured: { w: [], b: [] } };
}
function gameFor(tableId) { let g = games.get(tableId); if (!g) { g = newGame(tableId); games.set(tableId, g); } return g; }

function snapshot(g, forPlayer) {
    const me = key(forPlayer.nickname);
    const seat = g.white === me ? "w" : g.black === me ? "b" : null;
    const st = status(g.state, g.history);
    const moves = (!g.over && seat && seat === g.state.turn && g.white && g.black) ? legal(g.state).map(m => ({ from: m.from, to: m.to, promo: m.promo || null })) : [];
    return {
        table: g.table, board: g.state.board, turn: g.state.turn, seat,
        white: g.white ? { key: g.white, name: charName(g.white), here: !!byKey(g.white) } : null,
        black: g.black ? { key: g.black, name: charName(g.black), here: !!byKey(g.black) } : null,
        moves, last: g.last, log: g.log.slice(-40), check: !g.over && st.check, over: g.over, captured: g.captured,
        staff: isStaff(forPlayer)
    };
}
function broadcast(g, fx) {
    for (const [pid, tid] of Array.from(viewers)) {
        if (tid !== g.table) continue;
        const p = online().find(x => x.id === pid);
        const t = tables.find(x => x.id === tid);
        if (!p || !t || dist(p, t) > WATCH_CM) { viewers.delete(pid); continue; }
        try { p.emit("academy:chess:state", JSON.stringify(Object.assign(snapshot(g, p), { fx: fx || null }))); } catch (_) {}
    }
}
function moveText(m, piece, captured, col, st) {
    const who = PIECE[piece[1]];
    let t = (col === "w" ? "White: " : "Black: ");
    if (m.castle) t += m.castle === "K" ? "King, castle kingside!" : "King, castle queenside!";
    else t += who + " to " + nameOf(m.to).toUpperCase() + "!";
    if (captured) t += " The " + (captured[0] === "w" ? "white " : "black ") + PIECE[captured[1]].toLowerCase() + " " + SMASH[Math.floor(Math.random() * SMASH.length)];
    if (m.promo) t += " The pawn becomes a " + PIECE[m.promo].toLowerCase() + "!";
    if (st.over && st.reason === "checkmate") t += " Checkmate!";
    else if (st.check) t += " Check!";
    return t;
}
function finish(g, result, reason) {
    g.over = { result, reason };
    const line = result === "draw" ? "The game is drawn (" + reason + ")." : (result === "white" ? charName(g.white || "") + " (White)" : charName(g.black || "") + " (Black)") + " wins by " + reason + "!";
    g.log.push(line);
    for (const k of [g.white, g.black]) { const p = k && byKey(k); if (p) say(p, line); }
}

Events.onClient("academy:chess:open", (player, raw) => {
    const d = parse(raw);
    const t = tables.find(x => x.id === d.table) || tables.slice().sort((a, b) => dist(player, a) - dist(player, b))[0];
    if (!t || dist(player, t) > REACH_CM) { say(player, "Stand at a chess table first."); return; }
    viewers.set(player.id, t.id);
    const g = gameFor(t.id);
    try { player.emit("academy:chess:state", JSON.stringify(snapshot(g, player))); } catch (_) {}
});
Events.onClient("academy:chess:close", (player) => { viewers.delete(player.id); });
Events.onClient("academy:chess:sit", (player, raw) => {
    const d = parse(raw), tid = viewers.get(player.id); if (!tid) return;
    const t = tables.find(x => x.id === tid); if (!t || dist(player, t) > REACH_CM) { say(player, "Get closer to the table to take a seat."); return; }
    const g = gameFor(tid), me = key(player.nickname);
    if (g.white === me || g.black === me) return;
    if (d.color === "w" && !g.white) g.white = me; else if (d.color === "b" && !g.black) g.black = me; else { say(player, "That seat is taken."); return; }
    g.log.push(charName(me) + " takes " + (d.color === "w" ? "White" : "Black") + ".");
    if (g.white && g.black && !g.log.some(l => l.startsWith("The pieces"))) g.log.push("The pieces turn to face each other. White to move.");
    broadcast(g);
});
Events.onClient("academy:chess:move", (player, raw) => {
    const d = parse(raw), tid = viewers.get(player.id); if (!tid) return;
    const g = gameFor(tid), me = key(player.nickname), col = g.white === me ? "w" : g.black === me ? "b" : null;
    if (!col || g.over || col !== g.state.turn || !g.white || !g.black) return;
    const m = legal(g.state).find(x => x.from === d.from && x.to === d.to && (!x.promo || x.promo === (d.promo || "Q")));
    if (!m) return;
    const piece = g.state.board[m.from];
    const res = apply(g.state, m);
    g.state = res.state; g.history.push(posKey(g.state));
    if (res.captured) g.captured[col].push(res.captured);
    g.last = { from: m.from, to: m.to };
    const st = status(g.state, g.history);
    g.log.push(moveText(m, piece, res.captured, col, st));
    if (st.over) finish(g, st.result, st.reason);
    broadcast(g, { from: m.from, to: m.to, capture: !!res.captured, captured: res.captured, castle: m.castle || null, check: !!st.check, mate: st.reason === "checkmate" });
});
Events.onClient("academy:chess:resign", (player) => {
    const tid = viewers.get(player.id); if (!tid) return;
    const g = gameFor(tid), me = key(player.nickname);
    if (g.over || (g.white !== me && g.black !== me)) return;
    if (!g.white || !g.black) { if (g.white === me) g.white = null; if (g.black === me) g.black = null; g.log.push(charName(me) + " leaves the table."); broadcast(g); return; }
    finish(g, g.white === me ? "black" : "white", "resignation"); broadcast(g);
});
Events.onClient("academy:chess:reset", (player) => {
    const tid = viewers.get(player.id); if (!tid) return;
    const g = gameFor(tid), me = key(player.nickname);
    if (!g.over && !isStaff(player) && g.white && g.black) { say(player, "Finish or resign the game first."); return; }
    if (!g.over && !isStaff(player) && g.white !== me && g.black !== me && (g.white || g.black)) return;
    games.set(tid, newGame(tid)); gameFor(tid).log.push("The pieces march back to their places.");
    broadcast(gameFor(tid));
});
Events.on("playerDisconnect", (p) => {
    viewers.delete(p.id);
    const k = key(p.nickname);
    for (const g of games.values()) {
        if (g.white !== k && g.black !== k) continue;
        if (!g.over && g.white && g.black && g.log.length > 3) { finish(g, g.white === k ? "black" : "white", "the other player leaving"); }
        else { if (g.white === k) g.white = null; if (g.black === k) g.black = null; }
        broadcast(g);
    }
});

// ---------- tables in the world ----------
function sendTables(p) { try { p.emit("academy:chess:tables", JSON.stringify(tables)); } catch (_) {} }
Events.on("loadingFinished", (p) => setTimeout(() => sendTables(p), 2000));
Events.onClient("academy:chess:ready", (p) => sendTables(p));
Events.on("chatCommand", (player, message, command, args) => {
    if (key(command) !== "chess") return;
    const a = (args || []).map(String), sub = key(a[0]);
    if (sub === "table" && isStaff(player)) {
        const op = key(a[1]);
        if (op === "here") {
            const q = player.position, id = "t" + Date.now().toString(36);
            tables.push({ id, x: Math.round(q.x), y: Math.round(q.y), z: Math.round(q.z) }); saveTables();
            for (const p of online()) sendTables(p);
            say(player, "Chess table placed here. Players press F here to play."); return;
        }
        if (op === "remove") {
            const near = tables.slice().sort((x, y) => dist(player, x) - dist(player, y))[0];
            if (!near || dist(player, near) > 800) { say(player, "Stand at the table you want to remove."); return; }
            tables = tables.filter(t => t !== near); games.delete(near.id); saveTables();
            for (const p of online()) sendTables(p);
            say(player, "Chess table removed."); return;
        }
        say(player, "There are " + tables.length + " chess table(s). /chess table here | /chess table remove"); return;
    }
    say(player, "Find a chess table and press F to play." + (isStaff(player) ? " Staff: /chess table here | /chess table remove" : ""));
});
Events.on("resourceStart", () => {});
setTimeout(() => { for (const p of online()) sendTables(p); }, 3000);
console.log("[academy-chess] Ready. " + tables.length + " table(s).");
