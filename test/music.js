// The music on the title and menu screens.   node test/music.js [out.wav]     (server on 8765; a file name also saves the tune)
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  let bad = 0; const ok = (what, v, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, x === undefined ? '' : JSON.stringify(x)); };
  const URL = 'http://localhost:8765/index.html', open = args => chromium.launch({ executablePath: '/usr/bin/google-chrome', args });
  const b = await open(['--autoplay-policy=document-user-activation-required']);
  const page = async () => { const c = await b.newContext({ viewport: { width: 1920, height: 1080 } }), p = await c.newPage(); p.err = []; p.on('pageerror', e => p.err.push(e.message)); p.on('console', m => m.type() === 'error' && p.err.push(m.text())); await p.goto(URL); await p.waitForTimeout(300); return p; };
  const playing = p => p.evaluate(() => Music.playing()), label = p => p.locator('.fs-music').textContent();
  let p = await page();
  ok('silent before the first click', !(await playing(p))); ok('button says on', await label(p) === 'Music on');
  await p.screenshot({ path: '/tmp/music_title.png' });
  await p.click('.fs-music'); await p.waitForTimeout(300); ok('a first click on the button starts it, not off', await playing(p) && await label(p) === 'Music on');
  await p.keyboard.press('Enter'); await p.waitForTimeout(500); ok('Enter still starts the game, music goes on', await playing(p) && await p.locator('.fs-on-menu').count() === 1);
  await p.waitForTimeout(900); await p.screenshot({ path: '/tmp/music_menu.png' });
  ok('button clear of the panels', await p.evaluate(() => { const m = document.querySelector('.fs-music').getBoundingClientRect(); return [...document.querySelectorAll('.fs-panel')].every(e => { const r = e.getBoundingClientRect(); return r.right < m.left || r.bottom < m.top || r.left > m.right; }); }));
  await p.click('.fs-case[data-case="case1"]'); await p.waitForTimeout(500); ok('silent once a case opens', !(await playing(p)));
  await p.click('text=Take over care'); await p.waitForTimeout(500); await p.mouse.click(900, 1000); ok('and stays silent in the case', !(await playing(p)) && await p.evaluate(() => Game.running));
  await p.click('#btnBoard'); await p.click('#modalCard .btn:has-text("Case menu")'); await p.waitForTimeout(400); ok('back in the menu it plays again', await playing(p));
  await p.click('.fs-music'); await p.waitForTimeout(100); ok('off', !(await playing(p)) && await label(p) === 'Music off');
  await p.reload(); await p.waitForTimeout(300); await p.click('.fs-start'); await p.waitForTimeout(400); ok('off is remembered', !(await playing(p)) && await label(p) === 'Music off');
  await p.click('.fs-music'); await p.waitForTimeout(300); ok('and on again', await playing(p)); ok('no errors', !p.err.length, p.err);
  p = await page(); await p.focus('.fs-music'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); ok('Enter on the button works the button, not Start', await p.locator('.fs-on-title').count() === 1 && await playing(p) && await label(p) === 'Music on');
  await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok('and again turns it off', await label(p) === 'Music off'); ok('no errors', !p.err.length, p.err);
  const data = await p.evaluate(async () => { const x = (await Music.render(102)).getChannelData(0); let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } const i = new Int16Array(x.length); x.forEach((v, k) => { i[k] = Math.max(-1, Math.min(1, v)) * 32767; }); let s = '', u = new Uint8Array(i.buffer); for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode.apply(null, u.subarray(k, k + 32768)); return { peak, rms: Math.sqrt(sum / x.length), pcm: btoa(s) }; });
  ok('level: audible and never clipped', data.peak < 0.98 && data.rms > 0.03, [data.peak, data.rms]);
  if (process.argv[2]) { const d = Buffer.from(data.pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(process.argv[2], Buffer.concat([h, d])); }
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); await b.close();
})();
