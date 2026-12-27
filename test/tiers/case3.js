// node test/tiers/case3.js <easy|medium> <ideal|late|nothing|xray|wrong|chain|tubed>   (screenshots in shots/tiers/)
const run = require('../lib');
const tier = process.argv[2] || 'easy', which = process.argv[3] || 'ideal', easy = tier === 'easy';
process.env.TIER = tier;
const DX = 'Tension pneumothorax', FRONT = 'Right 2nd';
const Q = [['before the chest X-ray', 'Decompression of the right'], ['back above 95%', 'chest tube']];
const NEEDLE = easy ? ['Left 2nd', 'Right 2nd'] : ['Left 2nd', 'Right 2nd', 'Right 4th or 5th'];
const SECOND = easy ? ['sample', 'sec_headneck', 'sec_chest', 'sec_abdopelvis', 'sec_limbs', 'back']
  : ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm', 'back'];
const must = (ok, what) => { if (!ok) throw new Error(what); };
const last = t => t.page.evaluate(() => Game.log_.slice(-2).map(l => l.text).join('\n     '));
const now = t => t.page.evaluate(() => Math.round(Game.t * 10) / 10);
const dialog = t => t.page.evaluate(() => [...document.querySelectorAll('#modalCard .opts button span:last-child')].map(x => x.textContent));
const busy = t => t.page.evaluate(() => Game.tasks.map(x => x.id));
const shot = (t, n) => t.shot(n);
/** Every text the player is shown is kept, to look for things the tier took away. */
const seen = [];
const read = async t => seen.push(await t.page.evaluate(() => document.querySelector('#modalCard').textContent));
/** The needle: the diagnosis is named first where the tier asks, then the site. */
async function needle(t, site, how) {
  await (how || (() => t.act('needle')))();
  if (!easy && !(await t.page.evaluate(() => Game.has('dx')))) { must(await t.modal() === 'Name the problem', 'no diagnosis question'); must((await dialog(t)).length === 4, 'diagnosis options'); await shot(t, 'dx'); await t.pick(DX); }
  must(await t.modal() === 'Needle decompression', 'no needle dialog: ' + await t.modal());
  const o = await dialog(t); must(o.length === NEEDLE.length && NEEDLE.every((n, i) => o[i].startsWith(n)), 'needle options ' + o);
  await read(t); await shot(t, 'site'); await t.pick(site);
}
/** The chest tube goes to the right place without a site question. */
async function tube(t, how) {
  await (how || (() => t.act('chest_tube')))();
  if (!easy && !(await t.page.evaluate(() => Game.has('dx')))) { must(await t.modal() === 'Name the problem', 'no diagnosis question'); await t.pick(DX); }
  must(await t.modal() === null, 'a dialog came up for the tube: ' + await t.modal());
  must((await busy(t)).includes('chest_tube'), 'tube not started');
}
async function waitQuestion(t) { for (let i = 0; i < 30 && !(await t.modal()); i++) await t.adv(2); return t.modal(); }
async function question(t, choice) {
  const o = await dialog(t); must(o.length === (easy ? 3 : 4), 'question options ' + o);
  await shot(t, 'question'); await t.page.locator('#modalCard .opts button', { hasText: choice }).first().click(); await read(t); await shot(t, 'answered'); await t.page.click('text=Continue');
}
async function end(t, want) {
  if (await t.page.locator('#modalCard .btn:has-text("Send")').count()) await t.page.click('#modalCard .btn:has-text("Send")');
  await read(t);
  const s = await t.finish(Q);
  await read(t);
  const info = await t.page.evaluate(() => ({ arrest: Game.state.arrest ? Math.round(Game.state.arrestAt * 10) / 10 : null, returned: Game.has('returned') ? Math.round((Game.when('returned') - Game.when('needle')) * 10) / 10 : null, harms: Game.harms.map(h => h.id + ' ' + h.pts), log: Game.log_.map(l => l.text), top3: Game.lastScore.top3 }));
  console.log('harms', info.harms, '| arrest', info.arrest, '| needle held', info.returned);
  console.log('top3', info.top3);
  const card = await t.page.$('#modalCard');
  await card.evaluate(c => { c.scrollTop = c.scrollHeight; }); await shot(t, 'feedback_end'); await card.evaluate(c => { c.scrollTop = 0; });
  const text = seen.concat(info.log, JSON.stringify(s)).join(' \n ');
  must(!/finger thoracostomy|thoracostomy/i.test(text), 'mentions finger thoracostomy: ' + text.match(/.{60}thoracostomy.{20}/i));
  if (easy) must(!/you named|FAST after|extended FAST was|lateral needle/i.test(text), 'mentions something easy does not ask: ' + text.match(/.{60}(you named|FAST after|extended FAST was|lateral needle).{20}/i));
  must(!/\u2014|\u2013/.test((s.teach.map(x => x.title + x.text)).join(' ') + s.notes.join(' ')), 'em dash in teaching');
  if (want) want(s, info);
  console.log(`RESULT ${tier} ${which}: ${s.total} ${s.grade} harm ${s.harmPts} arrest ${info.arrest}`);
}

const plays = {
  nothing: async t => {
    await shot(t, 'start');
    for (let i = 0; i < 6; i++) await t.adv(30);
    await t.adv(3); await t.page.waitForTimeout(300); await shot(t, 'arrest'); await t.adv(8);
    await end(t, (s, i) => { must(s.grade === 'F', 'nothing should fail'); must(i.arrest !== null, 'no arrest'); });
  },
  ideal: async t => {
    await t.page.waitForTimeout(900); await shot(t, 'start');
    await t.adv(4); await t.act('scan'); await t.adv(3); await t.act('airway'); await t.adv(4); await t.act('breathing'); await t.adv(3);
    await t.act('surgeon');
    await needle(t, FRONT, () => t.drag('invasive', 'decompression_needle', 600, 480));
    await t.adv(8.2); await t.act('breathing'); await t.adv(3); await t.act('circ'); await t.adv(1); await t.act('disability'); await t.adv(3); await t.drag('expose', 'shears', 720, 480);
    await t.page.waitForTimeout(400); await shot(t, 'mid');
    must(await waitQuestion(t), 'no needle question'); await question(t, 'chest tube');
    await tube(t, () => t.drag('invasive', 'chest_tube', 600, 480));
    for (const a of ['sample', 'gas']) { await t.adv(6); await t.act(a); }
    await t.adv(30); await t.act('breathing'); await t.act('circ'); await t.act('cxr');
    if (!easy) { must(await t.modal(), 'no X-ray question'); await t.answer('Decompression of the right'); } else must(!(await t.modal()), 'easy was asked about the film');
    await t.act('fast'); await t.act('fentanyl');
    for (const a of SECOND.filter(x => x !== 'sample')) { await t.adv(5); await t.act(a); if (a === 'sec_headneck') await shot(t, 'bundle'); }
    await t.drop('blanket', 'abdomen'); await t.adv(12); await t.page.waitForTimeout(500); await shot(t, 'treated');
    await t.act('dispo_ct');
    await end(t, s => { must(s.total >= 95 && s.grade === 'A' && !s.harmPts, 'ideal too low'); });
  },
  late: async t => {                 // right treatment, a minute and a half too slow, no surgeon, patchy second look
    await t.adv(10); await t.act('scan'); await t.adv(10); await t.act('airway'); await t.adv(15); await t.act('breathing'); await t.adv(15); await t.act('circ'); await t.adv(15); await t.act('disability'); await t.adv(15); await t.act('expose');
    await t.adv(40); await t.page.waitForTimeout(300); await shot(t, 'mid'); await needle(t, FRONT); await t.adv(8.2); await t.adv(10); await t.act('breathing');
    must(await waitQuestion(t), 'no needle question'); await question(t, 'chest tube'); await tube(t); await t.adv(10); await t.act('circ'); await t.adv(31);
    await t.act('cxr'); if (await t.modal()) await t.answer('Decompression'); await t.act('fast');
    for (const a of SECOND.slice(0, 3)) { await t.adv(6); await t.act(a); }
    await t.adv(3); await t.act('dispo_ct');
    await end(t, s => { must(s.total >= 55 && s.total <= 85 && s.grade !== 'A', 'late out of range'); });
  },
  xray: async t => {                 // film first; the needle goes in while it cooks, so questions arrive on top of the work
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(4); await t.act('cxr');
    if (!easy) await t.pick(DX); else must(!(await t.modal()), 'easy was asked to name it');
    must((await busy(t)).includes('cxr'), 'no film');
    await t.adv(16); await needle(t, easy ? FRONT : 'Right 4th or 5th'); await t.adv(4.2);
    if (!easy) { must(/before the chest X-ray/.test(await t.modal()), 'no film question'); await shot(t, 'film_question'); await t.answer('Decompression'); }
    await t.adv(4.2); must(await t.page.evaluate(() => Game.has('needle')), 'needle not in');
    must(await waitQuestion(t), 'no needle question'); await question(t, 'chest tube');
    // nothing done about the tube yet: the needle blocks on the same clock as on hard
    for (let i = 0; i < 90 && !(await t.page.evaluate(() => Game.has('returned'))); i++) await t.adv(1);
    await t.page.waitForTimeout(300); await shot(t, 'blocked'); await t.act('breathing'); console.log('    ', await last(t));
    await tube(t); await t.adv(41); await t.act('circ'); await t.act('cxr'); await t.act('fast'); await t.act('surgeon'); await t.act('disability'); await t.page.waitForTimeout(300); await t.act('expose');
    await t.act('dispo_picu');
    await end(t, (s, i) => { must(i.harms.join() === 'cxr ' + (easy ? 5 : 10), 'harms ' + i.harms); });
  },
  wrong: async t => {                // left needle first, then the right one, and no chest tube
    await t.adv(10); await t.act('scan'); await t.act('airway'); await t.act('breathing'); await needle(t, 'Left 2nd'); await t.adv(8.2); await t.page.waitForTimeout(300); await shot(t, 'left');
    await needle(t, FRONT); await t.adv(8.2); must(await waitQuestion(t), 'no needle question'); await question(t, 'Watch him');
    await t.act('circ'); await t.act('dispo_ct');
    await end(t, (s, i) => { must(i.harms.join() === (easy ? 'wrong_side 10,needle_only 10' : 'wrong_side 15,needle_only 10'), 'harms ' + i.harms); });
  },
  chain: async t => {                // chest tube ordered first of all: every settled dialog in one go, and no film question on easy
    await t.adv(5); await tube(t); await t.act('chest_tube'); must((await busy(t)).join() === 'chest_tube', 'two tubes');
    await t.adv(41); must(!(await t.modal()), 'a question came up with the tube in'); await t.act('rsi'); must(!(await t.modal()) && !(await busy(t)).includes('rsi'), 'intubation should be refused');
    console.log('    ', await last(t)); await t.act('breathing'); await t.act('dispo_picu');
    await end(t);
  },
  tubed: async t => {                // intubates before decompression
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(10); await t.act('breathing'); await t.adv(5);
    const t0 = await now(t); await t.act('rsi'); await t.go(); await t.adv(15.2);
    if (!easy) { must(await t.modal() === 'The tube is in', 'no confirm'); must((await dialog(t)).length === 3, 'confirm options'); await read(t); await shot(t, 'confirm'); await t.pick('Capnography'); }
    else must(!(await t.modal()), 'confirm should be settled');
    for (let i = 0; i < 60 && !(await t.page.evaluate(() => Game.state.arrest)); i++) await t.adv(1);
    console.log('arrest', Math.round((await now(t)) - t0), 's after positive pressure began'); await t.adv(8);
    await end(t, (s, i) => { must(i.arrest !== null && i.harms.join() === 'ppv 15', 'harms ' + i.harms); });
  }
};
run('case3', tier + '_' + which, async t => {
  t.shot = n => t.page.screenshot({ path: `shots/tiers/case3_${tier}_${which}_${n}.png` });
  await plays[which](t);
});
