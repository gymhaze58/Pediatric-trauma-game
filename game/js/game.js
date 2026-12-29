/* Pediatric trauma bay: game engine.
 *
 * The engine owns the clock, the scene layers, the monitor, drag-and-drop, menus, dialogs, the team log
 * and the feedback screen. Everything clinical (findings, physiology, what each action does, scoring)
 * lives in the case files (js/case1.js to case5.js), which talk to the engine through the `G` object below.
 * One case is loaded at a time (loadCase); the case menu picks it, and the session summary at the end
 * collects the grades.
 *
 * Plain script, no build step. Depends on js/manifest.js (window.SPRITES, MANIFESTS and ANIMS),
 * window.TraumaMonitor (js/monitor.js) and the case objects in window.CASES. If window.ANIMS has sprite
 * sheets for the case, the patient is animated by window.PatientAnim (js/anim.js), available to the case
 * as G.anim; without them G.anim is null and the patient is a still picture.
 */
(function () {
  'use strict';

  var CASES = window.CASES, Scores = window.Scores;
  var ORDER = Object.keys(CASES).sort();
  var M = null, C = null;      // pictures and case file of the patient now in the bay
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function fmt(t) {
    t = Math.max(0, Math.floor(t));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  }

  /** Address of a picture. Equipment and the room are shared; the rest belongs to the case. */
  function url(file) { return (/^(eq_|bay_|thumb_)/.test(file) ? 'assets/' : M.base) + file; }
  function sprite(name) { return 'assets/' + window.SPRITES[name]; }

  var stage = $('#stage');

  /* ------------------------------------------------------------------ state */
  var G = window.Game = { muted: false, mon: null, anim: null, fmt: fmt };
  function resetState() {
    G.t = 0;                   // case clock, seconds since "take over care"
    G.running = false;         // clock has started
    G.ended = false;
    G.pauseDepth = 0;          // >0 means frozen (dialogs, questions, presenter pause)
    G.userPaused = false;
    G.done = {};               // action id -> time first done
    G.count = {};              // action id -> how many times
    G.harms = [];              // {id, text, pts, t}
    G.answers = {};            // question id -> {correct, t, debrief}
    G.tier = 'hard';           // 'easy', 'medium' or 'hard' for the case in the bay
    G.spec = null;             // what that tier changes in this case (js/tiers.js); null on hard
    G.log_ = [];
    G.tasks = [];
    G.state = null;            // case-owned physiology state
    G.layersOn = {};
    G.lastScore = null;
  }
  resetState();

  /* --------------------------------------------------------- stage scaling */
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    var x = (window.innerWidth - 1920 * s) / 2, y = (window.innerHeight - 1080 * s) / 2;
    stage.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
    G.scale = s;
  }
  window.addEventListener('resize', fit);
  fit();
  function stagePoint(ev) {           // viewport pixels -> stage pixels
    var r = stage.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * 1920 / r.width, y: (ev.clientY - r.top) * 1080 / r.height };
  }

  /* ------------------------------------------------------------ scene layers */
  var layerEls = {};
  function buildScene() {
    var scene = $('#scene');
    var sheets = window.ANIMS && window.ANIMS[C.id], opts = {}, k;
    for (k in C.anim) opts[k] = C.anim[k];
    if (sheets) opts.path = sheets.path;
    G.anim = sheets && window.PatientAnim ? new window.PatientAnim(scene, sheets, opts) : null;
    Object.keys(M.layers).sort(function (a, b) { return M.layers[a].z - M.layers[b].z; }).forEach(function (file) {
      var node;
      if (G.anim && G.anim.hasLayer(file)) node = G.anim.addLayer(file, url(file));   // a canvas
      else { node = el('img'); node.src = url(file); node.alt = ''; scene.appendChild(node); }
      node.style.zIndex = M.layers[file].z;
      node.dataset.file = file;
      layerEls[file] = node;
    });
  }
  /** Show exactly the layers named (array of file names). */
  var asked = [];
  G.setLayers = function (files) {
    asked = files;
    if (G.spec && G.spec.show) files = G.spec.show(G, files.slice());
    var want = {};
    files.forEach(function (f) { want[f] = true; });
    Object.keys(layerEls).forEach(function (f) { layerEls[f].classList.toggle('on', !!want[f]); });
    G.layersOn = want;
    if (G.anim) G.anim.setLayers(want);
  };
  G.layerEl = function (file) { return layerEls[file]; };
  G.refreshLayers = function () { G.setLayers(asked); };      // after a tier changed something its show() reads

  /* ---------------------------------------------------------------- hotspots */
  var NS = 'http://www.w3.org/2000/svg';
  var polyEls = {};
  var DRAW_ORDER = ['chest', 'abdomen', 'pelvis', 'l_leg', 'r_leg', 'head', 'l_upper_arm', 'l_forearm_hand',
    'r_upper_arm', 'r_forearm_hand', 'neck'];      // small regions last so they win where polygons overlap
  function buildHotspots() {
    var svg = $('#hotspots');
    var pole = document.createElementNS(NS, 'circle');
    pole.setAttribute('cx', M.anchors.iv_pole_hook[0]); pole.setAttribute('cy', M.anchors.iv_pole_hook[1] + 40);
    pole.setAttribute('r', 86); pole.setAttribute('class', 'pole'); pole.dataset.region = 'pole';
    svg.appendChild(pole); polyEls.pole = pole;
    DRAW_ORDER.forEach(function (name) {
      var pts = M.hotspots[name]; if (!pts) return;
      var p = document.createElementNS(NS, 'polygon');
      p.setAttribute('points', pts.map(function (q) { return q.join(','); }).join(' '));
      p.dataset.region = name;
      p.addEventListener('click', function (ev) { if (!drag) openRegionMenu(name, stagePoint(ev)); });
      p.addEventListener('mouseenter', function () { if (!drag) setHint(C.regions[name] ? C.regions[name].label + (underBlanket(name) ? ' (click to take the blanket off or examine)' : '') : ''); });
      p.addEventListener('mouseleave', function () { if (!drag) setHint(''); });
      svg.appendChild(p); polyEls[name] = p;
    });
  }
  function regionAt(ev) {
    var e = document.elementFromPoint(ev.clientX, ev.clientY);
    return e && e.dataset && e.dataset.region ? e.dataset.region : null;
  }
  function setHint(t) { $('#hint').textContent = t || ''; }

  /* ------------------------------------------------------------ context menu */
  var ctx = $('#ctx');
  function closeCtx() { ctx.hidden = true; ctx.textContent = ''; }
  /** The blanket lies over the trunk and legs. */
  function underBlanket(name) { return !!(G.state && G.state.blanket) && /^(chest|abdomen|pelvis|._leg)$/.test(name); }
  function openRegionMenu(name, pt) {
    if (!G.running || G.ended || G.pauseDepth) return;
    var reg = C.regions[name]; if (!reg) return;
    ctx.textContent = '';
    ctx.appendChild(el('div', 'ctx-title', reg.label));
    var items = underBlanket(name) ? [{ id: 'blanket_off', label: 'Take the warm blanket off' }].concat(reg.items) : reg.items;
    items.forEach(function (it) {
      var b = el('button', null, typeof it.label === 'function' ? it.label(G) : it.label);
      b.type = 'button';
      b.addEventListener('click', function () { closeCtx(); G.act(it.id); });
      ctx.appendChild(b);
    });
    ctx.hidden = false;
    var w = ctx.offsetWidth, h = ctx.offsetHeight;
    ctx.style.left = Math.min(Math.max(pt.x + 14, 310), 1310 - w) + 'px';
    ctx.style.top = Math.min(Math.max(pt.y - 20, 74), 890 - h) + 'px';
  }
  stage.addEventListener('pointerdown', function (ev) {
    if (!ctx.hidden && !ctx.contains(ev.target) && !(ev.target.dataset && ev.target.dataset.region)) closeCtx();
  });

  /* ------------------------------------------------------------------- tray */
  var drag = null;
  var ghost = $('#ghost');
  function buildTray() {
    var tray = $('#tray');
    var groups = C.trayGroups || [{ id: 'all', title: 'Equipment' }];
    var tabs = el('div', 'tray-tabs'), panes = el('div', 'tray-panes');
    tabs.setAttribute('role', 'tablist');
    tabs.appendChild(el('span', 'tray-head', 'Equipment'));
    var tabEls = {}, paneEls = {};
    function show(id) {
      Object.keys(tabEls).forEach(function (k) {
        tabEls[k].classList.toggle('on', k === id);
        tabEls[k].setAttribute('aria-selected', k === id ? 'true' : 'false');
        paneEls[k].hidden = k !== id;
      });
    }
    groups.forEach(function (g) {
      var t = el('button', 'tray-tab', g.title); t.type = 'button';
      t.dataset.group = g.id; t.setAttribute('role', 'tab');
      t.addEventListener('click', function () { show(g.id); });
      var pane = el('div', 'tray-pane'); pane.dataset.group = g.id; pane.setAttribute('role', 'tabpanel');
      tabEls[g.id] = t; paneEls[g.id] = pane;
      tabs.appendChild(t); panes.appendChild(pane);
    });
    tabs.appendChild(el('span', 'tray-tip', 'Pick a category, then drag an item onto the patient'));
    C.tray.forEach(function (tool) {
      var d = el('div', 'tool');
      d.dataset.tool = tool.sprite;
      d.title = tool.label;
      var img = el('img'); img.src = sprite(tool.sprite); img.alt = ''; img.draggable = false;
      d.appendChild(img); d.appendChild(el('span', null, tool.label));
      d.addEventListener('pointerdown', function (ev) { startDrag(ev, tool, d); });
      (paneEls[tool.group] || paneEls[groups[0].id]).appendChild(d);
    });
    tray.appendChild(tabs); tray.appendChild(panes);
    show(groups[0].id);
    G.showTray = show;
  }
  function startDrag(ev, tool, node) {
    if (!G.running || G.ended || G.pauseDepth) return;
    ev.preventDefault(); closeCtx();
    drag = { tool: tool, node: node, region: null };
    ghost.firstChild.src = sprite(tool.sprite);
    ghost.hidden = false; moveGhost(ev);
    var svg = $('#hotspots'); svg.classList.add('dragging');
    (tool.targets || []).forEach(function (r) { if (polyEls[r]) polyEls[r].classList.add('target'); });
    setHint(tool.hint || ('Drop the ' + tool.label.toLowerCase() + ' on the patient'));
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointercancel', onDragEnd);
  }
  function moveGhost(ev) { var p = stagePoint(ev); ghost.style.left = p.x + 'px'; ghost.style.top = p.y + 'px'; }
  function onDragMove(ev) {
    if (!drag) return;
    moveGhost(ev);
    var r = regionAt(ev);
    if (r !== drag.region) {
      if (drag.region && polyEls[drag.region]) polyEls[drag.region].classList.remove('hover');
      if (r && polyEls[r]) polyEls[r].classList.add('hover');
      drag.region = r;
    }
  }
  function onDragEnd(ev) {
    if (!drag) return;
    var d = drag, r = ev.type === 'pointercancel' ? null : regionAt(ev);
    drag = null; ghost.hidden = true; setHint('');
    var svg = $('#hotspots'); svg.classList.remove('dragging');
    Object.keys(polyEls).forEach(function (k) { polyEls[k].classList.remove('target', 'hover'); });
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragEnd);
    window.removeEventListener('pointercancel', onDragEnd);
    if (r && G.running && !G.ended && !G.pauseDepth) {
      d.node.classList.add('used');
      C.drop(G, d.tool.sprite, r);
    }
  }

  /* ----------------------------------------------------------------- orders */
  var orderBtns = {};
  function buildOrders() {
    var box = $('#orders');
    box.appendChild(el('div', 'ord-head', 'Orders'));
    C.orders.forEach(function (grp, gi) {
      var g = el('div', 'ord-group' + (gi === 0 ? ' open' : ''));
      var t = el('button', 'ord-title', grp.title); t.type = 'button';
      t.addEventListener('click', function () { g.classList.toggle('open'); });
      var items = el('div', 'ord-items');
      grp.items.forEach(function (it) {
        var b = el('button', null, it.label); b.type = 'button';
        b.addEventListener('click', function () {
          if (!G.running || G.ended || G.pauseDepth) return;
          G.act(it.id);
        });
        items.appendChild(b); orderBtns[it.id] = b;
      });
      g.appendChild(t); g.appendChild(items); box.appendChild(g);
    });
  }

  /* --------------------------------------------- actions, log, findings, speech */
  /** Run a case action by id (from a menu, a region click, or a drop). */
  G.act = function (id) {
    var a = C.actions[id];
    if (!a) { console.warn('No action', id); return; }
    a(G);
  };
  /** Record that something was done (first time is kept for scoring). Returns true the first time. */
  G.mark = function (id) {
    var first = !(id in G.done);
    if (first) G.done[id] = G.t;
    G.count[id] = (G.count[id] || 0) + 1;
    if (orderBtns[id]) orderBtns[id].classList.add('done');
    return first;
  };
  G.has = function (id) { return id in G.done; };
  G.when = function (id) { return id in G.done ? G.done[id] : Infinity; };

  G.log = function (text, kind) {
    var line = { t: G.t, text: text, kind: kind || '' };
    G.log_.push(line);
    var box = $('#log');
    var row = el('div', 'log-line ' + line.kind);
    row.appendChild(el('span', 'log-t', fmt(line.t)));
    row.appendChild(el('span', 'log-x', text));
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  };
  var findingTimer = 0;
  /** Show an examination finding or a result on the card under the patient, and log it. */
  G.finding = function (title, text, opts) {
    opts = opts || {};
    var f = $('#finding');
    $('.finding-title', f).textContent = title;
    $('.finding-text', f).textContent = text;
    f.classList.toggle('long', !!opts.long);      // several findings in one card: it grows upward
    f.hidden = false;
    var inset = $('#inset');
    if (opts.img) {
      inset.firstChild.src = url(opts.img);
      $('.inset-cap', inset).textContent = opts.cap || title;
      inset.hidden = false;
    } else { inset.hidden = true; }
    G.log(title + ': ' + text, opts.kind || 'result');
    findingTimer = G.t + 14;
  };
  /** Somebody speaks: 'patient', 'nurse', 'surgeon', 'anesthesia', 'medic', 'teacher'. */
  var SPEAKER = { patient: 'Patient', nurse: 'Nurse', surgeon: 'Surgeon', anesthesia: 'Anesthesia', medic: 'Paramedic', teacher: 'Teacher', lab: 'Lab', neurosurgery: 'Neurosurgery', burn: 'Burn center', bloodbank: 'Blood bank', radiology: 'Radiology' };
  G.say = function (who, text) {
    var box = $('#bubbles');
    var b = el('div', 'bubble ' + who);
    b.appendChild(el('b', null, SPEAKER[who] || who));
    b.appendChild(document.createTextNode(text));
    b.dataset.until = G.t + 6.5;
    box.appendChild(b);
    while (box.children.length > 2) box.removeChild(box.firstChild);
    G.log((SPEAKER[who] || who) + ': ' + text, 'say');
  };
  G.harm = function (id, text, pts) {
    G.harms.push({ id: id, text: text, pts: pts, t: G.t });
    G.count['harm_' + id] = (G.count['harm_' + id] || 0) + 1;
  };

  /* ------------------------------------------------------------------ tasks */
  /** A timed job done by the team in the background, e.g. placing an IV. */
  G.task = function (id, label, dur, onDone) {
    if (G.tasks.some(function (t) { return t.id === id; })) return false;
    var node = el('div', 'task'); node.appendChild(el('i')); node.appendChild(el('span', null, label));
    $('#tasks').appendChild(node);
    G.tasks.push({ id: id, label: label, dur: dur, left: dur, onDone: onDone, node: node });
    return true;
  };
  G.busy = function (id) { return G.tasks.some(function (t) { return t.id === id; }); };
  function stepTasks(dt) {
    for (var i = G.tasks.length - 1; i >= 0; i--) {
      var t = G.tasks[i];
      t.left -= dt;
      t.node.firstChild.style.width = Math.min(100, 100 * (1 - t.left / t.dur)) + '%';
      if (t.left <= 0) {
        G.tasks.splice(i, 1); t.node.remove();
        if (t.onDone) t.onDone(G);
      }
    }
  }

  /* ------------------------------------------------------------------ pause */
  function applyPause() {
    var frozen = G.pauseDepth > 0 || !G.running || G.ended;
    if (G.mon) G.mon.setPaused(frozen);
    $('#pauseVeil').hidden = !G.userPaused;
    $('#btnPause').textContent = G.userPaused ? 'Resume' : 'Pause';
  }
  G.hold = function () { G.pauseDepth++; applyPause(); };
  G.release = function () { G.pauseDepth = Math.max(0, G.pauseDepth - 1); applyPause(); };
  function togglePause() {
    if (!G.running || G.ended) return;
    if (G.userPaused) { G.userPaused = false; G.release(); }
    else if (!G.pauseDepth) { G.userPaused = true; G.hold(); }
  }

  /* ----------------------------------------------------------------- dialogs */
  var modal = $('#modal'), card = $('#modalCard');
  function openModal(wide) { card.textContent = ''; card.className = wide ? 'wide' : ''; modal.hidden = false; card.scrollTop = 0; }
  /* Dialogs of the case come one at a time. If two jobs finish together, the second dialog waits here, with the
   * clock already held, until the first is closed. */
  var waiting = [];
  function inTurn(show) {
    G.hold();
    if (!modal.hidden && G.running && !G.ended) waiting.push(show); else show();
  }
  function closeModal() {
    modal.hidden = true; card.textContent = '';
    if (waiting.length) setTimeout(function () { if (modal.hidden && waiting.length) waiting.shift()(); }, 0);   // after any follow-up to the one just closed
  }
  function actions(btns) {
    var row = el('div', 'modal-actions');
    btns.forEach(function (b) {
      var n = el('button', 'btn ' + (b.cls || ''), b.label); n.type = 'button';
      n.addEventListener('click', b.fn); row.appendChild(n);
    });
    return row;
  }

  /** Multiple-choice question. Stops the clock. Resolves true/false. */
  G.ask = function (qid, debrief) {
    var q = C.questions[qid];
    return new Promise(function (resolve) {
      inTurn(function () {
        if (G.answers[qid]) { G.release(); if (waiting.length) closeModal(); resolve(G.answers[qid].correct); return; }
        openModal(false);
        card.appendChild(el('div', 'eyebrow', debrief ? 'Debrief question' : 'Decision point'));
        card.appendChild(el('h1', null, typeof q.stem === 'function' ? q.stem(G, debrief) : q.stem));
        card.appendChild(el('div', 'paused-note', 'The clock is stopped while you answer.'));
        var opts = el('div', 'opts'), buttons = [];
        q.options.forEach(function (o, i) {
          var b = el('button'); b.type = 'button';
          b.appendChild(el('span', 'k', 'ABCD'[i])); b.appendChild(el('span', null, o));
          b.addEventListener('click', function () {
            var ok = i === q.correct;
            G.answers[qid] = { correct: ok, t: G.t, debrief: !!debrief, picked: q.original ? q.original[i] : i };
            buttons.forEach(function (x, j) { x.disabled = true; if (j === q.correct) x.classList.add('right'); });
            if (!ok) b.classList.add('wrong');
            var ex = el('div', 'explain');
            var tag = el('b', ok ? 'ok' : 'no', ok ? 'Correct. ' : 'Not quite. ');
            ex.appendChild(tag); ex.appendChild(document.createTextNode(q.explain));
            card.appendChild(ex);
            card.appendChild(actions([{ label: 'Continue', cls: 'primary', fn: function () { closeModal(); G.release(); resolve(ok); } }]));
          });
          buttons.push(b); opts.appendChild(b);
        });
        card.appendChild(opts);
      });
    });
  };
  /** Pick one of several options (e.g. a volume). Stops the clock. Resolves the option index, or -1 for cancel. */
  G.choose = function (title, text, options) {
    // an easier tier may have the team settle this one, or offer fewer options; the answer keeps its original index
    var cut = (G.spec && G.spec.choices && G.spec.choices[title]) || {};
    var auto = typeof cut.auto === 'function' ? cut.auto(G) : cut.auto;
    if (auto != null) return Promise.resolve(auto);
    // the team has picked the right option and reads it back; the player can still call it off
    if (cut.confirm != null) return G.confirm(title, options[cut.confirm], 'Go ahead', 'Cancel').then(function (ok) { return ok ? cut.confirm : -1; });
    var keep = cut.keep || options.map(function (o, i) { return i; });
    return new Promise(function (resolve) {
      inTurn(function () {
        openModal(false);
        card.appendChild(el('div', 'eyebrow', 'Order'));
        card.appendChild(el('h1', null, title));
        if (text) card.appendChild(el('p', null, text));
        var opts = el('div', 'opts');
        keep.forEach(function (i, n) {
          var b = el('button'); b.type = 'button';
          b.appendChild(el('span', 'k', 'ABCD'[n])); b.appendChild(el('span', null, options[i]));
          b.addEventListener('click', function () { closeModal(); G.release(); resolve(i); });
          opts.appendChild(b);
        });
        card.appendChild(opts);
        card.appendChild(actions([{ label: 'Cancel', fn: function () { closeModal(); G.release(); resolve(-1); } }]));
      });
    });
  };
  G.confirm = function (title, text, yes, no) {
    return new Promise(function (resolve) {
      inTurn(function () {
        openModal(false);
        card.appendChild(el('h1', null, title));
        if (text) card.appendChild(el('p', null, text));
        card.appendChild(actions([
          { label: yes || 'Yes', cls: 'primary', fn: function () { closeModal(); G.release(); resolve(true); } },
          { label: no || 'Cancel', fn: function () { closeModal(); G.release(); resolve(false); } }
        ]));
      });
    });
  };
  G.banner = function (text) { var b = $('#banner'); b.textContent = ''; if (text) { b.appendChild(el('span', null, text)); b.hidden = false; } else b.hidden = true; };

  /* ------------------------------------------------------------- start screens */
  function showIntro() {
    openModal(false);
    card.appendChild(el('div', 'eyebrow', 'Mass casualty incident · school bus crash with fire'));
    card.appendChild(el('h1', null, 'You are the trauma team leader'));
    var p = el('p', null, 'A school bus has hit a barrier at speed and caught fire. Five injured children are on their way to you. Run the primary survey on each one, stop and treat every life threat as you find it, then complete the secondary survey. You have 5 minutes per patient. The child\u2019s condition changes in real time.');
    card.appendChild(p);
    var how = el('ul', 'how');
    [['Click the patient', ' to examine a body region.'],
     ['Drag equipment', ': pick a category at the bottom, then drag an item onto the patient.'],
     ['Use the Orders menu', ' for tests, drugs, calls and where the child goes next.'],
     ['Watch the monitor.', ' Blood pressure cycles every 30 seconds.']].forEach(function (x) {
      var li = el('li'); li.appendChild(el('b', null, x[0])); li.appendChild(document.createTextNode(x[1])); how.appendChild(li);
    });
    card.appendChild(how);
    card.appendChild(actions([{ label: 'Back to the case menu', cls: 'primary', fn: closeModal }]));
  }

  /* ---------------------------------------------- case menu and session summary
   * Results stay for this browser tab, so a reload in the middle of a lecture does not lose them. */
  var KEY = 'trauma-session';
  var session = {};            // case id -> what the summary needs from the last time it was played
  try { session = JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { /* storage not allowed here */ }
  function saveSession() { try { sessionStorage.setItem(KEY, JSON.stringify(session)); } catch (e) { /* kept in memory only */ } }
  function played() { return ORDER.filter(function (id) { return session[id]; }); }
  /** The case menu, on the picture of the title screen. A dialog such as the session summary opens on top of it. */
  function showMenu() {
    G.userPaused = false; $('#pauseVeil').hidden = true;
    waiting = []; closeModal();
    var btns = [];
    if (played().length) {
      btns.push({ label: 'Session summary', main: true, fn: showSummary });
      btns.push({ label: 'Clear results', fn: function () {
        G.confirm('Clear all results?', 'The grades in the menu are removed so a new group can start.', 'Clear', 'Keep').then(function (ok) { if (ok) { session = {}; saveSession(); } showMenu(); });
      } });
    }
    btns.push({ label: 'How to play', fn: showIntro }, { label: 'Title screen', fn: showTitle });
    window.FrontScreen.menu({
      cases: ORDER.map(function (id, i) {
        var got = session[id];
        return { id: id, number: i + 1, who: CASES[id].subtitle, line: CASES[id].boardLine, thumb: 'assets/thumb_' + id + '.jpg', grade: got && got.grade };
      }),
      onPick: loadCase,
      buttons: btns,
      player: Scores.on() ? { name: Scores.name(), buttons: [{ label: 'High scores', main: true, fn: function () { showScores('all'); } }, { label: 'Change player', fn: askPlayer }] } : null
    });
  }
  function showTitle() { window.FrontScreen.title(function () { if (Scores.on() && !Scores.name()) askPlayer(); else showMenu(); }, Scores.on() ? showFeedbackForm : null); }
  function showFeedbackForm() {
    var id = Scores.newId();                  // the same id on a second try, so a comment is kept once
    window.FrontScreen.feedback({ max: 1000, send: function (text) { return Scores.comment(text, id); }, onBack: showTitle });
  }

  /* ---------------------------------------------- username and high scores (js/scores.js); off when no address is set */
  function askPlayer() {
    var old = Scores.name();
    Scores.load().catch(function () { /* only used to warn that a name is taken */ });
    window.FrontScreen.player({
      value: old, max: Scores.MAX, check: Scores.check,
      taken: function (n) { return Scores.tidy(n) !== old && Scores.taken(n); },
      onDone: function (n) {
        if (Scores.tidy(n) !== old) { session = {}; saveSession(); }           // the grades in the menu belong to one player
        Scores.setName(n); showMenu();
      },
      onBack: old ? showMenu : showTitle
    });
  }
  function showScores(tab) {
    G.userPaused = false; $('#pauseVeil').hidden = true; waiting = []; closeModal();
    var latest = null;
    window.FrontScreen.scores({
      tab: tab,
      tabs: [{ id: 'all', label: 'All cases', line: 'Best score in each case, added up. ' + ORDER.length * 100 + ' is perfect. The grade appears once all ' + ORDER.length + ' cases are played.' }].concat(ORDER.map(function (id, i) {
        return { id: id, label: 'Case ' + (i + 1), line: CASES[id].subtitle + '. Best score of each player, out of 100.' };
      })),
      load: function () { return Scores.load().then(function (b) { latest = b; }); },
      rows: function (id) { return Scores.rows(latest, id); },
      buttons: [{ label: 'Case menu', main: true, fn: showMenu }]
    });
  }
  /** Send a finished case to the high scores. Leaves a line for the feedback screen, filled in when the answer comes. */
  function record(S) {
    G.scoreLine = null;
    if (!Scores.on()) return;
    var id = C.id, pts = Scores.counted(S), line = G.scoreLine = el('p', 'hs-line', 'Saving to the high scores\u2026');
    Scores.submit(id, S).then(function (b) {
      var me = Scores.rows(b, id).filter(function (r) { return r.me; })[0], all = Scores.rows(b, id).length;
      if (!me) { line.textContent = 'The high scores could not be reached. This result is kept and sent later.'; return; }
      line.textContent = 'High scores: ' + pts + ' points saved for ' + me.name + (S.capped && pts < S.total ? ' (an arrest caps it at ' + pts + ')' : '') + '. ' +
        (me.score > pts ? 'Your best here is still ' + me.score + ', rank ' : 'That is your best here, rank ') + me.rank + ' of ' + all + '.';
    });
  }

  function showSummary() {
    openModal(true);
    var ids = played(), sum = 0, saved = 0, common = {}, i;
    ids.forEach(function (id) {
      var x = session[id]; sum += x.total; if (!x.arrested) saved++;
      x.missed.forEach(function (m) {
        var c = window.CaseKit.COMMON[m.key], own = (window.TIERS.common[x.tier] || {}).summary;
        if (!c) return;
        if (own && own[m.key]) c = own[m.key];          // a tier may word it without what it left out
        (common[m.key] = common[m.key] || { title: c[0], text: c[1], tags: [] }).tags.push(CASES[id].tag);
      });
    });
    card.appendChild(el('div', 'eyebrow', 'School bus crash · session summary'));
    card.appendChild(el('h1', null, saved === ids.length ? (ids.length === 1 ? 'The child left the bay alive' : 'All ' + ids.length + ' children left the bay alive') : saved + ' of ' + ids.length + ' children left the bay alive'));
    card.appendChild(el('p', null, 'Average score ' + Math.round(sum / ids.length) + ' of 100 over ' + ids.length + (ids.length === 1 ? ' case.' : ' cases.')));
    var tb = el('table', 'tl sum'), hr = el('tr');
    ['Patient', 'Main life threat', 'Grade', 'Score'].concat(session[ids[0]].parts.map(function (p) { return p.name; }), ['Harm']).forEach(function (h) { hr.appendChild(el('th', null, h)); });
    tb.appendChild(hr);
    ids.forEach(function (id) {
      var x = session[id], tr = el('tr');
      tr.appendChild(el('td', null, CASES[id].tag + ', ' + CASES[id].subtitle));
      tr.appendChild(el('td', null, x.diagnosis || CASES[id].diagnosis));
      tr.appendChild(el('td', 'pt-grade g' + x.grade, x.grade));
      tr.appendChild(el('td', 'num', String(x.total)));
      x.parts.forEach(function (p) { tr.appendChild(el('td', 'num', p.pts + ' / ' + p.max)); });
      tr.appendChild(el('td', 'num', x.harmPts ? '\u2212' + x.harmPts : '0'));
      tb.appendChild(tr);
    });
    card.appendChild(tb);
    var cols = el('div', 'fb-cols'), left = el('div'), right = el('div');
    left.appendChild(el('h2', null, 'Seen in more than one case'));
    var again = Object.keys(common).filter(function (k) { return common[k].tags.length > 1; }).sort(function (a, b) { return common[b].tags.length - common[a].tags.length; }).slice(0, 4);
    again.forEach(function (k) {
      var d = el('div', 'teach'); d.appendChild(el('h3', null, common[k].title + ' (' + common[k].tags.join(', ') + ')')); d.appendChild(el('p', null, common[k].text)); left.appendChild(d);
    });
    if (!again.length) left.appendChild(el('p', null, ids.length > 1 ? 'No step was missed in more than one case.' : 'Play another case to compare.'));
    right.appendChild(el('h2', null, 'One lesson from each patient'));
    var ol = el('ol', 'top3');
    for (i = 0; i < ids.length; i++) ol.appendChild(el('li', null, session[ids[i]].lesson || CASES[ids[i]].lesson));
    right.appendChild(ol);
    cols.appendChild(left); cols.appendChild(right); card.appendChild(cols);
    card.appendChild(actions([{ label: 'Back to the case menu', cls: 'primary', fn: showMenu }]));
  }

  function showHandover() {
    if (G.mon) G.mon.enableAudio();       // user gesture: allows monitor sound later
    openModal(false);
    card.appendChild(el('div', 'eyebrow', C.tag + ' · paramedic handover'));
    card.appendChild(el('h1', null, C.patientLine));
    card.appendChild(el('p', 'quote', '\u201c' + C.handover + '\u201d'));
    var row = el('div', 'vitals-row');
    C.arrivalVitals.forEach(function (v) { var d = el('div', null, v[0]); d.appendChild(el('b', null, v[1])); row.appendChild(d); });
    card.appendChild(row);
    card.appendChild(el('p', null, 'The clock starts when you take over.'));
    card.appendChild(actions([{ label: 'Take over care', cls: 'primary', fn: function () { closeModal(); start(); } }, { label: 'Case menu', fn: showMenu }]));
  }

  /* -------------------------------------------------------------- game loop */
  function start() {
    G.running = true; G.t = 0; applyPause();
    G.log('You take over care.', '');
    if (C.onStart) C.onStart(G);
    last = performance.now();
  }
  var last = 0, STEP = 0.1;
  function step(dt) {             // advance the case by dt seconds of case time
    G.t += dt;
    C.tick(G, dt);
    if (!G.ended) stepTasks(dt);          // nothing finishes, and no dialog opens, once the case is over
  }
  function refreshUi() {
    var left = Math.max(0, C.duration - G.t);
    $('#clock').textContent = fmt(Math.ceil(left));
    $('#clockBox').classList.toggle('low', left <= 30);
    if (G.mon) G.mon.setClock(G.t);
    var box = $('#bubbles');
    for (var i = box.children.length - 1; i >= 0; i--) if (+box.children[i].dataset.until < G.t) box.removeChild(box.children[i]);
    if (findingTimer && G.t > findingTimer) { $('#finding').hidden = true; $('#inset').hidden = true; findingTimer = 0; }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.25, (now - last) / 1000); last = now;
    play(dt);
    // he keeps breathing and blinking while a question holds the clock, but not while the presenter has paused
    if (G.anim && !G.ended && !G.userPaused) {
      G.anim.setDrive(G.mon && G.running && !G.pauseDepth ? G.mon.respPosition() : null);     // chest and Resp trace in step
      G.anim.advance(Math.max(0, dt));
    }
  }
  function play(dt) {
    if (!G.running || G.ended || G.pauseDepth) return;
    var acc = dt;
    while (acc > 1e-6 && !G.ended && !G.pauseDepth) { var d = Math.min(STEP, acc); step(d); acc -= d; }
    refreshUi();
    if (!G.ended && G.t >= C.duration) G.end('time');
  }
  /** Test hook: run the case forward without real time. */
  G.advance = function (sec) {
    var acc = sec;
    if (G.anim) G.anim.setDrive(null);
    while (acc > 1e-6 && !G.ended && !G.pauseDepth) { var d = Math.min(STEP, acc); step(d); acc -= d; if (G.anim) G.anim.advance(d, true); }
    if (G.anim) G.anim.render();
    if (G.mon) G.mon.advance(sec - acc);
    refreshUi();
    if (!G.ended && G.t >= C.duration) G.end('time');
  };

  /* ------------------------------------------------------------ end and feedback */
  G.end = function (reason) {
    if (G.ended) return;
    G.ended = true; G.endReason = reason; G.endTime = G.t;
    waiting = [];
    closeCtx(); applyPause();
    if (G.mon) G.mon.setMuted(true);
    var pending = C.questionOrder.filter(function (q) { return !G.answers[q]; });
    var i = 0;
    function next() {
      if (i < pending.length) { G.ask(pending[i++], true).then(next); return; }
      showDebrief();
    }
    var lead = C.endLine(G, reason);
    openModal(false);
    card.appendChild(el('div', 'eyebrow', 'Case over'));
    card.appendChild(el('h1', null, lead.title));
    card.appendChild(el('p', null, lead.text));
    card.appendChild(actions([{ label: pending.length ? 'Answer ' + pending.length + ' debrief question' + (pending.length > 1 ? 's' : '') : 'See feedback', cls: 'primary', fn: function () { closeModal(); next(); } }]));
  };

  /* The case is scored once, here. The debrief screen is for the room; the grade and teaching follow it. */
  function showDebrief() {
    var S = C.score(G);
    G.lastScore = S;
    session[C.id] = {
      tier: G.tier, diagnosis: C.diagnosis, lesson: C.lesson, grade: S.grade, total: S.total, harmPts: S.harmPts, parts: S.parts, arrested: G.has('arrest'),
      missed: (S.missed || S.teach).filter(function (t) { return !t.harm; }).map(function (t) { return { key: t.key, title: t.title, text: t.text }; })
    };
    saveSession();
    record(S);

    openModal(true); card.className = 'wide debrief';
    card.appendChild(el('div', 'eyebrow', C.tag));
    card.appendChild(el('h1', null, 'Debrief'));
    var rows = window.Tiers.debrief(G, S);
    var caught = rows.filter(function (r) { return r.status === 'ok'; });
    var other = rows.filter(function (r) { return r.status !== 'ok'; });
    var cols = el('div', 'db-cols');
    [[caught, 'Caught', 'ok', other], [other, 'Missed or late', 'miss', caught]].forEach(function (c) {
      var col = el('div', 'db-col ' + c[2]), list = el('ul');
      // a long column beside a short one takes two thirds of the width and lists in two
      if (c[0].length > 14 && c[3].length <= 8) col.classList.add('two');
      col.appendChild(el('h2', null, c[1] + ' (' + c[0].length + ')'));
      c[0].forEach(function (r) {
        var li = el('li', r.status), time = r.actual === '\u2014' ? '' : r.actual;
        li.appendChild(el('span', 'db-label', r.label));
        var target = r.target ? ', target ' + r.target : '';
        if (r.status === 'late') time = 'Late: ' + time + target;
        if (r.status === 'miss') time = 'Missed' + target;
        li.appendChild(el('span', 'db-time', time));
        list.appendChild(li);
      });
      if (!c[0].length) list.appendChild(el('li', 'none', 'Nothing'));
      col.appendChild(list); cols.appendChild(col);
    });
    card.appendChild(cols);
    card.appendChild(actions([{ label: 'Grade and full feedback', cls: 'primary', fn: function () { showFeedback(S); } }]));
    // shrink the rows until the whole screen fits without scrolling
    for (var size = 27; size > 17 && card.scrollHeight > card.clientHeight; size--) cols.style.fontSize = (size - 1) + 'px';
  }

  function showFeedback(S) {
    openModal(true);
    var top = el('div', 'fb-top');
    var g = el('div', 'grade g' + S.grade);
    g.appendChild(el('div', 'letter', S.grade));
    g.appendChild(el('div', 'pts', S.total + ' of 100'));
    top.appendChild(g);
    var right = el('div');
    right.appendChild(el('div', 'eyebrow', C.tag + ' · feedback'));
    right.appendChild(el('p', 'fb-outcome', S.outcome));
    if (G.scoreLine) right.appendChild(G.scoreLine);
    var bars = el('div', 'bars');
    S.parts.forEach(function (p) {
      bars.appendChild(el('div', null, p.name));
      var bar = el('div', 'bar'); var fill = el('i'); fill.style.width = (100 * p.pts / p.max) + '%'; bar.appendChild(fill); bars.appendChild(bar);
      bars.appendChild(el('div', 'n', p.pts + ' / ' + p.max));
    });
    if (S.harmPts) {
      bars.appendChild(el('div', 'neg', 'Harmful actions'));
      bars.appendChild(el('div'));
      bars.appendChild(el('div', 'n neg', '\u2212' + S.harmPts));
    }
    right.appendChild(bars);
    top.appendChild(right);
    card.appendChild(top);

    var cols = el('div', 'fb-cols');
    var left = el('div');
    left.appendChild(el('h2', null, 'What you did against what was expected'));
    var tb = el('table', 'tl');
    var hr = el('tr'); ['Critical action', 'Expected by', 'You', ''].forEach(function (h) { hr.appendChild(el('th', null, h)); }); tb.appendChild(hr);
    S.timeline.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', null, r.label));
      tr.appendChild(el('td', 'num', r.target));
      tr.appendChild(el('td', 'num', r.actual));
      var td = el('td'); td.appendChild(el('span', 'pill ' + r.status, r.status === 'ok' ? 'On time' : r.status === 'late' ? 'Late' : 'Missed')); tr.appendChild(td);
      tb.appendChild(tr);
    });
    left.appendChild(tb);
    if (S.notes.length) {
      left.appendChild(el('h2', null, 'Survey notes'));
      var ul = el('ol', 'top3'); ul.style.listStyle = 'disc';
      S.notes.forEach(function (n) { ul.appendChild(el('li', null, n)); });
      left.appendChild(ul);
    }
    cols.appendChild(left);

    var rightCol = el('div');
    rightCol.appendChild(el('h2', null, S.teach.length ? 'Missed or late: the teaching' : 'Nothing critical was missed'));
    S.teach.forEach(function (t) {
      var d = el('div', 'teach' + (t.harm ? ' harm' : ''));
      d.appendChild(el('h3', null, t.title)); d.appendChild(el('p', null, t.text)); rightCol.appendChild(d);
    });
    rightCol.appendChild(el('h2', null, 'Three points for the room'));
    var ol = el('ol', 'top3'); S.top3.forEach(function (x) { ol.appendChild(el('li', null, x)); }); rightCol.appendChild(ol);
    cols.appendChild(rightCol);
    card.appendChild(cols);
    card.appendChild(el('p', 'src', C.sources));
    var btns = [{ label: 'Next patient', cls: 'primary', fn: showMenu }, { label: 'Session summary', fn: showSummary }, { label: 'Play this case again', fn: function () { loadCase(C.id); } }];
    if (Scores.on()) btns.splice(1, 0, { label: 'High scores', fn: function () { showScores(C.id); } });
    card.appendChild(actions(btns));
  }

  /* --------------------------------------------------------------- controls */
  $('#btnPause').addEventListener('click', togglePause);
  $('#btnMute').addEventListener('click', function () {
    G.muted = !G.muted; if (G.mon) G.mon.setMuted(G.muted);
    this.textContent = G.muted ? 'Unmute' : 'Mute';
  });
  $('#btnEnd').addEventListener('click', function () {
    if (!G.running || G.ended || G.pauseDepth) return;
    G.confirm('End the case now?', 'The case stops and the feedback screen opens.', 'End case', 'Keep playing').then(function (ok) { if (ok) G.end('presenter'); });
  });
  $('#btnRestart').addEventListener('click', function () { if (C) leave('Restart this case?', 'Restart', function () { loadCase(C.id); }); });
  $('#btnBoard').addEventListener('click', function () { if (C) leave('Leave this patient?', 'Case menu', showMenu); });
  /* Leaving a case that is being played asks first. A question on screen has to be answered before that. */
  function leave(title, yes, go) {
    if (!G.running || G.ended) { if (modal.hidden) go(); return; }
    if (G.userPaused) togglePause();
    if (G.pauseDepth) return;
    G.confirm(title, 'Progress in this case is lost.', yes, 'Keep playing').then(function (ok) { if (ok) { G.running = false; applyPause(); go(); } });
  }
  $('#btnFull').addEventListener('click', function () {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
    } catch (e) { /* not allowed in this frame */ }
  });
  window.addEventListener('keydown', function (ev) {
    if (ev.code === 'Space' && modal.hidden && !window.FrontScreen.shown()) { ev.preventDefault(); togglePause(); }
    if (ev.code === 'Escape') closeCtx();
  });

  /* ----------------------------------------------------------- loading a patient */
  /** Put a patient in the bay: everything on the stage is cleared and built again from the case's files. */
  function loadCase(id) {
    if (G.mon) G.mon.destroy();
    if (G.anim) G.anim.destroy();
    window.FrontScreen.hide();
    resetState();
    var level = G.tier = window.TIERS.play; G.spec = window.Tiers.spec(id, level);
    waiting = []; drag = null; findingTimer = 0; layerEls = {}; polyEls = {}; orderBtns = {};
    ['#scene', '#hotspots', '#tray', '#orders', '#tasks', '#log', '#bubbles', '#monitor'].forEach(function (q) { $(q).textContent = ''; });
    ['#finding', '#inset', '#ghost', '#banner', '#pauseVeil'].forEach(function (q) { $(q).hidden = true; });
    closeCtx(); setHint('');
    C = G.C = window.Tiers.apply(id, level); M = G.M = window.MANIFESTS[id];
    // questions this tier never asks count as already answered, so the case carries on as after a right answer
    Object.keys((G.spec && G.spec.questions) || {}).forEach(function (q) {
      if (G.spec.questions[q] === 'skip') G.answers[q] = { correct: true, skipped: true, t: 0 };
    });
    $('#caseTag').textContent = C.tag;
    $('#caseName').textContent = C.title;
    $('#caseSub').textContent = C.subtitle;
    $('#clock').textContent = fmt(C.duration);
    $('#clockBox').classList.remove('low');
    buildScene(); buildHotspots(); buildTray(); buildOrders();
    G.mon = new window.TraumaMonitor($('#monitor'), { width: 580, height: 520, bed: 'TRAUMA 1', patient: C.monitorLabel });
    G.mon.setMuted(G.muted);
    C.init(G);
    G.mon.advance(20);          // let the monitor settle so numbers and a first blood pressure are on screen
    applyPause();
    showHandover();
  }
  G.load = loadCase;

  /* The room is on screen from the start, before any patient is chosen. */
  (function boot() {
    var bg = el('img', 'on'); bg.src = 'assets/bay_bg.jpg'; bg.alt = ''; $('#scene').appendChild(bg);
    showTitle();
    requestAnimationFrame(frame);
  })();
})();
