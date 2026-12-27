// node test/tiers/case4.js <easy|medium> <ideal|late|verylate|nothing|ct|saline>      (hard nothing gives the arrest time to compare)
const tier = process.argv[2] || 'easy', which = process.argv[3] || 'ideal';
process.env.TIER = tier;
const run = require('../lib');
const Q = [['blood pressure was 88/60', 'Yes. Children'], ['still 170', 'Blood at 10']];
const YES = 'Yes. Children';
const pic = async (t, n) => { await t.page.waitForTimeout(700); await t.shot(n); };
const easy = tier === 'easy';
// as far as a shocked child with a line: survey to C, the shock question, IO
const start = async t => {
  await t.adv(5); await t.act('scan'); await t.adv(4); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(4); await t.act('circ'); await t.adv(3); await t.answer(YES); await t.act('io'); await t.adv(11);
};
const plays = {
  ideal: async t => {
    await pic(t, 'start');
    await t.adv(4); await t.act('scan'); await t.adv(5); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(5); await t.act('circ');
    await t.adv(3); await t.shot('question'); await t.answer(YES);
    await t.drag('access', 'io_driver', 1060, 560); await t.adv(3); await t.act('surgeon'); await t.act('o2'); await t.adv(8);
    if (easy) { await t.drop('blood_bag', 'pole'); }
    else { await t.drop('saline_bag', 'pole'); await t.act('mtp'); await t.act('cross'); await t.act('gas'); }
    await t.adv(4); await t.act('disability'); await t.adv(5); await t.drop('shears', 'chest'); await t.adv(4); await t.drop('us_probe', 'abdomen'); await pic(t, 'mid'); await t.adv(19);
    if (!easy) { await t.answer('Blood at 10'); await t.act('circ'); await t.drop('blood_bag', 'pole'); await t.adv(2); await t.drop('txa_syringe', 'pole'); }
    await t.drop('blanket', 'abdomen'); await t.adv(36); await t.vit('blood in'); await t.act('circ'); await pic(t, 'reassess'); await t.adv(3); await t.act('surgeon');
    const sec = easy ? ['sample', 'sec_headneck', 'sec_chest', 'sec_abdopelvis', 'sec_limbs', 'back']
      : ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm', 'back'];
    for (const a of sec) { await t.adv(6); await t.act(a); if (/sec_(headneck|abdopelvis|limbs)|back/.test(a)) await pic(t, a); }
    await t.adv(10); await t.vit('leaves'); await t.act('dispo_or'); await t.finish(Q);
    console.log('team:', await t.page.evaluate(() => JSON.stringify({ mtp: Game.has('mtp'), txa: Game.state.txa, crystMl: Game.state.crystMl })));
  },
  verylate: async t => {             // right treatment, waits for the pressure to fall, no secondary survey
    await t.adv(20); await t.act('scan'); await t.adv(15); await t.act('airway'); await t.adv(15); await t.act('breathing'); await t.adv(20); await t.act('circ'); await t.adv(4); await t.answer(easy ? 'It cannot' : 'Not yet');
    await t.adv(20); await t.act('disability'); await t.adv(20); await t.act('expose'); await t.adv(50); await t.vit('pressure falls'); await t.act('io'); await t.adv(11); await t.act('blood'); if (!easy) await t.act('mtp'); await t.act('surgeon');
    await t.adv(20); await t.act('fast'); await t.adv(16); await t.vit('blood in'); await t.act('circ'); await t.adv(15); await t.act('blanket'); await t.adv(10); await t.act('dispo_or'); await t.finish(Q);
  },
  late: async t => {                 // knows the steps, slow, forgets the team calls, half a secondary survey
    await t.adv(10); await t.act('airway'); await t.adv(10); await t.act('scan'); await t.adv(10); await t.act('breathing'); await t.adv(15); await t.act('circ'); await t.adv(4); await t.answer(YES);
    await t.adv(8); await t.act('iv'); await t.adv(22); await t.act('io'); await t.adv(11);
    if (!easy) { await t.act('crystalloid'); await t.adv(31); await t.answer('Blood at 10'); }
    await t.adv(easy ? 60 : 30); await t.act('disability'); await t.act('expose'); await t.adv(20); await t.act('blood'); await t.act('fast'); await t.act('surgeon'); await t.adv(16); await t.act('blanket'); await t.adv(20); await t.act('circ'); await t.vit('blood in');
    for (const a of ['sample', easy ? 'sec_headneck' : 'sec_head', easy ? 'sec_abdopelvis' : 'sec_abdo']) { await t.adv(7); await t.act(a); }
    await t.act('dispo_or'); await t.finish(Q);
  },
  nothing: async t => {
    await t.adv(300); await t.finish();
    console.log('arrest at', await t.page.evaluate(() => Game.done.arrest.toFixed(1)));
  },
  ct: async t => {                   // in shock, no blood yet, to the scanner
    await start(t); await t.act('surgeon'); await t.act('disability'); await t.adv(5); await t.act('expose'); await t.adv(10); await t.vit(); await t.act('dispo_ct'); await t.finish(Q);
  },
  saline: async t => {               // medium: boluses, never blood
    await start(t);
    await t.act('crystalloid'); if (await t.modal()) throw new Error('bolus dialog shown'); await t.adv(31); await t.shot('after_bolus'); await t.answer('A second');
    await t.act('crystalloid'); await t.adv(31); await t.act('circ'); await t.act('crystalloid'); await t.adv(31); await t.vit('three');
    for (let i = 0; i < 8 && !(await t.modal()); i++) { await t.adv(30); await t.vit(); }
    await t.finish(Q);
    console.log('saline mL', await t.page.evaluate(() => Game.state.crystMl));
  }
};
run('case4', which, async t => {
  t.shot = n => t.page.screenshot({ path: `shots/tiers/case4_${tier}_${which}_${n}.png` });
  await plays[which](t);
});
