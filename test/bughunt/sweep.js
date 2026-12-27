// Every tool on every region, every order and every menu item, three times each: at the start, again at once, and late
// in a treated case. Each must get some answer and none may throw.   node test/bughunt/sweep.js <case 1-5> [start|line|arrest]
const { chromium } = require('playwright');
(async () => {
  const mode = process.argv[3] || 'start', id = 'case' + process.argv[2], b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto('http://localhost:8765/index.html');
  for (const tier of ['easy', 'medium', 'hard']) {
    await p.evaluate(t => sessionStorage.setItem('trauma-tier', t), tier); await p.reload(); 
    // replies only: no patient animation and a stand-in monitor, so a move takes milliseconds
    await p.evaluate(() => { window.ANIMS = {}; window.TraumaMonitor = function () { return new Proxy({}, { get: (t, k) => () => ({}) }); }; });
    const r = await p.evaluate(async ([id, mode]) => {
      const G = Game, bad = [], tick = () => new Promise(f => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(f, 0); c.port2.postMessage(0); }), text = new Set(), card = document.querySelector('#modalCard'), modal = document.querySelector('#modal');
      const clear = async cancel => { for (let i = 0; i < 9 && !modal.hidden && !G.ended; i++) { const o = [...card.querySelectorAll('.opts button')], bt = [...card.querySelectorAll('.modal-actions .btn')]; text.add(card.innerText);
        if (o.length && !o[0].disabled && !(cancel && bt.length)) { const q = Object.values(G.C.questions).concat(...Object.keys(G.C.base || {}).map(() => [])).find(q => q.options.length === o.length && q.options[0] === o[0].children[1].textContent); o[q ? q.correct : Math.min(o.length - 1, 2)].click(); }
        else if (bt.length) bt[/This ends the case/.test(card.innerText) || cancel ? bt.length - 1 : 0].click(); await tick(); } };
      const state = () => [G.log_.length, G.tasks.length, modal.hidden, Object.values(G.count).join(), G.mon && 0].join('|');
      const jobs = []; G.load(id);
      G.C.tray.forEach(t => Object.keys(G.C.regions).concat((t.targets || []).includes('pole') ? 'pole' : []).forEach(r => jobs.push(['drop ' + t.sprite + ' on ' + r, () => G.C.drop(G, t.sprite, r)])));
      G.C.orders.forEach(g => g.items.forEach(i => jobs.push(['order ' + i.id, () => G.act(i.id)])));
      Object.keys(G.C.regions).forEach(r => G.C.regions[r].items.forEach(i => { if (typeof i.label === 'function') text.add(i.label(G)); jobs.push(['menu ' + r + ' ' + i.id, () => G.act(i.id)]); }));
      const begin = async () => { G.load(id); [...card.querySelectorAll('.btn')].find(x => /Take over/.test(x.textContent)).click(); await tick(); };
      for (const [name, go] of jobs) for (const cancel of [false, true]) {
        try {
          await begin(); G.advance(3); await clear();
          if (mode === 'line') { for (const a of ['expose', 'airway', 'breathing', 'circ', id === 'case1' ? 'tourniquet' : 'o2', id === 'case3' ? 'needle' : 'scan', 'io', 'disability', 'back']) { G.act(a); await tick(); await clear(); G.advance(3); await tick(); await clear(); } for (let i = 0; i < 5; i++) { G.advance(3); await tick(); await clear(); } }
          if (mode === 'arrest') { for (let i = 0; i < 300 && !G.state.arrest && !G.ended; i++) { G.advance(1); if (!modal.hidden) { await tick(); await clear(); } } if (!G.state.arrest) bad.push('no arrest'); }
          for (const when of ['first', 'again', 'after 30 s']) { if (when === 'after 30 s') { for (let i = 0; i < 15; i++) { G.advance(2); await tick(); await clear(); } if (G.ended) break; }
            const a = state(); go(); await tick(); if (a === state()) bad.push('no answer: ' + name + ' (' + when + ')'); await clear(cancel); if (G.pauseDepth || !modal.hidden) bad.push('stuck: ' + name + ' ' + when); }
          G.log_.forEach(l => text.add(l.text));
          if (!cancel) { const S = G.C.score(G); text.add(JSON.stringify(S)); }
        } catch (e) { bad.push('threw: ' + name + ' ' + e.message); }
      }
      const junk = [...text].filter(t => /undefined|NaN|\[object|Infinity|\bnull\b/.test(t)).map(t => 'junk: ' + t.slice(0, 160));
      return { n: jobs.length, bad: [...new Set(bad)].concat(junk), text: [...text] };
    }, [id, mode]);
    console.log(id, tier, mode, r.n, 'moves,', r.bad.length, 'faults'); r.bad.slice(0, 60).forEach(x => console.log('   ' + x));
    require('fs').writeFileSync(`/tmp/hunt/text_${id}_${tier}_${mode}.json`, JSON.stringify(r.text));
  }
  await b.close();
})();
