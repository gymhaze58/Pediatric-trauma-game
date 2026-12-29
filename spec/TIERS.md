# Difficulty tiers: build contract

Read this whole file first. It is the build version of the course physician's reference document.

| Tier | Player | Feel |
|---|---|---|
| easy | MS3/MS4, no trauma experience | Straight walk x→E, one obvious key action per step, 2-3 choices when a question comes up, big findings in plain sight |
| medium | PGY1-3 pediatric residents, almost no trauma exposure | Still has to look and choose, but only at forks that matter (when to image, when to call surgery, saline or blood, needle then tube) |
| hard | senior EM/surgery residents, early attendings | Today's game, unchanged |

## Hard rules
1. **Hard is identical to before.** Do not edit js/case1.js … case5.js except where this file says so. Baseline copy: /tmp/game-hard-baseline.
2. Only lever: fewer branching decisions. **No prompts, hints, arrows, or new "you should…" lines.** Existing staff lines stay.
3. Same 300 s, same physiology and speed of deterioration on every tier. Never touch rates, tables, times or thresholds.
4. Same medicine. A removed decision is done correctly by the team at the correct dose.
5. A tier is graded only on what it asks: 45 critical + 20 sequence + 15 secondary + 10 adjuncts/destination + 10 questions = 100. A≥90 B80 C70 D60. Arrest caps at D.
6. Within a tier every case shows the same equipment and orders (case 1's tourniquet-time order is the only exception, medium only).
7. Text the player sees: plain American English, short full sentences, no em dashes, no mention of a tier's removed options.

## Architecture
Everything tier-specific lives in `js/tiers.js` (shared) and `js/tiers/caseN.js` (data per case). Loaded after case5.js and before game.js.

`window.TIERS = { names, common: {easy:{tools,orders,...}, medium:{...}}, case1:{easy:{...},medium:{...}}, … }`

`Tiers.apply(caseId, tier)` returns for 'hard' the untouched `CASES[id]`; otherwise `Object.create(CASES[id])` with overrides: filtered `tray`, `orders`, `regions`; `actions = Object.create(base.actions)`; `questions`; `questionOrder`; props such as `handover`, `arrivalVitals`; wrapped `init` and `score`.

Tier spec of a case (all keys optional):
```js
{
  props: { handover: '…', arrivalVitals: [[…]] },
  init: function (G) {},                       // runs right after the case's own init
  show: function (G, files) { return files; }, // may add a picture layer that exists in the case's manifest
  actions: { id: function (G, base) { base(G); } },
  choices: { 'Dialog title': { auto: 2 } }     // G.choose with this title: no dialog, resolves original index 2. auto may be function (G)
           { 'Dialog title': { keep: [0, 2] } }// dialog shows only these options; still resolves ORIGINAL indexes; Cancel still gives -1
           { 'Dialog title': { confirm: 2 } }  // the team reads back option 2; Go ahead gives 2, Cancel gives -1 (used for intubation, so an accidental drop can be called off)
  questions: { qid: 'skip' }                   // never asked. Pre-answered at load: G.answers[qid] = {correct:true, skipped:true, t:0}, so case code that tests G.answers goes on, and it is left out of questionOrder
           { qid: { keep: [0, 1, 2] } }        // options cut down (original indexes, must hold the correct one)
  harm: { id: points }                         // if present: only these harms count, at these points. Absent = all count as on hard
  score: function (G, q, K) { return q; }      // rubric for K.score (see below)
  find: { id: 'back', label: 'Found the …' }   // medium: the hidden finding, for the debrief
}
```
G.choose/G.ask do the reduction in game.js using `G.tier`/`G.spec`. An `auto` choice must resolve like the dialog would (a promise), without holding the clock.

### Scoring
`K.score(G, q)` in kit.js gets one hook at its top: if `G.spec && G.spec.score`, `q = G.spec.score(G, q, K)`, and apply `G.spec.harm` to G.harms (drop or re-point) before harm is summed. `CaseKit` stores itself as `C.kit = K`. Helper `Tiers.pick(q.critical, [['label', points], …])` takes hard's rows by label, in the given order, and rescales each row's tier points in proportion (first tier = the new full marks; others rounded to .5, never 0). It throws on an unknown label. Every tier's critical list must total 45, adjuncts 10, questions 10: `Tiers.check` throws in tests otherwise.
Case 1 has its own older scoring, so its tiers replace `C.score` completely with a K.score rubric. Allowed edit in case1.js: expose its teaching text as `C.teach = TEACH; C.harmText = HARM_TEXT;` (additive only).

### Tools and orders (same set in every case)
easy tools (19): stethoscope penlight us_probe | nrb_mask suction bvm video_laryngoscope | gauze tourniquet stapler | iv_kit io_driver blood_bag hypertonic | decompression_needle chest_tube | shears burn_sheet blanket
medium tools (25): all 32 except bp_cuff thermometer ett ventilator lr_bag mannitol finger_thoracostomy
easy orders (15): scan expose back sample | gas fast cxr | fentanyl rsi | surgeon neurosurgeon burn_center | dispo_ct dispo_or dispo_picu
medium orders (24 + tq_time in case 1): scan expose back sample | gas cohb cross glucose fast cxr | fentanyl rsi capno burn_fluids head_up mtp | anesthesia surgeon neurosurgeon burn_center | dispo_ct dispo_or dispo_picu dispo_burn
(keep the case's own label where it has one; groups that end up empty are dropped)

### Easy: secondary survey in five areas
Region menus on easy: head menu has airway, disability and "Examine the head and neck" (sec_head+sec_neck); neck menu the same bundle; chest: breathing, sec_chest; abdomen and pelvis: "Examine the abdomen and pelvis" (sec_abdo+sec_pelvis); any limb: circ and "Examine the arms and legs" (sec_larm+sec_rarm+sec_legs); back by order. Case 1's wound item stays on the left arm. A bundle runs the base actions in turn, collects their findings and shows one finding card (joined text; first picture; must fit the card, check a screenshot). Each base action still marks its own id. Medium keeps hard's regions.

### Screens
- Patient board: a segmented control "Level" with Easy · Medical students / Medium · Pediatric residents / Hard · Senior residents and attendings, usable before every case; medium at first open; kept in sessionStorage with the results ('trauma-tier'). Played cards show grade and level. Top bar tag shows "Case 2 · Medium". Summary table gets a Level column. "Play this case again" uses the level now selected on the board, which is the level just played.
- **Debrief screen (all three tiers)**: comes after the end screen and any debrief questions, before the grade screen. Title "Debrief", two columns: "Caught" and "Missed or late", each row with label and time (late rows show target and actual). Button "Grade and full feedback". Rows = the score's timeline rows + general rows worked out from `S.missed` keys: Primary survey in order (order), Stopped to treat the life threat (stop / xfirst), then medium+hard: Reassessed after treatment (reassess), Head-to-toe survey and SAMPLE history complete (secondary), the case's `find` row (G.has); and Right destination (dispo). It changes no score. Must fit one 1920×1080 screen without scrolling with 17+ rows (hard case 5) and be readable from the back of a room.

### Notes for case authors (how the shared code behaves)
- Fill only `js/tiers/caseN.js`. `G.tier` is `'easy' | 'medium' | 'hard'`; `G.spec` is this case's tier spec, `null` on hard.
- `actions` overrides apply to everything that goes through `G.act` (menus, region clicks, orders, kit tools). Code inside a case that calls `A.x(G)` directly (case 1's own tool drops, the kit's capnography step) still runs the case's action.
- `choices`: an `auto` function that returns `null` or `undefined` shows the dialog as usual. `keep` and `auto` use the original option indexes; titles must match exactly.
- `questions` `{keep:[…]}`: the dialog is relettered; `G.answers[qid].picked` stays the original index. A skipped question must not appear in the rubric's `questions`.
- `show(G, files)` runs inside `G.setLayers` and once more after `init`. `K.show` only redraws when the case's own list of files changes.
- `harm`: a key without a number covers numbered ids (`cryst` covers `cryst_2`). Harms not listed are removed.
- `score(G, q, K)`: the case's teaching and harm text are merged into what you return. For case 1, `q` arrives empty: return the whole `K.score` object (it gets `C.teach` and `C.harmText`). Until a case 1 tier has a `score`, it is graded by hard's scoring.
- A rubric that does not add up (`Tiers.check`) logs a console error, which fails the tests; the player still gets a grade.
- Easy region menus are built for you, with bundle actions `sec_headneck`, `sec_abdopelvis`, `sec_limbs` (each records the original ids). `circ` is on every limb.
- Debrief: `find` is read from `medium`, and hard shows the same row. "Right destination" is shown on all three tiers.

## Content per case
`choices` titles and option indexes are in the case files. Points: critical rows → must total 45.

### Case 1 (x)
easy: q tq_site keep [0,1,2] (10 pts); after_bolus, txa skip. Critical: wound pressure or tourniquet 10 (15 s; half at 30 s), tourniquet 12 (60/120 s), oxygen 4, access 6, blood 8, surgeon 3, blanket 2. Adjuncts: OR with tourniquet on 10. Harm: ct 15, airway_early 10.
medium: q tq_site 5 and after_bolus 5, txa skip. 'Crystalloid bolus' auto 0. Critical: pressure 7, tourniquet 9, tq_time 2, O2 3, access 5, blood 8 (6 if a second bolus or after 180 s), TXA 3, cross 2, surgeon 4, blanket 2. Adjuncts: OR 6, gas 2, FAST or CXR 2. Harm as hard. find: sec_larm "Checked the hand below the tourniquet".
### Case 2 (A)
easy: q predict keep [1,2,3] (10); spo2 skip. RSI set-up auto right, 'The tube is in' auto 2. Critical: called for intubation 14, airway secured 12, clothes off 7, sheets 4, warm 3, burn center 5. Adjuncts: PICU (or burn transfer as hard) with airway secured 10. Harm: ct 15, unsafe 15.
medium: q predict 5, spo2 5. RSI set-up auto, 'The tube is in' keep [0,1,2], burn fluids auto 1. Critical: called 11, secured 8, capno 5, cohb 5, clothes 4, sheets 3, warm 2, fluids 2, analgesia 1, burn center 4. Adjuncts: destination 6, gas 2, cxr 2. find: sec_rarm "Checked that the arm burn does not go all the way round".
### Case 3 (B)
easy: q next keep [0,1,3] (10); before skip. 'Name the problem' auto 2; needle keep [0,1]; 'Chest tube' auto right site; RSI set-up and confirm auto. Critical: decompressed 18, examined again 6, chest tube 12, CXR after tube 5, surgeon called 4 (new row, before leaving). Adjuncts: CT or PICU with the chest tube in 10. Harm: ppv 15, wrong_side 10, ct 15, unsafe 15, needle_only 10, cxr 5.
medium: q before 5, next 5. 'Name the problem' all 4; needle keep [0,1,3]; tube site auto; RSI set-up auto; confirm keep [0,1,2]. Critical: diagnosis 8, decompressed 14, again 5, tube 8, film 4, eFAST 3, surgeon 3. Adjuncts: CT or PICU with tube 4, CT with tube 2, gas 2, fentanyl 2. Harm as hard. find: sec_chest "Found the broken ribs on the right".
### Case 4 (C)
easy: q shock keep [0,2,3] (10); after_bolus skip. Critical: IO 13, blood 14, FAST 5, surgeon 7, warm 6. Adjuncts: OR 10. Reassess: re_blood for both halves. Harm: ct 15, ct_steady 5, picu 10, rsi 5.
medium: q shock 5, after_bolus 5. 'Crystalloid bolus' auto 1 (160 mL), 'Tranexamic acid' auto 1. Critical: says shock 8, access 8, bolus 4, blood 9, MTP 3, TXA 2, FAST 4, surgeon 4, warm 3. Adjuncts as hard. Harm as hard. find: back "Found the step-off in the lower spine".
### Case 5 (D, E)
easy: q cushing keep [0,2,3] (10); gcs skip (GCS total then shows with the exam). Scalp wound in plain sight: init sets s.rolled = true (s.blood untouched), show adds ov_head_blood_1.png from the start until hard's own stain takes over or a dressing is on, handover says "Bleeding from a cut on the back of his head", arrivalVitals shows GCS 6, scan text comes from the case as it is. RSI set-up auto 2, confirm auto 2, ventilator auto 2 (35 to 40), 3% saline auto 1 (75 mL). Critical: suction 5, bag-mask 8, intubated 10, 3% saline 8, neurosurgery 5, pressure on the scalp wound 5, rewarmed 4. Adjuncts: CT with the tube in 10. Harm: ct 15, unsafe 15, open_wound 10.
medium: q gcs 5, cushing 5. RSI set-up auto 2, confirm keep [0,1,2], ventilator auto 2, 3% saline auto 1, 'IV fluid' auto (1 when pressure is low or blood is lost, else 0). Critical: jaw 4, suction 3, bag-mask 6, intubated 7, capno 4, hyperosmolar 7, head up 3, neurosurgery 3, log roll 3, scalp pressure 2, staples 1, rewarmed 2. Adjuncts: sent with tube 4, CT 3, glucose 2, gas 1. Harm as hard. find: back "Found the scalp wound at the back of the head".

Teaching text, notes and "three points for the room" on a tier must not mention something the tier took away (check notes about dose, set-up, txa, mannitol, finger thoracostomy).

## Tests
`cd /home/user/trauma-game && export NODE_PATH=$(npm root -g)`; server on :8765 is already running (never start or stop it). Existing: `node test/caseN.js <scenario>`, `test/t2.js`-`t5.js`, `test/all5.js`. `test/lib.js` clicks the level from env `TIER` (default hard).
New: `test/tiers/caseN.js <easy|medium> <ideal|late|nothing>`, screenshots in shots/. Needed: ideal ≥ 95 A with no harm; late/incomplete between C and D-ish (55-85) and never A; nothing → arrest at the same second as hard, F. Use one Chrome at a time; close it.

## Advisor
Sonnet 5.6 does the work. When unsure about medicine, scoring or design, consult Opus 5.6: call the Agent tool with `model: "opus"`, one focused question, the relevant code or text pasted in, and ask for a short answer. Use it for real doubts, not routine work. If you have no Agent tool, write the question under "For the advisor" in your report and choose the safest reading meanwhile.

Report: what you changed (files), test table with scores, anything uncertain. No long narrative.

## Decided at the medicine check (Dec 24)
- Intubation on easy and medium asks for a go-ahead with the team's set-up (`confirm`).
- Easy cases 1 and 4: once blood is running the team gives tranexamic acid (and in case 4 activates massive transfusion) and says so.
- Easy case 2: if a tube fails on a closed airway the team does the needle cricothyroidotomy.
- Easy case 5: whoever bags him holds the jaw; the operating room with neurosurgery called earns 6 of 10.
- Epinephrine stays as a wrong answer in the medium questions although the order is off the menu.

## Changes asked for by the course physician, 2026-12-28 (these win over the text above)
- Warming is not graded, taught or prompted on any level. The blanket stays as equipment, and clicking the trunk or legs offers "Take the warm blanket off". Temperature drifts but has no effect on bleeding.
- Freed points: case 1 hard gas 2; easy access 7, surgeon 4; medium access 6, blood 9. Case 2 burn fluids: hard 4, medium 4, easy 3 (new row). Case 4 hard access 9, blood 11; easy access 15, blood 17, surgeon 8; medium access 9, blood 11. Case 5 hard bag-mask 6, hyperosmolar 7; easy bag-mask 10, 3% saline 10; medium bag-mask 7, 3% saline 8.
- Orders in every case on every level: point of care blood gas with electrolytes and H/H (`gas`), blood gas with co-oximetry (`cohb`, also counts as `gas`), IV fluid bolus (`bolus`), calculate and start burn fluids (`burn_fluids`). Each case gives its values in `C.gas(G)` and, for case 2, `C.cohb(G)`. The gas shows the glucose, so it also earns the glucose points in cases 1 and 5.
- Easy now has the saline bag (20 tools, 18 orders). The team works out the volume on easy as on medium. Harm on easy adds cryst 5 (case 1), bolus 5 (case 2), cryst3 10 (case 4). Medium has 25 orders.
- Case 2: bolus dialog (200 mL no penalty, more than 200 mL in total costs 5) and burn fluid calculation (wrong rate is caught by the nurse, no penalty) appear on every level.
- Feedback names a saline bolus only if one was given (`C.bloodTeach`, `C.bloodCore` in case 1; `s.crystN` in case 4).
- "Three points for the room" are always the case's own three core lines, so nothing listed under "Missed or late" is repeated.

## One level only, no tranexamic acid (course physician, 2026-12-28)

- Every case is played on easy. `TIERS.play` in js/tiers.js sets it; the level pop-up is gone and no screen names a level.
  Medium and hard stay in the code, not offered. To play one again, set `TIERS.play`; to offer a choice, restore the pop-up from the commit before this one.
- Tranexamic acid is out of the played game: no tool, no team action, no grading, no teaching. In cases 1 and 4 the team no longer gives it. It still exists in the medium and hard data.
  In case 4 it used to slow the bleeding by a fifth, so after blood she now bleeds at the full rate.
- The debrief also lists "Reassessed after treatment" and "Head-to-toe survey and SAMPLE history complete", which easy used to leave out.

## Mannitol in case 5 (course physician, 2026-12-29)

- Mannitol is in the equipment beside 3% saline in every case (easy 21 tools, medium 26). Either one, at a right dose, earns the full hyperosmolar points in case 5, and the feedback names both.
- As with 3% saline (75 mL), the team works out the dose: 25 g (1 g/kg). A second drug after a full dose is declined.
