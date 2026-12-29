/* High scores shared by everyone who plays. They live in a Google Sheet, reached through the script in leaderboard/Code.gs.
 *   Scores.on()                 is there a place to keep scores?
 *   Scores.name() / setName(n)  the player's username, remembered in this browser
 *   Scores.check(n)             what is wrong with a username, or ''
 *   Scores.submit(caseId, S)    record a finished case; resolves to the new board, or null if it could not be sent yet
 *   Scores.load()               the board; rejects if it cannot be reached
 *   Scores.taken(n)             is this username on the last board seen?
 *   Scores.rows(board, which)   ranked rows for a case id or 'all'
 *   Scores.comment(text, id)    send a comment from the start screen; rejects if it was not saved
 * A result that cannot be sent waits in this browser and goes out with the next one. */
(function () {
  'use strict';
  var NAME = 'trauma-player', QUEUE = 'trauma-scores-waiting', MAX = 12, WAIT = 20000;
  var CAP = 69;                          // an arrest caps the grade at D, so the high score stops at the top of D
  var mem = {}, board = null, sending = null;

  function read(k) { try { var v = localStorage.getItem(k); return v === null ? mem[k] : v; } catch (e) { return mem[k]; } }
  function write(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) { /* kept in memory only */ } }
  function queue() { try { return JSON.parse(read(QUEUE)) || []; } catch (e) { return []; } }
  // off on a developer's own server, so the automated play-throughs never write to the real Sheet (test/scores.js sets SCORES_TEST)
  function on() { return !!window.SCORES_URL && (!!window.SCORES_TEST || !/^(localhost|127\.0\.0\.1|)$/.test(location.hostname)); }

  function tidy(n) { return String(n || '').toUpperCase().replace(/\s+/g, ' ').trim(); }
  function check(n) {
    n = tidy(n);
    if (n.length < 2) return 'Use at least 2 characters.';
    if (n.length > MAX) return 'Use ' + MAX + ' characters or fewer.';
    if (!/^[A-Z0-9][A-Z0-9 .-]*$/.test(n)) return 'Use letters, numbers, spaces, dots and dashes.';
    return '';
  }

  function call(opts) {
    var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, WAIT);
    opts.signal = stop.signal;
    return fetch(window.SCORES_URL, opts).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(timer); if (j.players) board = j; return j; }, function (e) { clearTimeout(timer); throw e; });
  }

  /** Send what is waiting, oldest first. One run at a time. */
  function flush() {
    if (sending) return sending;
    function next() {
      var q = queue(); if (!q.length) return Promise.resolve();
      // plain text body: a JSON content type would need a preflight request, which Apps Script does not answer
      return call({ method: 'POST', body: JSON.stringify(q[0]) }).then(function (j) {
        if (!j.ok && j.retry) throw new Error(j.error);
        write(QUEUE, JSON.stringify(queue().filter(function (x) { return x.id !== q[0].id; })));      // saved, or refused for good
        return next();
      });
    }
    sending = next(); var done = function () { sending = null; }; sending.then(done, done);
    return sending;
  }

  function counted(S) { return S.capped ? Math.min(S.total, CAP) : S.total; }
  function submit(caseId, S) {
    if (!on() || !read(NAME)) return Promise.resolve(null);
    var q = queue();
    q.push({ id: newId(), name: read(NAME), case: caseId, score: counted(S) });
    write(QUEUE, JSON.stringify(q.slice(-50)));
    // a run already under way picks this one up; if it had just finished, a second run does
    return flush().then(flush).then(function () { return board; }, function () { return null; });
  }
  function load() { return flush().catch(function () { /* the scores may still be readable */ }).then(function () { return call({ method: 'GET' }); }).then(function (j) { if (!j.players) throw new Error(j.error || 'no scores'); return j; }); }

  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function comment(text, id) { return call({ method: 'POST', body: JSON.stringify({ kind: 'comment', id: id, text: text }) }).then(function (j) { if (!j.ok) throw new Error(j.error); }); }

  function letter(n) { return n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F'; }
  /** [{ rank, name, score, grade, cases, me }], best first. Overall adds each player's best score in every case. */
  function rows(b, which) {
    var mine = read(NAME), all = Object.keys(window.CASES).length, list = [];
    (b ? b.players : []).forEach(function (p) {
      var ids = Object.keys(p.best).filter(function (id) { return window.CASES[id] && (which === 'all' || id === which); });
      if (!ids.length) return;
      var sum = 0, last = 0; ids.forEach(function (id) { sum += p.best[id].score; last = Math.max(last, p.best[id].at); });
      list.push({ name: p.name, score: sum, cases: ids.length, at: last, me: p.name === mine, grade: which !== 'all' ? letter(sum) : ids.length === all ? letter(Math.round(sum / all)) : '' });
    });
    list.sort(function (x, y) { return y.score - x.score || x.at - y.at; });       // same score: who got there first is listed first
    list.forEach(function (r, i) { r.rank = i && list[i - 1].score === r.score ? list[i - 1].rank : i + 1; });
    return list;
  }

  window.Scores = {
    MAX: MAX, on: on, check: check, submit: submit, load: load, rows: rows, counted: counted, comment: comment, newId: newId,
    name: function () { return read(NAME) || ''; }, setName: function (n) { write(NAME, tidy(n)); }, tidy: tidy,
    taken: function (n) { return !!board && board.players.some(function (p) { return p.name === tidy(n); }); }
  };
})();
