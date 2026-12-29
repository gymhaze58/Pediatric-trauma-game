// Scenario tests driven through the game's own API plus one real mouse drag.
const { chromium } = require('playwright');
const which = process.argv[2] || 'ideal';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await page.goto('http://localhost:8765/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.evaluate(() => { window.TIERS.play = 'hard'; }); await page.click('.fs-start'); await page.click('.fs-case[data-case="case1"]'); await page.waitForTimeout(500);
  await page.click('text=Take over care');
  await page.evaluate(() => { Game.userPausedForTest = true; });
  const adv = s => page.evaluate(s => Game.advance(s), s);
  const act = id => page.evaluate(id => Game.act(id), id);
  const drop = (tool, r) => page.evaluate(([tool, r]) => Game.C.drop(Game, tool, r), [tool, r]);
  const vit = () => page.evaluate(() => { const s = Game.state, v = s.v; return { t: Math.round(Game.t), d: +s.eff.toFixed(1), hr: Math.round(v.hr), bp: Math.round(v.sbp) + '/' + Math.round(v.dbp), rr: Math.round(v.rr), spo2: Math.round(v.spo2), crt: v.crt, gcs: v.gcs, temp: +s.temp.toFixed(2), shown: Game.mon.getDisplayed() }; });
  const shot = n => page.screenshot({ path: 'shots/' + which + '_' + n + '.png' });
  const answer = async (label) => { await page.click('#modalCard .opts button:has-text("' + label + '")'); await page.click('text=Continue'); };

  if (which === 'nothing') {
    for (const t of [30, 60, 90, 120, 150, 180, 200, 209]) { await adv(t - (await vit()).t); console.log(JSON.stringify(await vit())); }
    await shot('pre_arrest');
    await adv(3); console.log('arrest?', await page.evaluate(() => [Game.state.arrest, Game.ended, Game.t]));
    await shot('arrest');
    await adv(8); await page.waitForTimeout(200); await shot('ended');
    console.log('ended', await page.evaluate(() => [Game.ended, Game.endReason]));
    await page.click('#modalCard .btn.primary');
    for (let i = 0; i < 3; i++) { await page.click('#modalCard .opts button >> nth=0'); await page.click('text=Continue'); }
    await page.click('text=Grade and full feedback');
    await page.waitForTimeout(300); await shot('feedback');
    console.log(JSON.stringify(await page.evaluate(() => ({ total: Game.lastScore.total, grade: Game.lastScore.grade, parts: Game.lastScore.parts }))));
  }

  if (which === 'ideal') {
    await adv(4);
    // real mouse drag: trauma dressing onto the wound
    await page.click('.tray-tab[data-group="bleed"]'); await shot('tray_bleed');
    const tool = await page.locator('.tool[data-tool="gauze"]').boundingBox();
    await page.mouse.move(tool.x + tool.width / 2, tool.y + 40);
    await page.mouse.down();
    await page.mouse.move(800, 600, { steps: 5 });
    await page.mouse.move(660, 385, { steps: 8 });
    await shot('dragging');
    await page.mouse.up();
    await page.waitForTimeout(600);
    console.log('pressure', await page.evaluate(() => [Game.state.pressure, Game.done.pressure]));
    await shot('pressure');
    await adv(6);
    // real mouse drag: tourniquet
    const tq = await page.locator('.tool[data-tool="tourniquet"]').boundingBox();
    await page.mouse.move(tq.x + tq.width / 2, tq.y + 40); await page.mouse.down();
    await page.mouse.move(640, 390, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(300); await shot('mcq_tq');
    await answer('a few centimeters above');
    await page.waitForTimeout(600); await shot('tq_on');
    await act('tq_time');
    await adv(3); await drop('nrb_mask', 'head');
    await adv(2); await drop('iv_kit', 'r_forearm_hand');
    // real click on the head: context menu
    await page.mouse.click(440, 470); await page.waitForTimeout(200); await shot('ctx_head');
    await page.click('#ctx button:has-text("Talk to him")'); await page.waitForTimeout(300); await shot('finding_airway');
    await adv(3); await act('breathing'); await adv(3); await act('circ'); await adv(3); await act('disability'); await page.waitForTimeout(400); await shot('finding_pupils');
    await adv(3); await act('wound'); await page.waitForTimeout(300); await shot('finding_wound');
    await act('cross'); await act('gas'); await act('surgeon');
    await adv(8); console.log('after IV', JSON.stringify(await vit()));
    await drop('blood_bag', 'pole'); await adv(2); await drop('txa_syringe', 'pole');
    await page.waitForTimeout(200); await answer('450 mg IV');
    await drop('shears', 'chest'); await page.waitForTimeout(500); await shot('exposed');
    await adv(3); await drop('thermometer', 'head'); await adv(2); await drop('blanket', 'chest');
    await act('fentanyl'); await act('cbc'); await act('glucose'); await act('fast');
    await adv(30); await page.waitForTimeout(500); await shot('blood_running');
    console.log('blood in', JSON.stringify(await vit()));
    await adv(10); await act('circ');
    for (const a of ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'back']) { await adv(5); await act(a); }
    await page.waitForTimeout(400); await shot('logroll');
    await adv(20); console.log('late', JSON.stringify(await vit()));
    await page.waitForTimeout(400); await shot('late');
    await act('dispo_or'); await page.click('#modalCard .btn.primary'); await page.waitForTimeout(200); await shot('ended');
    await page.click('#modalCard .btn.primary');       // debrief question: after_bolus
    await page.waitForTimeout(200); await shot('debriefq');
    await answer('Blood at 10 mL/kg');
    await page.click('text=Grade and full feedback');
    await page.waitForTimeout(300); await shot('feedback');
    console.log(JSON.stringify(await page.evaluate(() => ({ t: Game.endTime, total: Game.lastScore.total, grade: Game.lastScore.grade, parts: Game.lastScore.parts, notes: Game.lastScore.notes, teach: Game.lastScore.teach.map(t => t.title) }))));
  }

  if (which === 'poor') {
    // looks at everything else first, wrong tourniquet answer, saline twice, intubation attempt, CT
    await adv(10); await act('airway'); await adv(8); await act('sec_abdo'); await adv(8); await act('breathing');
    await drop('video_laryngoscope', 'head'); await adv(5);
    await drop('iv_kit', 'l_forearm_hand'); await adv(3); await drop('iv_kit', 'r_upper_arm');
    await adv(22); await drop('tourniquet', 'l_upper_arm'); await page.waitForTimeout(200); await answer('Directly over the wound');
    await page.waitForTimeout(300); await shot('tq_wrong');
    await drop('saline_bag', 'pole'); await page.waitForTimeout(200); await shot('choose'); await page.click('#modalCard .opts button:has-text("600 mL")');
    await adv(31); await page.waitForTimeout(300); await shot('mcq_bolus'); await answer('A second crystalloid');
    await drop('saline_bag', 'pole'); await page.click('#modalCard .opts button:has-text("1000 mL")');
    await act('epi'); await drop('decompression_needle', 'chest');
    await adv(20); console.log(JSON.stringify(await vit())); await page.waitForTimeout(400); await shot('mid');
    await drop('tourniquet', 'l_upper_arm'); await adv(5); await act('tq_loosen'); await adv(3); await page.waitForTimeout(300); await shot('loosened');
    await adv(20); console.log(JSON.stringify(await vit()));
    await act('dispo_ct'); await page.click('#modalCard .btn.primary'); await page.click('#modalCard .btn.primary');
    await answer('Hold it until');
    await page.click('text=Grade and full feedback');
    await page.waitForTimeout(300); await shot('feedback');
    console.log(JSON.stringify(await page.evaluate(() => ({ total: Game.lastScore.total, grade: Game.lastScore.grade, parts: Game.lastScore.parts, harm: Game.lastScore.harmPts, notes: Game.lastScore.notes, teach: Game.lastScore.teach.map(t => t.title) }))));
  }
  console.log('errors:', errs);
  await browser.close();
})().catch(e => { console.error('TEST FAILED', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
