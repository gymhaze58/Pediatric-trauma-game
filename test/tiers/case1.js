// Case 1 on the easy and medium tiers.   node test/tiers/case1.js easy|medium ideal|late|nothing|mistakes
const tier = process.argv[2] || 'easy', which = process.argv[3] || 'ideal';
process.env.TIER = tier;
const run = require('../lib');
const Q = [['tourniquet go', 'few centimeters above'], ['fluid bolus', 'Blood at 10']];
const easy = tier === 'easy';
const shot = async (t, n) => { await t.page.waitForTimeout(500); await t.page.screenshot({ path: `shots/tiers/case1_${tier}_${which}_${n}.png` }); };
const tq = async t => { await t.drop('tourniquet', 'l_upper_arm'); await shot(t, 'question'); await t.answer('few centimeters above'); };
const end = async (t, dispo) => {
  if (dispo) { await t.act(dispo); }
  const s = await t.finish(Q);
  await shot(t, 'feedback');
  await t.page.locator('#modalCard').evaluate(c => c.scrollTop = c.scrollHeight); await shot(t, 'feedback2');
  console.log('top3', s.top3, '\nquestions asked', await t.page.evaluate(() => JSON.stringify(Game.answers)));
  console.log('arrest at', await t.page.evaluate(() => Game.state.arrestAt));
};
// the debrief screen is photographed just before the grade screen
const wrap = play => async t => {
  const click = t.page.click.bind(t.page);
  t.page.click = async (sel, o) => { if (sel === 'text=Grade and full feedback') await shot(t, 'debrief'); return click(sel, o); };
  await play(t);
};
const plays = {
  ideal: async t => {
    await shot(t, 'start');
    await t.adv(3); await t.drop('gauze', 'l_upper_arm'); await t.adv(5); await tq(t);
    if (!easy) await t.act('tq_time');
    await t.act('airway'); await t.adv(3); await t.drop('nrb_mask', 'head'); await t.act('breathing'); await t.adv(3);
    await t.act('circ'); await t.drop('iv_kit', 'r_forearm_hand'); await t.adv(22); await shot(t, 'mid');
    if (!easy) { await t.act('cross'); await t.drop('txa_syringe', 'pole'); await t.act('gas'); }
    await t.drop('blood_bag', 'pole'); await t.act('surgeon'); await t.adv(3); await t.act('disability'); await t.adv(2); await t.act('expose'); await t.act('blanket' );
    await t.drop('blanket', 'abdomen'); await t.adv(45); await t.act('wound'); await t.act('circ');
    await t.act('sample'); await t.adv(3);
    if (easy) {
      await t.act('sec_headneck'); await shot(t, 'bundle_head'); await t.act('sec_chest'); await t.act('sec_abdopelvis');
      await t.page.mouse.click(1, 1); await t.act('sec_limbs'); await shot(t, 'bundle_limbs');
    } else {
      for (const a of ['sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_rarm', 'sec_larm']) { await t.act(a); await t.adv(2); }
      await t.act('fast');
    }
    await t.act('back'); await t.adv(20); await shot(t, 'treated'); await t.vit('treated');
    await end(t, 'dispo_or');
  },
  // slow to the bleeding, airway first, no reassessment, half a secondary survey
  late: async t => {
    await t.adv(10); await t.act('airway'); await t.adv(30); await t.drop('gauze', 'l_upper_arm'); await t.adv(45); await tq(t);
    await t.act('breathing'); await t.act('circ'); await t.drop('nrb_mask', 'head'); await t.drop('iv_kit', 'r_forearm_hand'); await t.adv(25);
    if (!easy) { await t.drop('saline_bag', 'pole'); await t.adv(32); await shot(t, 'bolus_question'); await t.answer('Blood at 10'); }
    else await t.adv(32);
    await t.drop('blood_bag', 'pole'); await t.act('disability'); await t.act('expose'); await t.adv(45); await t.act('sample');
    await t.act(easy ? 'sec_headneck' : 'sec_head'); await t.act('surgeon'); await t.drop('blanket', 'abdomen'); await shot(t, 'mid');
    await end(t, 'dispo_or');
  },
  nothing: async t => {
    await shot(t, 'start');
    for (let i = 0; i < 12; i++) await t.adv(20);
    await end(t);
  },
  // wrong tourniquet site, airway procedure before control, IV in the hurt arm, chest needle, CT
  mistakes: async t => {
    await t.adv(5); await t.act('rsi'); await t.drop('tourniquet', 'l_upper_arm'); await shot(t, 'question'); await t.answer(easy ? 'On the forearm' : 'loose enough');
    await t.drop('iv_kit', 'l_forearm_hand'); await t.drop('decompression_needle', 'chest'); await t.drop('cric_needle', 'neck');
    await t.drop('io_driver', 'r_leg'); await t.adv(15);
    if (!easy) { await t.drop('saline_bag', 'pole'); await t.adv(32); await t.answer('second'); await t.drop('saline_bag', 'pole'); await t.adv(32); }
    await t.drop('gauze', 'l_upper_arm'); await t.drop('blood_bag', 'pole'); await t.adv(10); await shot(t, 'mid');
    await end(t, 'dispo_ct');
  }
};
run('case1', which, wrap(plays[which]));
