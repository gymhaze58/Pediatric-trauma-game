// node test/case5.js nothing|ideal|noroll|late|harmful|mediocre|longmild|airwayonly|unsafe|odd     (PAGE=dev.html)
const run = require('./lib'), which = process.argv[2] || 'ideal';
const Q = [['GCS', '6'], ['slow pulse', 'Raised intracranial']];
const SEC = ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm'];
const log = async (t, n) => console.log((await t.page.evaluate(n => Game.log_.slice(-n).map(x => '   ' + Math.round(x.t) + ' ' + x.text), n)).join('\n'));
const RIGHT_TUBE = 'front of the collar off';
// airway done well: jaw, suction, bag, tube, capnography, normal CO2
async function airway(t, wait) {
  await t.act('airway'); await t.adv(4); await t.act('jaw'); await t.adv(4); await t.act('suction'); await t.adv(4); await t.act('bvm'); await t.adv(wait || 16);
}
async function tube(t) {
  await t.act('rsi'); if ((await t.modal()).includes('GCS')) await t.answer('6'); await t.pick(RIGHT_TUBE); await t.adv(17); await t.pick('Capnography');
}
const plays = {
  nothing: async t => {
    for (let i = 0; i < 26; i++) { await t.adv(10); await t.vit(); if ([5, 8, 17, 23].includes(i)) { await t.page.waitForTimeout(400); await t.shot('t' + (i + 1) * 10); } }
    await t.act('disability'); await t.adv(5); await t.answer('8'); await t.adv(9); await t.vit(); await t.adv(4); await t.vit('arrest'); await t.act('airway'); await t.page.waitForTimeout(400); await t.shot('arrest'); await t.adv(8);
    await log(t, 14); await t.finish();
  },
  ideal: async t => {
    await t.page.waitForTimeout(900); await t.shot('start');
    await t.adv(4); await t.act('scan'); await t.adv(4);
    await t.page.mouse.click(440, 480); await t.page.waitForTimeout(150); await t.shot('menu'); await t.page.click('#ctx button:has-text("check the airway")'); await t.page.waitForTimeout(300); await t.shot('airway');
    await t.adv(4); await t.drag('airway', 'jaw_thrust', 440, 480); await t.page.waitForTimeout(400); await t.shot('jaw');
    await t.adv(4); await t.drop('suction', 'head'); await t.adv(4); await t.drop('bvm', 'head'); await t.adv(4); await t.act('breathing'); await t.page.waitForTimeout(500); await t.shot('bagging');
    await t.adv(6); await t.act('circ'); await t.adv(5); await t.act('disability'); await t.page.waitForTimeout(2600); await t.shot('posture'); await t.adv(3); await t.page.waitForTimeout(200); await t.shot('mcq'); await t.answer('6'); await t.page.waitForTimeout(200); await t.shot('pupils');
    await t.adv(4); await t.vit('before tube'); await t.drop('video_laryngoscope', 'head'); await t.page.waitForTimeout(200); await t.shot('setup'); await t.pick(RIGHT_TUBE); await t.adv(8); await t.page.waitForTimeout(400); await t.shot('intubating'); await t.adv(9); await t.vit('tube'); await t.pick('Capnography');
    await t.page.waitForTimeout(200); await t.shot('ventchoice'); await t.pick('30 to 35');
    await t.adv(3); await t.drop('hypertonic', 'pole'); await t.answer('Raised'); await t.page.waitForTimeout(200); await t.shot('dose'); await t.pick('75 mL'); await t.act('head_up'); await t.act('neurosurgeon'); await t.adv(4); await t.act('breathing'); await t.adv(4); await t.vit();
    await t.drop('shears', 'chest'); await t.act('glucose'); await t.act('gas'); await t.act('cxr'); await t.adv(4);
    await t.act('back'); await t.page.waitForTimeout(500); await t.shot('logroll'); await t.adv(3); await t.drop('gauze', 'head'); await t.page.waitForTimeout(500); await t.shot('pressure'); await t.adv(3); await t.drop('stapler', 'head'); await t.adv(11); await t.page.waitForTimeout(400); await t.shot('stapled');
    await t.drop('blanket', 'abdomen'); await t.vit('mid'); await t.adv(8); await t.act('disability'); await t.act('vent'); await t.pick('35 to 40');
    for (const a of SEC) { await t.adv(5); await t.act(a); }
    await t.adv(15); await t.page.waitForTimeout(700); await t.shot('treated'); await t.vit('treated'); await t.act('disability'); await log(t, 60);
    await t.act('dispo_ct'); await t.finish(Q);
    await t.page.click('text=Session summary'); await t.page.waitForTimeout(200); await t.shot('summary');
  },
  noroll: async t => {               // perfect care of the head, the back never seen
    await t.adv(4); await t.act('scan'); await airway(t); await t.act('breathing'); await t.adv(2); await t.act('circ'); await t.adv(3); await t.act('disability'); await t.adv(5); await t.answer('6'); await tube(t); await t.pick('35 to 40');
    await t.drop('mannitol', 'pole'); await t.answer('Raised'); await t.pick('25 g'); await t.act('head_up'); await t.act('neurosurgeon'); await t.act('expose'); await t.act('glucose'); await t.act('gas'); await t.act('cxr'); await t.adv(10); await t.vit();
    await t.drop('gauze', 'head'); await t.drop('stapler', 'head'); await log(t, 3); await t.act('blanket');
    for (const a of SEC) { await t.adv(5); await t.act(a); }
    for (let i = 0; i < 15 && await t.page.evaluate(() => Game.t < 280); i++) { await t.adv(10); await t.vit(); }
    await t.act('disability'); await t.act('scan'); await t.act('circ'); await t.page.waitForTimeout(400); await t.shot('drift'); await log(t, 14);
    if (process.argv[3] === 'stay') { await t.adv(45); } else await t.act('dispo_ct');
    await t.finish(Q);
  },
  late: async t => {                 // right treatment, slowly
    await t.adv(15); await t.act('scan'); await t.adv(15); await t.act('airway'); await t.adv(15); await t.act('suction'); await t.adv(10); await t.act('jaw'); await t.adv(10); await t.act('bvm'); await t.adv(10); await t.act('breathing'); await t.adv(10); await t.act('circ'); await t.adv(10); await t.act('disability'); await t.adv(5); await t.answer('6'); await t.vit('t105');
    await t.adv(20); await tube(t); await t.pick('35 to 40'); await t.adv(15); await t.vit(); await t.act('expose'); await t.adv(10); await t.drop('hypertonic', 'pole'); await t.answer('Raised'); await t.pick('125 mL'); await t.adv(15); await t.act('head_up'); await t.act('neurosurgeon'); await t.vit();
    await t.adv(15); await t.act('back'); await t.adv(5); await t.act('pressure'); await t.adv(6); await t.act('staple'); await t.adv(11); await t.act('disability'); await t.vit(); await t.act('sample'); await t.adv(5); await t.act('sec_head'); await t.adv(5); await t.act('sec_chest'); await t.adv(4); await t.act('sec_abdo'); await t.act('blanket'); await t.adv(4); await t.vit('end');
    await t.act('dispo_ct'); await t.finish(Q);
  },
  harmful: async t => {              // tube without holding the neck and before bagging, hard hyperventilation, hypotonic fluid
    await t.adv(10); await t.act('airway'); await t.adv(5); await t.act('rsi'); await t.answer('8'); await t.pick('tilted back'); await t.adv(15); await t.vit('apnea'); await t.adv(16); await t.vit('tube'); await t.pick('Mist in the tube'); await t.adv(17); await t.act('capno'); await t.pick('25, and keep');
    await t.adv(20); await t.vit('hard'); await t.page.waitForTimeout(400); await t.shot('hard'); await t.drop('lr_bag', 'pole'); await t.pick('5% dextrose'); await t.drop('mannitol', 'pole'); await t.answer('shock'); await t.pick('50 g'); await t.act('needle'); await t.act('epi');
    for (let i = 0; i < 8; i++) { await t.adv(15); await t.vit(); }
    await t.act('disability'); await t.act('dispo_picu'); await log(t, 12); await t.finish(Q);
  },
  mediocre: async t => {             // does most of the airway, wrong tube first, forgets the CO2 target, the head of the bed and the staples
    await t.adv(5); await t.act('scan'); await t.adv(5); await t.act('airway'); await t.adv(5); await t.act('o2'); await t.adv(12); await t.vit('mask only'); await t.act('suction'); await t.adv(10); await t.act('breathing'); await t.adv(8); await t.act('bvm'); await t.adv(10); await t.act('circ'); await t.adv(10); await t.act('disability'); await t.adv(5); await t.answer('6');
    await t.adv(20); await t.act('rsi'); await t.pick('uncuffed 4.5'); await t.adv(23); await t.vit('wrong tube'); await t.adv(4); await tube(t); await t.page.click('#modalCard .btn:has-text("Cancel")'); await t.adv(12); await t.act('expose'); await t.adv(8); await t.act('neurosurgeon'); await t.answer('Raised'); await t.adv(12);
    await t.drop('hypertonic', 'pole'); await t.pick('25 mL'); await t.adv(12); await t.drop('hypertonic', 'pole'); await t.pick('75 mL'); await t.adv(14); await t.vit();
    await t.act('sample'); await t.act('sec_head'); await t.adv(5); await t.act('sec_abdo'); await t.page.waitForTimeout(300); await t.adv(5); await t.act('sec_chest'); await t.page.waitForTimeout(300); await t.adv(1); await t.act('disability'); await t.act('back'); await t.adv(4); await t.act('pressure'); await t.adv(8); await t.act('blanket'); await t.vit('end'); await t.act('dispo_ct'); await t.finish(Q);
  },
  longmild: async t => {             // mild hyperventilation never turned back, dressing without staples
    await t.adv(4); await airway(t); await tube(t); await t.pick('30 to 35'); await t.act('hyper'); await t.answer('Raised'); await t.pick('75 mL'); await t.act('head_up'); await t.act('back'); await t.act('pressure');
    for (let i = 0; i < 15; i++) { await t.adv(10); await t.vit(); } await log(t, 8); await t.act('dispo_or'); await t.finish(Q);
  },
  airwayonly: async t => {           // airway care, nothing for the pressure in the head
    await t.adv(4); await airway(t); await t.act('breathing'); await tube(t); await t.pick('35 to 40');
    while (await t.page.evaluate(() => Game.t < 288)) { await t.adv(10); await t.vit(); }
    await t.act('disability'); await t.page.waitForTimeout(300); await t.shot('fixed'); await log(t, 6); await t.adv(12); await t.finish(Q);
  },
  unsafe: async t => { await t.adv(10); await t.act('airway'); await t.act('o2'); await t.adv(5); await t.act('circ'); await t.act('disability'); await t.adv(5); await t.answer('6'); await t.act('dispo_ct'); await t.finish(Q); },
  odd: async t => {                  // strange orders and repeats: nothing may break or contradict itself
    const say = async (id, n) => { await t.act(id); await log(t, n || 1); };
    await say('capno'); await say('vent'); await say('staple'); await say('pressure'); await say('fentanyl'); await say('blood'); await say('txa'); await say('collar'); await say('o2_wean'); await say('cric'); await say('surgeon'); await say('burn_center'); await say('head_up'); await say('head_up');
    await t.act('hyper'); await t.answer('Raised'); await t.pick('75 mL'); await t.adv(20); await say('hyper'); await t.vit('3% but blocked airway');
    await say('back'); await t.act('crystalloid'); await t.pick('500 mL'); await t.act('staple'); await t.adv(12); await say('back'); await say('pressure'); await say('staple'); await say('scan'); await say('sec_head');
    await t.adv(80); await t.vit('no airway care'); await t.adv(90); await t.vit(); await say('disability', 1); await t.answer('4'); await say('disability');
    await say('suction'); await say('suction'); await say('jaw'); await say('jaw'); await say('airway'); await t.adv(10); await t.vit('opened'); await say('bvm'); await say('bvm'); await t.adv(25); await t.vit('bagged'); await say('breathing');
    await t.act('rsi'); await t.pick('7.0 tube'); await t.adv(5); await say('jaw'); await say('back'); await say('airway'); await say('breathing'); await say('disability'); await say('rsi'); await t.adv(18); await log(t, 2); await t.vit('failed'); await say('breathing');
    await tube(t); await t.pick('45 to 50'); await log(t, 2); await t.act('vent'); await t.pick('30 to 35'); await t.adv(5); await t.act('vent'); await t.pick('25, and'); await t.adv(4); await say('jaw'); await say('bvm'); await say('suction'); await say('o2'); await say('cric'); await say('rsi'); await say('capno'); await say('disability'); await t.vit();
    console.log('t', await t.page.evaluate(() => Game.t)); if (!await t.page.evaluate(() => Game.ended)) await t.act('dispo_or'); await t.finish(Q);
  }
};
run('case5', which, plays[which]);
