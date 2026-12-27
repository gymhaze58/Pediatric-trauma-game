/* The title screen and the case menu, in the style of an 8-bit game.
 * The picture is painted by code on a 480x270 grid and shown at four times the size: the Chicago skyline at sunset,
 * with the Tower of Rush University Medical Center in front. No image or font files are used.
 *   FrontScreen.title(onStart)     the title with its Start button
 *   FrontScreen.menu(options)      the numbered case list (game.js supplies the cases, levels and what the buttons do)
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
  var SX = 60, SUN = { x: 240 + SX, y: 140, r: 46 };       // SX: extra sky on the left, seen when the view moves to the menu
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

    /* The Tower: a white five-story "butterfly" of rounded wings on a broad rectangular base */
    var cx = 240 + FX, R = 37, WHITE = ['#fffaf0', '#f7e4dc', '#dcbfcb', '#b093b4', '#806a9b'], GLASS = ['#2b3f73', '#3f6594', '#22305f'];
    function wing(mid, top, floors, turn) {
      for (var dx = -R; dx < R; dx++) {
        var a = Math.asin((dx + 0.5) / R), n = Math.cos(a - turn), tone = n > 0.93 ? 0 : n > 0.74 ? 1 : n > 0.46 ? 2 : n > 0.12 ? 3 : 4, px0 = mid + dx;
        var drop = Math.round((1 - Math.cos(a)) * 2);                                 // the roof line bends away
        rect(g, WHITE[tone], px0, top + drop, 1, floors * 9 + 4 - drop);
        for (var f = 0; f < floors; f++) {
          var col = Math.floor((a + 1.571) * 7.2 + f * 2.3), pane = (col * 7 + f * 5) % 11, y0 = top + 5 + f * 9 + (f === 0 ? Math.min(1, drop) : 0);
          if (pane < 3) continue;                                                   // white panels, staggered from floor to floor
          var lit = (col * 13 + f * 29) % 17 < 4; rect(g, lit ? '#ffd77a' : GLASS[tone > 2 ? 2 : pane % 2], px0, y0, 1, 4); if (!lit && tone < 3) rect(g, '#86a9c6', px0, y0, 1, 1);
          if (lit && (col + f) % 5 === 0) roomLights.push([px0, y0, 1, 4, GLASS[0]]);
        }
        rect(g, WHITE[Math.min(4, tone + 2)], px0, top + floors * 9 + 4, 1, 1);
      }
    }
    var top = 136, base = 186;
    rect(g, '#8a76a4', cx - 34, top - 11, 68, 14); rect(g, '#c4adc4', cx - 34, top - 11, 68, 1); rect(g, '#66548a', cx + 20, top - 10, 14, 12);   // roof plant with the name on it
    letters(g, 'RUSH', cx - 11, top - 9, 1, '#0c5a40'); letters(g, 'RUSH', cx - 12, top - 9, 1, '#8dffc4');
    rect(g, '#53407a', cx - 14, top + 4, 28, base - top - 4); for (y = top + 8; y < base; y += 9) { rect(g, '#2b3f73', cx - 12, y, 24, 5); rect(g, '#5e86ab', cx - 12, y, 24, 1); for (i = 0; i < 3; i++) if (rnd() < 0.6) rect(g, '#ffd77a', cx - 9 + i * 7, y + 1, 3, 4); }   // the waist between the wings
    wing(cx - 46, top, 5, -0.55); wing(cx + 46, top, 5, 0.15);
    rect(g, '#3a2b5e', cx - 80, base - 1, 160, 3);                                  // shadow where the wings meet the base
    var bl = cx - 97, bw = 194; rect(g, '#f7e4dc', bl, base + 1, bw, ROAD - base - 1); rect(g, '#fffaf0', bl, base + 1, bw, 2); rect(g, '#dcbfcb', bl + 128, base + 3, 66, ROAD - base - 3); rect(g, '#b093b4', bl + bw - 4, base + 3, 4, ROAD - base - 3);
    for (i = 0; i < 3; i++) { y = base + 6 + i * 9; for (x = bl + 4; x < bl + bw - 5;) { var w = 4 + Math.floor(rnd() * 12); w = Math.min(w, bl + bw - 5 - x); var on = rnd() < 0.3; rect(g, on ? '#ffd77a' : '#33527f', x, y, w, 4); if (!on) rect(g, '#86a9c6', x, y, w, 1); else if (w < 9) roomLights.push([x, y, w, 4, '#33527f']); x += w + 1 + Math.floor(rnd() * 3); } }
    rect(g, '#ffe7a0', bl + 6, ROAD - 9, bw - 12, 7); for (x = bl + 6; x < bl + bw - 6; x += 7) rect(g, '#a9718a', x, ROAD - 9, 1, 7);              // the lobby, lit
    rect(g, '#c8283c', cx - 30, ROAD - 12, 61, 9); rect(g, '#ff6a6a', cx - 30, ROAD - 12, 61, 1); letters(g, 'EMERGENCY', cx - 26, ROAD - 11, 1, '#fff6ee');
    rect(g, '#fff6ee', cx - 30, ROAD - 3, 2, 3); rect(g, '#fff6ee', cx + 29, ROAD - 3, 2, 3);
    // trees
    for (i = 0; i < 44; i++) { x = Math.floor(i * near.width / 44 + rnd() * 10); if (x > cx - 104 && x < cx + 98) continue; y = ROAD - 9 - Math.floor(rnd() * 5); rect(g, '#1a1030', x + 3, y + 6, 2, ROAD - y - 6); rect(g, '#23473f', x, y + 1, 8, 6); rect(g, '#23473f', x + 1, y, 6, 8); rect(g, '#4f8a5a', x + 1, y + 1, 4, 2); rect(g, '#7cb46a', x + 2, y, 2, 1); }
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
    root.hidden = false; root.className = name; ui.textContent = ''; aim = to;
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
  var go = null;                       // what Enter or the space bar does on the title
  function title(onStart) {
    show('fs-on-title', 0);
    var h = el('h1', 'sr'); h.textContent = 'Grand Trauma Advance VI'; ui.appendChild(h); ui.appendChild(logo());
    var b = button('fs-start', onStart); b.appendChild(px('Start', 7, '#fff6d8')); ui.appendChild(b); go = onStart;
  }

  /* ------------------------------------------------------------ the case menu
   * o: { levels: [{ id, name, players }], level, onLevel(id), cases: [{ id, number, who, line, thumb, grade, gradeLevel }], onCase(id), buttons: [{ label, fn }] } */
  var GRADE = { A: '#7df0a8', B: '#7df0a8', C: '#ffd062', D: '#ff8a7a', F: '#ff8a7a' };
  function menu(o) {
    show('fs-on-menu', 1); go = null;
    var box = el('div', 'fs-panel'), h = el('h1'); h.appendChild(px('Select a case', 6, '#ffe98f')); box.appendChild(h);
    var sub = el('p'); sub.appendChild(px('School bus crash. 5 children. 5 minutes each.', 3, '#f4b9b4')); box.appendChild(sub);
    var seg = el('div', 'fs-levels'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Level');
    o.levels.forEach(function (l) {
      var b = button('fs-level', function () { o.onLevel(l.id); mark(l.id); }); b.dataset.tier = l.id;
      b.appendChild(px(l.name, 4, '#fff6ee')); b.appendChild(px(l.players, 3, '#d9c4ea', 19)); seg.appendChild(b);
    });
    function mark(id) { Array.prototype.forEach.call(seg.children, function (b) { b.classList.toggle('on', b.dataset.tier === id); b.setAttribute('aria-pressed', String(b.dataset.tier === id)); }); }
    mark(o.level); box.appendChild(seg);
    var list = el('div', 'fs-cases');
    o.cases.forEach(function (c) {
      var b = button('fs-case', function () { o.onCase(c.id); }); b.dataset.case = c.id;
      var n = el('span', 'fs-num'); n.appendChild(px(String(c.number), 8, '#ffe98f')); b.appendChild(n);
      var t = el('canvas', 'fs-thumb'), im = new Image(); t.width = 36; t.height = 26; t.setAttribute('aria-hidden', 'true');
      im.onload = function () { var s = im.width / 36, hh = Math.min(im.height, 26 * s); t.getContext('2d').imageSmoothingQuality = 'high'; t.getContext('2d').drawImage(im, 0, (im.height - hh) / 2, im.width, hh, 0, 0, 36, 26); }; im.src = c.thumb; b.appendChild(t);
      var mid = el('span', 'fs-who'); mid.appendChild(px(c.who, 4, '#fff6ee')); mid.appendChild(px(c.line, 3, '#d9c4ea', 40)); b.appendChild(mid);
      var g = el('span', 'fs-grade');
      if (c.grade) { g.appendChild(px('Grade ' + c.grade, 4, GRADE[c.grade] || '#fff6ee')); g.appendChild(px(c.gradeLevel, 3, '#d9c4ea')); } else g.appendChild(px('Waiting', 3, '#b9a3d2'));
      b.appendChild(g); list.appendChild(b);
    });
    box.appendChild(list);
    var foot = el('div', 'fs-foot');
    o.buttons.forEach(function (x) { var b = button('fs-btn' + (x.main ? ' main' : ''), x.fn); b.appendChild(px(x.label, 3, '#fff6ee')); foot.appendChild(b); });
    box.appendChild(foot); ui.appendChild(box);
  }

  window.addEventListener('keydown', function (ev) {
    if (root.hidden || !document.querySelector('#modal').hidden) return;
    if (go && (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'NumpadEnter')) { ev.preventDefault(); if (!ev.repeat) go(); return; }
    var step = ev.code === 'ArrowDown' ? 1 : ev.code === 'ArrowUp' ? -1 : 0;
    if (step && !go) { var all = Array.prototype.slice.call(ui.querySelectorAll('.fs-case')), at = all.indexOf(document.activeElement); ev.preventDefault(); all[at < 0 ? (step > 0 ? 0 : all.length - 1) : (at + step + all.length) % all.length].focus(); }
  });

  window.FrontScreen = { title: title, menu: menu, hide: function () { showing = false; root.hidden = true; ui.textContent = ''; go = null; }, shown: function () { return showing; } };
})();
