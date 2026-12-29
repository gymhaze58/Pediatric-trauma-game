// node test/tiers/case2.js <easy|medium> <ideal|late|nothing|rescue>   (hard nothing: arrest time to compare with)
const tier = process.argv[2] || 'easy', which = process.argv[3] || 'ideal';
process.env.TIER = tier;
const run = require('../lib');
const easy = tier === 'easy';
const Q = [['best predicts', 'Hoarseness'], ['99%', 'reads carboxyhemoglobin']];
const state = t => t.page.evaluate(() => ({ t: Math.round(Game.t), tube: Game.when('tube'), cric: Game.when('cric'), arrest: Game.has('arrest') ? Math.round(Game.state.arrestAt * 10) / 10 : null, harms: Game.harms.map(h => h.id + ' ' + h.pts) }));
const see = async (t, label) => console.log(label, JSON.stringify(await state(t)));
const wait = t => t.page.waitForTimeout(500);
// every option label on screen
const options = t => t.page.evaluate(() => [...document.querySelectorAll('#modalCard .opts button')].map(b => b.textContent));
const log = t => t.page.evaluate(() => document.querySelector('#log').innerText);

const plays = {
  nothing: async t => {
    await t.adv(100); await wait(t); await t.shot('mid');
    await t.adv(160); await t.adv(9); await see(t, 'at 269'); await t.adv(2); await see(t, 'at 271'); await t.adv(12);
    await t.finish(Q);
  },
  ideal: async t => {
    await wait(t); await t.shot('start');
    await t.adv(4); await t.act('scan'); await t.adv(4);
    await t.page.mouse.click(500, 480); await t.page.waitForTimeout(150); await t.page.click('#ctx button:has-text("Talk to her")'); await t.page.waitForTimeout(200);
    await t.adv(5); await t.drag('airway', 'video_laryngoscope', 500, 480); await t.page.waitForTimeout(200);
    console.log('question options:', await options(t)); await t.shot('question');
    await t.answer('Hoarseness'); await t.page.waitForTimeout(100);
    console.log('after question, dialog:', await t.modal()); await t.shot('readback'); await t.go();
    await t.adv(2); await t.act('o2'); await t.act('breathing'); await wait(t); await t.shot('mid');
    await t.adv(17); await t.page.waitForTimeout(200);
    if (!easy) { console.log('confirm options:', await options(t)); await t.shot('confirm'); await t.pick('Capnography'); }
    console.log('dialog:', await t.modal()); await see(t, 'tubed');
    await t.adv(3); await t.act('airway'); await t.act('breathing'); await t.act('circ'); await t.adv(3); await t.act('disability');
    await t.adv(3); await t.act('expose'); await t.drop('burn_sheet', 'chest'); await t.drop('blanket', 'abdomen'); await t.act('burn_center');
    await t.act('gas'); await t.act('cxr');
    if (!easy) await t.act('cohb');
    await t.act('fentanyl'); await t.act('burn_fluids'); await t.page.waitForTimeout(100); console.log('fluids dialog:', await t.modal()); await t.pick('900 mL');
    await t.adv(27); if (!easy) await t.answer('reads carboxyhemoglobin');
    for (const a of easy ? ['sample', 'sec_headneck', 'sec_chest', 'sec_abdopelvis', 'sec_limbs', 'back'] : ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm', 'back']) { await t.adv(5); await t.act(a); }
    await wait(t); await t.shot('treated');
    await t.act('dispo_picu'); await t.finish(Q);
  },
  // slow call for the tube, parts of the secondary survey and some care left out
  late: async t => {
    await t.adv(20); await t.act('scan'); await t.adv(5); await t.act('airway'); await t.adv(10); await t.act('breathing'); await t.act('circ'); await t.act('disability');
    await t.adv(135); await t.act('rsi'); await t.answer('Hoarseness'); await t.go(); await t.adv(19);
    if (!easy) { await t.pick('Mist in the tube'); await t.act('capno'); }
    await t.act('expose'); await t.drop('burn_sheet', 'chest');
    if (!easy) { await t.act('cohb'); await t.adv(18); await t.answer('cold fingers'); }
    await t.act('sample'); await t.adv(5); await t.act('sec_chest'); await t.act('back');
    await see(t, 'late'); await t.act('dispo_picu'); await t.finish(Q);
  },
  // the airway shuts before intubation is tried
  rescue: async t => {
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(100); await t.act('breathing'); await t.act('circ'); await t.adv(108);
    await t.act('rsi'); await t.answer('Hoarseness'); await t.go(); await t.adv(19); await wait(t); await see(t, 'failed');
    if (!easy) { await t.drop('bvm', 'head'); await t.drop('cric_needle', 'neck'); }
    await wait(t); await t.shot('mid');
    await t.adv(10); await see(t, 'cric'); await t.act('burn_center'); await t.adv(30); await see(t, 'after'); await wait(t); await t.shot('cric');
    console.log(await log(t));
    await t.act('dispo_picu'); await t.finish(Q);
  }
};
run('case2', tier + '_' + which, async t => {
  t.shot = n => t.page.screenshot({ path: `shots/tiers/case2_${tier}_${which}_${n}.png` });
  await plays[which](t);
});
