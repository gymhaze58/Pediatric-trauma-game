// Username and high scores, against the real leaderboard/Code.gs running on a pretend Sheet.
//   node test/scores.js [1920x1080]      no size: two sizes, one after the other; give a size to run them side by side
const { chromium } = require('playwright'), http = require('http'), vm = require('vm'), fs = require('fs'), path = require('path');
const SHOTS = process.env.SHOTS || '/tmp';
// ---- a pretend Google: just what Code.gs uses
let cells = null, notes = null, down = false, posts = 0;
const range = cells => (r, c, n, m) => ({ setNumberFormats() {}, getValues: () => cells.slice(r - 1, r - 1 + n).map(x => x.slice(c - 1, c - 1 + m)), getDisplayValues() { return this.getValues().map(x => x.map(String)); }, setValues(v) { v.forEach((x, i) => { cells[r - 1 + i] = cells[r - 1 + i] || []; x.forEach((y, j) => { cells[r - 1 + i][c - 1 + j] = y; }); }); } });
const sheet = rows => ({ getLastRow: () => rows.length, getRange: range(rows), setFrozenRows() {} });
const google = { Date, SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Comments' ? notes && sheet(notes) : cells && sheet(cells), insertSheet: n => sheet(n === 'Comments' ? notes = [] : cells = []) }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) } };
vm.createContext(google); vm.runInContext(fs.readFileSync(path.join(__dirname, '../leaderboard/Code.gs'), 'utf8'), google);
const post = x => JSON.parse(google.doPost({ postData: { contents: typeof x === 'string' ? x : JSON.stringify(x) } }));
let n = 0; const add = (name, c, score) => post({ id: 'seed0000' + n++, name, case: c, score });

(async () => {
  let bad = 0; const ok = (what, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, x === undefined ? '' : JSON.stringify(x)); };
  // ---- the script by itself
  ok('empty sheet gives an empty board', JSON.parse(google.doGet()).players.length === 0);
  ok('refuses bad input', ['{', 'null', { id: 'abcdefgh1', name: '=1+1', case: 'case1', score: 5 }, { id: 'abcdefgh1', name: 'AB', case: 'case9', score: 5 }, { id: 'abcdefgh1', name: 'AB', case: 'case1', score: 101 }, { id: 'abcdefgh1', name: 'AB', case: 'case1', score: '50' }, { id: 'x', name: 'AB', case: 'case1', score: 50 }].every(x => post(x).ok === false) && cells.length === 1);
  post({ id: 'same0000', name: 'Zed', case: 'case1', score: 40 }); post({ id: 'same0000', name: 'Zed', case: 'case1', score: 40 }); ok('the same result twice is one row', cells.length === 2);
  add('zed', 'case1', 71); add('ZED', 'case1', 55); ok('keeps the best, any letter case', JSON.parse(google.doGet()).players.length === 1 && JSON.parse(google.doGet()).players[0].best.case1.score === 71);
  add('CONSTRUCTOR', 'case1', 12); ok('odd names are fine', JSON.parse(google.doGet()).players.length === 2);
  ['ATLAS', 'BLUE CODE', 'CHI-TOWN', 'DR. X', 'ECHO', 'FAST EXAM', 'GCS 15', 'HALO', 'IO KING', 'JAZZ', 'KILO'].forEach((x, i) => { add(x, 'case1', 99 - i); add(x, 'case2', 90 - i * 3); if (i < 4) ['case3', 'case4', 'case5'].forEach((c, j) => add(x, c, 96 - i * 5 - j)); });
  const say = (text, id) => post({ kind: 'comment', id: id || 'note0000' + n++, text }), scoreRows = cells.length;
  ok('comments: kept once, formulas made harmless, bad ones refused, nothing sent back', say('Hello', 'note12345').ok && say('Hello', 'note12345').ok && say('=IMPORTXML("x")').ok && !say('  ').ok && !say('x'.repeat(1001)).ok && !say(5).ok && notes.length === 3 && notes[2][1].startsWith("'=") && cells.length === scoreRows && !JSON.stringify(google.doGet()).includes('Hello'));
  // ---- the game. The page posts from another origin, as it will to Google.
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
    if (q.method === 'OPTIONS') { r.writeHead(405); return r.end(); }                 // Apps Script does not answer a preflight
    if (down) { r.writeHead(500); return r.end(); }
    if (q.method === 'POST') { posts++; if (!/^text\/plain/.test(q.headers['content-type'])) { r.writeHead(400); return r.end(); } }
    r.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }); r.end(q.method === 'POST' ? google.doPost({ postData: { contents: b } }) : google.doGet()); }); }).listen(0);
  const b = await chromium.launch();
  for (const [w, h] of (process.argv[2] ? [process.argv[2]] : ['1920x1080', '1366x768']).map(x => x.split('x').map(Number))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage(), err = []; p.setDefaultTimeout(6000); p.on('pageerror', e => err.push(e.message));
    await p.route('**/scores-config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.SCORES_TEST=1;window.SCORES_URL="http://127.0.0.1:' + srv.address().port + '/exec"' }));
    const front = () => p.evaluate(() => !document.querySelector('#front').hidden && document.querySelector('#front').className);
    const fits = () => p.evaluate(() => [...document.querySelectorAll('.fs-panel')].every(o => { const a = o.getBoundingClientRect(), s = document.querySelector('#stage').getBoundingClientRect(); return a.bottom <= s.bottom && a.right <= s.right && [...o.querySelectorAll('canvas, button, input')].every(e => { const r = e.getBoundingClientRect(); return r.left >= a.left && r.right <= a.right + 1 && r.bottom <= a.bottom + 1; }); }));
    const shot = async x => { await p.waitForTimeout(900); await p.screenshot({ path: `${SHOTS}/hs_${x}_${w}.png` }); };
    const rows = () => p.$$eval('.fs-rows tr:not(:first-child)', l => l.map(t => [...t.querySelectorAll('.sr')].map(x => x.textContent).join('|') + (t.className ? '*' : '')));
    const playCase = async (id, before) => {
      await p.click(`.fs-case[data-case="${id}"]`); await p.click('text=Take over care'); if (before) await before();
      await p.click('#btnEnd'); await p.click('#modalCard .btn:has-text("End case")'); await p.waitForTimeout(300);
      for (let i = 0; i < 40 && !(await p.locator('#modalCard .btn:has-text("Next patient")').count()); i++) { const o = p.locator('#modalCard .opts button:enabled').first(); if (await o.count()) await o.click(); else await p.locator('#modalCard .modal-actions .btn').first().click(); await p.waitForTimeout(80); }
      await p.waitForTimeout(400); return { line: await p.locator('.hs-line').textContent(), total: await p.evaluate(() => Game.lastScore.total) };
    };
    console.log(`-- ${w}x${h}`); const me = 'NEW ' + w;
    await p.goto('http://localhost:8765/index.html'); 
    await p.click('.fs-say'); ok('Feedback opens', await front() === 'fs-on-feedback'); await p.click('button:has-text("Send")'); ok('empty feedback is not sent', /first/.test(await p.locator('.fs-note').textContent()));
    await p.locator('#feedbackText').pressSequentially('Great  case 2!'); await p.keyboard.press('Enter'); await p.keyboard.type('More time, please.'); ok('fits', await fits()); await shot('feedback_form');
    down = true; await p.click('button:has-text("Send")'); await p.waitForTimeout(400); ok('a failed send keeps the text', /try again/.test(await p.locator('.fs-note').textContent()) && /More time/.test(await p.inputValue('#feedbackText'))); ok('fits', await fits()); down = false;
    const had = notes.length; await p.click('button:has-text("Send")'); await p.waitForTimeout(400); ok('feedback is saved', /Thank you/.test(await p.locator('.fs-ask').textContent()) && notes.length === had + 1 && notes[had][1] === 'Great  case 2!\nMore time, please.', notes[had]); await shot('feedback_sent');
    await p.click('#front button:has-text("Back")'); ok('back to the title', await front() === 'fs-on-title'); await shot('title');
    await p.click('.fs-start'); ok('Start asks for a username first', await front() === 'fs-on-player'); ok('fits', await fits());
    await p.click('#front button:has-text("Continue")'); ok('empty name refused', await front() === 'fs-on-player' && /at least 2/.test(await p.locator('.fs-note').textContent()));
    await p.keyboard.press('ArrowDown'); await p.fill('#playerName', 'a@b'); await p.keyboard.press('Enter'); ok('odd characters refused', /letters, numbers/.test(await p.locator('.fs-note').textContent()));
    await p.fill('#playerName', 'atlas'); await p.keyboard.press('Enter'); ok('a taken name asks first', await front() === 'fs-on-player' && /already/.test(await p.locator('.fs-note').textContent())); ok('fits', await fits()); await shot('name');
    await p.fill('#playerName', me.toLowerCase()); await p.keyboard.press('Enter'); ok('then the menu, with the name', await front() === 'fs-on-menu' && (await p.locator('.fs-player').textContent()).includes(me)); ok('fits', await fits()); await shot('menu');
    let r = await playCase('case1'); ok('feedback says it was saved', r.line.includes(`${r.total} points saved for ${me}`) && /rank \d+ of/.test(r.line), r.line); await shot('feedback');
    ok('row in the sheet', cells.some(x => x[1] === me && x[2] === 'case1' && x[3] === r.total));
    await p.click('#modalCard .btn:has-text("High scores")'); await p.locator('.fs-rows table').waitFor(); let l = await rows();
    ok('case board: ten best and the player', l.length === 11 && l[0] === '1|ATLAS|99|A' && l[10].includes(me) && l[10].endsWith('*'), l); ok('fits', await fits()); await shot('case');
    await p.click('[data-tab="all"]'); l = await rows(); ok('overall adds up the best scores', l[0] === `1|ATLAS|5/5|${99 + 90 + 96 + 95 + 94}|A` && l[4].split('|')[4] === '-', l); ok('fits', await fits()); await shot('all');
    await p.click('[data-tab="case5"]'); await p.click('.fs-btn:has-text("Case menu")'); ok('back to the menu', await front() === 'fs-on-menu');
    // an arrest: the grade is D at best, and so is the high score
    ok('arrest counts at most 69', await p.evaluate(() => Scores.counted({ total: 88, capped: true }) === 69 && Scores.counted({ total: 88 }) === 88 && Scores.counted({ total: 20, capped: true }) === 20));
    // no connection: the result waits and goes out later
    down = true; r = await playCase('case2'); ok('says when it cannot be reached', /kept and sent later/.test(r.line), r.line);
    await p.click('#modalCard .btn:has-text("High scores")'); await p.waitForTimeout(500); ok('the board says so too', /cannot be reached/.test(await p.locator('.fs-rows').textContent())); await shot('down'); down = false;
    await p.reload(); await p.click('.fs-start'); ok('name remembered, straight to the menu', await front() === 'fs-on-menu'); await p.click('.fs-btn:has-text("High scores")'); await p.locator('.fs-rows table').waitFor();
    ok('the waiting result was sent once', cells.filter(x => x[1] === me && x[2] === 'case2').length === 1);
    await p.click('.fs-btn:has-text("Case menu")'); await p.click('#front button:has-text("Change player")'); await p.fill('#playerName', 'other ' + w); await p.click('#front button:has-text("Continue")'); ok('a new player starts with an empty menu', !/Grade/.test(await p.locator('.fs-cases').textContent()));
    ok('no errors', !err.length, err); await ctx.close();
  }
  await b.close(); srv.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();
