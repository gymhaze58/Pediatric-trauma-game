/**
 * High scores for the pediatric trauma game. Belongs to a Google Sheet (Extensions > Apps Script).
 * Each finished case is one row in the "Scores" tab. Delete a row to remove that score from the game.
 * Setup steps: leaderboard/README.md in the game's repository.
 *
 * @OnlyCurrentDoc
 */
var TAB = 'Scores';
var HEAD = ['When', 'Username', 'Case', 'Score', 'Grade', 'Id'];
var CASES = ['case1', 'case2', 'case3', 'case4', 'case5'];

function doGet() { return reply({ ok: true, players: players() }); }

function doPost(e) {
  var x;
  try { x = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'not readable' }); }
  if (!x || typeof x !== 'object') return reply({ ok: false, error: 'not readable' });
  var name = String(x.name || '').toUpperCase().replace(/\s+/g, ' ').trim(), id = String(x.id || '');
  if (!/^[A-Z0-9][A-Z0-9 .-]{1,11}$/.test(name)) return reply({ ok: false, error: 'username' });
  if (CASES.indexOf(x['case']) < 0) return reply({ ok: false, error: 'case' });
  if (typeof x.score !== 'number' || x.score % 1 !== 0 || x.score < 0 || x.score > 100) return reply({ ok: false, error: 'score' });
  if (!/^[a-z0-9]{8,40}$/.test(id)) return reply({ ok: false, error: 'id' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return reply({ ok: false, retry: true, error: 'busy' });
  try {
    var s = tab(), last = s.getLastRow();
    // the game sends a result again if it did not hear back, so the same id is kept once
    var seen = last > 1 && s.getRange(2, 6, last - 1, 1).getDisplayValues().some(function (r) { return r[0] === id; });
    if (!seen) {
      var row = s.getRange(last + 1, 1, 1, HEAD.length);
      row.setNumberFormats([['yyyy-mm-dd hh:mm', '@', '@', '0', '@', '@']]);      // plain text, so a username is never read as a date or a formula
      row.setValues([[new Date(), name, x['case'], x.score, grade(x.score), id]]);
      SpreadsheetApp.flush();
    }
  } finally { lock.releaseLock(); }
  return reply({ ok: true, players: players() });
}

/** Every player's best score in each case. */
function players() {
  var s = tab(), last = s.getLastRow(), by = {};
  if (last > 1) s.getRange(2, 1, last - 1, 4).getValues().forEach(function (r) {
    var name = String(r[1]).toUpperCase().trim(), id = String(r[2]), score = Number(r[3]), at = r[0] instanceof Date ? r[0].getTime() : 0;
    if (!name || CASES.indexOf(id) < 0 || r[3] === '' || !(score >= 0 && score <= 100)) return;
    var p = by['$' + name] = by['$' + name] || { name: name, best: {} };
    if (!p.best[id] || score > p.best[id].score) p.best[id] = { score: score, at: at };
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}

function tab() {
  var book = SpreadsheetApp.getActiveSpreadsheet(), s = book.getSheetByName(TAB);
  if (!s) { s = book.insertSheet(TAB); s.getRange(1, 1, 1, HEAD.length).setValues([HEAD]); s.setFrozenRows(1); }
  return s;
}
function grade(n) { return n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F'; }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
