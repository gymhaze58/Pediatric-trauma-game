/**
 * High scores and comments for the pediatric trauma game. Belongs to a Google Sheet (Extensions > Apps Script).
 * Each finished case is one row in the "Scores" tab. Delete a row to remove that score from the game.
 * Comments from the start screen go to the "Comments" tab, where only people who can open the Sheet see them.
 * Setup steps: leaderboard/README.md in the game's repository.
 *
 * @OnlyCurrentDoc
 */
var TAB = 'Scores';
var HEAD = ['When', 'Username', 'Case', 'Score', 'Grade', 'Id'];
var NOTES = 'Comments', NOTES_HEAD = ['When', 'Comment', 'Id'];
var CASES = ['case1', 'case2', 'case3', 'case4', 'case5'];

function doGet() { return reply({ ok: true, players: players() }); }

function doPost(e) {
  var x;
  try { x = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'not readable' }); }
  if (!x || typeof x !== 'object') return reply({ ok: false, error: 'not readable' });
  if (x.kind === 'comment') return comment(x);
  var name = String(x.name || '').toUpperCase().replace(/\s+/g, ' ').trim(), id = String(x.id || '');
  if (!/^[A-Z0-9][A-Z0-9 .-]{1,11}$/.test(name)) return reply({ ok: false, error: 'username' });
  if (CASES.indexOf(x['case']) < 0) return reply({ ok: false, error: 'case' });
  if (typeof x.score !== 'number' || x.score % 1 !== 0 || x.score < 0 || x.score > 100) return reply({ ok: false, error: 'score' });
  if (!/^[a-z0-9]{8,40}$/.test(id)) return reply({ ok: false, error: 'id' });

  // plain text formats, so a username is never read as a date or a formula
  if (!add(TAB, HEAD, ['yyyy-mm-dd hh:mm', '@', '@', '0', '@', '@'], [new Date(), name, x['case'], x.score, grade(x.score), id])) return reply({ ok: false, retry: true, error: 'busy' });
  return reply({ ok: true, players: players() });
}

/** A comment from the start screen: one row in the "Comments" tab. Nothing sends comments back out. */
function comment(x) {
  var text = typeof x.text === 'string' ? x.text.trim() : '', id = String(x.id || '');
  if (!text || text.length > 1000) return reply({ ok: false, error: 'text' });
  if (!/^[a-z0-9]{8,40}$/.test(id)) return reply({ ok: false, error: 'id' });
  if (/^[=+@'-]/.test(text)) text = "'" + text;            // the Sheet drops this mark and keeps the rest as text, not a formula
  return reply(add(NOTES, NOTES_HEAD, ['yyyy-mm-dd hh:mm', '@', '@'], [new Date(), text, id]) ? { ok: true } : { ok: false, retry: true, error: 'busy' });
}

/** Add one row; its last cell is the id. The game sends again if it did not hear back, so the same id is kept once. */
function add(name, head, formats, values) {
  var lock = LockService.getScriptLock(), n = head.length;
  if (!lock.tryLock(15000)) return false;
  try {
    var s = tab(name, head), last = s.getLastRow();
    var seen = last > 1 && s.getRange(2, n, last - 1, 1).getDisplayValues().some(function (r) { return r[0] === values[n - 1]; });
    if (!seen) {
      var row = s.getRange(last + 1, 1, 1, n);
      row.setNumberFormats([formats]); row.setValues([values]);
      SpreadsheetApp.flush();
    }
  } finally { lock.releaseLock(); }
  return true;
}

/** Every player's best score in each case. */
function players() {
  var s = tab(TAB, HEAD), last = s.getLastRow(), by = {};
  if (last > 1) s.getRange(2, 1, last - 1, 4).getValues().forEach(function (r) {
    var name = String(r[1]).toUpperCase().trim(), id = String(r[2]), score = Number(r[3]), at = r[0] instanceof Date ? r[0].getTime() : 0;
    if (!name || CASES.indexOf(id) < 0 || r[3] === '' || !(score >= 0 && score <= 100)) return;
    var p = by['$' + name] = by['$' + name] || { name: name, best: {} };
    if (!p.best[id] || score > p.best[id].score) p.best[id] = { score: score, at: at };
  });
  return Object.keys(by).map(function (k) { return by[k]; });
}

function tab(name, head) {
  var book = SpreadsheetApp.getActiveSpreadsheet(), s = book.getSheetByName(name);
  if (!s) { s = book.insertSheet(name); s.getRange(1, 1, 1, head.length).setValues([head]); s.setFrozenRows(1); }
  return s;
}
function grade(n) { return n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F'; }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
