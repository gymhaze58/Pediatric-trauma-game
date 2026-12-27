// Aimed at faults a normal player meets rarely.   node test/bughunt/probes.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const open = async (id, tier, vp) => { const p = await b.newPage({ viewport: vp || { width: 1920, height: 1080 } }); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.goto('http://localhost:8765/index.html'); await p.evaluate(t => sessionStorage.setItem('trauma-tier', t), tier); await p.reload(); await p.evaluate(id => Game.load(id), id); await p.click('text=Take over care'); return p; };
  const say = (n, ok, x) => console.log((ok ? 'ok   ' : 'BUG  ') + n + '  ' + JSON.stringify(x));
  const frozen = p => p.evaluate(() => [document.querySelector('#modal').hidden, Game.pauseDepth, Game.ended]);

  { // two jobs that each open a dialog finish in the same instant
    const p = await open('case2', 'hard');
    await p.evaluate(() => { Game.task('a', 'A', 1, () => Game.choose('First', '', ['one', 'two']).then(i => { window.r1 = i; })); Game.task('b', 'B', 1, () => Game.ask('spo2').then(i => { window.r2 = i; })); Game.advance(1.2); });
    for (let i = 0; i < 4; i++) { await p.waitForTimeout(60); if (await p.locator('#modal:not([hidden]) .opts button:not([disabled])').count()) await p.locator('#modalCard .opts button').first().click(); await p.waitForTimeout(30); if (await p.locator('#modalCard .btn:has-text("Continue")').count()) await p.click('#modalCard .btn:has-text("Continue")'); }
    const f = await frozen(p); say('two dialogs at once', f[1] === 0 && await p.evaluate(() => window.r1 != null && window.r2 != null), [f, await p.evaluate(() => [window.r1, window.r2])]); await p.close();
  }
  for (const [id, q] of [['case2', 1], ['case3', 0], ['case5', 1]]) for (const tier of ['easy', 'hard']) { // calling off the intubation
    const p = await open(id, tier);
    await p.evaluate(() => { Game.advance(5); Game.act('rsi'); }); await p.waitForTimeout(60);
    if (await p.locator('#modalCard .opts button').count() && (await p.locator('#modalCard .eyebrow').textContent()) === 'Decision point') { const k = await p.evaluate(() => { const t = document.querySelector('#modalCard h1').textContent; for (const x in Game.C.questions) { const z = Game.C.questions[x]; if (z.options.length === document.querySelectorAll('#modalCard .opts button').length && z.options[0] === document.querySelector('#modalCard .opts button span:last-child').textContent) return z.correct; } }); await p.locator('#modalCard .opts button').nth(k).click(); await p.click('text=Continue'); await p.waitForTimeout(50); }
    const at = await p.textContent('#modalCard h1'); await p.click('#modalCard .btn:has-text("Cancel")'); await p.waitForTimeout(40);
    const d = await p.evaluate(() => [Object.keys(Game.done).filter(k => !/cat_/.test(k)), Game.harms.map(h => h.id), Game.tasks.length, (Game.C.score(Game).timeline.find(r => /Called for intub/.test(r.label)) || {}).status]);
    say(`${id} ${tier} cancel ${at}`, !d[0].includes('rsi') && d[3] !== 'ok' && !d[1].length, d); await p.close();
  }
  { // the child's arrest ends the case in the same instant as a job that asks something
    const p = await open('case2', 'medium'); const r = await p.evaluate(() => { const G = Game, s = G.state; s.arrest = true; s.arrestAt = G.t - 6.95; G.mark('arrest'); G.task('x', 'X', 0.1, () => G.ask('spo2')); G.advance(0.1); return [G.ended, document.querySelector('#modalCard .eyebrow').textContent]; });
    say('end screen is not covered', r[0] && r[1] === 'Case over', r); await p.close();
  }
  { // time runs out while a dialog is up or a tool is being dragged
    const p = await open('case4', 'medium'); await p.evaluate(() => { Game.act('io'); Game.advance(12); Game.C.duration = Game.t + 0.5; });
    await p.click('.tray-tab[data-group="access"]'); const r = await p.locator('.tool[data-tool="saline_bag"]').boundingBox(); await p.mouse.move(r.x + 30, r.y + 30); await p.mouse.down(); await p.mouse.move(800, 500, { steps: 3 }); await p.waitForTimeout(900); await p.mouse.move(700, 480); await p.mouse.up();
    say('time up while dragging', await p.evaluate(() => Game.ended && document.querySelector('#ghost').hidden && !document.querySelector('#modal').hidden), p.errs); await p.close();
  }
  for (const id of ['case1', 'case2', 'case3', 'case4', 'case5']) { // is part of the child hidden under the picture or the finding card?
    const p = await open(id, 'hard');
    const r = await p.evaluate(() => { const c = {}; const count = () => { const n = {}; document.querySelectorAll('#hotspots [data-region]').forEach(e => { const r = e.getBoundingClientRect(); let k = 0; for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const h = document.elementFromPoint(r.left + r.width * i / 20, r.top + r.height * j / 20); if (h === e) k++; } n[e.dataset.region] = k; }); return n; };
      document.querySelector('#hotspots').classList.add('dragging'); document.querySelector('#hotspots .pole').classList.add('target'); const a = count(); Game.finding('X', 'text '.repeat(40), { img: Object.keys(Game.M.layers)[1], cap: 'x' }); document.querySelector('#inset').style.height = '290px'; const z = count(); const o = {}; for (const k in a) if (z[k] < a[k] * 0.7) o[k] = a[k] + '>' + z[k]; return o; });
    say(id + ' regions covered by the result card or picture', !Object.keys(r).length, r); await p.close();
  }
  { // every harm on every case and level has teaching text, and every teaching key resolves
    const p = await open('case1', 'hard'); const src = {}; for (const n of [1, 2, 3, 4, 5]) src['case' + n] = [...new Set([...(require('fs').readFileSync(`game/js/case${n}.js`, 'utf8') + require('fs').readFileSync('game/js/kit.js', 'utf8')).matchAll(/(?:G\.harm|harmOnce)\((?:G, )?'([a-z0-9_]+?)_?'|refuse\('([a-z_]+)'/g)].map(m => m[1] || m[2]))];
    src.case1 = src.case1.filter(x => x !== 'cryst').concat('cryst_2', 'cryst_3', 'cryst_4');
    const bad = await p.evaluate(src => { const bad = []; for (const id in src) for (const tier of ['easy', 'medium', 'hard']) { sessionStorage.setItem('trauma-tier', tier); for (const h of src[id]) { document.querySelector('[data-x]'); const G = Game; G.load(id); try { G.harm(h, 'Did a thing', 5); const S = G.C.score(G); } catch (e) { bad.push(id + ' ' + G.tier + ' ' + h + ': ' + e.message); } } } return bad; }, src);
    say('harm texts', !bad.length, bad.slice(0, 40)); await p.close();
  }
  await b.close();
})();
