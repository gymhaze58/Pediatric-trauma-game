/* Case 3 on the easy and medium tiers. Only data for this case goes here; the keys are listed in js/tiers.js
 * and spec/TIERS.md. Hard is js/case3.js as written and has no entry.
 */
(function () {
  'use strict';

  var TEACH = {
    early: ['Decompress on the clinical signs', 'Absent breath sounds, hyperresonance and shock in an injured child mean tension pneumothorax. Decompress that side with a needle within a minute of finding it.'],
    surgeon: ['Call the surgeon early', 'Call the trauma surgeon while you treat the chest, and never delay the needle to make the call. The needle is only the start. He needs a chest tube and somebody to look after it.']
  };
  // the needle question is asked on both tiers; this is hard's explanation without the procedure these tiers do not offer
  var NEXT_WHY = 'A needle is temporary. It can kink or block within minutes, and the lung is still leaking air. A chest tube is the definitive treatment.';

  function init(G) { G.C.questions.next = Object.assign({}, G.C.questions.next, { explain: NEXT_WHY }); }

  /** Hard's rubric cut to the tier's rows, plus the surgeon call, which hard does not grade. */
  function rubric(G, q, list, surgeon) {
    q.critical = window.Tiers.pick(q.critical, list).concat({
      label: 'Surgeon called', target: 'before leaving', t: G.when('surgeon'), tiers: [[Infinity, surgeon]], key: 'surgeon'
    });
    q.teach = Object.assign({}, q.teach, TEACH);
    q.priority = q.priority.concat('surgeon');
    q.notes = q.notes.map(function (n) { return n.replace('A needle or finger thoracostomy is quicker.', 'A needle is quicker.'); });
    return q;
  }
  function placed(G) { return (G.has('dispo_ct') || G.has('dispo_picu')) && G.state.drain; }

  window.TIERS.case3 = {
    easy: {
      props: {
        sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026). The needle site is from Abady et al. (Int J Emerg Med 2026). The chest tube site and the tube size are standard teaching. This is a teaching simulation, not a clinical protocol.'
      },
      init: init,
      choices: {
        'Name the problem': { auto: 2 },
        'Needle decompression': { keep: [0, 1] },
        'Chest tube': { auto: 2 },
        'Rapid sequence intubation': { confirm: 2 },
        'The tube is in': { auto: 2 }
      },
      questions: { next: { keep: [0, 1, 3] }, before: 'skip' },
      harm: { ppv: 15, wrong_side: 10, ct: 15, unsafe: 15, needle_only: 10, cxr: 5 },
      score: function (G, q) {
        rubric(G, q, [['Right chest decompressed', 18], ['Chest examined again afterward', 6], ['Right chest tube placed', 12], ['Chest X-ray after the tube', 5]], 4);
        q.adjuncts = [[placed(G), 10, 'dispo']];
        q.questions = { next: 10 };
        // the player did not name the diagnosis here, and the ultrasound is not graded
        q.notes = q.notes.filter(function (n) { return !/diagnosis|extended FAST/.test(n); });
        q.core = ['Absent breath sounds on one side with shock means tension pneumothorax. Decompress that side right away.'].concat(q.core.slice(1));
        return q;
      }
    },
    medium: {
      init: init,
      choices: {
        'Needle decompression': { keep: [0, 1, 3] },
        'Chest tube': { auto: 2 },
        'Rapid sequence intubation': { confirm: 2 },
        'The tube is in': { keep: [0, 1, 2] }
      },
      score: function (G, q) {
        rubric(G, q, [['Diagnosis named from the examination', 8], ['Right chest decompressed', 14], ['Chest examined again afterward', 5], ['Right chest tube placed', 8],
          ['Chest X-ray after the tube', 4], ['Extended FAST after the tube', 3]], 3);
        q.adjuncts = [[placed(G), 4, 'dispo'], [G.has('dispo_ct') && G.state.drain, 2, 'dispo'], [G.has('gas'), 2], [G.has('fentanyl'), 2, 'analgesia']];
        q.questions = { before: 5, next: 5 };
        return q;
      },
      find: { id: 'sec_chest', label: 'Found the broken ribs on the right' }
    }
  };
})();
