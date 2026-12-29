// Smoke test: load the game, start the case, take screenshots at key states.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  page.on('requestfailed', r => errs.push('REQFAIL: ' + r.url()));
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/01_intro.png' });
  await page.evaluate(() => { window.TIERS.play = 'hard'; }); await page.click('.fs-start'); await page.click('.fs-case[data-case="case1"]'); await page.waitForTimeout(500);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/02_handover.png' });
  await page.click('text=Take over care');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'shots/03_start.png' });
  console.log('t=', await page.evaluate(() => Game.t), 'errs', errs);
  await browser.close();
})();
