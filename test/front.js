// The title screen and the case menu.   node test/front.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }); let bad = 0;
  const ok = (what, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, x === undefined ? '' : JSON.stringify(x)); };
  for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [2560, 1440]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }), err = []; p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()));
    const at = () => p.evaluate(() => ({ front: !document.querySelector('#front').hidden && document.querySelector('#front').className, modal: !document.querySelector('#modal').hidden && document.querySelector('#modalCard h1').textContent, tag: document.querySelector('#caseTag').textContent, t: Game.t, run: !!Game.running, paused: Game.pauseDepth }));
    console.log(`-- ${w}x${h}`);
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(300);
    let s = await at(); ok('opens on the title', s.front === 'fs-on-title' && !s.modal, s.front); ok('title reads', await p.locator('#front h1').textContent() === 'Grand Trauma Advance VI');
    if (w === 1366) await p.keyboard.press('Enter'); else if (w === 1024) await p.keyboard.press('Space'); else await p.mouse.click(w / 2, h * (w === 1024 ? 0.8 : 0.915));
    await p.waitForTimeout(1000); s = await at(); ok('Start opens the menu', s.front === 'fs-on-menu', s.front);
    const list = await p.$$eval('.fs-case', l => l.map(x => x.querySelector('.fs-num').textContent + ':' + x.dataset.case)); ok('cases in number order', list.join() === '1:case1,2:case2,3:case3,4:case4,5:case5', list);
    ok('everything fits the panel and screen', await p.evaluate(() => { const o = document.querySelector('.fs-panel').getBoundingClientRect(), st = document.querySelector('#stage').getBoundingClientRect(); return o.bottom <= st.bottom && [...document.querySelectorAll('.fs-panel canvas, .fs-panel button')].every(e => { const r = e.getBoundingClientRect(), q = (e.tagName === 'CANVAS' ? e.closest('button') || document.querySelector('.fs-panel') : document.querySelector('.fs-panel')).getBoundingClientRect(); return r.left >= q.left && r.right <= q.right && r.top >= q.top && r.bottom <= q.bottom; }); }));
    ok('no results: no summary button', !(await p.locator('.fs-btn:has-text("Session summary")').count()));
    ok('no level choice on the case screen, and nothing about who a level is for', !(await p.locator('[data-tier]').count()) && !/student|resident|attending/i.test(await p.locator('#front').textContent()));
    const win = () => p.locator('.fs-window').count();
    await p.click('.fs-case[data-case="case3"]'); s = await at(); ok('a case asks for the level, and does not start', await win() === 1 && s.front === 'fs-on-menu' && !s.modal);
    ok('three levels, only their names', (await p.$$eval('.fs-level', l => l.map(x => x.textContent))).join() === 'Easy,Medium,Hard' && await p.locator('.fs-window').textContent() === 'Case 3Select difficultyEasyMediumHardBack', await p.locator('.fs-window').textContent());
    ok('pop-up fits', await p.evaluate(() => { const r = document.querySelector('.fs-window').getBoundingClientRect(), st = document.querySelector('#stage').getBoundingClientRect(); return r.left >= st.left && r.right <= st.right && r.top >= st.top && r.bottom <= st.bottom && [...document.querySelectorAll('.fs-window canvas')].every(e => { const a = e.getBoundingClientRect(), q = (e.closest('button') || document.querySelector('.fs-window')).getBoundingClientRect(); return a.left >= q.left && a.right <= q.right && a.top >= q.top && a.bottom <= q.bottom; }); }));
    await p.mouse.move(5, 5); await p.waitForTimeout(900); await p.screenshot({ path: `/tmp/fs_pop_${w}.png` });
    await p.click('.fs-window .fs-btn'); ok('Back closes it', !(await win()) && (await at()).front === 'fs-on-menu');
    await p.click('.fs-case[data-case="case2"]'); await p.keyboard.press('Escape'); ok('Escape closes it', !(await win()));
    await p.click('.fs-case[data-case="case2"]'); await p.mouse.click(w * 0.9, h * 0.5); ok('a click beside it closes it', !(await win()));
    await p.click('.fs-case[data-case="case4"]'); await p.dblclick('[data-tier="easy"]'); await p.waitForTimeout(400); s = await at(); ok('Easy starts case 4', !s.front && /Case 4 . Easy/.test(s.tag) && s.modal, s.tag); await p.click('#modalCard .btn:has-text("Case menu")');
    await p.click('.fs-btn:has-text("How to play")'); s = await at(); ok('how to play opens over the menu', s.modal === 'You are the trauma team leader' && s.front === 'fs-on-menu'); await p.click('text=Back to the case menu'); s = await at(); ok('and closes', !s.modal && s.front === 'fs-on-menu');
    await p.click('.fs-btn:has-text("Title screen")'); s = await at(); ok('back to the title', s.front === 'fs-on-title'); await p.click('.fs-start'); await p.locator('.fs-panel').waitFor();
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok('keyboard starts on the last level', await p.evaluate(() => document.activeElement.dataset.tier) === 'easy'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(500); s = await at(); ok('arrow keys and Enter pick case 2, medium', !s.front && /Case 2 · Medium/.test(s.tag) && s.modal, s);
    await p.click('#modalCard .btn:has-text("Case menu")'); s = await at(); ok('handover back to the menu', s.front === 'fs-on-menu' && !s.modal);
    for (const id of ['case1', 'case5']) {
      await p.click(`.fs-case[data-case="${id}"]`); await p.click(`[data-tier="${id === 'case1' ? 'easy' : 'hard'}"]`); await p.waitForTimeout(400); await p.click('text=Take over care'); await p.waitForTimeout(500); s = await at(); ok(id + ' runs', s.run && s.t > 0 && !s.front, s.t);
      await p.keyboard.press('Space'); s = await at(); ok('space bar pauses the case', s.paused === 1); await p.keyboard.press('Space');
      if (id === 'case1') { await p.click('#btnBoard'); s = await at(); ok('leaving asks first', s.modal === 'Leave this patient?'); await p.click('#modalCard .btn:has-text("Case menu")'); await p.waitForTimeout(200); s = await at(); ok('then the menu, case stopped', s.front === 'fs-on-menu' && !s.run && !s.modal); }
    }
    await p.click('#btnEnd'); await p.click('#modalCard .btn:has-text("End case")'); await p.waitForTimeout(400);
    for (let i = 0; i < 30 && !(await p.locator('#modalCard .btn:has-text("Next patient")').count()); i++) { const o = p.locator('#modalCard .opts button:enabled').first(); if (await o.count()) await o.click(); else await p.locator('#modalCard .modal-actions .btn').first().click(); await p.waitForTimeout(80); }
    await p.click('text=Next patient'); s = await at(); ok('next patient opens the menu with a grade', s.front === 'fs-on-menu' && /Grade [A-F]/.test(await p.locator('.fs-case[data-case="case5"]').textContent()));
    await p.click('.fs-btn:has-text("Session summary")'); s = await at(); ok('session summary', /bay alive/.test(s.modal), s.modal); await p.screenshot({ path: `/tmp/fs_sum_${w}.png` }); await p.click('text=Back to the case menu');
    await p.reload(); await p.waitForTimeout(200); await p.click('.fs-start'); ok('grade survives a reload', /Grade/.test(await p.locator('.fs-case[data-case="case5"]').textContent())); await p.waitForTimeout(900); await p.screenshot({ path: `/tmp/fs_menu_${w}.png` });
    await p.click('.fs-btn:has-text("Clear results")'); await p.click('#modalCard .btn:has-text("Clear")'); await p.waitForTimeout(150); s = await at(); ok('clear results', s.front === 'fs-on-menu' && !s.modal && /Waiting/.test(await p.locator('.fs-case[data-case="case5"]').textContent()));
    ok('no errors', !err.length, err); await p.close();
  }
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close();
})();
