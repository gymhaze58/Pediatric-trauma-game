// node test/feedback-1228.js <case1..case5> <easy|medium|hard>
// Jim's edits of Dec 28: dialog text size and fit, blanket off by clicking, no warming reminders or grading, blood gas
// and co-oximetry everywhere, fluid bolus and burn calculation, no saline teaching when none was given, no repeated points.
const id = process.argv[2], tier = process.argv[3]; process.env.TIER = tier;
const run = require('./lib');
run(id, 'fb_' + tier, async t => {
  const p = t.page, bad = [];
  const ok = (c, what) => { if (!c) bad.push(what); };
  const fits = async what => { const f = await p.evaluate(() => { const c = document.querySelector('#modalCard'); return [c.scrollHeight - c.clientHeight, c.scrollWidth - c.clientWidth, c.offsetHeight]; }); ok(f[0] <= 1 && f[1] <= 1, what + ' does not fit ' + f); };
  const last = n => p.evaluate(n => Game.log_.slice(-n).map(x => x.text).join(' | '), n);
  const finding = () => p.evaluate(() => { const f = document.querySelector('#finding'), r = f.getBoundingClientRect(); return { text: f.hidden ? '' : f.innerText, top: r.top, bottom: r.bottom, over: f.scrollHeight - f.clientHeight }; });
  await t.act('expose'); await t.adv(1);
  // blanket: on by dragging, off by clicking the patient, on again
  await t.drop('blanket', 'abdomen'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => Game.state.blanket), 'blanket on'); await t.shot('blanket_on');
  const at = await p.evaluate(() => { const b = document.querySelector('#hotspots [data-region="abdomen"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await p.mouse.click(at[0], at[1]); await p.waitForTimeout(150); await t.shot('menu');
  const box = await p.locator('#ctx').boundingBox(); ok(box.y > 60 && box.y + box.height < 900 && box.x + box.width < 1330, 'menu place ' + JSON.stringify(box));
  await p.click('#ctx button:has-text("Take the warm blanket off")'); await p.waitForTimeout(400);
  ok(!(await p.evaluate(() => Game.state.blanket)), 'blanket off'); await t.shot('blanket_off');
  await p.mouse.click(at[0], at[1]); ok(!(await p.locator('#ctx button:has-text("blanket")').count()), 'no blanket line when off'); await p.mouse.click(1000, 90);
  await t.drop('blanket', 'abdomen'); ok(await p.evaluate(() => Game.state.blanket), 'blanket on again'); await t.act('blanket_off');
  // orders shown at this level
  const orders = await p.evaluate(() => [...document.querySelectorAll('#orders button')].map(b => b.textContent));
  ['Point of care blood gas with electrolytes and H/H', 'Blood gas with co-oximetry', 'Give an IV fluid bolus', 'Calculate and start burn fluids'].forEach(o => ok(orders.includes(o), 'order missing: ' + o));
  ok(await p.evaluate(() => { const e = document.querySelector('#orders'); return [...e.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth + 1); }), 'order text cut');
  // gas and co-oximetry
  const kill = () => p.evaluate(() => { Game.answers = Object.assign({}, ...Object.keys(Game.C.questions.__proto__ || {}).concat(Game.C.questionOrder).map(k => ({ [k]: { correct: true, t: 0 } }))); });
  const keep = await p.evaluate(() => JSON.stringify(Game.answers)); await kill();
  await t.act('gas'); await t.adv(26); let f = await finding(); console.log(f.text);
  ok(/sodium 13\d, potassium \d\.\d, ionized calcium/.test(f.text) && /hematocrit \d\d%/.test(f.text) && /lactate/.test(f.text), 'gas text'); ok(f.top > 400 && f.bottom <= 900 && f.over <= 1, 'gas card place ' + JSON.stringify(f)); await t.shot('gas');
  await t.act('cohb'); await t.adv(21); f = await finding(); ok(/arboxyhemoglobin/.test(f.text) && /sodium/.test(f.text), 'co-ox text ' + f.text); ok(f.top > 400 && f.bottom <= 900, 'coox card place'); await t.shot('coox'); if (id === 'case2') console.log(f.text);
  // burn case fluids
  if (id === 'case2') {
    await p.click('#orders button:has-text("Drugs and treatments")'); await t.shot('orders');
    await p.click('#orders button:has-text("Give an IV fluid bolus")'); await fits('bolus'); await t.shot('bolus'); await t.pick('200 mL'); await p.waitForTimeout(50); console.log(await last(2));
    await p.click('#orders button:has-text("Calculate and start burn fluids")'); await fits('calc'); await t.shot('calc'); await t.pick('1800 mL'); await p.waitForTimeout(50); console.log(await last(1)); ok(!(await p.evaluate(() => Game.state.fluids)), 'wrong rate not started');
    await t.act('burn_fluids'); await p.waitForTimeout(30); await t.pick('900 mL'); await p.waitForTimeout(50); console.log(await last(1)); ok(await p.evaluate(() => Game.state.fluids), 'burn fluids running');
  }
  // every question fits with its explanation
  await p.evaluate(a => { Game.answers = JSON.parse(a); }, keep);
  for (const q of await p.evaluate(() => Game.C.questionOrder)) {
    for (const deb of [false, true]) {
      await p.evaluate(([q, d]) => { delete Game.answers[q]; Game.ask(q, d); }, [q, deb]); await p.waitForTimeout(40);
      await p.locator('#modalCard .opts button').first().click(); await fits('question ' + q); if (deb) await t.shot('q_' + q); await p.click('text=Continue');
    }
  }
  // nothing said about warmth or temperature while the case runs out untreated and uncovered
  await p.evaluate(() => { Game.log_.length = 0; });
  for (let i = 0; i < 60 && !(await p.evaluate(() => Game.ended)); i++) { await t.adv(5); while (!(await p.evaluate(() => Game.ended)) && await p.locator('#modalCard .opts button').count()) { await p.locator('#modalCard .opts button').first().click(); if (await p.locator('text=Continue').count()) await p.click('text=Continue'); } }
  const said = await p.evaluate(() => Game.log_.map(x => x.text).filter(x => /blanket|temperature|uncovered|shiver|getting cold|feels cold/i.test(x)));
  ok(!said.length, 'reminders: ' + said);
  await fits('end screen');
  // the rubric adds up, says nothing about warming, repeats nothing, and mentions saline only if it was given
  const S = await p.evaluate(() => {
    const K = Game.C.kit, real = K && K.score; let err = null;
    if (real) K.score = function (G, q) { try { if (Game.tier === 'hard') Tiers.check(q, null); } catch (e) { err = e.message; } return real.call(K, G, q); };
    const s = Game.C.score(Game); if (real) K.score = real; s.err = err; return s;
  });
  ok(!S.err, S.err);
  const all = JSON.stringify([S.timeline, S.notes, S.missed, S.teach, S.top3, S.outcome]);
  ok(!/blanket|rewarm|kept warm|keep the child warm/i.test(all), 'warming is still taught');
  if (id === 'case1' || id === 'case4') ok(!/saline|crystalloid|bolus/i.test(all), 'saline named: ' + (all.match(/.{40}(saline|crystalloid|bolus).{40}/i) || [])[0]);
  S.top3.forEach(x => ok(!S.missed.some(m => m.text === x || m.title === x), 'repeated point: ' + x)); ok(S.top3.length === 3, 'three points');
  console.log('BAD:', bad.length ? bad : 'none'); if (bad.length) throw new Error(bad.length + ' checks failed');
});
