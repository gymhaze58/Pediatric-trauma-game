// node test/case2.js nothing|ideal|late|poor
const run = require('./lib'), which = process.argv[2] || 'ideal';
const Q = [['best predicts', 'Hoarseness'], ['99%', 'reads carboxyhemoglobin']];
const plays = {
  nothing: async t => {
    for (const s of [30, 30, 30, 30, 30, 30, 30, 30, 25]) { await t.adv(s); await t.vit(); if ([90, 180, 240].includes(Math.round(await t.page.evaluate(() => Game.t)))) { await t.page.waitForTimeout(400); await t.shot('t' + Math.round(await t.page.evaluate(() => Game.t))); } }
    await t.adv(15); await t.finish();
  },
  ideal: async t => {
    await t.page.waitForTimeout(900); await t.shot('start');
    await t.adv(4); await t.act('scan'); await t.adv(4);
    await t.page.mouse.click(500, 480); await t.page.waitForTimeout(150); await t.page.click('#ctx button:has-text("Talk to her")'); await t.page.waitForTimeout(300); await t.shot('airway');
    await t.adv(5); await t.drag('airway', 'video_laryngoscope', 500, 480); await t.page.waitForTimeout(200); await t.shot('mcq');
    await t.answer('Hoarseness'); await t.pick('cuffed 5.0 tube');
    await t.adv(2); await t.act('o2'); await t.act('breathing'); await t.page.waitForTimeout(500); await t.shot('bagging');
    await t.adv(17); await t.page.waitForTimeout(300); await t.shot('confirm'); await t.pick('Capnography');
    await t.vit('tubed'); await t.adv(3); await t.act('airway'); await t.adv(2); await t.act('breathing'); await t.adv(3); await t.act('circ'); await t.adv(3); await t.act('disability');
    await t.adv(3); await t.drag('expose', 'shears', 640, 480); await t.act('cohb'); await t.adv(3); await t.drop('burn_sheet', 'chest'); await t.page.waitForTimeout(600); await t.shot('sheets');
    await t.act('fentanyl'); await t.drop('lr_bag', 'pole'); await t.pick('No bolus'); await t.page.waitForTimeout(50); await t.pick('900 mL'); await t.act('burn_center'); await t.act('gas'); await t.act('cxr');
    await t.adv(12); await t.answer('reads carboxyhemoglobin'); await t.act('temp');
    for (const a of ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm', 'fluorescein', 'back']) { await t.adv(5); await t.act(a); }
    await t.drop('blanket', 'abdomen'); await t.adv(15); await t.page.waitForTimeout(700); await t.shot('treated'); await t.vit('treated');
    await t.act('dispo_picu'); await t.finish(Q);
    await t.page.click('text=Session summary'); await t.page.waitForTimeout(200); await t.shot('summary');
    await t.page.click('text=Back to the case menu'); await t.page.waitForTimeout(300); await t.shot('board');
  },
  late: async t => {                 // tries to intubate after the airway has closed; needle rescue
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(100); await t.act('breathing'); await t.act('circ'); await t.adv(107); await t.vit();
    await t.act('rsi'); await t.answer('Hoarseness'); await t.pick('cuffed 5.0'); await t.adv(19); await t.vit('failed'); await t.drop('bvm', 'head'); await t.page.waitForTimeout(400); await t.shot('cant');
    await t.drop('cric_needle', 'neck'); await t.adv(9); await t.vit('cric'); await t.adv(25); await t.vit('after'); await t.page.waitForTimeout(400); await t.shot('cric');
    await t.act('dispo_picu'); await t.finish(Q);
  },
  poor: async t => {
    await t.adv(20); await t.act('sec_abdo'); await t.adv(10); await t.act('o2_wean'); await t.answer('cold fingers'); await t.drop('burn_sheet', 'chest'); await t.act('ice');
    await t.drop('saline_bag', 'pole'); await t.pick('400 mL'); await t.adv(20); await t.act('rsi'); await t.answer('respiratory rate'); await t.pick('uncuffed 6.5'); await t.adv(26); await t.vit('wrong tube');
    await t.act('needle'); await t.act('rsi'); await t.pick('cuffed 5.0'); await t.adv(19); await t.pick('Mist in the tube'); await t.adv(20); await t.vit('unconfirmed');
    await t.act('dispo_ct'); await t.finish(Q);
  }
};
run('case2', which, plays[which]);
