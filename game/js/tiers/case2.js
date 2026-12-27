/* Case 2 on the easy and medium tiers. Only data for this case goes here; the keys are listed in js/tiers.js
 * and spec/TIERS.md. Hard is js/case2.js as written and has no entry.
 */
window.TIERS.case2 = (function () {
  'use strict';

  var CLOSED = 210;          // seconds of swelling at which the airway is shut (as in js/case2.js)

  /* What both tiers read the same way. */
  var SHEETS = ['Cover burns with clean dry sheets', 'Clean dry sheets ease pain and hold heat. They help keep a small child warm.'];
  var TUBE_LINE = 'Hoarseness, stridor and soot: call for the tube now, while it still fits.';

  function teach(q, more) { q.teach = Object.assign({}, q.teach, { sheets: SHEETS }, more); }
  // intensive care, or a burn center transfer that was arranged, with the airway secured
  function placed(G) {
    return (G.has('dispo_picu') || (G.has('dispo_burn') && G.has('burn_center'))) && !!(G.state.tube || G.state.cric);
  }

  /* ------------------------------------------------------------------ easy */
  var easy = {
    choices: {
      'Rapid sequence intubation': { confirm: 1 },
      'The tube is in': { auto: 2 }
    },
    questions: { predict: { keep: [1, 2, 3] }, spo2: 'skip' },
    harm: { ct: 15, unsafe: 15 },
    props: {
      // This tier has no needle cricothyroidotomy to pick up, so the team does it once a tube has failed to pass.
      tick: function (G, dt) {
        window.CASES.case2.tick(G, dt);
        var s = G.state;
        if (G.has('tube_failed') && !s.cric && !s.tube && !s.arrest && s.swell >= CLOSED && !G.busy('cric')) G.act('cric');
      }
    },
    actions: {
      // the hard line asks for a test this tier does not have
      burn_center: function (G) {
        var s = G.state;
        if (!G.mark('burn_center')) { G.say('burn', 'We have a bed ready for her.'); return; }
        G.say('burn', s.tube || s.cric ? 'We\u2019ll take her. Keep her warm and use clean dry sheets only.' : 'We\u2019ll take her. With stridor she needs a tube before she goes anywhere.');
      }
    },
    score: function (G, q, K) {
      var s = G.state;
      q.critical = window.Tiers.pick(q.critical, [
        ['Called for intubation', 14], ['Airway secured', 12], ['Burning clothes and jewelry off', 7],
        ['Burns covered with clean dry sheets', 4], ['Kept warm', 3], ['Burn center called', 5]
      ]);
      q.adjuncts = [[placed(G), 10, 'dispo']];
      q.questions = { predict: 10 };
      teach(q);
      q.priority = ['early', 'stop', 'clothes', 'sheets', 'blanket', 'burn_center'];
      q.core = [
        TUBE_LINE,
        'Take off the burned clothes, cover the burns with clean dry sheets, and keep the child warm.',
        'Call the burn center early. A child with a burned airway belongs in intensive care.'
      ];
      if (s.tube && !G.has('arrest')) {
        q.outcome = 'Intubated at ' + K.fmt(G.when('tube')) + ', before the airway closed. She left the bay with a heart rate of ' + Math.round(s.v.hr) + '.';
      }
      return q;
    }
  };

  /* ---------------------------------------------------------------- medium */
  var medium = {
    choices: {
      'Rapid sequence intubation': { confirm: 1 },
      'The tube is in': { keep: [0, 1, 2] },
      'Fluids for this burn': { auto: 1 }
    },
    find: { id: 'sec_rarm', label: 'Checked that the arm burn does not go all the way round' },
    score: function (G, q) {
      q.critical = window.Tiers.pick(q.critical, [
        ['Called for intubation', 11], ['Airway secured', 8], ['Tube confirmed with capnography', 5],
        ['Carboxyhemoglobin by co-oximetry', 5], ['Burning clothes and jewelry off', 4], ['Burns covered with clean dry sheets', 3],
        ['Kept warm', 2], ['Burn fluids by formula', 2], ['IV analgesia', 1], ['Burn center called', 4]
      ]);
      q.adjuncts = [[placed(G), 6, 'dispo'], [G.has('gas'), 2], [G.has('cxr'), 2]];
      q.questions = { predict: 5, spo2: 5 };
      teach(q);
      q.priority = ['early', 'stop', 'cohb', 'capno', 'fluids', 'clothes', 'sheets'];
      q.core = [
        TUBE_LINE,
        'After smoke, a normal SpO2 can hide carbon monoxide poisoning. Send co-oximetry and keep 100% oxygen on.',
        'Cover burns with clean dry sheets, keep the child warm, and give warm burn fluids by formula.'
      ];
      return q;
    }
  };

  return { easy: easy, medium: medium };
})();
