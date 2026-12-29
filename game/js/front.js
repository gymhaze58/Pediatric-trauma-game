/* The title screen and the case menu, in the style of an 8-bit game.
 * The picture is painted by code on a 480x270 grid and shown at four times the size: the Chicago skyline at sunset,
 * with the Tower of Rush University Medical Center in front. No image or font files are used.
 *   FrontScreen.title(onStart, onFeedback)   the title with its Start button, and Feedback if there is somewhere to send it
 *   FrontScreen.feedback(options)  a box for a comment
 *   FrontScreen.menu(options)      the numbered case list (game.js supplies the cases and what the buttons do)
 *   FrontScreen.player(options)    asks for a username before the first case
 *   FrontScreen.scores(options)    the high scores, one tab per case and one for all cases together
 *   FrontScreen.hide()             into a case: the drawing stops as well */
(function () {
  'use strict';
  var W = 480, H = 270, GROUND = 190;
  var root = document.querySelector('#front'), sky = root.querySelector('canvas'), ui = root.querySelector('.fs-ui');
  sky.width = W; sky.height = H;
  var out = sky.getContext('2d');
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------ pixel lettering: 5x7, one number per row */
  var GLYPH = {
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
    E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17],
    I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
    Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
    U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
    Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
    0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
    5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
    '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 4, 4, 8], '-': [0, 0, 0, 14, 0, 0, 0], ':': [0, 4, 4, 0, 4, 4, 0], "'": [4, 4, 8, 0, 0, 0, 0],
    '/': [1, 1, 2, 4, 8, 16, 16], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 6, 4, 0, 4], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
    '>': [16, 24, 28, 30, 28, 24, 16], '+': [0, 4, 4, 31, 4, 4, 0]
  };
  function plain(s) { return String(s).toUpperCase().replace(/\u2019/g, "'").replace(/\u00b7/g, '-'); }
  function letters(g, text, x, y, k, color) {      // color: a string, or a function of the row (0-6)
    plain(text).split('').forEach(function (ch, i) {
      var rows = GLYPH[ch]; if (!rows) return;
      for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) if (rows[r] >> (4 - c) & 1) {
        if (typeof color === 'function') { for (var s = 0; s < k; s++) { g.fillStyle = color((r * k + s) / (7 * k)); g.fillRect(x + (i * 6 + c) * k, y + r * k + s, k, 1); } }
        else { g.fillStyle = color; g.fillRect(x + (i * 6 + c) * k, y + r * k, k, k); }
      }
    });
  }
  /** Pixel text as an element: a canvas to look at, and the words for a screen reader. `wrap` = letters per line. */
  function px(text, k, color, wrap) {
    var lines = [], box = document.createElement('span'), c = document.createElement('canvas'), sr = document.createElement('span');
    plain(text).split(' ').forEach(function (w) {
      var l = lines.length - 1;
      if (l >= 0 && (!wrap || lines[l].length + 1 + w.length <= wrap)) lines[l] += ' ' + w; else lines.push(w);
    });
    c.width = Math.max.apply(null, lines.map(function (l) { return l.length; })) * 6 - 1; c.height = lines.length * 9 - 2;
    c.style.width = c.width * k + 'px'; c.style.height = c.height * k + 'px'; c.setAttribute('aria-hidden', 'true');
    lines.forEach(function (l, i) { letters(c.getContext('2d'), l, 0, i * 9, 1, color); });
    box.className = 'px'; sr.className = 'sr'; sr.textContent = text; box.appendChild(c); box.appendChild(sr);
    return box;
  }

  /* ------------------------------------------------------------ painting helpers */
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function layer(w) { var c = document.createElement('canvas'); c.width = w; c.height = H; return c; }
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function rect(g, c, x, y, w, h) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  /* ---- the sky: ten colors, dithered into each other, and the sun going down behind the towers */
  var SKY = ['#1a1145', '#2b1860', '#472076', '#70277f', '#a23079', '#d3436c', '#f0655b', '#fa8e4f', '#ffbd58', '#ffe08a'];
  var SX = 60, SUN = { x: 352 + SX, y: 134, r: 48 };       // SX: extra sky on the left, seen when the view moves to the menu
  var skyLayer = layer(W + SX);
  (function () {
    var g = skyLayer.getContext('2d'), x, y;
    for (y = 0; y < 200; y++) {
      var f = Math.pow(y / 199, 0.86) * (SKY.length - 1), a = Math.floor(f), part = f - a;
      for (x = 0; x < W + SX; x++) { g.fillStyle = SKY[Math.min(SKY.length - 1, a + (part * 16 > BAYER[(y % 4) * 4 + x % 4] + 0.5 ? 1 : 0))]; g.fillRect(x, y, 1, 1); }
    }
    for (var i = 0; i < 46; i++) { x = Math.floor(rnd() * (W + SX)); y = Math.floor(rnd() * 62); rect(g, y < 34 ? '#cfc4ff' : '#9a7fc4', x, y, 1, 1); }
    // glow, then the disc with the bands of an old game's sunset
    for (y = -70; y <= 70; y++) for (x = -70; x <= 70; x++) {
      var d = Math.sqrt(x * x + y * y);
      if (d > SUN.r && d < 66 && (66 - d) / 20 * 9 > BAYER[((y + 72) % 4) * 4 + (x + 72) % 4]) rect(g, '#ffc766', SUN.x + x, SUN.y + y, 1, 1);
      if (d <= SUN.r) rect(g, y < -26 ? '#fff6c8' : y < -8 ? '#ffe98f' : y < 12 ? '#ffd062' : '#ffae4d', SUN.x + x, SUN.y + y, 1, 1);
    }
    [-14, -4, 6, 16].forEach(function (b, i) { for (x = -SUN.r; x <= SUN.r; x++) if (x * x + b * b <= SUN.r * SUN.r) rect(g, '#f98f52', SUN.x + x, SUN.y + b, 1, 1 + (i >> 1)); });
  })();
  function cloud(w, top, low) {
    var c = document.createElement('canvas'), g; c.width = w; c.height = 9; g = c.getContext('2d');
    [[0.3, 0.3, 0], [0.18, 0.62, 2], [0.06, 0.86, 4], [0, 1, 6]].forEach(function (r, i) { rect(g, i < 2 ? top : low, w * r[0], r[2], w * r[1], 2); });
    rect(g, low, w * 0.2, 8, w * 0.5, 1); return c;
  }
  var CLOUDS = [[cloud(58, '#f58a78', '#b8457c'), 20, 58, 0.5], [cloud(40, '#f58a78', '#b8457c'), 300, 116, 0.35], [cloud(74, '#ffc083', '#e8626a'), 390, 96, 0.8], [cloud(50, '#ffc083', '#e8626a'), 120, 108, 0.7]];

  /* ---- downtown, north on the left as it is seen from the medical district. Heights are the real ones, 4 m to a pixel. */
  var CX = 90, city = layer(W + 180), lights = [];      // CX: how far the layer starts to the left of the title view
  (function () {
    var g = city.getContext('2d'), i, x;
    // farther away: one flat row
    for (x = 0; x < city.width;) { var w = 6 + Math.floor(rnd() * 13), h = 16 + Math.floor(rnd() * 30); rect(g, rnd() < 0.5 ? '#8d3a78' : '#7c3375', x, GROUND - h, w, h); x += w; }
    var DARK = ['#2a1a4c', '#3a2360', '#4d2d70'], WARM = ['#4a2a5e', '#6d3a6c', '#93506f'], PALE = ['#7a5a92', '#a77da4', '#d6a7ae'], BLUE = ['#22305f', '#33477e', '#4c6a9c'], RED = ['#5a1f42', '#84284a', '#b33b4c'];
    /* one block: shaded side, body and a sunlit edge, with windows */
    function block(x, w, m, c, step) {
      var top = GROUND - Math.round(m / 4), y, k; x += CX;
      rect(g, c[1], x, top, w, GROUND - top); rect(g, c[0], x + Math.ceil(w * 0.62), top, Math.floor(w * 0.38), GROUND - top); rect(g, c[2], x, top, 1, GROUND - top); rect(g, c[2], x, top, w, 1);
      for (y = top + 3; y < GROUND - 3; y += 3) for (k = x + 2; k < x + w - 1; k += step || 2) {
        var r = rnd(); if (r < 0.3) { rect(g, r < 0.05 ? '#fff0b0' : r < 0.17 ? '#ffc35e' : c[0], k, y, 1, 1); if (r < 0.05) lights.push([k, y]); }
      }
      return top;
    }
    function mast(x, from, m, c) { var top = GROUND - Math.round(m / 4); rect(g, c || '#e9d9ea', x + CX, top, 1, from - top); return top; }
    [[-88, 16, 90], [-70, 12, 130], [-54, 18, 105], [-34, 12, 150], [-20, 14, 110], [-4, 12, 165], [468, 16, 120], [488, 12, 160], [504, 18, 95], [526, 14, 130], [544, 20, 85]].forEach(function (b, n) { block(b[0], b[1], b[2], [DARK, WARM, BLUE][n % 3]); });
    [[8, 12, 140], [66, 16, 120], [116, 12, 110], [158, 12, 170], [186, 12, 200], [212, 10, 185], [262, 14, 190], [306, 14, 210], [324, 16, 175], [342, 14, 230], [358, 16, 160], [376, 14, 205], [424, 12, 170], [446, 12, 185]].forEach(function (b, n) { block(b[0], b[1], b[2], [WARM, BLUE, DARK, PALE][n % 4]); });
    var t = block(22, 11, 235, PALE); rect(g, '#3f8f86', 24 + CX, t - 5, 7, 5); rect(g, '#3f8f86', 26 + CX, t - 8, 3, 3);       // Park Tower
    t = block(35, 13, 255, PALE); [35, 47].forEach(function (a) { rect(g, '#ffe9a8', a + CX - (a > 40 ? 1 : 0), t - 4, 2, 4); });    // 900 North Michigan and its lanterns
    // 875 North Michigan (the John Hancock Center): tapered and cross-braced
    (function () { var top = GROUND - 86, y, x0 = 50 + CX, w0 = 28, w1 = 16;
      for (y = top; y < GROUND; y++) { var f = (y - top) / 86, w = Math.round(w1 + (w0 - w1) * f), x = x0 + Math.round((w0 - w) / 2);
        rect(g, '#231640', x, y, w, 1); rect(g, '#6a4a86', x, y, 1, 1);
        var z = ((y - top) % 18) / 17; rect(g, '#6a4a86', x + z * (w - 1), y, 1, 1); rect(g, '#6a4a86', x + (1 - z) * (w - 1), y, 1, 1); if ((y - top) % 18 === 0) rect(g, '#6a4a86', x, y, w, 1); }
      rect(g, '#ffe9a8', x0 + 6, top + 1, w1, 1); [58, 69].forEach(function (a) { var e = mast(a, top, 457); rect(g, '#e2465a', a + CX, e + 6, 1, 5); rect(g, '#e2465a', a + CX, e + 17, 1, 5); lights.push([a + CX, e, '#ff5a5a']); }); })();
    block(82, 11, 262, WARM); block(96, 9, 296, BLUE);                                                                            // Water Tower Place, One Chicago
    [108, 119].forEach(function (a) { var top = GROUND - 45; for (var y = top; y < GROUND; y++) { var o = (y - top) % 3 === 2; rect(g, o ? '#4a2a5e' : '#b98aa4', a + CX + (o ? 1 : 0), y, o ? 7 : 9, 1); if (!o) rect(g, '#7a5a92', a + CX + 6, y, 3, 1); } rect(g, '#7a5a92', a + CX + 3, top - 4, 3, 4); });   // Marina City
    block(134, 22, 170, BLUE); block(134, 17, 255, BLUE); t = block(138, 12, 357, BLUE); mast(143, t, 423); mast(144, t, 400);     // Trump Tower, stepping back
    [[166, 240], [173, 305], [180, 365]].forEach(function (b, n) { var top = GROUND - Math.round(b[1] / 4); for (var y = top; y < GROUND; y++) { var s = Math.round(Math.sin((y + n * 9) / 7)); rect(g, '#2d6f8c', b[0] + CX + (s > 0 ? 1 : 0), y, 8, 1); rect(g, '#6fc0c4', b[0] + CX + (s > 0 ? 1 : 0), y, 2, 1); if (y % 5 === n) rect(g, '#1d4668', b[0] + CX + 2, y, 6, 1); } });   // the St. Regis
    t = block(196, 15, 346, PALE, 9); for (i = 2; i < 15; i += 2) rect(g, '#8a68a0', 196 + CX + i, t + 2, 1, GROUND - t);           // Aon Center's white piers
    t = block(218, 13, 255, WARM); for (i = 0; i < 7; i++) rect(g, i % 2 ? '#93506f' : '#d08a7c', 218 + CX + i, t - i * 2, 13 - i * 2, 2); mast(224, t - 12, 303);                                        // Two Prudential Plaza
    (function () { var x = 236 + CX, top = GROUND - 44; for (var k = 0; k < 14; k++) { rect(g, k < 7 ? '#d6a7ae' : '#a77da4', x + k, top + k, 1, 44 - k); if (k % 2) rect(g, '#4d2d70', x + k, top + k + 3, 1, 9); } })();   // the slanted roof at 150 North Michigan
    (function () { var top = GROUND - 65; for (var y = top; y < GROUND; y++) { var f = (y - top) / 65, w = Math.round(12 + 12 * f * f); rect(g, '#a77da4', 256 + CX - w / 2 + 6, y, w, 1); if (y % 3) rect(g, '#5b3a78', 256 + CX - w / 2 + 8, y, w - 4, 1); } })();   // Chase Tower's sweeping sides
    block(280, 14, 183, RED);                                                                                                        // the red one, 333 South Wabash
    t = block(290, 20, 220, WARM); t = block(293, 14, 270, WARM); [294, 305].forEach(function (a) { mast(a, t, 307, '#ffd9a0'); }); rect(g, '#ffe9a8', 297 + CX, t - 3, 6, 3);      // Franklin Center
    // Willis Tower: nine tubes that stop at different heights
    block(392, 30, 205, DARK); block(392, 20, 262, DARK); block(402, 20, 262, DARK); block(397, 20, 363, DARK); t = block(402, 10, 442, DARK);
    [205, 262, 363, 432].forEach(function (m, n) { var w = [30, 30, 20, 10][n]; rect(g, '#120b28', 407 + CX - w / 2, GROUND - m / 4 + 3, w, 2); });
    [404, 409].forEach(function (a) { var e = mast(a, t, 527); rect(g, '#e2465a', a + CX, e + 5, 1, 4); lights.push([a + CX, e, '#ff5a5a']); });
    t = block(430, 15, 262, WARM); rect(g, '#ffe9a8', 434 + CX, t - 6, 7, 6); rect(g, '#fff8dc', 435 + CX, t - 8, 5, 2); rect(g, '#ffe9a8', 431 + CX, t - 3, 2, 3); rect(g, '#ffe9a8', 442 + CX, t - 3, 2, 3);   // 311 South Wacker's lit crown
    block(458, 11, 273, BLUE);
    for (var y = GROUND - 26; y < GROUND; y++) for (x = 0; x < city.width; x++) if ((y - GROUND + 26) / 26 * 9 > BAYER[(y % 4) * 4 + x % 4]) { g.globalCompositeOperation = 'source-atop'; rect(g, '#a23f74', x, y, 1, 1); }   // haze
    g.globalCompositeOperation = 'source-over';
  })();

  /* ---- the medical center and the expressway */
  var FX = 200, near = layer(W + 400), roomLights = [], ROAD = 228;
  (function () {
    var g = near.getContext('2d'), x, y, i;
    rect(g, '#2a1b45', 0, GROUND, near.width, ROAD - GROUND);
    // the elevated tracks
    rect(g, '#46305f', 0, 200, near.width, 2); rect(g, '#1b1132', 0, 202, near.width, 2); for (x = 4; x < near.width; x += 22) { rect(g, '#1b1132', x, 204, 2, 24); rect(g, '#1b1132', x - 2, 204, 6, 1); }
    function old(x, w, top, c, arched) {                                            // the older brick and stone blocks round it
      x += FX; rect(g, c[1], x, top, w, ROAD - top); rect(g, c[2], x, top, w, 2); rect(g, c[2], x, top, 1, ROAD - top); rect(g, c[0], x + w - 4, top + 2, 4, ROAD - top);
      for (var y = top + 5; y < ROAD - 6; y += 7) for (var k = x + 4; k < x + w - 6; k += 5) { var lit = rnd() < 0.42; rect(g, lit ? '#ffcf70' : c[0], k, y, 2, 4); if (arched) rect(g, c[2], k, y - 1, 2, 1); if (lit && rnd() < 0.3) roomLights.push([k, y, 2, 4, c[0]]); }
    }
    var BRICK = ['#4a1c3a', '#86304a', '#bb5553'], STONE = ['#54406e', '#8a6c90', '#c79fa6'], CONC = ['#3d3160', '#66548a', '#9b83ab'];
    old(-190, 54, 184, CONC); old(-132, 40, 192, BRICK, true); old(-88, 60, 178, STONE); old(-26, 40, 190, BRICK, true); old(18, 46, 172, STONE); old(68, 40, 188, BRICK, true); old(100, 40, 196, CONC);
    old(338, 44, 194, CONC); old(376, 56, 176, STONE); old(434, 46, 188, BRICK, true); old(484, 58, 180, CONC); old(546, 44, 192, STONE); old(594, 60, 184, BRICK, true);

    /* The Tower, traced from an aerial photo: a white butterfly of rounded wings with ribbon windows, a green recessed
     * floor under it, a second curved block below that sweeps back to a glazed portal, and a steel screen on the planted roof.
     * u, v are the photo's coordinates; P puts them on the picture. Every wall is painted column by column between two curves. */
    var cx = 240 + FX, WHITE = ['#fffaf0', '#f8e6de', '#e3c6cf', '#bd9fbd', '#8d76a6'], PANE = ['#2b3f73', '#22305f'];
    function X(u) { return cx + (u - 715) * 0.136; }
    function Y(v) { return 229 + (v - 1300) * 0.1085; }
    function curve(pts) {                                                           // a smooth line through the points
      var m = pts.map(function (p, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
      return function (u) {
        if (u <= pts[0][0]) return pts[0][1];
        for (var i = 1; i < pts.length; i++) if (u <= pts[i][0]) {
          var a = pts[i - 1], b = pts[i], h = b[0] - a[0], t = (u - a[0]) / h, q = 1 - t;
          return a[1] * (1 + 2 * t) * q * q + m[i - 1] * h * t * q * q + b[1] * t * t * (3 - 2 * t) - m[i] * h * t * t * q;
        }
        return pts[pts.length - 1][1];
      };
    }
    function shape(c, pts) {                                                        // a filled outline with hard pixel edges
      var p = pts.map(function (q) { return [X(q[0]), Y(q[1])]; }), ys = p.map(function (q) { return q[1]; });
      for (var y = Math.floor(Math.min.apply(null, ys)); y <= Math.max.apply(null, ys); y++) {
        var hit = [];
        p.forEach(function (a, i) { var b = p[(i + 1) % p.length], m = y + 0.5; if ((a[1] <= m) !== (b[1] <= m)) hit.push(a[0] + (m - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); });
        hit.sort(function (a, b) { return a - b; });
        for (var i = 0; i + 1 < hit.length; i += 2) rect(g, c, hit[i], y, Math.round(hit[i + 1]) - Math.round(hit[i]), 1);
      }
    }
    function columns(from, to, paintColumn) { for (var x = Math.round(X(from)); x < Math.round(X(to)); x++) paintColumn(x, (x + 0.5 - cx) / 0.136 + 715); }
    /** A white wall from line `top` to line `low`, `floors` ribbons of windows, `tone(u)` 0 (lit) to 4 (shade). */
    function wall(from, to, top, low, floors, first, tone) {
      var ribbons = [], f, run = 0, last = null;
      for (f = 0; f < floors; f++) { var list = [], s = -rnd() * 60; while (s < 1700) { var len = 60 + rnd() * 130; list.push([s, s + len, rnd() < 0.27]); s += len + 15; } ribbons.push(list); }
      columns(from, to, function (x, u) {
        var a = Y(top(u)), b = Y(low(u)), k = tone(u, 0), h = (b - a) / (floors + first); if (last !== null) run += Math.sqrt(54 + Math.pow((top(u) - last), 2) * 0.35); last = top(u);
        rect(g, WHITE[k], x, a, 1, Math.round(b) - Math.round(a)); rect(g, WHITE[Math.max(0, k - 1)], x, a, 1, 1); rect(g, WHITE[Math.min(4, k + 1)], x, Math.round(b) - 1, 1, 1);
        ribbons.forEach(function (list, n) {
          var y = Math.round(a + h * (n + first)), tall = h > 6.2 ? 3 : 2;
          list.forEach(function (w) { if (run < w[0] || run >= w[1]) return; var dark = tone(u, y) > 2; rect(g, w[2] ? '#ffd77a' : PANE[dark ? 1 : 0], x, y, 1, tall); if (!w[2] && !dark) rect(g, '#5e86ab', x, y, 1, 1); if (w[2] && n % 2) roomLights.push([x, y, 1, tall, PANE[0]]); });
        });
      });
    }
    function steps(list) { return function (u) { var t = list[0][1]; list.forEach(function (s) { if (u >= s[0]) t = s[1]; }); return t; }; }

    // the ground: a paved plaza with a curved drive, rising to the back as it does from the air
    shape('#5b4a78', [[-10, 1310], [-10, 900], [1100, 780], [1345, 775], [1436, 960], [1436, 1310]]);
    [[1310, 0], [1215, 0.18], [1130, 0.36], [1055, 0.54], [990, 0.72]].forEach(function (r) { columns(760, 1436, function (x, u) { var y = Math.round(Y(r[0] - (u - 760) * 0.09)); if (y < ROAD) rect(g, '#665485', x, y, 1, 1); }); });
    shape('#7c6a94', [[740, 1310], [830, 1020], [1000, 900], [1330, 790], [1350, 800], [1390, 880], [1180, 990], [1040, 1130], [980, 1310]]);
    shape('#93809f', [[965, 1310], [1025, 1130], [1170, 985], [1385, 868], [1392, 884], [1185, 1000], [1045, 1140], [985, 1310]]);

    // the left side below the wing: terrace, glass front, curved wall
    shape('#38295a', [[100, 600], [530, 640], [530, 1240], [100, 1240]]);
    shape('#d8b3a6', [[95, 600], [160, 575], [530, 610], [530, 780], [320, 668], [215, 655]]); shape('#a07a92', [[330, 640], [530, 640], [530, 775], [470, 735]]);
    columns(195, 530, function (x, u) { var shade = u > 325; rect(g, shade ? '#2f5a50' : '#6fae7c', x, Y(545), 1, 9); if (!shade && x % 3 === 0) rect(g, '#a5d69a', x, Y(545), 1, 9); });
    rect(g, WHITE[1], X(155), Y(545), 2, 9);
    shape('#d9c0c8', [[30, 760], [140, 700], [140, 1240], [30, 1240]]);
    columns(140, 322, function (x, u) { var a = Math.round(Y(725 - (u - 140) * 0.33)), n = x - Math.round(X(140)); rect(g, '#33527f', x, a, 1, Y(1080) - a); for (var y = a; y < Y(1080); y++) if ((y - a) % 6 === 0 || (n + (Math.floor((y - a) / 6) % 2) * 2) % 4 === 0) rect(g, '#b9d3d8', x, y, 1, 1); else if ((n * 5 + y) % 23 < 3) rect(g, '#ffd77a', x, y, 1, 1); rect(g, WHITE[1], x, a - 1, 1, 1); });
    wall(320, 534, curve([[320, 662], [380, 672], [460, 720], [534, 800]]), curve([[320, 990], [400, 1030], [534, 1090]]), 3, 0.7, steps([[320, 1], [400, 2], [470, 3]]));

    // the older low building in front, with the signs
    (function () { var x = Math.round(X(-15)), w = Math.round(X(545)) - x, y = 192, k; rect(g, WHITE[1], x, y, w, ROAD - y); rect(g, WHITE[0], x, y, w, 2); rect(g, WHITE[3], x + w - 3, y + 2, 3, ROAD - y - 2);
      rect(g, '#33527f', x + 4, y + 5, w - 10, 7); for (k = 0; k * 6 < w - 10; k++) { if (rnd() < 0.4) rect(g, '#ffd77a', x + 5 + k * 6, y + 5, 5, 7); rect(g, WHITE[1], x + 4 + k * 6, y + 5, 1, 7); }
      rect(g, '#0c5a40', x + Math.round(w / 2) - 14, y + 3, 27, 11); letters(g, 'RUSH', x + Math.round(w / 2) - 12, y + 5, 1, '#8dffc4');
      rect(g, '#ffe7a0', x + 4, ROAD - 10, w - 10, 8); for (k = x + 4; k < x + w - 7; k += 7) rect(g, '#a9718a', k, ROAD - 10, 1, 8);
      k = x + Math.round(w / 2) - 30; rect(g, '#c8283c', k, ROAD - 20, 59, 10); rect(g, '#ff6a6a', k, ROAD - 20, 59, 1); letters(g, 'EMERGENCY', k + 3, ROAD - 18, 1, '#fff6ee'); })();

    // the lower block: a rounded front that sweeps back to the right
    [[590, 1300], [716, 1290], [965, 960]].forEach(function (c) { rect(g, '#6b5788', X(c[0]) - 1, Y(c[1] - 110), 2, Y(c[1]) - Y(c[1] - 110)); });
    shape('#1b1132', [[1040, 780], [1320, 700], [1320, 800], [1080, 880]]);
    [1120, 1165, 1230].forEach(function (u) { rect(g, '#6b5788', X(u), Y(720), 1, 12); });
    var lowTop = curve([[528, 800], [545, 850], [590, 880], [640, 890], [690, 882], [740, 855], [800, 785], [850, 705], [900, 625], [940, 585], [1000, 562], [1100, 535], [1200, 510], [1345, 468]]);
    wall(1040, 1345, lowTop, function (u) { return lowTop(u) + 72; }, 0, 1, steps([[0, 0]]));
    columns(1080, 1296, function (x, u) { var a = Math.round(Y(603 - (u - 1080) * 0.27)), n = x - Math.round(X(1080)), low = Math.round(Y(745 - (u - 1080) * 0.27)); rect(g, '#33527f', x, a, 1, low - a); for (var y = a; y < low; y++) if ((y - a) % 5 === 0 || (n + (Math.floor((y - a) / 5) % 2) * 2) % 4 === 0) rect(g, '#b9d3d8', x, y, 1, 1); else if ((n * 7 + y * 3) % 29 < 6) rect(g, '#ffd77a', x, y, 1, 1); rect(g, WHITE[0], x, low, 1, 2); });
    wall(528, 1062, lowTop, curve([[528, 1150], [545, 1200], [590, 1236], [640, 1246], [690, 1236], [740, 1195], [790, 1110], [840, 1000], [890, 915], [940, 882], [1062, 850]]), 4, 0.85, steps([[528, 2], [545, 1], [575, 0], [700, 1], [770, 2], [905, 1], [960, 0]]));
    shape(WHITE[1], [[1042, 640], [1084, 625], [1084, 902], [1042, 912]]); shape(WHITE[2], [[1072, 628], [1086, 625], [1086, 900], [1072, 906]]);
    shape(WHITE[0], [[1312, 480], [1347, 470], [1347, 780], [1312, 792]]); shape(WHITE[2], [[1334, 480], [1348, 470], [1348, 780], [1334, 785]]);

    // the recessed floor: a terrace, green glass and white columns
    var upLow = curve([[524, 725], [545, 758], [590, 782], [640, 790], [690, 780], [740, 745], [800, 675], [850, 600], [900, 528], [940, 498], [1000, 482], [1100, 456], [1200, 430], [1300, 405], [1340, 385]]);
    columns(534, 1330, function (x, u) { var a = Math.round(Y(upLow(u) - 20)), b = Math.round(Y(lowTop(u))); rect(g, '#e0b8a4', x, a, 1, b - a); });
    columns(590, 1256, function (x, u) { var a = Math.round(Y(upLow(u) - 20)), b = Math.round(Y(u < 740 ? 822 + (u - 590) * 0.04 : lowTop(u) - 26)); rect(g, u < 690 ? '#2f5a50' : u < 900 ? '#4f8f66' : '#7dbd84', x, a, 1, b - a); if (u > 740 && x % 4 === 0) rect(g, '#a5d69a', x, a, 1, b - a); });
    [580, 708, 1284].forEach(function (u) { var a = Y(upLow(u) - 10); rect(g, WHITE[1], X(u), a, 2, Y(lowTop(u) - 14) - a); });

    // the butterfly: the wing on the left, the round front and the wing on the right, with their planted roofs
    shape(WHITE[1], [[88, 262], [92, 235], [135, 215], [300, 190], [480, 168], [540, 170], [540, 275], [88, 275]]); shape('#7f9a5c', [[205, 256], [300, 216], [420, 200], [500, 200], [500, 258]]); shape('#a3b86c', [[215, 254], [300, 224], [390, 214], [330, 254]]);
    wall(88, 526, curve([[88, 252], [105, 264], [160, 270], [300, 268], [526, 262]]), curve([[88, 515], [105, 540], [160, 551], [526, 551]]), 5, 0.95, function (u, y) { var v = 1300 + ((y || Y(300)) - 229) / 0.1085; return u < 105 ? 2 : u < 130 ? 1 : v > 551 - (u - 330) * 1.35 && y ? 3 : 0; });
    columns(330, 526, function (x, u) { for (var y = Math.round(Y(551 - (u - 330) * 1.35)); y < Math.round(Y(551)); y++) { g.globalAlpha = 0.5; rect(g, '#6a5490', x, y, 1, 1); g.globalAlpha = 1; } });   // the shadow of the round front
    var upTop = curve([[524, 372], [545, 398], [590, 415], [640, 420], [690, 413], [740, 392], [800, 347], [850, 300], [900, 258], [940, 234], [1000, 218], [1100, 195], [1200, 171], [1300, 152], [1340, 150]]);
    shape(WHITE[1], [[524, 380], [518, 262], [500, 215], [700, 160], [960, 128], [1100, 122], [1260, 124], [1325, 134], [1340, 152], [1300, 165], [1100, 210], [940, 250], [850, 315], [740, 405], [640, 432], [545, 412]]);
    shape('#7f9a5c', [[572, 270], [584, 350], [620, 374], [670, 376], [730, 354], [790, 306], [850, 254], [910, 216], [980, 200], [1225, 162], [1190, 146], [960, 146]]); shape('#a3b86c', [[600, 280], [620, 345], [690, 345], [790, 275], [880, 215], [960, 185], [800, 220]]);
    wall(524, 1340, upTop, upLow, 5, 0.95, steps([[524, 2], [542, 1], [572, 0], [705, 1], [765, 2], [905, 1], [960, 0], [1300, 1], [1326, 2]]));

    // the steel screen round the roof plant, with the name on it
    var ring = curve([[528, 190], [545, 200], [620, 200], [720, 188], [860, 155], [970, 108]]), ringLow = curve([[528, 232], [560, 262], [620, 272], [700, 266], [840, 232], [970, 180]]);
    shape('#d9cfe0', [[528, 192], [545, 158], [640, 112], [780, 76], [880, 66], [940, 86], [970, 110], [860, 160], [720, 195], [560, 205]]); shape('#6d5f8a', [[560, 188], [640, 130], [790, 94], [880, 84], [935, 104], [850, 145], [720, 178], [600, 196]]); shape('#a99fb8', [[640, 178], [660, 140], [800, 108], [885, 110], [860, 135], [720, 172]]);
    columns(528, 972, function (x, u) { var a = Math.round(Y(ring(u))), b = Math.round(Y(ringLow(u))); rect(g, u < 560 || u > 940 ? '#77699a' : x % 3 ? '#a99fbf' : '#8c80a8', x, a, 1, b - a); rect(g, '#efe6ee', x, a, 1, 1); rect(g, '#5a4c7c', x, b, 1, 1); });

    // trees
    for (i = 0; i < 44; i++) { x = Math.floor(i * near.width / 44 + rnd() * 10); if (x > cx - 108) continue; y = ROAD - 9 - Math.floor(rnd() * 5); rect(g, '#1a1030', x + 3, y + 6, 2, ROAD - y - 6); rect(g, '#23473f', x, y + 1, 8, 6); rect(g, '#23473f', x + 1, y, 6, 8); rect(g, '#4f8a5a', x + 1, y + 1, 4, 2); rect(g, '#7cb46a', x + 2, y, 2, 1); }
    // the expressway
    rect(g, '#6d5a86', 0, ROAD, near.width, 2); rect(g, '#3d2f5c', 0, ROAD + 2, near.width, 1); rect(g, '#241a3c', 0, ROAD + 3, near.width, H - ROAD - 3);
    rect(g, '#2d2148', 0, 247, near.width, 1); for (x = 0; x < near.width; x += 16) rect(g, '#e8d6c0', x, 247, 8, 1); rect(g, '#f0b94e', 0, ROAD + 4, near.width, 1);
    for (i = 0; i < 260; i++) rect(g, rnd() < 0.5 ? '#2f2349' : '#1d1433', rnd() * near.width, 234 + rnd() * 34, 2, 1);
  })();

  /* ---- traffic */
  function car(c, roof) { var k = document.createElement('canvas'), g; k.width = 20; k.height = 9; g = k.getContext('2d'); rect(g, roof, 5, 0, 9, 4); rect(g, '#bfe3ee', 6, 1, 3, 2); rect(g, '#bfe3ee', 10, 1, 3, 2); rect(g, c, 0, 3, 20, 4); rect(g, '#120b20', 3, 6, 4, 3); rect(g, '#120b20', 13, 6, 4, 3); rect(g, '#fff3b0', 0, 4, 1, 2); rect(g, '#ff4a4a', 19, 4, 1, 2); return k; }
  var ambulance = (function () { var k = document.createElement('canvas'), g; k.width = 36; k.height = 18; g = k.getContext('2d');
    rect(g, '#fff8ee', 0, 2, 26, 12); rect(g, '#e8d3d6', 0, 12, 36, 2); rect(g, '#fff8ee', 26, 5, 7, 9); rect(g, '#fff8ee', 32, 9, 4, 5); rect(g, '#5e86ab', 27, 6, 5, 4); rect(g, '#d9293e', 0, 9, 36, 2);
    rect(g, '#d9293e', 9, 3, 2, 5); rect(g, '#d9293e', 7, 4, 6, 2); rect(g, '#5e86ab', 18, 4, 5, 3); rect(g, '#120b20', 4, 13, 6, 5); rect(g, '#120b20', 25, 13, 6, 5); rect(g, '#8a76a4', 6, 15, 2, 1); rect(g, '#8a76a4', 27, 15, 2, 1); rect(g, '#fff3b0', 35, 10, 1, 2); return k; })();
  var CARS = [[car('#d9476b', '#7c2548'), 40, -26, 236], [car('#4ea3b4', '#26566e'), 260, -26, 236], [car('#f0b94e', '#98652d'), 520, -26, 236]];

  /* ------------------------------------------------------------ one picture */
  var pan = 0, aim = 0, clock = 0;                                   // pan 0: title, tower in the middle; 1: menu, tower to the right
  var MOVE = { sun: 60, city: 26, near: 164 };
  function wrap(v, n) { return ((v % n) + n) % n; }
  function paint() {
    var p = pan * pan * (3 - 2 * pan), cityX = Math.round(MOVE.city * p) - CX, nearX = Math.round(MOVE.near * p) - FX, beat = Math.floor(clock * 4), i;
    out.drawImage(skyLayer, Math.round(MOVE.sun * p) - SX, 0);
    CLOUDS.forEach(function (c) { out.drawImage(c[0], Math.round(wrap(c[1] + clock * c[3] + 90, W + 180) - 90), c[2]); });
    var plane = Math.round(wrap(clock * 9, 900) - 60); rect(out, '#2b1860', plane, 14, 7, 1); rect(out, '#2b1860', plane + 2, 13, 2, 3); if (beat % 4 === 0) rect(out, '#ff5a5a', plane + 3, 16, 1, 1); if (beat % 4 === 2) rect(out, '#ffffff', plane, 14, 1, 1);
    out.drawImage(city, cityX, 0);
    lights.forEach(function (l, n) { if (l[2] ? beat % 6 < 3 : (beat + n * 7) % 23 < 2) rect(out, l[2] || '#4d2d70', l[0] + cityX, l[1], 1, 1); });
    
    out.drawImage(near, nearX, 0);
    roomLights.forEach(function (l, n) { if ((Math.floor(clock / 3) + n * 5) % 19 === 0) rect(out, l[4], l[0] + nearX, l[1], l[2], l[3]); });
    CARS.forEach(function (c) { out.drawImage(c[0], Math.round(wrap(c[1] + clock * c[2] + nearX + FX, 760) - 40), c[3]); });
    var ax = Math.round(wrap(90 + clock * 34 + (nearX + FX) * 0.6, 720) - 60); out.drawImage(ambulance, ax, 249); rect(out, beat % 2 ? '#ff3b4e' : '#5aa2ff', ax + 20, 249, 5, 2); rect(out, beat % 2 ? '#5aa2ff' : '#ff3b4e', ax + 3, 249, 5, 2);
    if (!still) { out.globalAlpha = 0.22; rect(out, beat % 2 ? '#ff3b4e' : '#5aa2ff', ax + 2, 267, 32, 2); out.globalAlpha = 1; }
  }
  var showing = false, before = 0, due = 0;
  function loop(now) {
    if (!showing) return;
    var dt = Math.min(0.1, (now - before) / 1000); before = now;
    if (!still) clock += dt;
    if (pan !== aim) pan = still ? aim : aim > pan ? Math.min(aim, pan + dt / 0.8) : Math.max(aim, pan - dt / 0.8);
    if (now >= due) { paint(); due = now + (pan !== aim ? 30 : 95); }
    requestAnimationFrame(loop);
  }
  function show(name, to) {
    root.hidden = false; root.className = name; ui.textContent = ''; aim = to; window.Music.play();
    if (!showing) { showing = true; pan = to; before = performance.now(); due = 0; requestAnimationFrame(loop); }
  }

  /* ------------------------------------------------------------ the title */
  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }
  function button(cls, fn) { var b = el('button', cls); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function logo() {
    var c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 300; c.height = 88;
    function word(text, x, y, k, fill, side) {
      var o = [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, -2], [-2, 2], [2, 2], [3, 3], [4, 4], [2, 4], [4, 2]];
      o.forEach(function (d) { letters(g, text, x + d[0], y + d[1], k, '#160c33'); }); letters(g, text, x + 1, y + 1, k, side); letters(g, text, x, y, k, fill);
    }
    function sunset(t) { return t < 0.2 ? '#fffbe0' : t < 0.42 ? '#ffe98f' : t < 0.62 ? '#ffc04f' : t < 0.82 ? '#ff8f4f' : '#f0566a'; }
    function neon(t) { return t < 0.25 ? '#e6fff6' : t < 0.55 ? '#8ff5df' : t < 0.8 ? '#3fcbd0' : '#2b91c4'; }
    word('GRAND', 8, 4, 4, sunset, '#8c2358'); word('TRAUMA', 144, 4, 4, sunset, '#8c2358'); word('ADVANCE', 26, 46, 4, sunset, '#8c2358'); word('VI', 208, 43, 5, neon, '#1b4b86');
    c.className = 'fs-logo'; c.setAttribute('aria-hidden', 'true');
    return c;
  }
  /* the music button, on every one of these screens. The first click anywhere is what lets the browser play sound,
   * so if that click lands here while the music is already set to on, it starts the tune and does not switch it off. */
  (function () {
    if (!window.Music.supported) return;
    var first = false, b = button('fs-btn fs-music', function (ev) { if (!(first && window.Music.on())) window.Music.set(!window.Music.on()); first = false; label(); if (ev.detail) b.blur(); });
    function label() { b.textContent = ''; b.appendChild(px(window.Music.on() ? 'Music on' : 'Music off', 4, window.Music.on() ? '#8ff5df' : '#b9a3d2')); }
    window.addEventListener('pointerdown', function () { first = window.Music.waiting(); }, true);
    window.addEventListener('keydown', function () { first = window.Music.waiting(); }, true);
    label(); root.appendChild(b);
  })();
  var go = null;                       // what Enter or the space bar does on the title
  function title(onStart, onFeedback) {
    show('fs-on-title', 0);
    var h = el('h1', 'sr'); h.textContent = 'Grand Trauma Advance VI'; ui.appendChild(h); ui.appendChild(logo());
    var b = button('fs-start', onStart); b.appendChild(px('Start', 7, '#fff6d8')); ui.appendChild(b); go = onStart;
    if (onFeedback) { var f = button('fs-btn fs-say', onFeedback); f.appendChild(px('Feedback', 4, '#fff6ee')); ui.appendChild(f); }
  }

  /* ------------------------------------------------------------ a comment
   * o: { max, send(text) -> promise, onBack() } */
  function feedback(o) {
    show('fs-on-feedback', 0); go = null;
    var box = el('form', 'fs-panel fs-ask fs-wide'), h = el('h1'), a = el('p'), busy = false; h.appendChild(px('Feedback', 6, '#ffe98f')); box.appendChild(h);
    a.appendChild(px('What worked, what did not, what should change?', 3, '#f4b9b4', 62)); box.appendChild(a);
    var input = el('textarea', 'fs-input fs-text'); input.id = 'feedbackText'; input.maxLength = o.max; input.setAttribute('aria-label', 'Your feedback'); input.setAttribute('aria-describedby', 'feedbackNote'); box.appendChild(input);
    var note = el('div', 'fs-note'); note.id = 'feedbackNote'; note.setAttribute('role', 'status'); box.appendChild(note);
    function say(text, color) { note.textContent = ''; if (text) note.appendChild(px(text, 3, color, 62)); }
    var foot = el('div', 'fs-foot'), ok = el('button', 'fs-btn main'); ok.type = 'submit'; ok.appendChild(px('Send', 4, '#fff6ee')); foot.appendChild(ok);
    var back = button('fs-btn', o.onBack); back.appendChild(px('Back', 4, '#fff6ee')); foot.appendChild(back); box.appendChild(foot);
    input.addEventListener('input', function () { if (!busy) say(''); });
    box.addEventListener('submit', function (ev) {
      ev.preventDefault(); if (busy) return;
      var text = input.value.trim(); if (!text) { say('Write something first.', '#ff8a7a'); input.focus(); return; }
      busy = true; input.readOnly = true; say('Sending...', '#d9c4ea');
      o.send(text).then(function () {
        if (!box.isConnected) return;
        input.remove(); ok.remove(); a.textContent = ''; note.textContent = ''; a.appendChild(px('Thank you. Your feedback was sent.', 4, '#7df0a8')); back.focus();
      }, function () { busy = false; input.readOnly = false; say('That could not be sent. Your text is still here, so please try again.', '#ff8a7a'); });
    });
    ui.appendChild(box); input.focus();
  }

  /* ------------------------------------------------------------ the case menu
   * o: { cases: [{ id, number, who, line, thumb, grade }], onPick(caseId), buttons: [{ label, fn }], player: { name, buttons } or null }
   * Clicking a case starts it. */
  var GRADE = { A: '#7df0a8', B: '#7df0a8', C: '#ffd062', D: '#ff8a7a', F: '#ff8a7a' };
  function menu(o) {
    show('fs-on-menu', 1); go = null;
    var box = el('div', 'fs-panel'), h = el('h1'); h.appendChild(px('Select a case', 6, '#ffe98f')); box.appendChild(h);
    var sub = el('p'); sub.appendChild(px('School bus crash. 5 children. 5 minutes each.', 3, '#f4b9b4')); box.appendChild(sub);
    var list = el('div', 'fs-cases');
    o.cases.forEach(function (c) {
      var b = button('fs-case', function () { o.onPick(c.id); }); b.dataset.case = c.id;
      var n = el('span', 'fs-num'); n.appendChild(px(String(c.number), 8, '#ffe98f')); b.appendChild(n);
      var t = el('canvas', 'fs-thumb'), im = new Image(); t.width = 36; t.height = 26; t.setAttribute('aria-hidden', 'true');
      im.onload = function () { var s = im.width / 36, hh = Math.min(im.height, 26 * s); t.getContext('2d').imageSmoothingQuality = 'high'; t.getContext('2d').drawImage(im, 0, (im.height - hh) / 2, im.width, hh, 0, 0, 36, 26); }; im.src = c.thumb; b.appendChild(t);
      var mid = el('span', 'fs-who'); mid.appendChild(px(c.who, 4, '#fff6ee')); mid.appendChild(px(c.line, 3, '#d9c4ea', 40)); b.appendChild(mid);
      var g = el('span', 'fs-grade');
      if (c.grade) { g.appendChild(px('Grade ' + c.grade, 4, GRADE[c.grade] || '#fff6ee')); } else g.appendChild(px('Waiting', 3, '#b9a3d2'));
      b.appendChild(g); list.appendChild(b);
    });
    box.appendChild(list);
    var foot = el('div', 'fs-foot');
    o.buttons.forEach(function (x) { var b = button('fs-btn' + (x.main ? ' main' : ''), x.fn); b.appendChild(px(x.label, 3, '#fff6ee')); foot.appendChild(b); });
    box.appendChild(foot); ui.appendChild(box);
    if (o.player) {
      var who = el('div', 'fs-panel fs-player'); who.appendChild(px('Player', 3, '#f4b9b4')); who.appendChild(px(o.player.name, 6, '#ffe98f'));
      o.player.buttons.forEach(function (x) { var b = button('fs-btn' + (x.main ? ' main' : ''), x.fn); b.appendChild(px(x.label, 3, '#fff6ee')); who.appendChild(b); });
      ui.appendChild(who);
    }
  }

  /* ------------------------------------------------------------ the username
   * o: { value, max, check(name) -> problem or '', taken(name) -> bool, onDone(name), onBack() } */
  function player(o) {
    show('fs-on-player', 1); go = null;
    var box = el('form', 'fs-panel fs-ask'), h = el('h1'), agreed = null; h.appendChild(px('Choose a username', 6, '#ffe98f')); box.appendChild(h);
    var a = el('p'); a.appendChild(px('It does not have to be your real name. Everyone who plays can see it on the high scores.', 3, '#f4b9b4', 60)); box.appendChild(a);
    var input = el('input', 'fs-input'); input.type = 'text'; input.id = 'playerName'; input.name = 'player-name'; input.maxLength = o.max; input.autocomplete = 'off'; input.spellcheck = false; input.value = o.value || ''; input.setAttribute('aria-label', 'Username'); input.setAttribute('aria-describedby', 'playerNote'); box.appendChild(input);
    var note = el('div', 'fs-note'); note.id = 'playerNote'; note.setAttribute('role', 'status'); box.appendChild(note);
    function say(text, color) { note.textContent = ''; note.appendChild(px(text, 3, color, 60)); }
    function hint() { say('Up to ' + o.max + ' letters or numbers. Use the same name each time to keep your scores together.', '#d9c4ea'); }
    hint();
    var foot = el('div', 'fs-foot'), ok = el('button', 'fs-btn main'); ok.type = 'submit'; ok.appendChild(px('Continue', 4, '#fff6ee')); foot.appendChild(ok);
    var back = button('fs-btn', o.onBack); back.appendChild(px('Back', 4, '#fff6ee')); foot.appendChild(back); box.appendChild(foot);
    input.addEventListener('input', function () { agreed = null; hint(); });
    box.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var bad = o.check(input.value); if (bad) { say(bad, '#ff8a7a'); input.focus(); return; }
      if (o.taken(input.value) && agreed !== input.value) { agreed = input.value; say('That name is already on the high scores. If it is yours, press Continue again. If not, choose another.', '#ffd062'); return; }
      o.onDone(input.value);
    });
    ui.appendChild(box); input.focus(); input.select();
  }

  /* ------------------------------------------------------------ the high scores
   * o: { tabs: [{ id, label, line }], tab, load() -> promise, rows(id) -> ranked rows, buttons } */
  var SHOWN = 10;
  function scores(o) {
    show('fs-on-scores', 1); go = null;
    var box = el('div', 'fs-panel fs-board'), h = el('h1'), at = o.tab, state = 'wait'; h.appendChild(px('High scores', 6, '#ffe98f')); box.appendChild(h);
    var tabs = el('div', 'fs-tabs'), body = el('div', 'fs-rows'); body.setAttribute('aria-live', 'polite');
    o.tabs.forEach(function (t) { var b = button('fs-btn', function () { at = t.id; draw(); }); b.dataset.tab = t.id; b.appendChild(px(t.label, 3, '#fff6ee')); tabs.appendChild(b); });
    function cell(tr, tag, text, k, color) { var c = el(tag); if (text !== '') c.appendChild(px(text, k, color)); tr.appendChild(c); }
    function draw() {
      Array.prototype.forEach.call(tabs.children, function (b) { var here = b.dataset.tab === at; b.classList.toggle('main', here); b.setAttribute('aria-pressed', here); });
      body.textContent = '';
      var tab = o.tabs.filter(function (t) { return t.id === at; })[0], all = at === 'all', line = el('p'); line.appendChild(px(tab.line, 3, '#f4b9b4', 66)); body.appendChild(line);
      if (state !== 'ok') { var w = el('p', 'fs-empty'); w.appendChild(px(state === 'wait' ? 'Loading scores...' : 'The high scores cannot be reached right now. Your results are kept and sent later.', 4, '#d9c4ea', 48)); body.appendChild(w); return; }
      var list = o.rows(at), top = list.slice(0, SHOWN), mine = list.filter(function (r) { return r.me; })[0];
      if (!list.length) { var n = el('p', 'fs-empty'); n.appendChild(px('No scores yet. Be the first.', 4, '#d9c4ea')); body.appendChild(n); return; }
      if (mine && top.indexOf(mine) < 0) top.push(mine);                     // the player always sees where they stand
      var tb = el('table'), hr = el('tr');
      ['Rank', 'Player'].concat(all ? ['Cases'] : [], ['Score', 'Grade']).forEach(function (t) { cell(hr, 'th', t, 3, '#b9a3d2'); }); tb.appendChild(hr);
      top.forEach(function (r) {
        var tr = el('tr', r.me ? 'me' : ''), c = r.me ? '#ffe98f' : '#fff6ee';
        cell(tr, 'td', String(r.rank), 4, c); cell(tr, 'td', r.name, 4, c); if (all) cell(tr, 'td', r.cases + '/' + (o.tabs.length - 1), 4, c);
        cell(tr, 'td', String(r.score), 4, c); cell(tr, 'td', r.grade || '-', 4, GRADE[r.grade] || '#b9a3d2'); tb.appendChild(tr);
      });
      body.appendChild(tb);
    }
    box.appendChild(tabs); box.appendChild(body);
    var foot = el('div', 'fs-foot'); o.buttons.forEach(function (x) { var b = button('fs-btn' + (x.main ? ' main' : ''), x.fn); b.appendChild(px(x.label, 3, '#fff6ee')); foot.appendChild(b); }); box.appendChild(foot);
    ui.appendChild(box); draw();
    o.load().then(function () { state = 'ok'; }, function () { state = 'fail'; }).then(function () { if (box.isConnected) draw(); });
  }
  window.addEventListener('keydown', function (ev) {
    if (root.hidden || !document.querySelector('#modal').hidden) return;
    var here = document.activeElement; if (here && here.tagName === 'BUTTON' && !here.classList.contains('fs-start') && root.contains(here) && ev.code !== 'ArrowDown' && ev.code !== 'ArrowUp') return;   // the button in focus gets the key
    if (go && (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'NumpadEnter')) { ev.preventDefault(); if (!ev.repeat) go(); return; }
    var step = ev.code === 'ArrowDown' ? 1 : ev.code === 'ArrowUp' ? -1 : 0;
    if (step && !go && ui.querySelector('.fs-case')) { var all = Array.prototype.slice.call(ui.querySelectorAll('.fs-case')), at = all.indexOf(document.activeElement); ev.preventDefault(); all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length].focus(); }
  });

  window.FrontScreen = { title: title, menu: menu, player: player, scores: scores, feedback: feedback, hide: function () { showing = false; window.Music.stop(); root.hidden = true; ui.textContent = ''; go = null; }, shown: function () { return showing; } };
})();
