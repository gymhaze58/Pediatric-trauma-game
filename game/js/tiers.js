/* Difficulty tiers: easy, medium and hard. The contract is spec/TIERS.md.
 *
 * This file holds what every case shares. What one case changes on one tier lives in js/tiers/caseN.js as
 * window.TIERS.caseN = { easy: {...}, medium: {...} }. Hard has no entry: it is the case file as written.
 * Loaded after the case files and before game.js.
 *
 * Keys a tier spec may set (all optional): props, init, show, actions, choices, questions, harm, score, find.
 */
window.TIERS = {
  names: { easy: 'Easy', medium: 'Medium', hard: 'Hard' },
  players: { easy: 'Medical students', medium: 'Pediatric residents', hard: 'Senior residents and attendings' },
  // equipment and orders a tier shows, in the order they appear. Every case shows the same list.
  common: {
    easy: {
      tools: ['stethoscope', 'penlight', 'us_probe', 'nrb_mask', 'suction', 'bvm', 'video_laryngoscope', 'gauze', 'tourniquet', 'stapler',
        'iv_kit', 'io_driver', 'blood_bag', 'hypertonic', 'decompression_needle', 'chest_tube', 'shears', 'burn_sheet', 'blanket'],
      orders: ['scan', 'expose', 'back', 'sample', 'gas', 'fast', 'cxr', 'fentanyl', 'rsi', 'surgeon', 'neurosurgeon', 'burn_center',
        'dispo_ct', 'dispo_or', 'dispo_picu'],
      // wording for the session summary where the shared text names something this tier does not offer
      summary: { blood: ['Give blood early', 'A child in hemorrhagic shock needs blood. Give 10 mL/kg through a warmer, then look for signs of shock again.'] }
    },
    medium: {
      tools: ['stethoscope', 'penlight', 'us_probe', 'nrb_mask', 'suction', 'jaw_thrust', 'bvm', 'video_laryngoscope', 'gauze', 'tourniquet',
        'pelvic_binder', 'stapler', 'iv_kit', 'io_driver', 'saline_bag', 'blood_bag', 'txa_syringe', 'hypertonic', 'decompression_needle',
        'chest_tube', 'cric_needle', 'shears', 'c_collar', 'burn_sheet', 'blanket'],
      orders: ['scan', 'expose', 'back', 'sample', 'gas', 'cohb', 'cross', 'glucose', 'fast', 'cxr', 'fentanyl', 'rsi', 'capno', 'burn_fluids',
        'head_up', 'mtp', 'anesthesia', 'surgeon', 'neurosurgeon', 'burn_center', 'dispo_ct', 'dispo_or', 'dispo_picu', 'dispo_burn'],
      extra: { case1: ['tq_time'] }          // orders one case needs on top of the shared list
    }
  }
};

window.Tiers = (function () {
  'use strict';

  var T = window.TIERS;

  /** The tier spec of a case, or null on hard. */
  function spec(id, tier) {
    if (tier === 'hard' || !T.common[tier]) return null;
    return (T[id] && T[id][tier]) || {};
  }

  /* ------------------------------------------------- easy: secondary survey in five areas */
  var BUNDLES = {
    sec_headneck: { ids: ['sec_head', 'sec_neck'], title: 'Head and neck', label: 'Examine the head and neck' },
    sec_abdopelvis: { ids: ['sec_abdo', 'sec_pelvis'], title: 'Abdomen and pelvis', label: 'Examine the abdomen and pelvis' },
    sec_limbs: { ids: ['sec_larm', 'sec_rarm', 'sec_legs'], title: 'Arms and legs', label: 'Examine the arms and legs' }
  };
  var LIMB = /_(arm|hand|leg)$/;

  /** Run several examinations as one: each records itself as usual, and their findings share one card. */
  function bundle(G, ids, title) {
    var real = G.finding, parts = [], pic = null;
    G.finding = function (t, text, opts) {
      if (!parts.some(function (p) { return p.title === t && p.text === text; })) parts.push({ title: t, text: text });
      if (!pic && opts && opts.img) pic = opts;
    };
    try { ids.forEach(function (id) { G.act(id); }); } finally { G.finding = real; }
    if (!parts.length) return;
    var text = parts.map(function (p) { return p.title + ': ' + p.text; }).join('\n');
    G.finding(title, text, { img: pic ? pic.img : null, cap: pic ? pic.cap : null, long: true });
  }

  /** The region menus of a case with the secondary survey grouped. */
  function easyRegions(base) {
    var circ = null, out = {};
    Object.keys(base).forEach(function (r) { base[r].items.forEach(function (it) { if (it.id === 'circ' && !circ) circ = it; }); });
    Object.keys(base).forEach(function (r) {
      var items = [];
      base[r].items.forEach(function (it) {
        var key = Object.keys(BUNDLES).filter(function (k) { return BUNDLES[k].ids.indexOf(it.id) >= 0; })[0];
        var next = key ? { id: key, label: BUNDLES[key].label } : it;
        if (!items.some(function (x) { return x.id === next.id; })) items.push(next);
      });
      if (LIMB.test(r) && circ) items = [circ].concat(items.filter(function (x) { return x.id !== 'circ'; }));
      out[r] = { label: base[r].label, items: items };
    });
    return out;
  }

  /* ------------------------------------------------------------------ one case on one tier */
  function cutQuestion(q, keep, name) {
    if (keep.indexOf(q.correct) < 0) throw new Error(name + ': keep must hold the correct option');
    var o = Object.assign({}, q);
    o.options = keep.map(function (i) { return q.options[i]; });
    o.correct = keep.indexOf(q.correct);
    o.original = keep;
    return o;
  }

  /** The case as this tier plays it. Hard gets the case object itself, untouched. */
  function apply(id, tier) {
    var base = window.CASES[id], s = spec(id, tier);
    if (!s) return base;
    var common = T.common[tier], C = Object.create(base);

    C.tray = common.tools.map(function (name) {
      return base.tray.filter(function (t) { return t.sprite === name; })[0];
    }).filter(Boolean);
    C.trayGroups = (base.trayGroups || []).filter(function (g) { return C.tray.some(function (t) { return t.group === g.id; }); });
    var wanted = common.orders.concat((common.extra && common.extra[id]) || []);
    C.orders = base.orders.map(function (g) {
      var items = g.items.filter(function (it) { return wanted.indexOf(it.id) >= 0; });
      items.sort(function (a, b) { return wanted.indexOf(a.id) - wanted.indexOf(b.id); });
      return { title: g.title, items: items };
    }).filter(function (g) { return g.items.length; });

    C.actions = Object.create(base.actions);
    if (tier === 'easy') {
      C.regions = easyRegions(base.regions);
      Object.keys(BUNDLES).forEach(function (k) {
        C.actions[k] = function (G) { bundle(G, BUNDLES[k].ids, BUNDLES[k].title); };
      });
    }
    Object.keys(s.actions || {}).forEach(function (a) {
      var under = C.actions[a];
      C.actions[a] = function (G) { s.actions[a](G, under); };
    });

    C.questions = Object.create(base.questions);
    var asked = s.questions || {};
    Object.keys(asked).forEach(function (q) {
      if (!base.questions[q]) throw new Error(id + ': no question ' + q);
      if (asked[q] !== 'skip') C.questions[q] = cutQuestion(base.questions[q], asked[q].keep, id + ' ' + q);
    });
    C.questionOrder = base.questionOrder.filter(function (q) { return asked[q] !== 'skip'; });

    Object.assign(C, s.props || {});
    C.init = function (G) {
      base.init(G);
      if (s.init) { s.init(G); G.refreshLayers(); }
    };
    // case 1 has its own older scoring (it sets harmText); a tier rubric replaces it with the shared one
    C.score = function (G) {
      return s.score && base.harmText ? base.kit.score(G, {}) : base.score(G);
    };
    return C;
  }

  /* --------------------------------------------------------------------- scoring */
  function half(x) { return Math.round(x * 2) / 2; }

  /** Hard's critical rows by label, in the order given, with each row worth the tier's points. */
  function pick(critical, list) {
    return list.map(function (p) {
      var row = critical.filter(function (c) { return c.label === p[0]; })[0];
      if (!row) throw new Error('Tiers.pick: no critical row "' + p[0] + '"');
      var full = row.tiers[0][1];
      var tiers = row.tiers.map(function (t, i) { return [t[0], i ? Math.max(0.5, half(t[1] * p[1] / full)) : p[1]]; });
      return Object.assign({}, row, { tiers: tiers });
    });
  }

  /** Throws unless a rubric adds up: 45 critical, 10 adjuncts, 10 questions, none of them a skipped question. */
  function check(q, s) {
    function total(name, got, want) { if (Math.abs(got - want) > 1e-6) throw new Error(name + ' adds up to ' + got + ', not ' + want); }
    total('critical', q.critical.reduce(function (a, c) { return a + c.tiers[0][1]; }, 0), 45);
    total('adjuncts', q.adjuncts.reduce(function (a, c) { return a + c[1]; }, 0), 10);
    total('questions', Object.keys(q.questions).reduce(function (a, k) { return a + q.questions[k]; }, 0), 10);
    Object.keys(q.questions).forEach(function (k) {
      if (s && s.questions && s.questions[k] === 'skip') throw new Error('rubric scores the skipped question ' + k);
    });
  }

  /** Called at the top of K.score on easy and medium: the tier's rubric, then the tier's harm points. */
  function hook(G, q, K, C) {
    var s = G.spec;
    function byId(table, id) { return table && (id in table ? table[id] : table[id.replace(/_\d+$/, '')]); }   // cryst_2 reads cryst
    if (s.score) {
      q = s.score(G, q, K);
      q.teach = Object.assign({}, C.teach, q.teach);
      q.harm = Object.assign({}, q.harm);
      G.harms.forEach(function (h) { if (!q.harm[h.id] && byId(C.harmText, h.id)) q.harm[h.id] = byId(C.harmText, h.id); });
      try { check(q, s); } catch (e) { console.error(C.id + ' ' + G.tier + ': ' + e.message); }        // tests fail on this
    }
    if (s.harm) {
      G.harms = G.harms.filter(function (h) { return byId(s.harm, h.id) != null; });
      G.harms.forEach(function (h) { h.pts = byId(s.harm, h.id); });
    }
    return q;
  }

  /* --------------------------------------------------------------------- debrief */
  /** Rows for the debrief screen: {label, status: 'ok'|'late'|'miss', target, actual}. Changes no score. */
  function debrief(G, S) {
    var id = G.C.id, missed = (S.missed || S.teach).map(function (t) { return t.key; });
    var rows = S.timeline.map(function (r) { return { label: r.label, status: r.status, target: r.target, actual: r.actual }; });
    function has(k) { return missed.indexOf(k) >= 0; }
    function last(ids) {
      var t = ids.map(function (x) { return G.when(x); }).filter(function (x) { return x < Infinity; });
      return t.length ? G.fmt(Math.max.apply(null, t)) : '';
    }
    function add(label, ok, at) { rows.push({ label: label, status: ok ? 'ok' : 'miss', target: '', actual: ok ? at || '' : '' }); }
    add('Primary survey in order', !has('order'), last(['cat_x', 'cat_A', 'cat_B', 'cat_C', 'cat_D', 'cat_E']));
    add('Stopped to treat the life threat', !has('stop') && !has('xfirst'));
    if (G.tier !== 'easy') {
      add('Reassessed after treatment', !has('reassess'));
      add('Head-to-toe survey and SAMPLE history complete', !has('secondary'),
        last(['sample', 'back', 'sec_head', 'sec_neck', 'sec_chest', 'sec_abdo', 'sec_pelvis', 'sec_legs', 'sec_larm', 'sec_rarm']));
      var find = (T[id] && T[id].medium && T[id].medium.find) || null;       // hard shows the same finding as medium
      if (find) add(find.label, G.has(find.id), last([find.id]));
    }
    add('Right destination', !has('dispo'), last(['dispo']));
    return rows;
  }

  return { spec: spec, apply: apply, pick: pick, check: check, hook: hook, bundle: bundle, debrief: debrief };
})();
