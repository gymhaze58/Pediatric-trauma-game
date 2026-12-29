// Chest and Resp trace in step (real time); GCS component text adds up; pictures of the decline.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' }); await page.waitForTimeout(1500);
  await page.evaluate(() => { window.TIERS.play = 'hard'; }); await page.click('.fs-start'); await page.click('.fs-case[data-case="case1"]'); await page.waitForTimeout(500); await page.click('text=Take over care');
  const sync = await page.evaluate(() => new Promise(done => {
    const a = [], b = [], t0 = performance.now(); let frames = 0;
    (function f() { frames++; a.push(Game.anim.snapshot().breath); b.push(Game.mon.respPosition());
      if (performance.now() - t0 < 8000) requestAnimationFrame(f);
      else { const n = a.length, m = x => x.reduce((p, q) => p + q, 0) / n, ma = m(a), mb = m(b); let c = 0, va = 0, vb = 0;
        for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
        done({ correlation: +(c / Math.sqrt(va * vb)).toFixed(3), max: +Math.max(...a).toFixed(2), fps: Math.round(frames / 8) }); } })();
  }));
  console.log(sync.correlation > 0.95 ? 'ok  ' : 'FAIL', 'chest in step with Resp', JSON.stringify(sync));
  let bad = 0; const seen = {};
  const clip = { x: 300, y: 64, width: 1020, height: 836 };
  for (const t of [12, 40, 70, 95, 125, 145, 165, 190, 205]) {
    await page.evaluate(t => Game.advance(t - Game.t), t);
    await page.evaluate(() => Game.act('disability')); await page.evaluate(() => { document.querySelector('#finding').style.opacity = 1; });
    const txt = await page.textContent('#finding'); const m = txt.match(/GCS (\d+) \(E(\d) V(\d) M(\d)\)/);
    if (!m || +m[1] !== +m[2] + +m[3] + +m[4]) bad++; seen[t] = m && m[0];
    await page.evaluate(() => { document.querySelector('#finding').hidden = true; document.querySelector('#inset').hidden = true; Game.advance(5); });
    await page.waitForTimeout(150); await page.screenshot({ path: 'shots/decline_' + t + '.png', clip });
  }
  console.log(bad ? 'FAIL' : 'ok  ', 'GCS parts add up', JSON.stringify(seen));
  console.log(errs.length ? 'FAIL' : 'ok  ', 'no errors', errs);
  await browser.close();
})().catch(e => { console.error('TEST FAILED', e.message.slice(0, 500)); process.exit(1); });
