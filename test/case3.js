// node test/case3.js nothing|ideal|late|xray|pressure|rescue|needleonly|wrong|mediocre|sweep
const run = require('./lib'), which = process.argv[2] || 'ideal';
const Q = [['before the chest X-ray', 'Decompression of the right'], ['back above 95%', 'chest tube']];
const DX = 'Tension pneumothorax', FRONT = 'Right 2nd', SIDE = 'Right 4th or 5th', TUBE = 'Right 5th';
const SECOND = ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm', 'back'];
const last = t => t.page.evaluate(() => Game.log_.slice(-2).map(l => l.text).join('\n     '));
const now = t => t.page.evaluate(() => Math.round(Game.t));
const plays = {
  nothing: async t => {
    await t.vit('arrival');
    for (let i = 0; i < 6; i++) { await t.adv(30); await t.vit(); if ([90, 150].includes(await now(t))) { await t.act('breathing'); console.log('    ', await last(t)); await t.page.waitForTimeout(400); await t.shot('t' + await now(t)); } }
    await t.adv(3); await t.page.waitForTimeout(300); await t.shot('arrest'); await t.act('needle'); console.log('    ', await last(t)); await t.adv(6); await t.finish(Q);
  },
  ideal: async t => {
    await t.page.waitForTimeout(900); await t.shot('start');
    await t.adv(4); await t.act('scan'); await t.adv(3); await t.act('airway'); await t.adv(4);
    await t.page.mouse.click(600, 480); await t.page.waitForTimeout(150); await t.page.click('#ctx button:has-text("Look, listen")'); await t.page.waitForTimeout(400); await t.shot('breathing');
    await t.adv(2); await t.act('sec_neck'); await t.page.waitForTimeout(300); await t.shot('neck');
    await t.adv(3); await t.drag('invasive', 'decompression_needle', 600, 480); await t.page.waitForTimeout(200); await t.shot('dx');
    await t.pick(DX); await t.page.waitForTimeout(100); await t.shot('site'); await t.pick(FRONT);
    await t.adv(8.2); await t.vit('needle in'); await t.page.waitForTimeout(400); await t.shot('needle');
    await t.adv(3); await t.act('breathing'); console.log('    ', await last(t)); await t.adv(4); await t.act('circ'); await t.vit(); await t.act('disability'); await t.adv(4);
    await t.drag('expose', 'shears', 720, 480);
    for (let i = 0; i < 12 && !(await t.modal()); i++) await t.adv(2);
    await t.vit('question'); await t.shot('next'); await t.answer('chest tube');
    await t.drag('invasive', 'chest_tube', 600, 480); await t.pick(TUBE);
    for (const a of ['sample', 'gas', 'sec_head', 'cross', 'sec_abdo']) { await t.adv(6); await t.act(a); }
    await t.adv(11); await t.vit('tube in'); await t.page.waitForTimeout(400); await t.shot('tube');
    await t.act('breathing'); await t.act('circ'); await t.act('cxr'); await t.answer('Decompression of the right'); await t.act('fast'); await t.act('fentanyl');
    for (const a of SECOND.filter(x => !['sample', 'sec_head', 'sec_abdo'].includes(x))) { await t.adv(5); await t.act(a); }
    await t.drop('blanket', 'abdomen'); await t.adv(5); await t.page.waitForTimeout(700); await t.shot('treated'); await t.vit('treated');
    await t.act('dispo_ct'); await t.finish(Q);
  },
  late: async t => {                 // right treatment, a minute and a half too slow
    await t.adv(10); await t.act('scan'); await t.adv(10); await t.act('airway'); await t.adv(15); await t.act('breathing'); await t.adv(15); await t.act('circ'); await t.adv(15); await t.act('disability'); await t.adv(15); await t.act('expose');
    await t.adv(40); await t.vit('orders needle'); await t.act('needle'); await t.pick(DX); await t.pick(SIDE); await t.adv(8.2); await t.vit('needle in'); await t.adv(10); await t.vit(); await t.act('breathing'); console.log('    ', await last(t));
    for (let i = 0; i < 20 && !(await t.modal()); i++) await t.adv(2);
    await t.vit('question'); await t.answer('chest tube'); await t.act('chest_tube'); await t.pick(TUBE); await t.adv(10); await t.act('circ'); await t.adv(31); await t.vit('tube in');
    await t.act('cxr'); await t.answer('Decompression'); await t.act('fast');
    for (const a of ['sample', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'back']) { await t.adv(6); await t.act(a); }
    await t.act('dispo_ct'); await t.finish(Q);
  },
  xray: async t => {                 // waits for the film, then does everything else well
    await t.adv(5); await t.act('scan'); await t.adv(4); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.adv(4); await t.act('cxr'); await t.pick(DX); await t.vit('film ordered');
    await t.adv(20.2); await t.vit('film back'); await t.page.waitForTimeout(300); await t.shot('film_question'); await t.answer('Decompression'); console.log('    ', await last(t));
    await t.act('finger'); await t.pick(TUBE); await t.adv(15.2); await t.vit('finger'); await t.page.waitForTimeout(300); await t.shot('finger'); await t.adv(5); await t.act('breathing'); console.log('    ', await last(t)); await t.act('circ'); await t.act('disability');
    for (let i = 0; i < 20 && !(await t.modal()); i++) await t.adv(2);
    await t.answer('chest tube'); await t.act('chest_tube'); await t.pick(TUBE); await t.adv(25.2); await t.vit('tube in'); await t.act('cxr'); await t.act('fast'); await t.act('expose'); await t.act('fentanyl'); await t.act('gas');
    for (const a of SECOND) { await t.adv(5); await t.act(a); }
    await t.act('dispo_ct'); await t.finish(Q);
  },
  pressure: async t => {             // intubates before decompression
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(10); await t.act('breathing'); await t.adv(5); await t.vit('orders tube');
    await t.act('rsi'); await t.pick('cuffed 6.5'); const t0 = await now(t); await t.adv(8); await t.vit('bagging'); await t.act('airway'); console.log('    ', await last(t)); await t.adv(7.2); await t.vit('tubed'); await t.pick('Capnography');
    await t.adv(3); await t.act('breathing'); console.log('    ', await last(t)); await t.page.waitForTimeout(500); await t.shot('tubed');
    for (let i = 0; i < 60 && !(await t.page.evaluate(() => Game.state.arrest)); i++) await t.adv(1);
    console.log('arrest', (await now(t)) - t0, 's after positive pressure began'); await t.vit(); await t.adv(8); await t.finish(Q);
  },
  rescue: async t => {               // bags him, sees it go wrong, decompresses; then intubated and drained
    await t.adv(10); await t.act('scan'); await t.act('airway'); await t.act('breathing'); await t.adv(5); await t.act('rsi'); await t.pick('cuffed 8.0'); await t.adv(12); await t.vit('bagged');
    await t.act('needle'); await t.pick(DX); await t.pick(FRONT); await t.adv(8.2); await t.vit('needle in'); await t.adv(3); await t.act('rsi'); await t.pick('cuffed 6.5'); await t.adv(16); if (await t.modal() && (await t.modal()).includes('tube is in')) await t.pick('Capnography');
    await t.adv(4); await t.vit('tubed'); for (const a of ['airway', 'breathing', 'circ', 'disability', 'sec_neck', 'sec_chest']) { await t.act(a); console.log('    ', await last(t)); }
    await t.page.waitForTimeout(400); await t.shot('tubed'); await t.adv(12); if (await t.modal()) await t.answer('chest tube'); await t.adv(12); await t.vit('needle blocking'); await t.act('breathing'); console.log('    ', await last(t));
    await t.act('chest_tube'); await t.pick(TUBE); await t.adv(41); await t.vit('drained'); await t.adv(20); await t.vit(); await t.act('airway'); await t.act('breathing'); console.log('    ', await last(t)); await t.page.waitForTimeout(400); await t.shot('drained');
    await t.act('dispo_picu'); await t.finish(Q);
  },
  needleonly: async t => {           // never places the chest tube
    await t.adv(5); await t.act('scan'); await t.act('airway'); await t.adv(5); await t.act('breathing'); await t.act('needle'); await t.pick(DX); await t.pick(FRONT); await t.adv(8.2); await t.act('breathing');
    for (let i = 0; i < 20 && !(await t.modal()); i++) await t.adv(2);
    await t.answer('Watch him'); await t.act('circ'); await t.act('disability'); await t.act('expose');
    for (let i = 0; i < 7; i++) { await t.adv(28); await t.vit(); if (i > 0) { await t.act('breathing'); console.log('    ', await last(t)); } }
    await t.adv(70); await t.finish(Q);
  },
  wrong: async t => {                // wrong side first, fluid for the pressure, then a chest tube without a needle
    await t.adv(10); await t.act('breathing'); await t.act('circ'); await t.adv(5); await t.drop('saline_bag', 'pole'); await t.vit('fluid'); await t.adv(10); await t.vit();
    await t.act('needle'); await t.pick('Massive'); await t.pick('Left 2nd'); await t.adv(8.2); await t.vit('left needle'); console.log('    ', await last(t)); await t.page.waitForTimeout(300); await t.shot('left');
    await t.act('chest_tube'); await t.pick('Right 9th'); await t.act('chest_tube'); await t.pick(TUBE); await t.adv(41); await t.vit('tube in'); await t.act('breathing'); console.log('    ', await last(t)); await t.adv(30); await t.vit(); await t.act('scan'); await t.act('airway');
    await t.act('dispo_ct'); await t.finish(Q);
  },
  mediocre: async t => {             // gets there, untidily: about a C
    await t.adv(10); await t.act('scan'); await t.adv(8); await t.act('airway'); await t.adv(10); await t.act('breathing'); await t.adv(8); await t.drop('lr_bag', 'pole'); await t.act('circ'); await t.adv(20);
    await t.act('needle'); await t.pick(DX); await t.pick(FRONT); await t.adv(8.2); await t.adv(10); await t.act('disability');
    for (let i = 0; i < 20 && !(await t.modal()); i++) await t.adv(2);
    await t.answer('CT now'); await t.act('breathing'); await t.adv(10); await t.act('expose'); await t.act('cxr'); await t.answer('Decompression'); await t.adv(25); await t.act('chest_tube'); await t.pick(TUBE); await t.adv(10); await t.act('fast');
    for (const a of ['sample', 'sec_abdo', 'sec_chest', 'sec_head', 'gas', 'sec_legs']) { await t.adv(7); await t.act(a); }
    await t.act('dispo_ct'); await t.finish(Q);
  },
  sweep: async t => {                // every order and tool in three states, printing the replies; choices are canceled
    const all = async label => {
      console.log('\n=== ' + label);
      const ids = await t.page.evaluate(() => Object.keys(Game.C.actions).filter(a => !/^dispo_|^epi$|^cric$/.test(a)));
      for (const id of ids) {
        const n = await t.page.evaluate(() => Game.log_.length); await t.act(id); await t.page.waitForTimeout(5);
        const m = await t.modal(); if (m) await t.page.evaluate(() => { const b = [...document.querySelectorAll('#modalCard button')]; (b.find(x => x.textContent === 'Cancel') || b[0]).click(); const c = [...document.querySelectorAll('#modalCard button')].find(x => x.textContent === 'Continue'); if (c) c.click(); });
        await t.page.waitForTimeout(5); console.log(id.padEnd(13), m ? '[' + m + '] ' : '', await t.page.evaluate(n => Game.log_.slice(n).map(l => l.text).join(' | '), n));
      }
    };
    await t.adv(1); await all('under tension'); await t.act('needle'); await t.pick(DX); await t.pick(FRONT); await t.adv(8.2); await t.act('o2'); await t.adv(12); await all('needle in'); await t.vit();
    for (let i = 0; i < 20 && !(await t.modal()); i++) await t.adv(2);
    if (await t.modal()) await t.answer('chest tube');
    await t.act('chest_tube'); await t.pick(TUBE); await t.adv(60); await t.vit(); if (await t.modal()) await t.shot('modal'); await all('drained'); await t.adv(45); console.log(await t.page.evaluate(() => Game.log_.slice(-9).map(l => l.text).join('\n')));
    await t.act('dispo_picu'); await t.finish(Q);
  }
};
run('case3', which, plays[which]);
