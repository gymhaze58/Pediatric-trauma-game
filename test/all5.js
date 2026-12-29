// All five patients in a row in one page, through the real buttons, then the session summary.   node test/all5.js
const { chromium } = require('playwright');
const T = process.env.TIER || 'easy';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  page.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
  if (process.env.TIER) await page.evaluate(x => { window.TIERS.play = x; }, T);       // the game itself offers easy only
  await page.click('.fs-start');
  await page.waitForTimeout(400); await page.screenshot({ path: 'shots/all5_board_' + T + '.png' });
  const ids = await page.$$eval('.fs-case', l => l.map(x => x.dataset.case));
  console.log('menu:', ids.join(' '));
  for (let n = 0; n < ids.length; n++) {
    await page.click(`.fs-case[data-case="${ids[n]}"]`);
    await page.click('text=Take over care');
    await page.waitForTimeout(1500);
    const lim = await page.evaluate(() => ({ t: Game.t, harms: Game.harms.length, v: Object.assign({}, Game.state.v), layers: Game.anim ? Game.anim.channels.length : 0 }));
    for (const a of ['airway', 'breathing', 'circ']) { await page.evaluate(a => Game.act(a), a); await page.evaluate(() => Game.advance(4)); }
    await page.waitForTimeout(500); await page.screenshot({ path: `shots/all5_${ids[n]}_${T}.png` });
    while (await page.locator('#modalCard .opts button').count()) {                 // a question that came up during play
      await page.locator('#modalCard .opts button').first().click(); await page.click('#modalCard .btn.primary'); await page.waitForTimeout(150);
    }
    await page.click('text=End case'); await page.waitForTimeout(200);
    for (let i = 0; i < 8; i++) {
      if (await page.locator('#modalCard button:has-text("Session summary")').count()) break;
      const opt = page.locator('#modalCard .opts button'), go = page.locator('#modalCard .btn.primary');
      if (await opt.count() && await opt.first().isEnabled()) await opt.first().click();
      if (await go.count()) await go.first().click();
      await page.waitForTimeout(150);
    }
    const s = await page.evaluate(() => Game.lastScore && Game.lastScore.total + ' ' + Game.lastScore.grade);
    console.log(ids[n], 'start t', lim.t.toFixed(1), 'hr', Math.round(lim.v.hr), 'harms', lim.harms, 'channels', lim.layers, '| score', s);
    if (n < ids.length - 1) await page.click('#modalCard button:has-text("Next patient")');
    else await page.click('button:visible:has-text("Session summary")');
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: 'shots/all5_summary_' + T + '.png' });
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
})();
