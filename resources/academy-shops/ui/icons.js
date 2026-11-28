// Item illustrations for academy-shops. Every icon is drawn on a 100x100 canvas.
(function () {
  const W = (body, defs) => '<svg viewBox="0 0 100 100" width="84" height="84">' + (defs ? "<defs>" + defs + "</defs>" : "") + body + "</svg>";
  const rg = (id, a, b, c) => '<radialGradient id="' + id + '" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b + '"/><stop offset="1" stop-color="' + c + '"/></radialGradient>';
  const lg = (id, a, b) => '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>';
  const shadow = '<ellipse cx="50" cy="90" rx="30" ry="5" fill="#000" opacity=".35"/>';
  const I = {};

  // ---------------- Honeydukes ----------------
  I.ChocolateFrog = W(shadow +
    '<path d="M22 70 L30 48 L50 38 L70 48 L78 70 Z" fill="#6b3e7a" stroke="#2c1533" stroke-width="2"/>' +
    '<path d="M30 48 L50 38 L70 48 L50 58 Z" fill="#8a52a0" stroke="#2c1533" stroke-width="2"/><path d="M22 70 L50 58 L78 70 L50 84 Z" fill="#4e2a5c" stroke="#2c1533" stroke-width="2"/>' +
    '<path d="M38 52 L50 46 L62 52 L50 58 Z" fill="#e2c26a" opacity=".8"/>' +
    '<g transform="translate(50 30)"><ellipse cx="0" cy="4" rx="17" ry="11" fill="url(#cf)" stroke="#2a1508" stroke-width="1.6"/>' +
    '<ellipse cx="-14" cy="12" rx="7" ry="4" fill="#5a3014" stroke="#2a1508"/><ellipse cx="14" cy="12" rx="7" ry="4" fill="#5a3014" stroke="#2a1508"/>' +
    '<circle cx="-7" cy="-6" r="5" fill="#7a4520" stroke="#2a1508"/><circle cx="7" cy="-6" r="5" fill="#7a4520" stroke="#2a1508"/>' +
    '<circle cx="-7" cy="-7" r="1.8" fill="#2a1508"/><circle cx="7" cy="-7" r="1.8" fill="#2a1508"/><path d="M-6 4 Q0 8 6 4" stroke="#2a1508" stroke-width="1.4" fill="none"/>' +
    '<path d="M-10 -1 Q-4 -4 2 -2" stroke="#c48a5a" stroke-width="2" fill="none" opacity=".6"/></g>', rg("cf", "#a86a3a", "#6e3c18", "#3e1e08"));
  I.PumpkinPasty = W(shadow +
    '<path d="M14 72 Q14 34 50 30 Q86 34 86 72 Z" fill="url(#pp)" stroke="#6a3a10" stroke-width="2"/>' +
    '<path d="M14 72 H86" stroke="#8a4e14" stroke-width="5" stroke-linecap="round"/>' +
    [20, 30, 40, 50, 60, 70, 80].map((x) => '<path d="M' + x + ' 69 l3 6" stroke="#6a3a10" stroke-width="2"/>').join("") +
    '<path d="M36 46 q4 -4 8 0 M50 42 q4 -4 8 0" stroke="#7a4410" stroke-width="2" fill="none"/>' +
    '<path d="M26 52 Q40 38 60 40" stroke="#ffe0a0" stroke-width="3" fill="none" opacity=".5"/>', rg("pp", "#f6c46a", "#e08a2a", "#9a5410"));
  I.CauldronCake = W(shadow +
    '<path d="M22 46 H78 L74 74 Q50 88 26 74 Z" fill="url(#cc)" stroke="#1a0c04" stroke-width="2"/>' +
    '<ellipse cx="50" cy="46" rx="29" ry="7" fill="#2a1408" stroke="#1a0c04" stroke-width="2"/>' +
    '<path d="M24 44 Q30 30 40 38 Q46 26 56 36 Q64 28 72 40 Q78 42 76 46 Q50 54 24 46 Z" fill="#fff4e4" stroke="#c8b49a" stroke-width="1.5"/>' +
    '<circle cx="52" cy="30" r="5" fill="#d4263a" stroke="#6a0c14"/><path d="M52 25 q4 -8 10 -8" stroke="#3a6a1a" stroke-width="2" fill="none"/>' +
    '<path d="M30 80 L26 88 M70 80 L74 88" stroke="#1a0c04" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M30 54 Q34 66 30 72" stroke="#8a5a34" stroke-width="3" fill="none" opacity=".6"/>', rg("cc", "#6a3e22", "#3e200c", "#1e0e04"));
  I.TreacleFudge = W(shadow +
    '<g stroke="#5a2e0a" stroke-width="2"><path d="M18 62 L42 52 L62 60 L38 72 Z" fill="#e0a052"/><path d="M18 62 V80 L38 90 V72 Z" fill="#a8641e"/><path d="M38 72 V90 L62 78 V60 Z" fill="#c47e30"/>' +
    '<path d="M42 40 L64 30 L84 38 L62 48 Z" fill="#eab060"/><path d="M42 40 V56 L62 64 V48 Z" fill="#a8641e"/><path d="M62 48 V64 L84 54 V38 Z" fill="#c47e30"/></g>' +
    '<path d="M24 64 L40 57" stroke="#ffe2b0" stroke-width="2.5" opacity=".7"/><path d="M48 40 L64 33" stroke="#ffe2b0" stroke-width="2.5" opacity=".7"/>');
  I.BertieBotts = W(shadow +
    '<path d="M28 30 H72 L68 84 H32 Z" fill="#f2ead2" stroke="#5a4020" stroke-width="2"/>' +
    [0, 1, 2, 3, 4].map((i) => '<path d="M' + (32 + i * 8) + ' 30 L' + (35 + i * 7) + ' 84" stroke="#c8243a" stroke-width="4"/>').join("") +
    '<path d="M26 30 H74 L72 22 H28 Z" fill="#c8243a" stroke="#5a1010" stroke-width="2"/>' +
    '<rect x="36" y="48" width="28" height="16" rx="3" fill="#2a3a8a" stroke="#101a4a"/><text x="50" y="60" font-size="10" text-anchor="middle" fill="#f2d070" font-family="Georgia">BEANS</text>' +
    '<g stroke="#000" stroke-opacity=".35"><ellipse cx="22" cy="80" rx="6" ry="4" fill="#e85a9a"/><ellipse cx="80" cy="82" rx="6" ry="4" fill="#6ac04a" transform="rotate(25 80 82)"/><ellipse cx="74" cy="90" rx="5" ry="3.5" fill="#f0c030"/><ellipse cx="28" cy="91" rx="5" ry="3.5" fill="#8a5ad0"/><ellipse cx="50" cy="16" rx="6" ry="4" fill="#4a9ae0"/></g>');
  I.FizzingWhizbee = W(shadow +
    '<circle cx="50" cy="56" r="26" fill="url(#fw)" stroke="#9a3a6a" stroke-width="2"/>' +
    '<path d="M30 46 Q50 30 70 46" stroke="#fff" stroke-width="4" fill="none" opacity=".45"/>' +
    '<g fill="#fff" opacity=".85"><circle cx="40" cy="62" r="2.5"/><circle cx="56" cy="52" r="2"/><circle cx="60" cy="68" r="2.8"/><circle cx="46" cy="72" r="1.8"/><circle cx="66" cy="58" r="1.6"/></g>' +
    '<ellipse cx="34" cy="26" rx="10" ry="6" fill="#dff4ff" opacity=".8" stroke="#9ac" transform="rotate(-25 34 26)"/><ellipse cx="66" cy="26" rx="10" ry="6" fill="#dff4ff" opacity=".8" stroke="#9ac" transform="rotate(25 66 26)"/>' +
    '<path d="M24 16 l3 6 M76 16 l-3 6 M50 10 v7" stroke="#f6d36a" stroke-width="2.5" stroke-linecap="round"/>', rg("fw", "#ffd6ec", "#f48ac0", "#b84a86"));
  I.LiquoriceWand = W('<ellipse cx="50" cy="88" rx="34" ry="4" fill="#000" opacity=".3"/>' +
    '<g transform="rotate(-38 50 50)"><rect x="46" y="6" width="9" height="84" rx="4" fill="url(#lw)" stroke="#000" stroke-width="1.5"/>' +
    [14, 24, 34, 44, 54, 64, 74].map((y) => '<path d="M46 ' + y + ' L55 ' + (y + 6) + '" stroke="#555" stroke-width="2"/>').join("") +
    '<rect x="44" y="68" width="13" height="22" rx="3" fill="#2a1a10" stroke="#000"/><path d="M48 10 V64" stroke="#888" stroke-width="1.5" opacity=".6"/></g>' +
    '<g fill="#f6e070"><path d="M78 16 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/><path d="M86 34 l1 3 3 1 -3 1 -1 3 -1 -3 -3 -1 3 -1z"/></g>', lg("lw", "#3a3a3a", "#0a0a0a"));
  I.PeppermintToad = W(shadow +
    '<ellipse cx="50" cy="64" rx="28" ry="18" fill="url(#pt)" stroke="#2e6a3a" stroke-width="2"/>' +
    '<ellipse cx="24" cy="76" rx="9" ry="5" fill="#8fd6a2" stroke="#2e6a3a"/><ellipse cx="76" cy="76" rx="9" ry="5" fill="#8fd6a2" stroke="#2e6a3a"/>' +
    '<circle cx="38" cy="44" r="8" fill="#b6eac4" stroke="#2e6a3a" stroke-width="2"/><circle cx="62" cy="44" r="8" fill="#b6eac4" stroke="#2e6a3a" stroke-width="2"/>' +
    '<circle cx="38" cy="44" r="3" fill="#123"/><circle cx="62" cy="44" r="3" fill="#123"/><path d="M38 64 Q50 72 62 64" stroke="#2e6a3a" stroke-width="2" fill="none"/>' +
    '<path d="M34 58 Q42 54 48 60 M54 60 Q60 54 68 58" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/>', rg("pt", "#e6fff0", "#8fd6a2", "#3e9a56"));
  I.SugarQuill = W('<ellipse cx="50" cy="90" rx="28" ry="4" fill="#000" opacity=".3"/>' +
    '<g transform="rotate(30 50 50)"><path d="M50 6 Q72 30 58 74 L50 86 L42 74 Q28 30 50 6 Z" fill="url(#sq)" stroke="#a84a72" stroke-width="2"/>' +
    '<path d="M50 10 V82" stroke="#fff" stroke-width="2"/>' + [22, 32, 42, 52, 62].map((y) => '<path d="M50 ' + y + ' L' + (60 - (y - 22) / 6) + ' ' + (y - 6) + ' M50 ' + y + ' L' + (40 + (y - 22) / 6) + ' ' + (y - 6) + '" stroke="#fff" stroke-width="1.4" opacity=".7"/>').join("") +
    '<path d="M50 86 L50 96" stroke="#e8d8c0" stroke-width="3" stroke-linecap="round"/></g>' +
    '<g fill="#fff" opacity=".9"><circle cx="22" cy="30" r="1.6"/><circle cx="78" cy="62" r="1.8"/><circle cx="70" cy="20" r="1.4"/></g>', lg("sq", "#ffd0e4", "#e47aa8"));
  I.AcidPop = W('<ellipse cx="50" cy="91" rx="20" ry="3.5" fill="#000" opacity=".3"/>' +
    '<rect x="47" y="56" width="6" height="34" rx="3" fill="#f4ecd8" stroke="#a89878"/>' +
    '<circle cx="50" cy="38" r="26" fill="url(#ap)" stroke="#4a7a10" stroke-width="2"/>' +
    '<path d="M50 38 m0 -18 a18 18 0 1 1 -14 7 a13 13 0 1 1 10 -3 a8 8 0 1 1 -6 2" stroke="#f6ff9a" stroke-width="4" fill="none" stroke-linecap="round"/>' +
    '<path d="M34 24 Q42 16 52 16" stroke="#fff" stroke-width="3" fill="none" opacity=".55"/>' +
    '<path d="M72 60 q3 4 0 8 M28 62 q-3 4 0 8" stroke="#b6f05a" stroke-width="2" fill="none"/>', rg("ap", "#e6ff8a", "#9ad83a", "#4a8a10"));

  // ---------------- Zonko's ----------------
  const stink = '<g fill="none" stroke="#8ac43a" stroke-width="3" stroke-linecap="round" opacity=".85"><path d="M30 26 q-6 -6 0 -12 q6 -6 0 -12"/><path d="M50 22 q-6 -6 0 -12"/><path d="M70 26 q6 -6 0 -12 q-6 -6 0 -12"/></g>';
  I.Dungbomb = W(shadow + stink +
    '<circle cx="50" cy="60" r="24" fill="url(#db)" stroke="#1e1a10" stroke-width="2"/>' +
    '<rect x="44" y="30" width="12" height="8" rx="2" fill="#4a3a1e" stroke="#1e1a10"/><path d="M50 30 Q56 22 62 24" stroke="#c8a050" stroke-width="2.5" fill="none"/>' +
    '<circle cx="63" cy="23" r="3" fill="#ffb030"/><path d="M38 52 Q44 44 54 46" stroke="#a89a70" stroke-width="3" fill="none" opacity=".6"/>', rg("db", "#8a7a4a", "#5a4a24", "#2a2210"));
  I.StinkPellet = W(shadow + stink +
    '<g stroke="#2a2a10" stroke-width="1.6"><circle cx="34" cy="66" r="11" fill="url(#sp)"/><circle cx="58" cy="60" r="13" fill="url(#sp)"/><circle cx="48" cy="80" r="9" fill="url(#sp)"/><circle cx="72" cy="78" r="8" fill="url(#sp)"/></g>' +
    '<g fill="#fff" opacity=".35"><circle cx="31" cy="62" r="3"/><circle cx="54" cy="55" r="3.5"/></g>', rg("sp", "#b4c46a", "#6e8030", "#38420e"));
  I.FilibusterFireworks = W(shadow +
    '<g stroke="#3a1010" stroke-width="1.6"><rect x="26" y="40" width="14" height="44" rx="2" fill="#c8243a"/><rect x="44" y="30" width="14" height="54" rx="2" fill="#2a5ac8"/><rect x="62" y="44" width="14" height="40" rx="2" fill="#e0a020"/>' +
    '<path d="M26 40 L33 28 L40 40 Z" fill="#f2e6c0"/><path d="M44 30 L51 16 L58 30 Z" fill="#f2e6c0"/><path d="M62 44 L69 32 L76 44 Z" fill="#f2e6c0"/></g>' +
    '<path d="M26 56 H40 M44 50 H58 M62 60 H76" stroke="#fff" stroke-width="3" opacity=".6"/>' +
    '<g stroke-width="2.5" stroke-linecap="round"><path d="M80 14 l6 -6 M84 22 l8 0 M74 10 l0 -6" stroke="#ffd040"/><path d="M18 22 l-6 -4 M20 14 l-4 -7" stroke="#ff6a8a"/></g>');
  I.ExplodingSnap = W(
    '<path d="M50 6 L58 28 L82 20 L68 40 L92 50 L68 58 L80 82 L56 70 L50 94 L44 70 L20 82 L32 58 L8 50 L32 40 L18 20 L42 28 Z" fill="#ffb030" opacity=".85"/>' +
    '<path d="M50 20 L55 34 L70 30 L61 42 L76 50 L61 56 L68 70 L54 62 L50 76 L46 62 L32 70 L39 56 L24 50 L39 42 L30 30 L45 34 Z" fill="#fff0a0"/>' +
    '<g transform="rotate(-14 50 54)"><rect x="30" y="34" width="26" height="36" rx="3" fill="#f6f0e0" stroke="#3a2a1a" stroke-width="2"/><text x="43" y="58" font-size="16" text-anchor="middle" fill="#c8243a" font-family="Georgia">&#9829;</text></g>' +
    '<g transform="rotate(16 50 54)"><rect x="46" y="34" width="26" height="36" rx="3" fill="#f6f0e0" stroke="#3a2a1a" stroke-width="2"/><text x="59" y="58" font-size="16" text-anchor="middle" fill="#1a1a1a" font-family="Georgia">&#9824;</text></g>');
  I.NoseBitingTeacup = W(shadow +
    '<ellipse cx="50" cy="80" rx="30" ry="7" fill="#e8e0f4" stroke="#6a5a8a" stroke-width="2"/>' +
    '<path d="M24 42 H76 Q76 74 50 76 Q24 74 24 42 Z" fill="url(#tc)" stroke="#6a5a8a" stroke-width="2"/>' +
    '<path d="M76 50 Q90 50 88 60 Q86 68 74 64" stroke="#6a5a8a" stroke-width="4" fill="none"/>' +
    '<ellipse cx="50" cy="42" rx="26" ry="6" fill="#6a3a1e" stroke="#6a5a8a" stroke-width="2"/>' +
    '<path d="M30 42 L34 50 L38 42 L42 50 L46 42 L50 50 L54 42 L58 50 L62 42 L66 50 L70 42" fill="#fff" stroke="#888" stroke-width="1"/>' +
    '<path d="M36 60 Q50 66 64 60" stroke="#c87aa8" stroke-width="2" fill="none"/>', lg("tc", "#ffffff", "#c8bce4"));
  I.FangedFrisbee = W('<ellipse cx="50" cy="86" rx="36" ry="6" fill="#000" opacity=".3"/>' +
    '<ellipse cx="50" cy="54" rx="40" ry="18" fill="url(#ff)" stroke="#5a1a6a" stroke-width="2"/>' +
    '<ellipse cx="50" cy="50" rx="28" ry="10" fill="none" stroke="#f2d070" stroke-width="2"/>' +
    [14, 24, 34, 44, 54, 64, 74, 84].map((x) => '<path d="M' + (x - 3) + ' ' + (60 + (Math.abs(50 - x) < 30 ? 6 : 2)) + ' l3 8 l3 -8" fill="#fff" stroke="#888" stroke-width=".8"/>').join("") +
    '<path d="M24 46 Q50 34 76 46" stroke="#fff" stroke-width="3" fill="none" opacity=".4"/>', rg("ff", "#c86ad8", "#8a2ea0", "#4a0e5a"));
  I.BelchPowder = W(shadow +
    '<path d="M28 30 H72 V82 Q50 88 28 82 Z" fill="#e8dcb8" stroke="#6a5a30" stroke-width="2"/>' +
    '<path d="M28 30 L38 22 H62 L72 30" fill="#d4c492" stroke="#6a5a30" stroke-width="2"/><path d="M40 22 V30 M60 22 V30" stroke="#6a5a30"/>' +
    '<rect x="36" y="44" width="28" height="22" rx="2" fill="#3a8a4a" stroke="#1a4a22"/><text x="50" y="60" font-size="9" text-anchor="middle" fill="#f2e6c0" font-family="Georgia" font-weight="bold">BURP</text>' +
    '<g fill="#fff" stroke="#9ab" stroke-width="1"><circle cx="78" cy="22" r="6"/><circle cx="86" cy="12" r="4"/><circle cx="72" cy="10" r="3"/></g>');
  I.HiccoughSweet = W(shadow +
    '<path d="M10 62 L28 52 V72 Z M90 62 L72 52 V72 Z" fill="#f2b040" stroke="#8a5a10" stroke-width="2"/>' +
    '<ellipse cx="50" cy="62" rx="24" ry="16" fill="url(#hs)" stroke="#8a5a10" stroke-width="2"/>' +
    '<path d="M32 58 Q50 46 68 58" stroke="#fff" stroke-width="3" fill="none" opacity=".5"/>' +
    '<text x="62" y="30" font-size="14" fill="#f2e6c0" font-family="Georgia" font-style="italic">hic!</text><text x="20" y="22" font-size="10" fill="#f2e6c0" font-family="Georgia" font-style="italic" opacity=".7">hic</text>', rg("hs", "#ffe9a0", "#f6b83a", "#b8720e"));

  // ---------------- J. Pippin's potions ----------------
  function bottle(shape, liquid, glow, cork, extra) {
    const id = "lq" + liquid.replace("#", "");
    const defs = rg(id, glow, liquid, "#101010") + lg("gl" + id, "rgba(255,255,255,.35)", "rgba(255,255,255,.05)");
    const shapes = {
      round: ['<circle cx="50" cy="62" r="26" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/><rect x="42" y="18" width="16" height="22" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/>', '<path d="M26 64 A24 24 0 0 0 74 64 Q50 56 26 64 Z" fill="url(#' + id + ')"/>', 16],
      tall: ['<path d="M42 14 H58 V34 L70 52 V84 Q70 90 64 90 H36 Q30 90 30 84 V52 L42 34 Z" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/>', '<path d="M31 58 H69 V84 Q69 89 64 89 H36 Q31 89 31 84 Z" fill="url(#' + id + ')"/>', 10],
      flask: ['<path d="M43 14 H57 V40 L76 80 Q78 90 68 90 H32 Q22 90 24 80 L43 40 Z" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/>', '<path d="M33 62 H67 L75 80 Q77 89 68 89 H32 Q23 89 25 80 Z" fill="url(#' + id + ')"/>', 10],
      square: ['<rect x="28" y="40" width="44" height="50" rx="5" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/><rect x="42" y="18" width="16" height="22" fill="url(#gl' + id + ')" stroke="#e8e0cc" stroke-width="2"/>', '<rect x="29" y="56" width="42" height="33" rx="4" fill="url(#' + id + ')"/>', 16],
    }[shape];
    return W(shadow + shapes[1] + shapes[0] +
      '<rect x="41" y="' + (shapes[2] - 4) + '" width="18" height="12" rx="2" fill="' + (cork || "#9a6a3a") + '" stroke="#3a2410"/>' +
      '<path d="M36 50 Q34 66 38 80" stroke="#fff" stroke-width="3" fill="none" opacity=".45"/>' + (extra || ""), defs);
  }
  I.WoundCleaning = bottle("round", "#5aa83a", "#d8ff8a", "#9a6a3a", '<path d="M44 66 h12 M50 60 v12" stroke="#fff" stroke-width="3" opacity=".8"/>');
  I.PepperUp = bottle("tall", "#d4321e", "#ffb08a", "#6a3a1a", '<g stroke="#ddd" stroke-width="2.5" fill="none" opacity=".75" stroke-linecap="round"><path d="M40 6 q-4 -4 0 -8"/><path d="M60 6 q4 -4 0 -8"/></g>');
  I.Edurus = bottle("square", "#8a7a5a", "#d8cca8", "#5a4a30", '<path d="M38 64 L50 60 L62 64 L58 78 L42 78 Z" fill="none" stroke="#f2e6c0" stroke-width="2" opacity=".8"/>');
  I.Maxima = bottle("flask", "#e04a1a", "#ffd04a", "#7a2a10", '<path d="M44 74 L50 64 L56 74 M50 64 V82" stroke="#fff" stroke-width="2.5" fill="none" opacity=".8"/>');
  I.AMFillPotion = bottle("round", "#2a6ad8", "#9ad8ff", "#2a3a6a", '<circle cx="50" cy="68" r="6" fill="none" stroke="#fff" stroke-width="2.5" opacity=".8"/>');
  I.InvisibilityPotion = bottle("tall", "#9aa8c8", "#ffffff", "#5a6a8a", '<g fill="#fff" opacity=".9"><circle cx="44" cy="70" r="1.8"/><circle cx="56" cy="76" r="1.4"/><circle cx="52" cy="64" r="1.2"/></g>');
  I.AutoDamagePotion = bottle("flask", "#6a3ac8", "#d0a8ff", "#3a1a6a", '<path d="M52 62 L44 74 H52 L46 86" stroke="#fff3a0" stroke-width="3" fill="none" stroke-linejoin="round"/>');
  I.PolyJuice_Complete = bottle("square", "#6a7a2a", "#c8d47a", "#4a3a1a", '<g fill="#3a4210" opacity=".8"><circle cx="40" cy="70" r="3"/><circle cx="56" cy="76" r="4"/><circle cx="60" cy="64" r="2.5"/></g>');
  I.FelixFelicis = bottle("tall", "#e0a81a", "#fff2a0", "#c8a040", '<g fill="#fff8c0"><path d="M50 62 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/></g><g fill="#ffe07a"><path d="M78 30 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5z"/><path d="M20 40 l1 3 3 1 -3 1 -1 3 -1 -3 -3 -1 3 -1z"/></g>');

  // ---------------- Magic Neep seeds ----------------
  function seed(sprig, dot) {
    return W(shadow +
      '<path d="M32 44 Q50 52 68 44 L64 54 Q88 64 84 80 Q80 92 50 92 Q20 92 16 80 Q12 64 36 54 Z" fill="url(#sk)" stroke="#3b2414" stroke-width="2"/>' +
      '<path d="M30 42 Q50 34 70 42 L68 48 Q50 54 32 48 Z" fill="#7a4e2c" stroke="#3b2414" stroke-width="2"/><path d="M34 52 Q50 58 66 52" stroke="#d8b070" stroke-width="2.5" fill="none"/>' +
      '<rect x="36" y="64" width="28" height="16" rx="2" fill="#f2e6c0" stroke="#6a5030"/>' +
      '<g fill="' + dot + '" stroke="#2a1a0e" stroke-width=".8"><ellipse cx="43" cy="72" rx="3" ry="2"/><ellipse cx="50" cy="74" rx="3" ry="2"/><ellipse cx="57" cy="71" rx="3" ry="2"/></g>' + sprig,
      rg("sk", "#d4a070", "#9a6a3e", "#5a3a1e"));
  }
  const leaf = (x, y, r, c, rot) => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + r + '" ry="' + (r / 2.4) + '" fill="' + c + '" stroke="#1e4a14" stroke-width="1" transform="rotate(' + rot + ' ' + x + ' ' + y + ')"/>';
  I.Dittany_Seed = seed('<path d="M50 42 V14" stroke="#3a7a2a" stroke-width="2.5"/>' + leaf(42, 24, 10, "#6ab84a", -30) + leaf(58, 20, 10, "#6ab84a", 30) + leaf(44, 34, 8, "#7ac85a", -20) + leaf(57, 32, 8, "#7ac85a", 25), "#9ad06a");
  I.Knotgrass_Seed = seed('<g stroke="#4a8a2a" stroke-width="2.5" fill="none"><path d="M44 42 Q40 26 46 10"/><path d="M50 42 Q54 24 50 8"/><path d="M56 42 Q62 28 60 14"/></g><g fill="#c84a6a"><circle cx="46" cy="18" r="2"/><circle cx="51" cy="14" r="2"/><circle cx="59" cy="22" r="2"/></g>', "#b8a050");
  I.Mallowsweet_Seed = seed('<path d="M50 42 V20" stroke="#3a7a2a" stroke-width="2.5"/>' + leaf(42, 34, 8, "#6ab84a", -30) + '<g fill="#c88ae0" stroke="#7a3a9a" stroke-width="1"><circle cx="50" cy="12" r="5"/><circle cx="43" cy="16" r="5"/><circle cx="57" cy="16" r="5"/><circle cx="46" cy="22" r="5"/><circle cx="54" cy="22" r="5"/></g><circle cx="50" cy="17" r="3" fill="#f6e07a"/>', "#a87ac8");
  I.Fluxweed_Seed = seed('<g stroke="#5a8a3a" stroke-width="2" fill="none"><path d="M48 42 Q38 30 44 12"/><path d="M52 42 Q64 28 58 10"/></g><g fill="#e0e8a0" stroke="#7a8a3a" stroke-width=".8"><circle cx="44" cy="12" r="4"/><circle cx="58" cy="10" r="4"/><circle cx="40" cy="22" r="3"/><circle cx="62" cy="20" r="3"/></g>', "#d8d07a");
  I.Shrivelfig_Seed = seed('<path d="M50 42 V30" stroke="#3a7a2a" stroke-width="2.5"/>' + leaf(40, 30, 10, "#5aa83a", -20) + '<path d="M50 30 Q40 22 44 12 Q50 6 56 12 Q60 22 50 30 Z" fill="#7a3a6a" stroke="#3a1a30" stroke-width="1.5"/><path d="M46 14 Q50 12 52 16" stroke="#c88ab8" stroke-width="1.5" fill="none"/>', "#8a4a7a");
  I.ChompingCabbage_Seed = seed('<g stroke="#1e4a14" stroke-width="1.2"><path d="M30 40 Q30 12 50 10 Q70 12 70 40 Z" fill="#7ac85a"/><path d="M36 40 Q38 20 50 18 Q62 20 64 40 Z" fill="#9ad87a"/></g><path d="M38 34 L42 28 L46 34 L50 28 L54 34 L58 28 L62 34" fill="#fff" stroke="#888" stroke-width="1"/><circle cx="43" cy="24" r="2" fill="#1a1a1a"/><circle cx="57" cy="24" r="2" fill="#1a1a1a"/>', "#6aa84a");
  I.Mandrake_Seed = seed('<g stroke="#2a5a1a" stroke-width="1">' + leaf(40, 14, 12, "#5aa83a", -50) + leaf(60, 14, 12, "#5aa83a", 50) + leaf(50, 10, 10, "#6ab84a", 90) + '</g><path d="M38 42 Q36 24 50 22 Q64 24 62 42 Z" fill="#c89a6a" stroke="#5a3a1e" stroke-width="1.5"/><circle cx="45" cy="31" r="1.8" fill="#2a1a0e"/><circle cx="55" cy="31" r="1.8" fill="#2a1a0e"/><ellipse cx="50" cy="37" rx="4" ry="3" fill="#5a2a1a"/>', "#c89a6a");
  I.VenomousTentacula_Seed = seed('<g stroke="#3a1a4a" stroke-width="1.2"><path d="M50 42 Q30 30 34 10 Q40 20 46 26" fill="#7a3a9a"/><path d="M50 42 Q70 30 66 10 Q60 20 54 26" fill="#7a3a9a"/><path d="M50 42 Q46 22 50 6 Q54 22 50 42" fill="#9a5aba"/></g><g fill="#d4f06a"><circle cx="35" cy="14" r="2"/><circle cx="65" cy="14" r="2"/><circle cx="50" cy="10" r="2"/></g>', "#7a3a9a");

  window.SHOP_ICONS = I;
})();
