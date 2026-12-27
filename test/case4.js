// node test/case4.js nothing|ideal|good|late|saline|ct|steadyct|mediocre|toolate|pulseless|odd
const run = require('./lib'), which = process.argv[2] || 'ideal';
const Q = [['blood pressure was 88/60', 'Yes. Children'], ['still 170', 'Blood at 10']];
const YES = 'Yes. Children', SEC = ['sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm'];
const now = t => t.page.evaluate(() => Math.round(Game.t));
const pic = async (t, n) => { await t.page.waitForTimeout(700); await t.shot(n); };
const say = async (t, label) => console.log(label, '|', await t.page.evaluate(() => Game.log_.slice(-2).map(l => l.text).join(' || ')));
const plays = {
  nothing: async t => {
    await t.vit();
    for (let i = 0; i < 9; i++) { await t.adv(30); await t.vit(); if ([3, 5, 7].includes(i)) await pic(t, 't' + 30 * (i + 1)); }
    await t.adv(15); await t.finish();
    console.log('arrest at', await t.page.evaluate(() => Game.done.arrest.toFixed(1)));
  },
  ideal: async t => {
    await pic(t, 'start');
    await t.adv(4); await t.act('scan'); await t.adv(5); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(5); await t.act('circ'); await pic(t, 'circ');
    await t.adv(3); await t.shot('mcq'); await t.answer(YES);
    await t.drag('access', 'io_driver', 1060, 560); await t.adv(3); await t.act('surgeon'); await t.act('mtp'); await t.act('o2'); await t.adv(8); await pic(t, 'io'); await t.vit('io');
    await t.drop('saline_bag', 'pole'); await t.page.waitForTimeout(200); await t.shot('volume'); await t.pick('320 mL'); await t.act('cross'); await t.act('gas');
    await t.adv(4); await t.act('disability'); await t.adv(5); await t.drop('shears', 'chest'); await pic(t, 'exposed'); await t.adv(4); await t.drop('us_probe', 'abdomen'); await t.adv(16); await t.shot('fast');
    await t.adv(3); await t.vit('bolus in'); await t.answer('Blood at 10');
    await t.act('circ'); await t.drop('blood_bag', 'pole'); await t.adv(2); await t.drop('txa_syringe', 'pole'); await t.pick('240 mg'); await t.drop('blanket', 'abdomen'); await t.adv(10); await t.vit(); await pic(t, 'blood');
    await t.adv(10); await t.vit(); await t.adv(14); await t.vit('blood in'); await t.act('circ'); await t.adv(3); await t.act('surgeon');
    for (const a of ['sample'].concat(SEC, 'back')) { await t.adv(6); await t.act(a); if (a === 'back') await pic(t, 'back'); }
    await t.adv(10); await t.act('airway'); await pic(t, 'treated'); await t.vit('treated'); await t.adv(60); await t.vit();
    await t.act('dispo_or'); await t.finish(Q);
  },
  good: async t => {                 // everything sensible, nothing fast; tries the IV first; forgets a few things
    await t.adv(8); await t.act('scan'); await t.adv(10); await t.act('airway'); await t.adv(10); await t.act('breathing'); await t.adv(12); await t.act('circ'); await t.adv(4); await t.answer(YES);
    await t.adv(4); await t.act('iv'); await t.adv(21); await t.adv(4); await t.act('io'); await t.adv(12); await t.vit('io');
    await t.act('crystalloid'); await t.pick('160 mL'); await t.adv(8); await t.act('disability'); await t.adv(10); await t.act('expose'); await t.adv(13); await t.answer('Blood at 10'); await t.adv(4); await t.act('blood'); await t.vit('blood on');
    await t.adv(8); await t.act('fast'); await t.act('surgeon'); await t.adv(12); await t.act('blanket'); await t.act('gas'); await t.adv(16); await t.act('circ'); await t.vit();
    for (const a of ['mtp', 'sample', 'sec_head', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'back']) { await t.adv(8); await t.act(a); }
    await t.adv(5); await t.vit('leaves'); await t.act('dispo_or'); await t.finish(Q);
  },
  late: async t => {                 // right treatment, waits for the pressure to fall
    await t.adv(20); await t.act('scan'); await t.adv(15); await t.act('airway'); await t.adv(15); await t.act('breathing'); await t.adv(20); await t.act('circ'); await t.adv(4); await t.answer('Not yet');
    await t.adv(20); await t.act('disability'); await t.adv(20); await t.act('expose'); await t.adv(50); await t.vit('pressure falls'); await t.act('io'); await t.adv(11); await t.act('blood'); await t.act('mtp'); await t.act('surgeon'); await t.vit('blood on');
    await t.adv(20); await t.vit(); await t.act('fast'); await t.adv(16); await t.vit('blood in'); await t.act('circ'); await pic(t, 'rescued'); await t.adv(15); await t.vit(); await t.act('blanket'); await t.adv(10); await t.act('dispo_or'); await t.finish(Q);
  },
  saline: async t => {               // boluses and a vasopressor, never blood
    await t.adv(5); await t.act('scan'); await t.adv(4); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(4); await t.act('circ'); await t.adv(3); await t.answer(YES); await t.act('io'); await t.adv(11);
    await t.act('crystalloid'); await t.pick('320 mL'); await t.adv(31); await t.vit('one'); await t.answer('A second'); await t.act('epi'); await t.act('crystalloid'); await t.pick('320 mL'); await t.adv(31); await t.vit('two'); await t.act('circ');
    await t.act('crystalloid'); await t.pick('320 mL'); await t.adv(31); await t.vit('three'); for (let i = 0; i < 6 && !(await t.modal()); i++) { await t.adv(30); await t.vit(); }
    await t.finish(Q);
  },
  ct: async t => {                   // resuscitates, then goes to the scanner instead of the operating room
    await t.adv(5); await t.act('scan'); await t.adv(4); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(4); await t.act('circ'); await t.adv(3); await t.answer(YES); await t.act('io'); await t.adv(11);
    await t.act('crystalloid'); await t.pick('320 mL'); await t.act('disability'); await t.adv(5); await t.act('expose'); await t.adv(26); await t.answer('CT of the abdomen'); await t.vit(); await t.act('surgeon'); await t.act('dispo_ct'); await t.finish(Q);
  },
  steadyct: async t => {             // blood has settled her, one repeat holds her, then the wrong door
    await t.adv(20); await t.act('scan'); await t.adv(5); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(5); await t.act('circ'); await t.adv(3); await t.answer(YES); await t.act('io'); await t.adv(11);
    await t.act('blood'); await t.adv(36); await t.vit('one'); await t.adv(90); await t.vit('no more given'); await t.adv(60); await t.vit(); await t.act('blood'); await t.adv(36); await t.vit('two'); await t.act('dispo_ct'); await t.finish(Q);
  },
  pulseless: async t => {            // IO still being drilled and every order given while she has no pulse
    await t.adv(265); await t.act('io'); await t.adv(5.5); await t.vit('no pulse');
    for (const a of await t.page.evaluate(() => Object.keys(Game.C.actions))) { await t.act(a); if (await t.modal()) throw new Error('dialog during arrest: ' + a); }
    console.log(await t.page.evaluate(() => [...new Set(Game.log_.slice(-60).map(l => l.text))].join('\n')), await t.page.evaluate(() => JSON.stringify(Object.keys(Game.done))));
    await t.adv(8); await t.finish(Q);
  },
  mediocre: async t => {             // knows the steps, slow, no blood bank, two boluses, skips half of the secondary survey
    await t.adv(10); await t.act('airway'); await t.adv(10); await t.act('scan'); await t.adv(10); await t.act('breathing'); await t.adv(15); await t.act('circ'); await t.adv(4); await t.answer(YES);
    await t.adv(8); await t.act('iv'); await t.adv(22); await t.act('io'); await t.adv(11); await t.act('crystalloid'); await t.pick('320 mL'); await t.act('disability'); await t.adv(31); await t.answer('A second'); await t.act('crystalloid'); await t.pick('320 mL'); await t.act('expose');
    await t.adv(31); await t.vit('two boluses'); await t.act('blood'); await t.act('fast'); await t.act('surgeon'); await t.adv(16); await t.act('blanket'); await t.adv(20); await t.act('circ'); await t.vit('blood in');
    for (const a of ['sample', 'sec_head', 'sec_abdo', 'sec_legs', 'back']) { await t.adv(7); await t.act(a); } await t.act('gas'); await t.act('dispo_or'); await t.finish(Q);
  },
  toolate: async t => {              // blood only once her heart is failing
    await t.adv(20); await t.act('scan'); await t.act('airway'); await t.act('breathing'); await t.adv(190); await t.act('io'); await t.adv(30); await t.vit('slow'); await t.act('blood'); await t.answer(YES); await t.vit('blood on');
    for (let i = 0; i < 12 && !(await t.modal()); i++) { await t.adv(8); await t.vit(); } await t.finish(Q);
  },
  odd: async t => {                  // unusual orders, repeats, and every remaining reply
    await t.act('blood'); await t.answer('It cannot be said'); await say(t, 'no access'); await t.act('txa'); await t.act('epi'); await t.act('o2_wean'); await t.act('sec_abdo');
    await t.act('iv'); await t.act('io'); await t.act('io'); await t.adv(11); await t.drop('io_driver', 'l_leg'); await t.act('iv'); await t.adv(12); await say(t, 'iv after io'); await t.act('iv');
    await t.act('crystalloid'); await t.pick('80 mL'); await t.act('crystalloid'); await t.act('blood'); await t.act('crystalloid'); await t.adv(31); await say(t, 'both in'); await t.adv(5); await t.vit('mixed');
    await t.act('txa'); await t.pick('1 g'); await t.act('txa'); await t.pick('Hold it'); await t.act('txa'); await t.pick('240'); await t.act('txa');
    for (let i = 0; i < 4; i++) { await t.act('blood'); await t.adv(36); await t.vit('blood ' + (i + 2)); await say(t, ''); }
    await t.act('mtp'); await t.act('mtp'); await t.act('blood'); await say(t, 'enough'); await t.act('crystalloid'); await t.pick('1000 mL'); await t.adv(5); await t.vit();
    const ids = await t.page.evaluate(() => Object.keys(Game.C.actions).filter(a => !/^dispo_(ct|or|picu)|crystalloid|^blood$|^txa$/.test(a)));
    for (const a of ids) { await t.act(a); if (await t.modal()) { console.log('modal', a, await t.modal()); await t.page.click('text=Cancel'); } await say(t, a); await t.adv(0.3); }
    await t.adv(30); await t.vit('end'); await pic(t, 'odd'); await t.adv(60); await t.finish(Q);
  }
};
run('case4', which, plays[which]);
