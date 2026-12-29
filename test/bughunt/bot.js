// A player that uses the real mouse: clicks the patient, opens the orders, drags equipment, answers every dialog.
// After every move it looks for things that must never be true. Used by hunt.js.
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8765/index.html';
const RIGHT = {        // the right option of each order dialog
  'Crystalloid bolus': /^300 mL|^160 mL/, 'IV fluid bolus': /^No bolus/, 'Burn fluid calculation': /^900 mL/, 'Name the problem': /Tension/, 'Needle decompression': /^Right 2nd/,
  'Tranexamic acid': /240 mg/, 'Ventilator': /^30 to 35/, '3% saline': /^75 mL/, 'Mannitol': /^12\.5 g|^25 g/, 'IV fluid': /slowly/,
  'Rapid sequence intubation': /cuffed 5\.0 tube|with a 6\.0 open|front of the collar off/, 'The tube is in': /Capnography/, _site: /^Right 5th/
};
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

module.exports = async function open(opts) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
  const page = await browser.newPage({ viewport: opts.viewport || { width: 1920, height: 1080 } });
  const issues = [], b = { page, issues, at: '', trail: [], rnd: rng(opts.seed || 1), realtime: !!opts.realtime };
  const seen = new Set();
  b.issue = async (kind, text) => {
    const k = b.at + kind + text; if (seen.has(k)) return; seen.add(k);
    const n = issues.length; issues.push({ at: b.at, kind, text, trail: b.trail.slice(-6) });
    try { if (n < 12) await page.screenshot({ path: `/tmp/hunt/${opts.name}_${n}_${kind.replace(/\W+/g, '-')}.png` }); } catch (e) { /* page busy */ }
  };
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') b.issue('console', m.text()); });
  page.on('pageerror', e => b.issue('exception', e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' < ')));
  page.on('response', r => { if (r.status() >= 400) b.issue('http', r.status() + ' ' + r.url()); });
  b.pause = ms => page.waitForTimeout(ms);
  b.ev = (f, a) => page.evaluate(f, a);
  b.modal = () => b.ev(() => document.querySelector('#modal').hidden ? null : (document.querySelector('#modalCard h1') || {}).textContent || document.querySelector('#modalCard .eyebrow').textContent);
  // game time passes: for real, or fast
  b.wait = async s => {
    if (b.realtime) { const t0 = await b.ev(() => Game.t); for (let i = 0; i < s * 20 + 20; i++) { await b.pause(100); const x = await b.ev(() => [Game.t, Game.ended, Game.pauseDepth]); if (x[0] - t0 >= s || x[1] || x[2]) break; } }
    else { for (let i = 0; i < s; i += 2) await b.ev(d => Game.advance(d), Math.min(2, s - i)); await b.pause(30); }
    await b.check();
  };

  /* what must never be true */
  b.check = async () => {
    const bad = await b.ev(() => {
      const out = [], G = Game, q = s => document.querySelector(s), junk = /undefined|NaN|\[object|null\b|Infinity|function ?\(/;
      const vis = e => e && !e.hidden && e.offsetParent !== null;
      ['#stage'].forEach(s => { const m = (q(s).innerText || '').match(new RegExp('.{0,60}(' + junk.source + ').{0,40}')); if (m) out.push(['junk text', m[0]]); });
      if (G.state && G.state.v) {
        for (const k in G.state.v) if (typeof G.state.v[k] === 'number' && !isFinite(G.state.v[k])) out.push(['bad vital', k + ' ' + G.state.v[k]]);
        const v = G.state.v; if (v.spo2 > 100.5 || v.spo2 < 0 || v.hr < 0 || v.hr > 260 || v.sbp < 0 || v.sbp > 220 || v.dbp > v.sbp + 0.5 || v.gcs < 3 || v.gcs > 15 || v.rr < 0 || v.rr > 80) out.push(['vital out of range', JSON.stringify(v)]);
      }
      const open = !q('#modal').hidden;
      if (open && !q('#modalCard').children.length) out.push(['empty dialog', '']);
      if (open && ![...document.querySelectorAll('#modalCard button')].some(x => !x.disabled)) out.push(['dialog with no way out', q('#modalCard').innerText.slice(0, 80)]);
      if (!open && G.running && !G.ended && G.pauseDepth > 0 && !G.userPaused) out.push(['clock frozen with nothing on screen', 'depth ' + G.pauseDepth]);
      if (!open && G.ended && q('#front').hidden) out.push(['case over with nothing on screen', '']);
      if (open && G.running && !G.ended && !G.pauseDepth && !/Patient board|Patient/.test(q('#modalCard').innerText)) out.push(['clock running behind a dialog', q('#modalCard').innerText.slice(0, 80)]);
      const c = q('#modalCard'), cr = c.getBoundingClientRect(), sr = q('#stage').getBoundingClientRect();
      if (open && (cr.top < sr.top - 1 || cr.bottom > sr.bottom + 1 || c.scrollWidth > c.clientWidth + 2)) out.push(['dialog does not fit', q('#modalCard').innerText.slice(0, 60)]);
      const f = q('#finding'), ft = f.querySelector('.finding-text');
      if (!f.hidden && f.scrollHeight > f.clientHeight + 3) out.push(['finding text cut off', f.scrollHeight + '>' + f.clientHeight + ' ' + f.innerText.slice(0, 200)]);
      if (!f.hidden) { const r = f.getBoundingClientRect(), k = sr.width / 1920; if (r.bottom > sr.top + 901 * k || r.top < sr.top + 64 * k) out.push(['finding card out of place', Math.round(r.top / k) + '-' + Math.round(r.bottom / k)]); }
      const m = q('#ctx'); if (!m.hidden) { const r = m.getBoundingClientRect(); if (r.top < sr.top || r.bottom > sr.bottom || r.right > sr.right || r.left < sr.left) out.push(['menu off screen', m.innerText.slice(0, 40)]); }
      document.querySelectorAll('#stage img').forEach(i => { if (i.getAttribute('src') && i.complete && !i.naturalWidth && i.offsetParent) out.push(['broken picture', i.src]); });
      document.querySelectorAll('#tasks .task').forEach((n, i) => { if (!G.tasks[i]) out.push(['task bar left behind', n.innerText]); });
      if (document.querySelectorAll('#tasks .task').length !== G.tasks.length) out.push(['task bars do not match', document.querySelectorAll('#tasks .task').length + ' vs ' + G.tasks.length]);
      if (G.state && G.running && !G.ended && !G.pauseDepth && G.tasks.some(t => t.left > t.dur + 0.01)) out.push(['task never ends', '']);
      const tasks = q('#tasks'), log = q('#log'); if (log.clientHeight < 90) out.push(['log squeezed out', log.clientHeight + 'px with ' + G.tasks.length + ' tasks']);
      return out;
    });
    for (const x of bad) await b.issue(x[0], x[1]);
    return bad.length;
  };

  /* one move with the mouse */
  const center = async sel => { const r = await page.locator(sel).first().boundingBox(); return r && [r.x + r.width / 2, r.y + r.height / 2]; };
  b.spots = {};
  b.spot = async region => b.ev(region => {
    const s = document.querySelector('#stage').getBoundingClientRect(), hits = [], poly = document.querySelector('#hotspots [data-region="' + region + '"]');
    if (!poly) return null;
    const r = poly.getBoundingClientRect();
    for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const x = r.left + r.width * i / 12, y = r.top + r.height * j / 12, e = document.elementFromPoint(x, y); if (e && e.dataset && e.dataset.region === region) hits.push([x, y]); }
    return hits.length ? hits[Math.floor(hits.length / 2)] : null;
  }, region);
  b.snap = () => b.ev(() => [Game.log_.length, Game.tasks.length, Game.pauseDepth, Game.ended, Object.keys(Game.count).map(k => k + Game.count[k]).join()].join('|'));
  const silent = async (what, before) => { await b.pause(25); if (before === await b.snap()) await b.issue('nothing happened', what); };

  b.region = async (region, id) => {                    // click the body, pick from the menu
    b.trail.push('click ' + region + ' > ' + id);
    const p = await b.spot(region); if (!p) { if (!(await b.modal())) await b.issue('region cannot be clicked', region); return false; }
    await page.mouse.click(p[0], p[1]); await b.pause(20);
    const n = await b.ev(([r, id]) => { const it = Game.C.regions[r].items; return document.querySelector('#ctx').hidden ? -2 : it.findIndex(x => x.id === id); }, [region, id]);
    if (n === -2) { if (!(await b.modal())) await b.issue('menu did not open', region); return false; }
    await b.check(); if (n < 0) { await page.keyboard.press('Escape'); return false; }
    const before = await b.snap(); await page.locator('#ctx button').nth(n).click(); await silent('menu ' + region + ' > ' + id, before); await b.check(); return true;
  };
  b.order = async id => {
    b.trail.push('order ' + id);
    const w = await b.ev(id => { let k = null; Game.C.orders.forEach((g, gi) => g.items.forEach((it, ii) => { if (it.id === id) k = [gi, ii]; })); return k; }, id);
    if (!w) return false;
    const g = page.locator('#orders .ord-group').nth(w[0]);
    if (!(await g.evaluate(e => e.classList.contains('open')))) await g.locator('.ord-title').click();
    const before = await b.snap(); await g.locator('.ord-items button').nth(w[1]).click(); await silent('order ' + id, before); await b.check(); return true;
  };
  b.drag = async (tool, region) => {
    b.trail.push('drag ' + tool + ' to ' + region);
    const grp = await b.ev(t => (Game.C.tray.find(x => x.sprite === t) || {}).group, tool); if (!grp) return false;
    await page.click(`.tray-tab[data-group="${grp}"]`);
    const from = await center(`.tray-pane[data-group="${grp}"] .tool[data-tool="${tool}"]`), before = await b.snap();
    await page.mouse.move(from[0], from[1]); await page.mouse.down();
    const to = await b.spot(region);                    // the pole only takes hits while something is dragged
    if (!to) { await page.mouse.up(); if (!(await b.modal())) await b.issue('region cannot be hit', region); return false; } await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 2 }); await page.mouse.move(to[0], to[1], { steps: 3 }); await page.mouse.up();
    await silent('drop ' + tool + ' on ' + region, before);
    if (await b.ev(() => !document.querySelector('#ghost').hidden)) await b.issue('dragged picture stuck', tool);
    await b.check(); return true;
  };
  /* answer whatever is on screen. how: 'right' | 'wrong' | 'random' | 'cancel' */
  // a question can come up between two mouse moves; a player would answer it and carry on. A click that is blocked with no question on screen is a real fault.
  page.setDefaultTimeout(4000);
  ['region', 'order', 'drag'].forEach(k => { const move = b[k]; b[k] = async (...a) => { try { return await move(...a); } catch (e) { if (!/Timeout/.test(e.message) || !(await b.modal())) throw e; await page.mouse.up(); b.trail.push('(question came up)'); await b.answer('random'); return false; } }; });
  b.answer = async how => {
    for (let i = 0; i < 8; i++) {
      const d = await b.ev(() => {
        const c = document.querySelector('#modalCard'); if (document.querySelector('#modal').hidden) return null;
        const o = [...c.querySelectorAll('.opts button')], t = o.map(x => x.children[1].textContent), h = (c.querySelector('h1') || {}).textContent || '';
        let q = -1; for (const k in Game.C.questions) { const z = Game.C.questions[k]; if (z.options.length === t.length && z.options.every((x, i) => x === t[i])) q = z.correct; }
        return { h, t, q, done: o.length && o[0].disabled, btns: [...c.querySelectorAll('.modal-actions .btn')].map(x => x.textContent), eyebrow: (c.querySelector('.eyebrow') || {}).textContent || '' };
      });
      if (!d || /Case over|paramedic/i.test(d.eyebrow) || /Debrief$/.test(d.h) || d.btns.includes('Next patient')) return i;
      await b.check();
      let k = -1;
      if (d.t.length && !d.done) {
        const re = RIGHT[d.h] || (d.t.some(x => /^Right 5th/.test(x)) ? RIGHT._site : null), right = d.q >= 0 ? d.q : re ? d.t.findIndex(x => re.test(x)) : 0;
        if (d.q < 0 && (!re || right < 0)) await b.issue('test: unknown dialog', d.h + ' ' + d.t.join(' / '));
        const others = d.t.map((x, i) => i).filter(i => i !== right);
        k = how === 'right' ? right : how === 'wrong' ? others[Math.floor(b.rnd() * others.length)] : Math.floor(b.rnd() * d.t.length);
        if (how === 'cancel' && d.btns.includes('Cancel')) { b.trail.push('cancel ' + d.h); await page.click('#modalCard .btn:has-text("Cancel")'); await b.pause(20); continue; }
        b.trail.push(d.h.slice(0, 30) + ': ' + d.t[k]); await page.locator('#modalCard .opts button').nth(k).click(); await b.pause(20);
        if (d.q >= 0) { await b.check(); await page.click('#modalCard .btn:has-text("Continue")'); await b.pause(20); }
        continue;
      }
      const no = how === 'cancel' || (how === 'random' && b.rnd() < 0.3);
      b.trail.push(d.h + ': ' + (no ? 'no' : 'yes')); await page.locator('#modalCard .modal-actions .btn').nth(no ? d.btns.length - 1 : 0).click(); await b.pause(20);
    }
    return 8;
  };

  /* from the board into a case, and from the end of a case back to the board */
  // a button of the top bar; a question that comes up first is answered, as a player would have to
  b.press = async sel => { try { await page.click(sel, { timeout: 700 }); await b.pause(30); return true; } catch (e) { if (await b.modal()) await b.answer('random'); return false; } };
  b.start = async (id, tier) => {
    b.at = id + ' ' + tier; b.trail = [];
    await page.click(`.fs-case[data-case="${id}"]`); await b.check(); await page.click(`[data-tier="${tier}"]`); await b.pause(b.realtime ? 1200 : 350); await b.check();
    const x = await b.ev(() => ({ t: Game.t, harms: Game.harms.length, done: Object.keys(Game.done).length, tier: Game.tier, tasks: Game.tasks.length, log: document.querySelectorAll('#log .log-line').length, bub: document.querySelectorAll('#bubbles .bubble').length, tag: document.querySelector('#caseTag').textContent, ban: document.querySelector('#banner').hidden, tools: document.querySelectorAll('.tool').length }));
    if (x.t || x.harms || x.done || x.tasks || x.log || x.bub || !x.ban || x.tier !== tier || x.tag.toLowerCase().indexOf(tier) < 0) await b.issue('left over from the last case', JSON.stringify(x));
    await page.click('text=Take over care'); await b.pause(60); await b.check();
  };
  b.finish = async (how) => {
    if (!(await b.ev(() => Game.ended))) await b.issue('test: case not ended', '');
    const end = await b.ev(() => ({ t: Game.t, why: Game.endReason, title: document.querySelector('#modalCard h1').textContent, text: document.querySelector('#modalCard p').textContent }));
    await b.check(); await page.click('#modalCard .btn.primary'); await b.pause(40);
    await b.answer(how || 'right');
    if (await b.modal() !== 'Debrief') { await b.issue('debrief did not open', String(await b.modal())); return null; }
    await b.pause(60); await b.check();
    const r = await b.ev(() => {
      const c = document.querySelector('#modalCard'), S = Game.lastScore, sum = S.parts.reduce((a, p) => a + p.pts, 0);
      return { scroll: c.scrollHeight - c.clientHeight, rows: c.querySelectorAll('.db-col li:not(.none)').length, clip: [...c.querySelectorAll('.db-label')].filter(e => e.scrollWidth > e.clientWidth + 2).map(e => e.textContent), miss: [...c.querySelectorAll('.db-col.miss li')].map(e => e.innerText.replace(/\n/g, ' ')), S: { total: S.total, grade: S.grade, harm: S.harmPts, max: S.parts.reduce((a, p) => a + p.max, 0), over: S.parts.filter(p => p.pts > p.max + 0.01 || p.pts < 0).map(p => p.name + p.pts), sum, notes: S.notes, outcome: S.outcome, teach: S.teach.map(x => x.title + ': ' + x.text), top3: S.top3, parts: S.parts.map(p => p.pts).join('/'), tl: S.timeline.map(x => x.status + ' ' + x.label + ' ' + x.actual) }, harms: Game.harms.map(h => h.id + h.pts), answers: Game.answers, arrest: Game.has('arrest') ? Game.when('arrest') : null, done: Game.done, log: Game.log_.map(l => Math.round(l.t) + ' ' + l.text) };
    });
    const S = r.S;
    if (r.scroll > 2) await b.issue('debrief scrolls', r.scroll + 'px');
    if (r.clip.length) await b.issue('debrief text cut', r.clip.join());
    if (S.max !== 100 || S.over.length) await b.issue('score parts wrong', JSON.stringify([S.max, S.over]));
    if (Math.abs(Math.max(0, Math.min(100, S.sum - S.harm)) - S.total) > 1) await b.issue('total does not match the parts', S.sum + ' - ' + S.harm + ' = ' + S.total);
    const g = S.total >= 90 ? 'A' : S.total >= 80 ? 'B' : S.total >= 70 ? 'C' : S.total >= 60 ? 'D' : 'F';
    if (g !== S.grade && !(r.arrest !== null && S.grade === 'D' && /[ABC]/.test(g))) await b.issue('grade does not match the total', S.total + ' ' + S.grade);
    if (S.top3.length !== 3 || new Set(S.top3).size !== 3) await b.issue('three points', JSON.stringify(S.top3));
    if (new Set(S.teach).size !== S.teach.length) await b.issue('teaching repeated', '');
    if (/undefined|NaN|Infinity/.test(JSON.stringify(S))) await b.issue('junk in feedback', JSON.stringify(S).match(/.{40}(undefined|NaN|Infinity).{20}/)[0]);
    await page.click('text=Grade and full feedback'); await b.pause(60); await b.check();
    await page.locator('#modalCard').evaluate(c => { c.scrollTop = c.scrollHeight; }); await b.check();
    return Object.assign({ end }, r);
  };
  b.toBoard = async () => { await page.click('#modalCard .btn:has-text("Next patient")'); await b.pause(60); if (await b.modal() || !(await page.locator('.fs-panel').count())) await b.issue('case menu did not open', ''); await b.check(); };
  b.begin = async () => { await page.goto(URL, { waitUntil: 'load' }); await b.pause(200); await page.click('.fs-start'); await b.pause(60); };
  b.close = () => browser.close();
  return b;
};
