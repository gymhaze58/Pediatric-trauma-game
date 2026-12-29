// node test/tiers/case5.js <easy|medium> <ideal|late|nothing>      also: medium noroll, easy ct   (hard nothing for comparison)
const tier = process.argv[2] || 'easy', which = process.argv[3] || 'ideal';
process.env.TIER = tier;
const run = require('../lib');
const easy = tier === 'easy';
const RIGHT_TUBE = 'front of the collar off';
const bad = [];
const expect = (ok, what) => { if (!ok) { bad.push(what); console.log('EXPECT FAILED: ' + what); } };

const layers = t => t.page.evaluate(() => Object.keys(Game.layersOn).filter(k => /ov_head/.test(k)).sort().join(' '));
const log = async (t, n) => console.log((await t.page.evaluate(n => Game.log_.slice(-n).map(x => '   ' + Math.round(x.t) + ' ' + x.text), n)).join('\n'));
const head = async (t, n) => { await t.page.waitForTimeout(500); await t.page.screenshot({ path: `shots/tiers/case5_${tier}_${which}_${n}.png`, clip: { x: 300, y: 330, width: 420, height: 300 } }); };
const gcsQ = async t => { if (((await t.modal()) || '').includes('GCS')) await t.answer('6'); };
const cushingQ = async t => { if (((await t.modal()) || '').includes('slow pulse')) await t.answer('Raised intracranial'); };
// intubation: the set-up is the team's on both tiers; medium still chooses how to confirm
async function tube(t) {
  await t.act('rsi'); await gcsQ(t); expect((await t.modal()) === 'Rapid sequence intubation', 'set-up read back'); await t.go(); await t.adv(17);
  if (easy) expect(!(await t.modal()), 'no confirm dialog');
  else { await t.shot('confirm'); expect(await t.page.locator('#modalCard .opts button').count() === 3, 'three ways to confirm'); await t.pick('Capnography'); }
  expect(await t.page.evaluate(() => Game.state.capno && Game.state.mode === 'normal' && !document.querySelector('#modal').offsetParent), 'tube confirmed, normal CO2, no dialog');
}
async function secondary(t, gap) {
  const ids = easy ? ['sample', 'sec_headneck', 'sec_chest', 'sec_abdopelvis', 'sec_limbs'] : ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm'];
  for (const a of ids) { await t.adv(gap); await t.act(a); if (a === 'sec_headneck') await t.shot('bundle'); }
}
const DRUG = process.env.DRUG || 'hypertonic';       // or mannitol: both must earn the same
async function hyper(t) {
  await t.drop(DRUG, 'pole'); await cushingQ(t); expect(!(await t.modal()), 'no dose dialog');
}

const plays = {
  nothing: async t => {
    await t.shot('start'); if (easy) expect(await layers(t) === 'ov_head_blood_1.png', 'stain at the start');
    let at150 = '';
    for (let i = 0; i < 30 && !await t.page.evaluate(() => Game.ended); i++) { await t.adv(10); if (i === 14) { at150 = await layers(t); await t.shot('t150'); await head(t, 'head150'); } }
    console.log('stain at 150 s:', at150); expect(/blood_2/.test(at150), 'the larger stain takes over');
    console.log('arrest at', await t.page.evaluate(() => Game.state.arrestAt.toFixed(1)));
    const s = await t.finish(); expect(s.grade === 'F', 'F');
  },
  ideal: async t => {
    await t.page.waitForTimeout(900); await t.shot('start'); await head(t, 'headstart');
    if (easy) { expect(await layers(t) === 'ov_head_blood_1.png', 'stain at the start'); expect(await t.page.evaluate(() => Game.state.rolled && Game.state.blood < 0.3), 'seen, no blood lost yet'); }
    else expect(await layers(t) === '', 'nothing to see at the start');
    await t.adv(4); await t.act('scan'); await log(t, 2); await t.adv(4); await t.act('airway'); await t.adv(4);
    if (!easy) { await t.act('jaw'); await t.adv(4); }
    await t.act('suction'); await t.adv(4); await t.act('bvm'); await t.adv(4); await t.act('breathing'); await t.page.waitForTimeout(500); await t.shot('bagging'); await t.adv(6); await t.act('circ'); await t.adv(5); await t.act('disability');
    await t.adv(6); if (!easy) { await t.shot('question'); await t.answer('6'); } else expect(!(await t.modal()), 'no GCS question');
    await tube(t);
    await t.adv(3); await t.drop(DRUG, 'pole'); await t.shot('question' + (easy ? '' : '2')); await cushingQ(t); expect(!(await t.modal()), 'no dose dialog');
    if (!easy) { await t.act('head_up'); }
    await t.act('neurosurgeon'); await t.adv(4); await t.act('breathing'); await t.adv(4); await t.drop('shears', 'chest'); await t.act('gas'); if (!easy) await t.act('glucose'); await t.act('cxr'); await t.adv(4);
    await t.act('back'); await t.adv(3); await t.drop('gauze', 'head'); await t.shot('pressure'); await head(t, 'headdressed'); console.log('dressed:', await layers(t)); await t.adv(3); await t.drop('stapler', 'head'); await t.adv(11);
    await t.drop('blanket', 'abdomen'); await t.adv(5); await t.act('disability'); await t.shot('mid'); await t.vit('mid');
    await secondary(t, 5); await t.adv(10); await t.page.waitForTimeout(500); await t.shot('treated'); await t.vit('treated');
    await t.act('dispo_ct'); const s = await t.finish();
    expect(s.total >= 95 && s.grade === 'A' && !s.harmPts, 'ideal is 95+ A with no harm');
    await t.page.click('text=Play this case again'); await t.page.waitForTimeout(400); await t.shot('handover');
  },
  late: async t => {                 // right treatment, slowly, the secondary survey half done
    await t.adv(30); await t.act('scan'); await t.adv(20); await t.act('airway'); await t.adv(30); await t.act('suction'); await t.adv(20); if (!easy) { await t.act('jaw'); await t.adv(10); } await t.act('bvm'); await t.adv(15); await t.act('breathing'); await t.adv(10); await t.act('circ'); await t.adv(10); await t.act('disability'); await t.adv(6); if (!easy) await t.answer('6'); await t.shot('mid'); await t.vit('mid');
    await t.adv(20); await tube(t); await t.adv(10); await hyper(t); await t.adv(10); if (!easy) await t.act('head_up'); await t.act('neurosurgeon');
    await t.adv(10); await t.act('back'); await t.adv(5); await t.act('pressure'); await t.act('sample'); await t.adv(5); await t.act(easy ? 'sec_headneck' : 'sec_head'); await t.adv(5); await t.act('sec_chest'); await t.adv(4); await t.vit('end');
    await t.act('dispo_ct'); const s = await t.finish();
    expect(s.total >= 55 && s.total <= 85 && s.grade !== 'A', 'late is 55-85, not an A');
  },
  noroll: async t => {               // medium: perfect care of the head, the back never seen
    await t.adv(4); await t.act('scan'); await t.adv(4); await t.act('airway'); await t.adv(4); await t.act('jaw'); await t.adv(4); await t.act('suction'); await t.adv(4); await t.act('bvm'); await t.adv(12); await t.act('breathing'); await t.adv(2); await t.act('circ'); await t.adv(3); await t.act('disability'); await t.adv(6); await t.answer('6'); await tube(t);
    await t.drop('saline_bag', 'pole'); await log(t, 2); expect(await t.page.evaluate(() => Game.log_.slice(-3).some(x => /running slowly/.test(x.text))), 'no bolus while the pressure is high');
    await hyper(t); await t.act('head_up'); await t.act('neurosurgeon'); await t.act('expose'); await t.act('glucose'); await t.act('gas'); await t.adv(10); await t.act('blanket');
    await secondary(t, 5);
    await t.adv(Math.max(0, 250 - await t.page.evaluate(() => Game.t))); await t.act('disability'); await t.act('circ'); await t.shot('drift'); await t.vit('drift'); await log(t, 8);
    await t.drop('saline_bag', 'pole'); await log(t, 2); expect(await t.page.evaluate(() => Game.log_.slice(-3).some(x => /250 mL/.test(x.text))), 'a bolus once blood has been lost');
    await t.act('dispo_ct'); const s = await t.finish(); expect(s.total < 90, 'no A without the log roll');
  },
  ct: async t => {                   // easy: the dressing goes on early, then to CT with no tube
    await t.adv(5); await t.act('pressure'); await t.shot('dressed'); await head(t, 'headdressed'); console.log('dressed early:', await layers(t));
    expect((await layers(t)).includes('ov_head_dressing.png'), 'the dressing shows'); await t.adv(5); await t.act('airway'); await t.act('suction'); await t.act('bvm'); await head(t, 'headbag'); expect(await t.page.evaluate(() => Game.state.jaw), 'the team holds the jaw');
    await t.adv(5); await t.act('circ'); await t.act('disability'); await t.adv(5); await log(t, 6);
    await t.act('dispo_ct'); const s = await t.finish(); expect(s.harmPts === 15 && s.grade === 'F', 'CT without a tube costs 15');
  }
};
run('case5', which, async t => {
  t.shot = n => t.page.screenshot({ path: `shots/tiers/case5_${tier}_${which}_${n}.png` });
  await plays[which](t);
  if (bad.length) throw new Error('expectations: ' + bad.join('; '));
});
