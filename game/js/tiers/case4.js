/* Case 4 on the easy and medium tiers. Only data for this case goes here; the keys are listed in js/tiers.js
 * and spec/TIERS.md. Hard is js/case4.js as written and has no entry.
 */
(function () {
  'use strict';

  var IO = 'Access: IO in the tibia', BLOOD = 'Blood 160 mL (10 mL/kg)', FAST = 'FAST scan', SURGEON = 'Surgeon called', WARM = 'Kept warm';
  var BOLUS = 'Only one crystalloid bolus, 160 to 320 mL, or straight to blood', TXA = 'Tranexamic acid 240 mg';

  function assign() { return Object.assign.apply(Object, [{}].concat([].slice.call(arguments))); }
  function rename(rows, from, to) { rows.forEach(function (r) { if (r.label === from) r.label = to; }); return rows; }

  /* ------------------------------------------------------------------- easy */
  var easy = {
    choices: { 'Tranexamic acid': { auto: 1 } },
    questions: { shock: { keep: [0, 2, 3] }, after_bolus: 'skip' },
    harm: { ct: 15, ct_steady: 5, picu: 10, rsi: 5 },
    props: {
      sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026), with pediatric points from the Pediatric Traumatic Hemorrhagic Shock Consensus Conference (Russell et al., J Trauma Acute Care Surg 2023). Doses were approved by the course physician. This is a teaching simulation, not a clinical protocol.',
      // once blood is running the team sends for the massive transfusion pack and gives tranexamic acid, and says so
      tick: function (G, dt) {
        window.CASES.case4.tick(G, dt);
        var s = G.state;
        if (G.has('blood') && !s.teamSent) {
          s.teamSent = true;
          G.task('team', 'Transfusion pack, tranexamic acid', 8, function () { if (!s.arrest) { G.act('mtp'); G.act('txa'); } });
        }
      }
    },
    score: function (G, q, K) {
      var H = function (id) { return G.has(id); };
      return assign(q, {
        critical: window.Tiers.pick(q.critical, [[IO, 13], [BLOOD, 14], [FAST, 5], [SURGEON, 7], [WARM, 6]]),
        reassess: [H('re_blood'), H('re_blood')],
        adjuncts: [[H('dispo_or'), 10, 'dispo']],
        questions: { shock: 10 },
        notes: q.notes.filter(function (n) { return !/crystalloid|tranexamic/i.test(n); }),
        teach: assign(q.teach, {
          blood: ['Give blood early', 'Give 10 mL/kg, 160 mL for this child, as soon as there is a line. Reassess, and give it again while she bleeds.'],
          stop: ['Stop at the threat', 'The threat in this child is C. Once you have felt cold, mottled hands, get access and give blood before you go on to disability and exposure.']
        }),
        core: [
          'Hypotension is late in children. Heart rate, refill, skin and mental state tell you about shock first.',
          'Two failed IV attempts in a shocked child: go to IO.',
          'Give blood at 10 mL/kg, and take her to the operating room instead of the scanner.'
        ]
      });
    }
  };

  /* ----------------------------------------------------------------- medium */
  var medium = {
    choices: { 'Crystalloid bolus': { auto: 1 }, 'Tranexamic acid': { auto: 1 } },      // the team works both out by weight
    find: { id: 'back', label: 'Found the step-off in the lower spine' },
    score: function (G, q, K) {
      var rows = window.Tiers.pick(q.critical, [
        ['Said she is in shock at a normal pressure', 8], [IO, 8], [BOLUS, 4], [BLOOD, 9], ['Massive transfusion protocol', 3], [TXA, 2], [FAST, 4], [SURGEON, 4], [WARM, 3]
      ]);
      rename(rows, BOLUS, 'Only one saline bolus, or straight to blood');
      rename(rows, TXA, 'Tranexamic acid');
      return assign(q, {
        critical: rows,
        questions: { shock: 5, after_bolus: 5 },
        teach: assign(q.teach, {
          bolus: ['One saline bolus, then blood', 'One warmed bolus is the limit. Then reassess. If she has not settled, the next thing in the line is blood.'],
          txa: ['Tranexamic acid within 3 hours', 'Consider it early in hemorrhagic shock. No pediatric dose is established.']
        })
      });
    }
  };

  window.TIERS.case4 = { easy: easy, medium: medium };
})();
