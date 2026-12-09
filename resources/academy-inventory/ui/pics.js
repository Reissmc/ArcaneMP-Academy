/* INVPICS_V1: real pictures for clothes (by slot, coloured per item) and for food/sweets (the Hogsmeade shop's own drawings) */
(function () {
    function hash(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
    var HOUSE = [["#7f0909", "#d3a625"], ["#1a472a", "#aaaaaa"], ["#0e1a40", "#946b2d"], ["#ecb939", "#372e29"]];
    var n = 0;
    function W(body, defs) { return '<svg class="pic" viewBox="0 0 100 100">' + (defs ? '<defs>' + defs + '</defs>' : '') + body + '</svg>'; }
    function lg(id, a, b) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient>'; }
    var DRAW = {
        Head: function (c, d, t, g) { return W('<ellipse cx="50" cy="80" rx="42" ry="10" fill="' + d + '"/><path d="M50 8 C58 30 66 52 72 78 L28 78 C34 52 42 30 50 8z" fill="url(#' + g + ')"/><path d="M30 70 Q50 76 70 70 L72 78 Q50 84 28 78z" fill="' + t + '"/><path d="M50 8 C56 14 62 16 68 14" stroke="' + d + '" stroke-width="3" fill="none"/>', lg(g, c, d)); },
        Face: function (c, d, t, g) { return W('<circle cx="30" cy="54" r="17" fill="rgba(200,230,255,.18)" stroke="' + t + '" stroke-width="5"/><circle cx="70" cy="54" r="17" fill="rgba(200,230,255,.18)" stroke="' + t + '" stroke-width="5"/><path d="M47 52 Q50 46 53 52" stroke="' + t + '" stroke-width="4" fill="none"/><path d="M13 50 L4 42 M87 50 L96 42" stroke="' + t + '" stroke-width="4" stroke-linecap="round"/><path d="M22 46 l6 -4" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/>'); },
        Neck: function (c, d, t, g) { var s = ''; for (var i = 0; i < 5; i++) s += '<rect x="' + (30) + '" y="' + (40 + i * 10) + '" width="16" height="5" fill="' + t + '"/>'; return W('<path d="M20 22 Q50 42 80 22 L80 34 Q50 54 20 34z" fill="url(#' + g + ')"/><rect x="30" y="34" width="16" height="56" rx="3" fill="url(#' + g + ')"/>' + s + '<path d="M30 90 l2 6 M36 90 l0 7 M42 90 l-1 6" stroke="' + d + '" stroke-width="2"/>', lg(g, c, d)); },
        Back: function (c, d, t, g) { return W('<path d="M32 12 Q50 22 68 12 L90 90 Q50 98 10 90z" fill="url(#' + g + ')"/><path d="M32 12 Q50 30 68 12" fill="' + t + '"/><path d="M50 26 L50 94" stroke="' + d + '" stroke-width="2" opacity=".6"/><path d="M36 30 L22 88 M64 30 L78 88" stroke="' + d + '" stroke-width="2" opacity=".35"/><circle cx="50" cy="20" r="4" fill="#d9b44a"/>', lg(g, c, d)); },
        Hands: function (c, d, t, g) { return W('<path d="M30 94 L30 62 L18 44 Q16 38 22 38 L34 52 L34 18 Q34 12 40 12 Q45 12 45 18 L45 46 L45 10 Q45 5 51 5 Q57 5 57 10 L57 46 L57 14 Q57 8 63 8 Q68 8 68 14 L68 50 L68 22 Q68 17 73 17 Q78 17 78 22 L78 64 Q78 80 70 94z" fill="url(#' + g + ')" stroke="' + d + '" stroke-width="2"/><rect x="28" y="82" width="44" height="10" rx="3" fill="' + t + '"/>', lg(g, c, d)); },
        Outfit: function (c, d, t, g) { return W('<path d="M36 10 L64 10 L88 28 L78 46 L70 40 L72 92 L28 92 L30 40 L22 46 L12 28z" fill="url(#' + g + ')"/><path d="M40 10 L50 32 L60 10" fill="' + t + '"/><path d="M50 32 L50 92" stroke="' + d + '" stroke-width="2"/><circle cx="50" cy="44" r="2.5" fill="#d9b44a"/><circle cx="50" cy="56" r="2.5" fill="#d9b44a"/><circle cx="50" cy="68" r="2.5" fill="#d9b44a"/><path d="M30 80 L70 80" stroke="' + t + '" stroke-width="3"/>', lg(g, c, d)); }
    };
    window.clothPic = function (slot, id) {
        var f = DRAW[slot]; if (!f) return null;
        var h = hash(id), hn = String(id).toLowerCase(), c, d, t;
        var house = /gryff/.test(hn) ? 0 : /slyth/.test(hn) ? 1 : /raven/.test(hn) ? 2 : /huff/.test(hn) ? 3 : -1;
        if (house >= 0) { c = HOUSE[house][0]; d = "#111"; t = HOUSE[house][1]; }
        else { var hue = h % 360, sat = 25 + (h >> 3) % 40; c = "hsl(" + hue + "," + sat + "%,42%)"; d = "hsl(" + hue + "," + sat + "%,18%)"; t = "hsl(" + ((hue + 40) % 360) + "," + (sat + 15) + "%,60%)"; }
        return f(c, d, t, "cg" + (++n));
    };
    window.foodPic = function (shopId) {
        var s = window.SHOP_ICONS && window.SHOP_ICONS[shopId];
        return s ? String(s).replace("<svg ", '<svg class="pic" ') : null;
    };
})();
