// Patient animation: player, behaviour model and integration. Works with any sheets that follow spec/ANIM_SPEC.md.
//   node test/t4.js            (server on port 8765, see t2.js)
const { chromium } = require('playwright');
let failed = 0;
const ok = (name, cond, info) => { if (!cond) failed++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); };

// Helpers that live in the page.
const helpers = () => {
  window.T = {
    A: Game.anim,
    base: f => f.replace(/\.[a-z]+$/, ''),
    img: src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }),
    px: (src, x, y, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(src, x, y, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; },
    // largest difference in what is seen, i.e. in colour x alpha (the colour of a nearly clear pixel means nothing)
    seenDiff: (a, b, skip) => { let m = 0; for (let i = 0; i < a.length; i += 4) if (!skip || !skip(i >> 2)) for (let j = 0; j < 4; j++) { const d = j === 3 ? a[i + 3] - b[i + 3] : (a[i + j] * a[i + 3] - b[i + j] * b[i + 3]) / 255; if (Math.abs(d) > m) m = Math.abs(d); } return m; },
    maxDiff: (a, b, skip) => { let m = 0; for (let i = 0; i < a.length; i++) if (!skip || !skip(i >> 2)) { const d = Math.abs(a[i] - b[i]); if (d > m) m = d; } return m; },
    // Compare a layer's canvas inside one channel's rect with the frame(s) the model says are showing.
    // Pixels that also belong to another channel that is moving are skipped. Returns the largest difference.
    async check(file, name) {
      const c = ANIM.channels[name], L = Game.anim.layers[file], sheet = c.sheets[T.base(file)];
      if (!sheet) return null;
      const pic = await T.img('assets/anim/' + sheet), cells = Game.anim.snapshot().frames[name], [x, y, w, h] = c.rect;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      cells.forEach(([f, a], i) => { g.globalAlpha = a; g.globalCompositeOperation = i ? 'lighter' : 'source-over'; g.drawImage(pic, (f % c.grid[0]) * w, Math.floor(f / c.grid[0]) * h, w, h, 0, 0, w, h); });
      const others = Object.keys(ANIM.channels).filter(k => k !== name && !Game.anim.channels.find(q => q.name === k).atRest).map(k => ANIM.channels[k].rect);
      const skip = p => { const X = x + p % w, Y = y + Math.floor(p / w); return others.some(r => X >= r[0] && X < r[0] + r[2] && Y >= r[1] && Y < r[1] + r[3]); };
      return T.seenDiff(T.px(L.canvas, x, y, w, h), g.getImageData(0, 0, w, h).data, skip);
    },
    async checkShown() {
      const out = {};
      for (const f of Object.keys(Game.anim.layers)) if (Game.layersOn[f]) for (const k of Object.keys(ANIM.channels)) { const d = await T.check(f, k); if (d !== null) out[T.base(f) + ':' + k] = d; }
      return out;
    }
  };
};

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const errs = [];
  const open = async (viewport, stub) => {
    const page = await browser.newPage({ viewport });
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
    const list = require('fs').readFileSync(__dirname + '/../game/js/manifest.js', 'utf8');
    await page.route('**/js/manifest.js', r => r.fulfill({ contentType: 'text/javascript', body: list + (stub === undefined ? '' : 'window.ANIMS.case1 = ' + stub + ';') + 'window.ANIM = window.ANIMS.case1;' }));
    await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
    await page.evaluate(() => { window.TIERS.play = 'hard'; }); await page.click('.fs-start'); await page.click('.fs-case[data-case="case1"]'); await page.waitForTimeout(300);
    return page;
  };
  const page = await open({ width: 1920, height: 1080 });
  await page.waitForFunction(() => Game.anim && Object.values(Game.anim.sheets).every(s => s.pic) && Object.values(Game.anim.layers).every(l => l.ready), null, { timeout: 20000 });
  await page.click('text=Take over care');
  await page.evaluate(helpers);

  // (a) elements
  const kinds = await page.evaluate(() => Object.keys(Game.M.layers).map(f => [f, Game.layerEl(f).tagName, Object.values(ANIM.channels).some(c => c.sheets[T.base(f)]), getComputedStyle(Game.layerEl(f)).zIndex == Game.M.layers[f].z, Game.layerEl(f).dataset.file === f]));
  ok('a  canvas for animated layers, img for the rest', kinds.every(k => (k[1] === 'CANVAS') === k[2] && k[3] && k[4]), kinds.map(k => k[0].replace(/\.\w+$/, '') + ':' + k[1]).join(' '));
  console.log('     memory', JSON.stringify(await page.evaluate(() => Game.anim.memory())));

  // presenter pause freezes him; a question does not
  await page.click('#btnPause');
  const t0 = await page.evaluate(() => Game.anim.t); await page.waitForTimeout(400);
  ok('   frozen while the presenter has paused', await page.evaluate(t => Game.anim.t === t, t0));
  await page.click('#btnPause'); await page.evaluate(() => { Game.hold(); T.t = Game.anim.t; T.c = Game.t; }); await page.waitForTimeout(500);
  const held = await page.evaluate(() => { const r = [Game.anim.t - T.t, Game.t - T.c]; Game.release(); return r; });
  ok('   keeps moving while a question holds the clock', held[0] > 0.2 && held[1] === 0, held);

  // From here the real-time loop is paused and the animation is stepped by hand.
  await page.click('#btnPause');
  await page.evaluate(() => { document.querySelector('#pauseVeil').hidden = true; });

  // (b) breathing
  const breath = await page.evaluate(() => {
    const A = Game.anim, out = {};
    for (const rr of [20, 28, 40]) {
      A.setSeed(3); A.setState({ rr, depth: 0.7, level: 'alert', breathing: true, agonal: false });
      let peaks = 0, up = false, last = 0, max = 0, trough = 1;
      for (let i = 0; i < 20 * 50; i++) { A.advance(0.02); const p = A.snapshot().breath; if (p > last) up = true; if (p < last && up) { peaks++; up = false; } if (p > max) max = p; last = p; }
      out[rr] = { peaks, expected: +(rr / 3).toFixed(1), max: +max.toFixed(2) };
    }
    A.setState({ breathing: false }); A.advance(3);
    const s = A.snapshot(); A.advance(20); const e = A.snapshot();
    out.stopped = [s.breath, e.breath, e.counts.breaths - s.counts.breaths, e.frames.breath];
    A.setState({ breathing: true, agonal: true, rr: 10 }); const b = A.snapshot().counts; let m = 0; for (let i = 0; i < 600; i++) { A.advance(0.05); m = Math.max(m, A.snapshot().breath); }
    out.agonal = { gasps: A.snapshot().counts.gasps - b.gasps, in: 30, depth: +m.toFixed(2) };
    return out;
  });
  ok('b  breaths in 20 s match the rate', [20, 28, 40].every(r => Math.abs(breath[r].peaks - r / 3) <= 1), breath);
  ok('b  chest at rest and still when breathing stops', breath.stopped[0] === 0 && breath.stopped[1] === 0 && breath.stopped[2] === 0 && breath.stopped[3].length === 1);
  ok('b  agonal gasps are rare and deep', breath.agonal.gasps >= 3 && breath.agonal.gasps <= 7 && breath.agonal.depth > 0.85);

  // (c) behaviour by level
  const lv = await page.evaluate(() => {
    const res = {}, seeds = [1, 2, 3, 4, 5, 6];
    let two = 0, det = true;
    for (const level of ['alert', 'drowsy', 'obtunded', 'unresponsive']) {
      const sum = { blinks: 0, heads: 0, limbs: 0, opens: 0, lid: 0, amp: 0 };
      for (const seed of seeds) {
        const A = new PatientAnim(null, ANIM, { seed });
        A.setState({ rr: 28, level }); A.advance(15);
        const c0 = A.snapshot().counts; let lid = 0, n = 0, h0 = A.snapshot().head, moved = 0;
        for (let i = 0; i < 1200; i++) {
          A.advance(0.1); const s = A.snapshot(); lid += s.lid; n++; moved = Math.max(moved, Math.abs(s.head - h0));
          if (A.channels.filter(c => c.kind === 'limb' && !c.atRest).length > 1) two++;
          if (s.limb) sum.amp = Math.max(sum.amp, s.limb.end);
        }
        const c1 = A.snapshot().counts;
        for (const k of ['blinks', 'heads', 'limbs', 'opens']) sum[k] += (c1[k] - c0[k]) / seeds.length;
        sum.lid += lid / n / seeds.length; if (level === 'unresponsive' && moved > 0) sum.heads += 100;
      }
      for (const k in sum) sum[k] = +sum[k].toFixed(2);
      res[level] = sum;
    }
    const run = step => { const A = new PatientAnim(null, ANIM, { seed: 9 }); for (let t = 0; t < 60 - 1e-9; t += step) A.advance(step); return A.snapshot().counts; };
    return { res, two, same: JSON.stringify(run(0.5)) === JSON.stringify(run(0.25)) };
  });
  console.log('     per 120 s, mean of 6 seeds:'); for (const k in lv.res) console.log('       ' + k.padEnd(13), JSON.stringify(lv.res[k]));
  const R = lv.res, falls = k => R.alert[k] > R.drowsy[k] && R.drowsy[k] > R.obtunded[k] - (k === 'limbs' ? 0 : 1e-9) && R.obtunded[k] >= R.unresponsive[k];
  ok('c  blinks, head turns and limb movements fall with the level', falls('blinks') && falls('heads') && falls('limbs'));
  ok('c  none when unresponsive', !R.unresponsive.blinks && !R.unresponsive.heads && !R.unresponsive.limbs && !R.unresponsive.opens && R.unresponsive.lid === 2);
  ok('c  never two limb channels off rest', lv.two === 0);
  ok('c  same seed, same behaviour whatever the step', lv.same);

  const blocked = await page.evaluate(() => {
    const def = JSON.parse(JSON.stringify(ANIM)), k = Object.keys(def.channels).find(n => Object.keys(def.channels[n].clips).length && n !== 'breath');
    def.channels[k].blockedBy = ['ov_blanket'];
    const A = new PatientAnim(null, def, { seed: 4 }); A.setState({ level: 'alert' });
    const count = () => { const c = A.snapshot().counts; return { all: c.limbs, ch: Object.keys(c.clips).filter(x => x.indexOf(k + '.') === 0).reduce((s, x) => s + c.clips[x], 0) }; };
    A.advance(300); const free = count();
    while (!(A.limb && A.limb.clip.channel.name === k && A.limb.phase === 'hold')) A.advance(0.02);        // blanket goes on mid-clip
    const before = count(); A.setLayers({ 'ov_blanket.png': true }); A.advance(0.3);
    const back = A.channels.find(c => c.name === k).atRest;
    for (let i = 0; i < 30; i++) { A.advance(10); A.trigger('pain'); } const after = count();
    // the same on a single clip, written as an object
    const one = JSON.parse(JSON.stringify(ANIM)), q = one.channels[k], c0 = Object.keys(q.clips)[0]; delete q.blockedBy; q.clips[c0] = { frames: q.clips[c0], blockedBy: ['ov_blanket'], note: 'x' };
    const B = new PatientAnim(null, one, { seed: 4 }); B.advance(300); const n0 = B.counts.clips[k + '.' + c0] || 0; B.setLayers({ 'ov_blanket.png': true }); B.advance(300);
    const clipOk = n0 > 0 && B.counts.clips[k + '.' + c0] === n0;
    return { clipOk, channel: k, playedFree: free.ch, whileCovered: after.ch - before.ch, othersWhileCovered: after.all - before.all, backAtRest: back };
  });
  ok('c  blockedBy respected with the blanket on', blocked.playedFree > 0 && blocked.whileCovered === 0 && blocked.othersWhileCovered > 0 && blocked.backAtRest && blocked.clipOk, blocked);

  const trig = await page.evaluate(() => {
    const out = {};
    for (const level of ['alert', 'drowsy', 'obtunded', 'unresponsive']) {
      const A = new PatientAnim(null, ANIM, { seed: 5 }); A.setState({ level }); A.advance(12);
      const watch = kind => { const c = A.snapshot().counts; A.trigger(kind); let lo = 2, hi = 0; for (let i = 0; i < 40; i++) { A.advance(0.05); if (!(A.blinkAt >= 0)) { const l = A.snapshot().lid; lo = Math.min(lo, l); hi = Math.max(hi, l); } } const d = A.snapshot().counts; return { lidMin: +lo.toFixed(1), lidMax: +hi.toFixed(1), heads: d.heads - c.heads, limbs: d.limbs - c.limbs }; };
      out[level] = { voice: watch('voice') }; A.advance(8); out[level].pain = watch('pain');
    }
    const A = new PatientAnim(null, ANIM, { seed: 6 }), B = new PatientAnim(null, ANIM, { seed: 6 }); B.trigger('calm'); A.advance(90); B.advance(90);
    out.calm = { usual: A.snapshot().counts.limbs + A.snapshot().counts.heads, calm: B.snapshot().counts.limbs + B.snapshot().counts.heads };
    return out;
  });
  ok('c  voice opens the eyes, fully, fully, half, not at all', ['alert', 'drowsy', 'obtunded', 'unresponsive'].map(l => trig[l].voice.lidMin).join() === '0,0,1,2', trig);
  ok('c  pain moves him unless unresponsive', trig.alert.pain.limbs >= 1 && trig.alert.pain.lidMax === 2 && trig.obtunded.pain.limbs >= 1 && !trig.unresponsive.pain.limbs && !trig.unresponsive.pain.heads);
  ok('c  calm: fewer movements', trig.calm.calm < trig.calm.usual);

  // (d) layers switched on mid-clip, compared with the sheets at once
  const midClip = name => page.evaluate(name => {
    const A = Game.anim; A.setState({ rr: 28, depth: 0.8, level: 'alert', breathing: true, agonal: false });
    let i = 0; do A.advance(0.05); while (++i < 40000 && !(A.limb && (!name || A.limb.clip.channel.name === name) && A.limb.phase === 'hold' && A.br.pos > 0.3));
    const s = A.snapshot(); return { limb: s.limb && s.limb.channel, breath: +s.breath.toFixed(2), head: +s.head.toFixed(1), lid: +s.lid.toFixed(1) };
  }, name);
  const SETS = [['patient_clothed.png', 'ov_monitoring.png', 'ov_wound_bleeding.png'], ['patient_exposed.png', 'ov_monitoring.png', 'ov_ecg_leads.png', 'ov_wound_controlled.png', 'ov_tourniquet.png'],
    ['patient_exposed.png', 'ov_o2_mask.png', 'ov_io_tibia.png', 'ov_iv_right.png'], ['patient_exposed.png', 'ov_o2_mask.png', 'ov_monitoring.png', 'ov_blanket.png'], ['patient_clothed.png', 'ov_monitoring.png', 'ov_wound_bleeding.png']];
  const limbNames = await page.evaluate(() => Game.anim.channels.filter(c => c.kind === 'limb').map(c => c.name));
  await page.evaluate(() => Game.anim.setSeed(11));
  let worst = 0, compared = 0;
  for (const set of SETS) for (const limb of limbNames) {
    if (limb === 'legs' && set.includes('ov_blanket.png')) continue;
    await page.evaluate(() => Game.setLayers(['bay_bg.jpg']));
    await midClip(limb);                                           // nothing is drawn meanwhile: every layer is stale
    const d = await page.evaluate(async set => { Game.setLayers(['bay_bg.jpg'].concat(set)); return T.checkShown(); }, set);
    for (const k in d) { compared++; if (d[k] > worst) worst = d[k]; if (d[k] > 5) console.log('     differs', set[0], limb, k, d[k]); }
  }
  ok('d  a newly shown layer has the current frame of every channel', compared > 30 && worst <= 5, { compared, largestDifference: worst });

  // running for a while with redraws only on change leaves the same picture as the model says
  worst = 0; for (let i = 0; i < 12; i++) { const d = await page.evaluate(async () => { for (let j = 0; j < 100; j++) Game.anim.advance(0.033); return T.checkShown(); }); for (const k in d) worst = Math.max(worst, d[k]); }
  ok('d  after 40 s of continuous play the canvases still match', worst <= 5, worst);

  // (e) outside the rects
  const outside = await page.evaluate(async () => {
    const rects = Object.values(ANIM.channels).map(c => c.rect), res = {};
    for (const f of Object.keys(Game.anim.layers)) {
      const im = await T.img('assets/' + f), a = T.px(im, 0, 0, 1920, 1080), b = Game.anim.layers[f].g.getImageData(0, 0, 1920, 1080).data;
      res[T.base(f)] = T.maxDiff(a, b, p => { const X = p % 1920, Y = (p - X) / 1920; return rects.some(r => X >= r[0] && X < r[0] + r[2] && Y >= r[1] && Y < r[1] + r[3]); });
    }
    return res;
  });
  ok('e  outside all rects every canvas equals its static picture', Object.values(outside).every(v => v === 0), outside);

  // (f) pictures
  const shoot = async (n, prep) => { await page.evaluate(prep); await page.waitForTimeout(1000); await page.screenshot({ path: 'shots/anim_' + n + '.png', clip: { x: 300, y: 64, width: 1020, height: 836 } }); };
  await page.evaluate(() => { document.querySelector('#bubbles').textContent = ''; const A = Game.anim; A.setSeed(21); A.setState({ rr: 28, depth: 0.7, level: 'alert', breathing: true, agonal: false }); Game.setLayers(['bay_bg.jpg', 'patient_clothed.png', 'ov_monitoring.png', 'ov_wound_bleeding.png']); });
  await shoot('1_rest', () => { Game.anim.advance(0.01); });
  await shoot('2_alert_turned', () => { const A = Game.anim; for (let i = 0; i < 9000 && !(Math.abs(A.headPos - A.headCh.restPose) >= A.headCh.poses * 0.3 && !A.turn); i++) A.advance(0.02); });
  await shoot('3_alert_limb_exposed', () => { const A = Game.anim; Game.setLayers(['bay_bg.jpg', 'patient_exposed.png', 'ov_monitoring.png', 'ov_ecg_leads.png', 'ov_wound_controlled.png', 'ov_tourniquet.png', 'ov_o2_mask.png']); for (let i = 0; i < 30000 && !(A.limb && A.limb.clip.channel.name === 'legs' && A.limb.phase === 'hold'); i++) A.advance(0.02); });
  await shoot('4_blink', () => { const A = Game.anim; for (let i = 0; i < 9000 && !(A.blinkAt >= 0 && A._lidNow() === 2); i++) A.advance(0.01); });
  await shoot('5_drowsy', () => { const A = Game.anim; A.setState({ level: 'drowsy' }); A.advance(4); for (let i = 0; i < 9000 && !(A._lidNow() === 1); i++) A.advance(0.01); });
  await shoot('6_unresponsive', () => { const A = Game.anim; A.setState({ level: 'unresponsive' }); A.advance(20); });

  // The case drives it: nothing is done, he slips away
  const p2 = await open({ width: 1366, height: 768 });
  await p2.waitForFunction(() => Object.values(Game.anim.sheets).every(s => s.pic));
  await p2.click('text=Take over care');
  const story = await p2.evaluate(() => {
    const log = []; let last = '', bad = 0, end = 0; Game.anim.setSeed(8); Game.C.tick(Game, 0);
    while (!Game.ended && end++ < 3000) {
      Game.advance(0.1); const s = Game.anim.snapshot(), g = Game.state.v.gcs, key = s.level + (s.breathing ? (Game.anim.s.agonal ? ' agonal' : '') : ' apnoeic');
      if (s.level !== Game.anim.levelFor(g) || s.breathing === Game.state.arrest) bad++;
      if (key !== last) { log.push({ t: +Game.t.toFixed(1), gcs: g, rr: Math.round(Game.state.v.rr), state: key, soFar: [s.counts.blinks, s.counts.heads, s.counts.limbs, s.counts.gasps] }); last = key; }
    }
    const t = Game.anim.t; return { log, bad, chest: Game.anim.br.pos, t };
  });
  console.log('     untreated case (soFar = blinks, head turns, limb movements, gasps):'); story.log.forEach(l => console.log('       ' + JSON.stringify(l)));
  ok('g  untreated: alert, tired, drowsy, obtunded, unresponsive, agonal, no breathing', story.log.map(l => l.state).join(' > ') === 'alert > tired > drowsy > obtunded > unresponsive > unresponsive agonal > unresponsive apnoeic' && story.bad === 0 && story.chest === 0);
  await p2.waitForTimeout(300);
  ok('g  stops after the case has ended', await p2.evaluate(t => Game.anim.t === t, story.t));

  // scaling: an animated canvas covers the same screen area as a picture layer at any window size
  for (const v of [{ width: 1366, height: 768 }, { width: 1280, height: 1024 }, { width: 2560, height: 1440 }]) {
    await p2.setViewportSize(v); await p2.waitForTimeout(100);
    const b = await p2.evaluate(() => ['patient_clothed.png', 'bay_bg.jpg'].map(f => { const r = Game.layerEl(f).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(x => +x.toFixed(2)); }));
    ok('h  scaling at ' + v.width + 'x' + v.height, JSON.stringify(b[0]) === JSON.stringify(b[1]) && Math.abs(b[0][2] - 1920 * Math.min(v.width / 1920, v.height / 1080)) < 0.1, b[0]);
  }

  // no animation, and an incomplete one
  const p3 = await open({ width: 1920, height: 1080 }, 'null');
  await p3.click('text=Take over care');
  const still = await p3.evaluate(() => { Game.act('airway'); Game.advance(5); Game.act('tourniquet'); return [Game.anim, document.querySelectorAll('#scene canvas').length, document.querySelectorAll('#scene img').length, Game.t > 4.9]; });
  ok('i  no manifest: still pictures only', still[0] === null && still[1] === 0 && still[2] === kinds.length && still[3], still);
  const p4 = await open({ width: 1920, height: 1080 }, '{version:1,channels:{}}');
  ok('i  manifest without channels', await p4.evaluate(() => { Game.anim.advance(60); Game.anim.trigger('pain'); Game.anim.trigger('voice'); Game.anim.advance(60); return document.querySelectorAll('#scene canvas').length === 0; }));
  const only = await p2.evaluate(() => Object.keys(ANIM.channels).map(k => { const d = { channels: {} }; d.channels[k] = ANIM.channels[k]; const A = new PatientAnim(null, d, { seed: 1 }); ['alert', 'drowsy', 'obtunded', 'unresponsive'].forEach(l => { A.setState({ level: l }); A.trigger('voice'); A.trigger('pain'); A.advance(60); }); return A.snapshot().t > 200; }));
  ok('i  each channel alone runs', only.every(Boolean));

  ok('a  no console errors or warnings', errs.length === 0, errs);
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('TEST FAILED', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
