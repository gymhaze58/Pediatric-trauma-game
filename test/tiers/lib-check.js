// Loads every case on every tier, counts what is shown, then uses every tool, order and menu item once and
// finishes the case through the debrief and grade screens.   node test/tiers/lib-check.js
const { chromium } = require('playwright');
const EXPECT = { easy: [19, 15], medium: [25, 24], hard: [32, null] };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  let at = '';
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(at + ' ' + m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push(at + ' PAGEERROR: ' + e.message));
  page.on('requestfailed', r => { if (r.url().includes('localhost')) errs.push(at + ' FAILED ' + r.url()); });
  await page.goto('http://localhost:8765/' + (process.env.PAGE || 'index.html'), { waitUntil: 'load' });
  const ids = await page.evaluate(() => Object.keys(window.CASES).sort());
  const shown = {};
  for (const tier of ['easy', 'medium', 'hard']) {
    for (const id of ids) {
      at = id + ' ' + tier;
      await page.reload({ waitUntil: 'load' });
      await page.evaluate(t => sessionStorage.setItem('trauma-tier', t), tier);
      await page.reload({ waitUntil: 'load' });
      await page.evaluate(id => Game.load(id), id);
      await page.click('text=Take over care');
      const r = await page.evaluate(async () => {
        const tick = () => new Promise(f => setTimeout(f, 0));
        const card = () => document.querySelector('#modalCard');
        const open = () => !document.querySelector('#modal').hidden;
        const bad = [];
        const clear = async () => {                       // answer or cancel whatever came up
          await tick();
          for (let i = 0; i < 8 && open() && !Game.ended; i++) {
            const no = [...card().querySelectorAll('.btn')].find(b => /^(Cancel|Not yet)$/.test(b.textContent));
            const opt = card().querySelector('.opts button:not(:disabled)');
            (opt || no || card().querySelector('.btn')).click();
            await tick();
          }
        };
        const attempt = async (what, fn) => { try { fn(); await clear(); if (!Game.ended) { Game.advance(0.2); await clear(); } } catch (e) { bad.push(what + ': ' + e.message); } };
        const tools = [...document.querySelectorAll('.tool')].map(t => t.dataset.tool);
        const orders = [...document.querySelectorAll('#orders .ord-items button')].map(b => b.textContent);
        const ids = Game.C.orders.reduce((a, g) => a.concat(g.items.map(i => i.id)), []);
        for (const b of document.querySelectorAll('#orders .ord-items button')) await attempt('order ' + b.textContent, () => b.click());
        for (const t of Game.C.tray) for (const reg of t.targets) await attempt(t.sprite + ' on ' + reg, () => Game.C.drop(Game, t.sprite, reg));
        const items = [];
        Object.keys(Game.C.regions).forEach(k => Game.C.regions[k].items.forEach(i => { if (!items.includes(i.id)) items.push(i.id); }));
        for (const a of items) await attempt('menu ' + a, () => Game.act(a));
        try { Game.advance(60); await clear(); } catch (e) { bad.push('advance: ' + e.message); }
        let debrief = null, total = null;
        try {
          if (!Game.ended) Game.end('presenter');
          await tick();
          for (let i = 0; i < 12 && !/Debrief/.test(card().querySelector('h1').textContent); i++) {
            (card().querySelector('.opts button:not(:disabled)') || card().querySelector('.btn.primary')).click(); await tick();
          }
          debrief = { rows: card().querySelectorAll('.db-col li:not(.none)').length, fits: card().scrollHeight <= card().clientHeight };
          card().querySelector('.btn.primary').click(); await tick();
          total = Game.lastScore.total + ' ' + Game.lastScore.grade + ' (parts ' + Game.lastScore.parts.reduce((a, p) => a + p.max, 0) + ')';
        } catch (e) { bad.push('end: ' + e.message); }
        return { tools, orders, ids, menu: items, bad, debrief, total, tier: Game.tier };
      });
      r.bad.forEach(b => errs.push(at + ' ' + b));
      if (r.tier !== tier) errs.push(at + ' loaded as ' + r.tier);
      if (r.debrief && !r.debrief.fits) errs.push(at + ' debrief screen scrolls');
      console.log(at.padEnd(13), 'tools', r.tools.length, 'orders', r.orders.length, '| debrief rows', r.debrief && r.debrief.rows, '| score', r.total);
      // the same equipment and orders in every case of a tier; case 1 has its own extra order on medium
      const extra = tier === 'medium' && id === 'case1' ? ['tq_time'] : [];
      const key = JSON.stringify([r.tools.slice().sort(), r.ids.filter(x => !extra.includes(x)).sort()]);
      if (tier !== 'hard') {
        const n = [r.tools.length, r.ids.length - extra.length];
        if (n[0] !== EXPECT[tier][0] || n[1] !== EXPECT[tier][1]) errs.push(at + ' shows ' + n.join('/') + ', expected ' + EXPECT[tier].join('/'));
        if (shown[tier] && shown[tier] !== key) errs.push(at + ' shows different equipment or orders from the other cases');
        shown[tier] = shown[tier] || key;
      } else if (r.tools.length !== EXPECT.hard[0]) errs.push(at + ' shows ' + r.tools.length + ' tools');
    }
  }
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})();
