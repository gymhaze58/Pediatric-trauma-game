/* Case 1 on the easy and medium tiers. Only data for this case goes here; the keys are listed in js/tiers.js
 * and spec/TIERS.md. Hard is js/case1.js as written and has no entry.
 *
 * Case 1 has its own older scoring, so each tier here returns a whole K.score rubric. The row names, timing
 * targets, notes and outcome are the ones hard's C.score uses.
 */
window.TIERS.case1 = (function () {
  'use strict';

  var LETTERS = ['A', 'B', 'C', 'D', 'E'];
  var REGIONS = [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'],
    ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left hand'], ['back', 'back (log roll)']];
  // hard's list for the three points, with its "x comes before A" under the shared scoring's 'stop' key
  var PRIORITY = ['control', 'tq', 'stop', 'blood', 'access', 'dispo', 'reassess', 'order', 'secondary'];
  var CORE = [
    'xABCDE: control exsanguinating external bleeding before the airway. Pressure, then a tourniquet above the wound.',
    'In a child, a normal blood pressure does not rule out shock. Heart rate, capillary refill and mental state change first.'
  ];

  function outcome(G, K) {
    var s = G.state, tTq = G.when('tq');
    if (G.has('arrest')) return 'The child arrested at ' + K.fmt(s.arrestAt) + ' from uncontrolled bleeding.';
    if (!s.tq) return 'The arterial bleeding was never controlled with a tourniquet. He left the bay with a blood volume deficit of about ' + Math.round(s.eff) + '%.';
    if (s.eff < 15) return 'Bleeding controlled at ' + K.fmt(tTq) + ' and volume restored with blood. He left the bay with a heart rate of ' + Math.round(s.v.hr) + ' and a blood pressure of ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + '.';
    return 'Bleeding controlled at ' + K.fmt(tTq) + ', but he was still in shock when the case ended: heart rate ' + Math.round(s.v.hr) + ', capillary refill ' + s.v.crt + ' seconds.';
  }

  /* The critical rows. pts maps a row to the tier's points; a row the tier leaves out is not asked. Part points
   * for a late step keep hard's proportion, rounded to the nearest half. */
  function critical(G, pts) {
    var W = function (id) { return G.when(id); }, s = G.state;
    function half(x) { return Math.round(x * 2) / 2; }
    // steps: [time limit, hard's points]; the first is hard's full marks
    function row(key, label, target, t, steps, teach) {
      if (!pts[key]) return null;
      var tiers = steps.map(function (x, i) { return [x[0], i ? half(x[1] * pts[key] / steps[0][1]) : pts[key]]; });
      return { label: label, target: target, t: t, tiers: tiers, key: teach === undefined ? key : teach };
    }
    var ever = Infinity;
    return [
      row('control', 'Direct pressure or tourniquet on the wound', '0:15', Math.min(W('pressure'), W('tq')), [[15, 8], [30, 4], [ever, 2]]),
      row('tq', 'Tourniquet above the wound', '1:00', W('tq'), [[60, 10], [120, 6], [ever, 3]]),
      row('tq_time', 'Tourniquet time noted', 'after tourniquet', W('tq_time'), [[ever, 2]], G.has('tq') ? 'tq_time' : null),
      row('o2', 'Oxygen', '2:00', W('o2'), [[120, 3], [ever, 2]]),
      row('access', 'IV or IO access', '2:00', W('access'), [[120, 5], [ever, 3]]),
      // as on hard, a second crystalloid bolus means the blood can no longer earn full marks
      row('blood', 'Blood 10 mL/kg', '3:00', W('blood'), [[s.crystBoluses >= 2 ? -1 : 180, 8], [ever, 6]]),
      row('txa', 'Tranexamic acid', 'before leaving', W('txa'), [[ever, 3]]),
      row('cross', 'Type and crossmatch', 'before leaving', W('cross'), [[ever, 2]]),
      row('surgeon', 'Surgeon called', 'before leaving', W('surgeon'), [[ever, 2]]),
      row('blanket', 'Warm blanket', 'before leaving', W('blanket'), [[ever, 1]])
    ].filter(Boolean);
  }

  /** What both tiers grade the same way. */
  function rubric(G, K, own) {
    var H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    var control = Math.min(W('pressure'), W('tq'));
    var first = Math.min.apply(null, LETTERS.map(function (l) { return W('cat_' + l); }));
    var notes = [];
    if (H('tq_wrong')) notes.push('The first tourniquet was placed in the wrong position and did not stop the bleeding.');
    var teach = { stop: G.C.teach.xfirst };
    Object.keys(own.teach || {}).forEach(function (k) { teach[k] = own.teach[k]; });
    return {
      critical: critical(G, own.points),
      stop: { ok: control < Infinity && control <= first, note: 'You assessed other things before controlling the arterial bleeding.' },
      reassess: [H('reassess_wound'), H('reassess_circ')],
      treated: W('tq'),
      regions: REGIONS,
      adjuncts: own.adjuncts,
      questions: own.questions,
      notes: notes,
      teach: teach,
      priority: PRIORITY,
      core: CORE.concat(own.core),
      outcome: outcome(G, K)
    };
  }
  function toOr(G) { return G.has('dispo_or') && G.state.tq; }

  var easy = {
    props: {
      // hard's source note, without the sentence about a drug this tier does not have
      sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarised by Ramasamy (Injury 2026), with pediatric points from the Pediatric Traumatic Hemorrhagic Shock Consensus Conference (Russell et al., J Trauma Acute Care Surg 2023) and Abady et al. (Int J Emerg Med 2026). Doses were approved by the course physician. This is a teaching simulation, not a clinical protocol.',
      // once blood is running the team gives tranexamic acid as well, and says so
      tick: function (G, dt) {
        window.CASES.case1.tick(G, dt);
        var s = G.state;
        if (G.has('blood') && !s.teamTxa) {
          s.teamTxa = true;
          G.task('txa_team', 'Tranexamic acid', 8, function () { if (!s.arrest) G.act('txa'); });
        }
      }
    },
    questions: { tq_site: { keep: [0, 1, 2] }, after_bolus: 'skip', txa: 'skip' },
    harm: { ct: 15, airway_early: 10 },
    // The team writes the tourniquet time. The tray calls the case's own tourniquet action directly, so this
    // watches for the tourniquet in the picture, and speaks after the case has said it is on.
    show: function (G, files) {
      if (G.state && G.state.tq && !G.has('tq_time')) {
        G.mark('tq_time');
        var at = G.state.tqAt;
        Promise.resolve().then(function () { G.say('nurse', 'Tourniquet time written on the strap: applied at ' + G.C.kit.fmt(at) + '.'); });
      }
      return files;
    },
    score: function (G, q, K) {
      return rubric(G, K, {
        points: { control: 10, tq: 12, o2: 4, access: 6, blood: 8, surgeon: 3, blanket: 2 },
        adjuncts: [[toOr(G), 10, 'dispo']],
        questions: { tq_site: 10 },
        teach: { blood: ['Give blood early', 'A child in shock from blood loss needs blood. Give 10 mL/kg through a warmer, then check for signs of shock again.'] },
        core: ['A child in shock from blood loss needs blood. Give it warm, 10 mL/kg at a time.']
      });
    }
  };

  var medium = {
    choices: { 'Crystalloid bolus': { auto: 0 } },          // 300 mL, 10 mL/kg
    questions: { txa: 'skip' },
    find: { id: 'sec_larm', label: 'Checked the hand below the tourniquet' },
    score: function (G, q, K) {
      return rubric(G, K, {
        points: { control: 7, tq: 9, tq_time: 2, o2: 3, access: 5, blood: 8, txa: 3, cross: 2, surgeon: 4, blanket: 2 },
        adjuncts: [[toOr(G), 6, 'dispo'], [G.has('gas'), 2, 'gas'], [G.has('fast') || G.has('cxr'), 2, null]],
        questions: { tq_site: 5, after_bolus: 5 },
        teach: { blood: ['Blood, not more saline', 'For a child over 20 kg, one crystalloid bolus is acceptable. If the child is still not stable, give blood at 10 mL/kg. The pediatric consensus is to prioritize blood products over crystalloid.'] },
        core: ['One crystalloid bolus at most, then blood at 10 mL/kg. Give tranexamic acid within 3 hours.']
      });
    }
  };

  return { easy: easy, medium: medium };
})();
