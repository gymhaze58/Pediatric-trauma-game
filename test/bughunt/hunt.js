// node test/bughunt/hunt.js <style 1-5> <session 0-2>      one sitting: five cases in shuffled order, the level changing between them
// 1 expert  2 slow and patchy  3 learner (shuffled, wrong answers, wrong tools)  4 button masher  5 real time, no fast forward
const open = require('./bot'), fs = require('fs');
const style = +process.argv[2], sess = +process.argv[3], TIERS = ['easy', 'medium', 'hard'];
// what a good leader does, in order. r: click the body, o: order, d: drag, w: wait, a: answer what is on screen
const SEC_E = ['r head sec_headneck', 'r chest sec_chest', 'r abdomen sec_abdopelvis', 'r l_leg sec_limbs', 'o back'];
const SEC = ['r head sec_head', 'r neck sec_neck', 'r chest sec_chest', 'r abdomen sec_abdo', 'r pelvis sec_pelvis', 'r l_leg sec_legs', 'r l_forearm_hand sec_larm', 'r r_forearm_hand sec_rarm', 'o back'];
const PLAN = {
  case1: ['d gauze l_upper_arm', 'w 4', 'd tourniquet l_upper_arm', 'a', 'o tq_time', 'r head airway', 'w 2', 'd nrb_mask head', 'r chest breathing', 'w 2', 'r r_forearm_hand circ', 'd iv_kit r_forearm_hand', 'w 21', 'o cross', 'd txa_syringe pole', 'a', 'o gas', 'd blood_bag pole', 'o surgeon', 'w 2', 'r head disability', 'w 2', 'd shears chest', 'd blanket abdomen', 'w 42', 'r l_upper_arm wound', 'r r_forearm_hand circ', 'o sample', 'SEC', 'd us_probe abdomen', 'w 16', 'o dispo_or', 'a'],
  case2: ['w 3', 'o scan', 'w 3', 'r head airway', 'w 3', 'd video_laryngoscope head', 'a', 'w 1', 'd nrb_mask head', 'r chest breathing', 'w 17', 'a', 'w 2', 'r head airway', 'r chest breathing', 'r l_forearm_hand circ', 'w 2', 'r head disability', 'w 2', 'd shears chest', 'd burn_sheet chest', 'd blanket abdomen', 'o burn_center', 'o cohb', 'o gas', 'o cxr', 'o fentanyl', 'd saline_bag pole', 'a', 'w 14', 'a', 'o sample', 'w 4', 'SEC', 'o fluorescein', 'w 10', 'o dispo_picu', 'a'],
  case3: ['w 3', 'o scan', 'w 2', 'r head airway', 'w 3', 'r chest breathing', 'w 2', 'o surgeon', 'd decompression_needle chest', 'a', 'w 9', 'r chest breathing', 'w 2', 'd nrb_mask head', 'r l_forearm_hand circ', 'w 1', 'r head disability', 'w 3', 'd shears abdomen', 'w 10', 'a', 'w 8', 'a', 'd chest_tube chest', 'a', 'o sample', 'o gas', 'w 42', 'a', 'r chest breathing', 'r l_leg circ', 'o cxr', 'a', 'd us_probe chest', 'o fentanyl', 'SEC', 'd blanket abdomen', 'w 21', 'o dispo_ct', 'a'],
  case4: ['w 3', 'o scan', 'w 4', 'r head airway', 'w 3', 'r chest breathing', 'w 3', 'r l_forearm_hand circ', 'w 4', 'a', 'd io_driver r_leg', 'o surgeon', 'd nrb_mask head', 'o mtp', 'w 11', 'd saline_bag pole', 'a', 'EASY d blood_bag pole', 'EASY a', 'o cross', 'o gas', 'w 3', 'r head disability', 'w 3', 'd shears chest', 'w 3', 'd us_probe abdomen', 'w 26', 'a', 'r l_leg circ', 'NOTEASY d blood_bag pole', 'a', 'w 2', 'd txa_syringe pole', 'a', 'd blanket abdomen', 'w 36', 'r l_leg circ', 'o sample', 'SEC', 'w 8', 'o dispo_or', 'a'],
  case5: ['w 3', 'o scan', 'w 3', 'r head airway', 'w 3', 'd jaw_thrust head', 'w 3', 'd suction head', 'w 3', 'd bvm head', 'w 3', 'r chest breathing', 'w 5', 'r l_leg circ', 'w 4', 'r head disability', 'w 5', 'a', 'd video_laryngoscope head', 'a', 'w 17', 'a', 'w 2', 'd hypertonic pole', 'a', 'o head_up', 'o neurosurgeon', 'w 3', 'r chest breathing', 'w 3', 'd shears chest', 'o glucose', 'o gas', 'o back', 'w 2', 'd gauze head', 'w 2', 'd stapler head', 'w 11', 'd blanket abdomen', 'w 12', 'r head disability', 'd ventilator head', 'a', 'o sample', 'SEC', 'w 14', 'o dispo_ct', 'a']
};
PLAN.case4 = PLAN.case4;
const plan = (id, tier) => [].concat(...PLAN[id].map(x => x === 'SEC' ? (tier === 'easy' ? SEC_E : SEC) : /^EASY /.test(x) ? (tier === 'easy' ? [x.slice(5)] : []) : /^NOTEASY /.test(x) ? (tier !== 'easy' ? [x.slice(8)] : []) : [x]));

(async () => {
  const name = `s${style}_${sess}`, b = await open({ seed: style * 100 + sess, name, realtime: style === 5 }), R = b.rnd, pick = l => l[Math.floor(R() * l.length)];
  const shuffle = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const place = regions => pick(regions);
  const over = () => b.ev(() => Game.ended), out = [];
  const move = async (s, how) => {
    const [k, x, y] = s.split(' ');
    if (k === 'w') return b.wait(+x * (how === 'slow' ? 2.2 : 1));
    if (k === 'a') return b.answer(how === 'slow' ? 'right' : how || 'right');
    if (await b.modal()) await b.answer(how === 'slow' ? 'right' : how || 'right');
    if (await over()) return;
    if (k === 'r') return b.region(x, y); if (k === 'o') return b.order(x); if (k === 'd') return b.drag(x, y);
  };
  const toEnd = async () => { for (let i = 0; i < 400 && !(await over()); i++) { if (await b.modal()) await b.answer('random'); else await b.wait(5); } };
  const leave = async () => { for (let i = 0; i < 6 && !(await over()); i++) { if (await b.modal()) await b.answer('right'); if (await over()) break; await b.press('#btnEnd'); await b.pause(30); if (await b.modal() === 'End the case now?') await b.page.click('#modalCard .btn.primary'); await b.pause(30); } };

  await b.begin();
  const cases = shuffle([1, 2, 3, 4, 5]);
  for (const n of cases) {
    const id = 'case' + n, tier = TIERS[(n + sess) % 3], steps = plan(id, tier);
    try {
      await b.start(id, tier);
      if (style === 1 || style === 5) { for (const s of steps) { if (await over()) break; await move(s, 'right'); } }
      if (style === 2) { for (const s of steps) { if (await over()) break; if (!/^[aw]/.test(s) && !/dispo/.test(s) && R() < 0.2) continue; await move(s, 'slow'); if (R() < 0.3) await b.wait(6); } }
      if (style === 3) {
        // the first few steps as they come, the rest shuffled in small groups, with stray tools and wrong answers
        const all = await b.ev(() => ({ tools: Game.C.tray.map(t => t.sprite), orders: [].concat(...Game.C.orders.map(g => g.items.map(i => i.id))).filter(x => !/dispo/.test(x)), regions: Object.keys(Game.C.regions) }));
        let work = []; for (let i = 0; i < steps.length - 2; i += 5) work = work.concat(shuffle(steps.slice(i, i + 5)));
        for (const s of work.concat(R() < 0.5 ? ['o ' + pick(['dispo_ct', 'dispo_picu', 'dispo_or', 'dispo_burn'])] : steps.slice(-2, -1))) {
          if (await over()) break;
          await move(s, R() < 0.55 ? 'right' : 'wrong');
          if (R() < 0.35 && !(await over())) await move(R() < 0.5 ? 'd ' + pick(all.tools) + ' ' + place(all.regions) : 'o ' + pick(all.orders), pick(['right', 'wrong', 'cancel']));
          await b.wait(1);
        }
        if (await b.modal() && !(await over())) await b.answer('right');
      }
      if (style === 4) {
        const all = await b.ev(() => ({ tools: Game.C.tray.map(t => t.sprite), orders: [].concat(...Game.C.orders.map(g => g.items.map(i => i.id))).filter(x => !/dispo/.test(x)), regions: Object.keys(Game.C.regions), items: Object.fromEntries(Object.entries(Game.C.regions).map(([k, v]) => [k, v.items.map(i => i.id)])) }));
        for (let i = 0; i < 130 && !(await over()); i++) {
          if (await b.modal()) { if (R() < 0.3) { await b.page.keyboard.press('Space'); await b.page.keyboard.press('Escape'); } await b.answer(pick(['random', 'random', 'cancel', 'wrong', 'right'])); if (await over()) break; }
          const z = R();
          if (z < 0.33) await b.drag(pick(all.tools), place(all.regions));
          else if (z < 0.58) await b.order(pick(all.orders));
          else if (z < 0.74) { const r = pick(all.regions); await b.region(r, pick(all.items[r])); }
          else if (z < 0.78) { const g = b.page.locator('#orders .ord-group.open .ord-items button').first(); b.trail.push('double click'); if (await g.count()) try { await g.dblclick(); } catch (e) { if (!(await b.modal())) throw e; await b.answer('random'); } }
          else if (z < 0.82) { if (await b.modal()) continue; b.trail.push('pause'); await b.press('#btnPause'); await b.pause(40); const t0 = await b.ev(() => Game.t); await b.pause(150); if (await b.ev(() => Game.t) !== t0) await b.issue('time passes while paused', ''); await b.check(); await b.page.keyboard.press('Space'); await b.pause(40); if (await b.ev(() => Game.userPaused)) await b.issue('space did not resume', ''); }
          else if (z < 0.85) { b.trail.push('mute'); await b.press('#btnMute'); }
          else if (z < 0.88) { b.trail.push('drag dropped outside'); if (!(await b.press('.tray-tab >> nth=0'))) continue; const t = await b.page.locator('.tool:visible').first().boundingBox(); await b.page.mouse.move(t.x + 20, t.y + 20); await b.page.mouse.down(); await b.page.mouse.move(1500, 300, { steps: 3 }); await b.page.mouse.up(); if (await b.ev(() => !document.querySelector('#ghost').hidden)) await b.issue('dragged picture stuck', 'outside'); }
          else if (z < 0.91) { b.trail.push('board, keep playing'); await b.press(pick(['#btnBoard', '#btnRestart', '#btnEnd'])); await b.pause(30); if (await b.page.locator('#modalCard .btn:has-text("Keep playing")').count()) await b.page.click('#modalCard .btn:has-text("Keep playing")'); }
          else await b.wait(1 + Math.floor(R() * 5));
          await b.check();
          if (i === 60 && R() < 0.5) {       // start again in the middle
            if (await b.modal()) await b.answer('random'); if (await over()) break;
            if (!(await b.press('#btnRestart')) || await b.modal() !== 'Restart this case?') continue; await b.page.click('#modalCard .btn:has-text("Restart")'); await b.pause(300);
            const x = await b.ev(() => [Game.t, Object.keys(Game.done).length, Game.tier, document.querySelectorAll('#log .log-line').length, document.querySelectorAll('#tasks .task').length]);
            if (x[0] || x[1] || x[2] !== tier || x[3] || x[4]) await b.issue('restart left something behind', JSON.stringify(x));
            await b.page.click('text=Take over care'); await b.pause(40);
          }
        }
      }
      if (style === 2 || style === 5 || style === 4) { if (!(await over()) && R() < 0.5) await leave(); else await toEnd(); } else await leave();
      const r = await b.finish(pick(['right', 'wrong', 'random']));
      if (r) { out.push(Object.assign({ id, tier, style, sess }, r)); console.log(`${name} ${id} ${tier.padEnd(6)} ${String(r.S.total).padStart(3)} ${r.S.grade} ended ${Math.round(r.end.t)}s ${r.end.why} parts ${r.S.parts} harm ${r.harms.join(',') || '-'}`); }
      await b.toBoard();
    } catch (e) {
      await b.issue('run stopped', e.message.split('\n').slice(0, 3).join(' ') + ' | ' + b.trail.slice(-5).join(' ; ')); console.log(`${name} ${id} ${tier} STOPPED ${e.message.split('\n')[0]}`);
      await b.begin().catch(() => {});
    }
  }
  try {                                                        // the summary must agree with what was played
    b.at = 'summary'; await b.page.click('#modalCard .btn:has-text("Session summary")'); await b.pause(80); await b.check();
    const rows = await b.ev(() => [...document.querySelectorAll('table.sum tr')].slice(1).map(r => [...r.children].map(c => c.textContent)));
    for (const o of out) { const r = rows.find(x => x[0].includes('Case ' + o.id.slice(4))); if (!r || r[2].toLowerCase() !== o.tier || r[3] !== o.S.grade || +r[4] !== o.S.total) await b.issue('summary does not match', o.id + ' ' + JSON.stringify(r)); }
  } catch (e) { await b.issue('summary failed', e.message.split('\n')[0]); }
  fs.writeFileSync(`/tmp/hunt/${name}.json`, JSON.stringify({ out, issues: b.issues }, null, 1));
  const by = {}; b.issues.forEach(i => { (by[i.kind + ': ' + i.text.slice(0, 170)] = by[i.kind + ': ' + i.text.slice(0, 170)] || []).push(i.at); });
  Object.keys(by).forEach(k => console.log('  !! ' + k + '   [' + [...new Set(by[k])].join(', ') + ']'));
  await b.close();
})();
