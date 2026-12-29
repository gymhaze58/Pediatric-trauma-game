/* Case 5 on the easy and medium tiers. Only data for this case goes here; the keys are listed in js/tiers.js
 * and spec/TIERS.md. Hard is js/case5.js as written and has no entry.
 *
 * Easy: the scalp wound is in plain sight from the start, and the team holds the jaw, picks the set-up, confirms
 * the tube, sets the ventilator and works out the dose. Medium: the wound still has to be found with a log roll.
 */
(function () {
  'use strict';

  var SOURCES = 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026). The 3% saline dose is from the pediatric severe traumatic brain injury guideline (Kochanek et al., Pediatr Crit Care Med 2019), which makes no recommendation on mannitol. The mannitol dose and the minimum systolic pressure are standard teaching approved by the course physician. This is a teaching simulation, not a clinical protocol.';
  var TUBE_TEACH = ['GCS 8 or less needs a tube', 'He has no gag and a GCS of 6. Bag him until his SpO2 is safe, then intubate.'];
  var OSM_TEACH = ['Bring the pressure down with 3% saline or mannitol', 'A blown pupil with a slow pulse and high pressure is herniation. Give 3% saline, 2 to 5 mL/kg, or mannitol, 0.5 to 1 g/kg, at once. Don\u2019t wait for the scan.'];

  /** A bolus when the pressure is low or blood has been lost, else just keep the line open (as the case judges it). */
  function fluid(G) { return G.state.v.sbp < 95 || G.state.blood > 13.2 ? 1 : 0; }
  /** Hard's rows by their label, in the tier's points, with the labels the tier can show. */
  function rows(q, list, names) {
    var out = window.Tiers.pick(q.critical, list);
    out.forEach(function (r) { if (names[r.label]) r.label = names[r.label]; });
    return out;
  }
  var NAMES = {
    'Intubated with the neck held in line': 'Intubated',
    '3% saline or mannitol, right dose': '3% saline or mannitol given'
  };

  window.TIERS.case5 = {
    easy: {
      props: {
        handover: 'Eight-year-old, ejected, found five meters from the bus, unresponsive. Collar on. Snoring breaths. Left pupil is big. Bleeding from a cut on the back of his head. One IV in the right arm.',
        arrivalVitals: [['HR', '58'], ['BP', '148/88'], ['RR', '10, irregular'], ['SpO2', '91% room air'], ['Temp', '35.0 \u00b0C'], ['GCS', '6']],
        sources: SOURCES,
        diagnosis: 'Severe head injury with herniation and a bleeding scalp wound (D, E)',
        lesson: 'Protect the injured brain: oxygen, blood pressure and normal CO2. Press on a bleeding scalp early.'
      },
      // the paramedics have seen the wound; he bleeds exactly as on hard
      init: function (G) { G.state.rolled = true; },
      // the stain under his head shows from the start, until the case draws its own
      show: function (G, files) {
        if (!files.some(function (f) { return f.indexOf('ov_head_blood') === 0; })) files.push('ov_head_blood_1.png');
        return files;
      },
      actions: {
        // the jaw thrust is not the player's job here: whoever bags him holds the jaw forward
        bvm: function (G, base) {
          var s = G.state;
          if (!s.tube && !s.intubating) s.jaw = true;
          base(G);
        }
      },
      choices: {
        'Rapid sequence intubation': { confirm: 2 },
        'The tube is in': { auto: 2 },
        'Ventilator': { auto: 2 },
        '3% saline': { auto: 1 },          // 75 mL, 3 mL/kg
        'Mannitol': { auto: 2 },           // 25 g, 1 g/kg
        'IV fluid': { auto: fluid }
      },
      questions: { gcs: 'skip', cushing: { keep: [0, 2, 3] } },
      harm: { ct: 15, unsafe: 15, open_wound: 10 },
      score: function (G, q) {
        var s = G.state;
        q.critical = rows(q, [
          ['Blood suctioned from the mouth', 5],
          ['Bag-mask with 100% oxygen', 10],
          ['Intubated with the neck held in line', 10],
          ['3% saline or mannitol, right dose', 10],
          ['Neurosurgery called', 5],
          ['Pressure on the scalp wound', 5]
        ], NAMES);
        q.critical.forEach(function (r) { if (r.label === 'Pressure on the scalp wound') r.key = 'scalp'; });
        q.adjuncts = [[s.tube && (G.has('dispo_ct') || (G.has('dispo_or') && G.has('neurosurgeon'))), 6, 'dispo'], [s.tube && G.has('dispo_ct'), 4, 'dispo']];
        q.questions = { cushing: 10 };
        q.teach = Object.assign({}, q.teach, {
          open: ['Clear the airway first', 'An unconscious child\u2019s tongue falls back and blood pools in the mouth. Suction the mouth and bag him, with the head and neck held in line.'],
          tube: TUBE_TEACH,
          osm: OSM_TEACH
        });
        q.harm = Object.assign({}, q.harm, {
          open_wound: 'A scalp wound can bleed a child into shock, and low blood pressure is what an injured brain tolerates least. Press on it, then staple it before he leaves.'
        });
        q.core = [
          'The first injury is done. Prevent the second one: keep oxygen and blood pressure normal.',
          'Slow pulse, high pressure and a blown pupil mean herniation: give 3% saline or mannitol, call neurosurgery, then get a CT.',
          'Press on a bleeding scalp early. A child can lose a lot of blood from it.'
        ];
        q.outcome = q.outcome.replace('His scalp wound was found but not treated.', 'The cut on the back of his head was never treated.')
          .replace('The scalp wound was found and the bleeding stopped.', 'The bleeding from his scalp was stopped.');
        return q;
      }
    },

    medium: {
      props: { sources: SOURCES },
      choices: {
        'Rapid sequence intubation': { confirm: 2 },
        'The tube is in': { keep: [0, 1, 2] },
        'Ventilator': { auto: 2 },
        '3% saline': { auto: 1 },          // 75 mL, 3 mL/kg
        'Mannitol': { auto: 2 },           // 25 g, 1 g/kg
        'IV fluid': { auto: fluid }
      },
      find: { id: 'back', label: 'Found the scalp wound at the back of the head' },
      score: function (G, q) {
        var s = G.state, H = function (id) { return G.has(id); };
        var sent = s.tube && (H('dispo_ct') || (H('dispo_or') && H('neurosurgeon')));
        q.critical = rows(q, [
          ['Jaw thrust with the neck held in line', 4],
          ['Blood suctioned from the mouth', 3],
          ['Bag-mask with 100% oxygen', 7],
          ['Intubated with the neck held in line', 7],
          ['Tube confirmed with capnography', 4],
          ['3% saline or mannitol, right dose', 8],
          ['Head of the bed at 30 degrees', 3],
          ['Neurosurgery called', 3],
          ['Log roll', 3],
          ['Pressure on the scalp wound', 2],
          ['Scalp wound closed with staples', 1]
        ], NAMES);
        q.adjuncts = [[sent, 4, 'dispo'], [s.tube && H('dispo_ct'), 3, 'dispo'], [H('glucose') || H('gas'), 2, 'glucose'], [H('gas'), 1]];
        q.questions = { gcs: 5, cushing: 5 };
        q.teach = Object.assign({}, q.teach, {
          tube: TUBE_TEACH,
          osm: OSM_TEACH,
          capno: ['Confirm every tube with capnography', 'A sustained CO2 waveform is the best evidence that the tube is in the trachea. Breath sounds and mist can mislead, and an X-ray takes too long.']
        });
        q.core = [q.core[0], 'Slow pulse, high pressure and a blown pupil mean herniation: 3% saline or mannitol, head up, neurosurgery, then CT.', q.core[2]];
        return q;
      }
    }
  };
})();
