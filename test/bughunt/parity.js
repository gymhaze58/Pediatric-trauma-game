// Same play on two copies of the game must score the same.   node test/bughunt/parity.js <old url> <new url> [games per case and level]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), N = +process.argv[4] || 20, res = [];
  await Promise.all(process.argv.slice(2, 4).map(async (url, w) => {
    const p = await b.newPage(), out = res[w] = {}; await p.goto(url + '/index.html');
    for (const tier of ['hard', 'medium', 'easy']) {
      await p.evaluate(t => sessionStorage.setItem('trauma-tier', t), tier); await p.reload();
      await p.evaluate(() => { window.ANIMS = {}; window.TraumaMonitor = function () { return new Proxy({}, { get: () => () => ({}) }); }; });
      for (let c = 1; c <= 5; c++) for (let n = 0; n < N; n++) out[`case${c} ${tier} #${n}`] = await p.evaluate(async ([id, seed]) => {
        const G = Game, m = document.querySelector('#modal'), card = document.querySelector('#modalCard'), tick = () => new Promise(f => setTimeout(f, 0));
        let x = seed * 7919 + 13; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
        const clear = async () => { for (let i = 0; i < 9 && !m.hidden && !G.ended; i++) { const o = card.querySelectorAll('.opts button'), a = card.querySelectorAll('.modal-actions .btn'); if (o.length && !o[0].disabled) o[(seed + i) % o.length].click(); else if (/ends the case/.test(card.innerText)) a[a.length - 1].click(); else if (a.length) a[0].click(); await tick(); } };
        G.load(id); card.querySelector('.btn').click(); await tick();
        const acts = []; G.C.orders.forEach(g => g.items.forEach(i => acts.push(() => G.act(i.id)))); Object.values(G.C.regions).forEach(r => r.items.forEach(i => acts.push(() => G.act(i.id)))); G.C.tray.forEach(t => (t.targets || []).concat(Object.keys(G.C.regions)).slice(0, 4).forEach(r => acts.push(() => G.C.drop(G, t.sprite, r))));
        const gap = 1 + seed % 5; for (let i = 0; i < 90 && !G.ended && !G.state.arrest; i++) { acts[Math.floor(rnd() * acts.length)](); await tick(); await clear(); for (let k = 0; k < gap && !G.ended && !G.state.arrest; k++) { G.advance(1); await tick(); await clear(); } }
        const S = G.C.score(G); return JSON.stringify([S.total, S.grade, S.parts.map(p => p.pts), S.harmPts, Math.round(G.t)]); }, ['case' + c, n]);
    }
  }));
  const keys = Object.keys(res[1]), diff = keys.filter(k => res[0][k] !== res[1][k]); console.log(keys.length, 'games compared,', diff.length, 'differ'); diff.slice(0, 25).forEach(k => console.log(k, '\n  old', res[0][k], '\n  new', res[1][k])); await b.close();
})();
