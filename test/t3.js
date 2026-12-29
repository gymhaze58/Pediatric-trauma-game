// Tray categories: every tool is reachable, and a real drag works from each category.
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'shots/tray_intro.png' });
  await page.evaluate(() => { window.TIERS.play = 'hard'; }); await page.click('.fs-start'); await page.click('.fs-case[data-case="case1"]'); await page.waitForTimeout(500); await page.click('text=Take over care');
  const groups = await page.$$eval('.tray-tab', els => els.map(e => e.dataset.group));
  let total = 0;
  for (const g of groups) {
    await page.click('.tray-tab[data-group="' + g + '"]');
    const vis = await page.$$eval('.tool', els => els.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [e.dataset.tool, Math.round(r.right), e.querySelector('span').scrollHeight <= e.clientHeight]; }));
    total += vis.length; console.log(g, JSON.stringify(vis));
    await page.screenshot({ path: 'shots/tray_' + g + '.png', clip: { x: 0, y: 880, width: 1920, height: 200 } });
  }
  console.log('tools reachable', total);
  const dragTo = async (g, tool, x, y) => {
    await page.click('.tray-tab[data-group="' + g + '"]');
    const b = await page.locator('.tool[data-tool="' + tool + '"]').boundingBox();
    await page.mouse.move(b.x + 50, b.y + 50); await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
  };
  await dragTo('bleed', 'gauze', 660, 385);
  console.log('pressure', await page.evaluate(() => Game.state.pressure));
  await dragTo('airway', 'nrb_mask', 440, 470);
  console.log('o2', await page.evaluate(() => Game.state.o2));
  await dragTo('expose', 'shears', 600, 480);
  console.log('exposed', await page.evaluate(() => Game.state.exposed));
  await dragTo('access', 'iv_kit', 800, 680);
  console.log('iv task', await page.evaluate(() => Object.keys(Game.done)));
  await page.screenshot({ path: 'shots/tray_full.png' });
  console.log('errors', errs);
  await browser.close();
})().catch(e => { console.error('TEST FAILED', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
