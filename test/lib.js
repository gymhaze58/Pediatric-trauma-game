// Shared helpers for the play tests: open a case, act, answer, and read the state.
const { chromium } = require('playwright');
module.exports = async function run(caseId, name, play) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  page.on('requestfailed', r => { if (r.url().includes('localhost')) errs.push('FAILED ' + r.url()); });
  await page.goto('http://localhost:8765/' + (process.env.PAGE || 'index.html'), { waitUntil: 'load' });
  await page.evaluate(x => { window.TIERS.play = x; }, process.env.TIER || 'hard');       // the game itself offers easy only
  // every text that appears on easy: no level name and no tranexamic acid
  if ((process.env.TIER || 'hard') === 'easy') await page.evaluate(() => { window.__said = []; const see = () => { const m = document.body.innerText.match(/.{0,40}([Tt]ranexamic|\bTXA\b|\b(Easy|Medium|Hard|EASY|MEDIUM|HARD)\b|[Dd]ifficulty).{0,40}/); if (m && !window.__said.includes(m[0])) window.__said.push(m[0]); }; see(); new MutationObserver(see).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await page.click('.fs-start');
  await page.click('.fs-case[data-case="' + caseId + '"]');
  await page.waitForTimeout(700);
  await page.click('text=Take over care');
  const t = {
    page,
    adv: s => page.evaluate(s => Game.advance(s), s),
    go: async () => { await page.waitForTimeout(80); await page.click('#modalCard .btn:has-text("Go ahead")'); await page.waitForTimeout(80); },   // the team's intubation set-up on easy and medium
    act: id => page.evaluate(id => Game.act(id), id),
    drop: (tool, r) => page.evaluate(([tool, r]) => Game.C.drop(Game, tool, r), [tool, r]),
    vit: async (label) => { const v = await page.evaluate(() => { const s = Game.state, v = s.v; return `t${Math.round(Game.t)} hr${Math.round(v.hr)} bp${Math.round(v.sbp)}/${Math.round(v.dbp)} rr${Math.round(v.rr)} spo2 ${Math.round(v.spo2)} et${v.etco2 == null ? '-' : Math.round(v.etco2)} gcs${v.gcs} T${s.temp.toFixed(1)}`; }); console.log((label || '') + ' ' + v); return v; },
    shot: n => page.screenshot({ path: `shots/${caseId}_${name}_${n}.png` }),
    pick: async label => { await page.locator('#modalCard .opts button', { hasText: label }).first().click(); },
    answer: async label => { await page.locator('#modalCard .opts button', { hasText: label }).first().click(); await page.click('text=Continue'); },
    modal: () => page.evaluate(() => document.querySelector('#modal').hidden ? null : document.querySelector('#modalCard h1').textContent),
    // drag a tool with the real mouse to frame position x, y
    drag: async (group, tool, x, y) => {
      await page.click(`.tray-tab[data-group="${group}"]`);
      const b = await page.locator(`.tool[data-tool="${tool}"]`).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + 40); await page.mouse.down(); await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up();
    },
    // end a case: confirm the disposition if asked, answer the debrief questions, print the score
    finish: async (answers) => {
      if (await page.locator('#modalCard .btn:has-text("Send")').count()) await page.click('#modalCard .btn:has-text("Send")');
      await page.waitForTimeout(150); await t.shot('ended');
      console.log('end:', await t.modal(), '|', await page.evaluate(() => document.querySelector('#modalCard p').textContent));
      await page.click('#modalCard .btn.primary');
      for (let i = 0; i < 5 && await page.locator('#modalCard .opts button').count(); i++) {
        const h = await t.modal(), a = (answers || []).find(x => h.includes(x[0]));
        await t.answer(a ? a[1] : ''); await page.waitForTimeout(50);
      }
      await page.waitForTimeout(150); await t.shot('debrief');
      await page.click('text=Grade and full feedback');
      await page.waitForTimeout(200); await t.shot('feedback');
      const s = await page.evaluate(() => Game.lastScore);
      console.log(JSON.stringify({ total: s.total, grade: s.grade, harm: s.harmPts, parts: s.parts.map(p => p.name.split(' ')[0] + ' ' + p.pts + '/' + p.max), notes: s.notes, teach: s.teach.map(x => x.title), outcome: s.outcome }, null, 1));
      console.log(s.timeline.map(r => `${r.status.padEnd(4)} ${r.actual.padEnd(5)} (${r.target}) ${r.label}`).join('\n'));
      const sum = s.parts.reduce((a, p) => a + p.max, 0); if (sum !== 100) errs.push('parts add up to ' + sum);
      return s;
    }
  };
  try { await play(t); } catch (e) { errs.push('TEST FAILED ' + e.message.split('\n').slice(0, 4).join(' ')); await t.shot('failed'); }
  for (const x of await page.evaluate(() => window.__said || [])) errs.push('SAID ' + x);
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
};
