// What is said when each thing is tried after the pulse is lost.   node test/bughunt/arrested.js [tier]
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage(); await p.goto('http://localhost:8765/index.html'); await p.evaluate(t => sessionStorage.setItem('trauma-tier', t), process.argv[2] || 'hard'); await p.reload();
  await p.evaluate(() => { window.ANIMS = {}; window.TraumaMonitor = function () { return new Proxy({}, { get: () => () => ({}) }); }; });
  for (const id of ['case1', 'case2', 'case3', 'case4', 'case5']) {
    const r = await p.evaluate(async id => { const G = Game, tick = () => new Promise(f => setTimeout(f, 0)), modal = document.querySelector('#modal'), card = document.querySelector('#modalCard'), out = [];
      const clear = async () => { for (let i = 0; i < 6 && !modal.hidden && !G.ended; i++) { const o = card.querySelectorAll('.opts button'), t = card.querySelector('.modal-actions .btn'); if (o.length && !o[0].disabled) o[Math.min(2, o.length - 1)].click(); else if (/ends the case/.test(card.innerText)) return; else t.click(); await tick(); } };
      G.load(id); const acts = new Set(); G.C.orders.forEach(g => g.items.forEach(i => acts.add(i.id))); Object.values(G.C.regions).forEach(r => r.items.forEach(i => acts.add(i.id))); ['pressure', 'tourniquet', 'o2', 'suction', 'jaw', 'bvm', 'iv', 'iv_right', 'io', 'crystalloid', 'blood', 'txa', 'hyper', 'needle', 'finger', 'chest_tube', 'cric', 'blanket', 'collar', 'sheets', 'binder', 'staple', 'nibp', 'temp', 'vent'].forEach(a => G.C.actions[a] && acts.add(a));
      for (const a of acts) { G.load(id); [...card.querySelectorAll('.btn')][0].click(); await tick(); G.act('io'); G.advance(12); await clear(); for (let i = 0; i < 300 && !G.state.arrest; i++) { G.advance(1); if (!modal.hidden) { await tick(); await clear(); } } G.advance(0.5); const n = G.log_.length; G.act(a); await tick(); await clear(); if (!G.ended && modal.hidden) G.advance(3); await tick(); out.push(a + ' => ' + (G.log_.slice(n).map(l => l.text).join(' || ') || (modal.hidden ? '(nothing yet) ' + G.tasks.map(t => t.label) : 'dialog'))); }
      return out; }, id);
    console.log('\n## ' + id); r.forEach(x => console.log(x.slice(0, 260)));
  } await b.close(); })();
