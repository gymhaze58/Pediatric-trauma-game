/* Case 5: severe head injury with a hidden scalp wound (the D and E in xABCDE).
 *
 * 8-year-old, 25 kg, thrown out of the rear door. He arrives with a blocked airway and signs of herniation,
 * and bleeds from a scalp wound that nobody can see until he is log-rolled.
 * Clinical content follows the approved blueprint (spec/BLUEPRINTS.md). Built on js/kit.js.
 *
 * Three numbers drive the course. The first two are clocks: untreated, both run with the case clock.
 *   s.air    seconds of blocked airway. Sets SpO2. Goes below 0 when he is oxygenated better than on arrival.
 *   s.icp    seconds of rising pressure in the head. Sets pulse, pressure, breathing and pupils. Both pupils are
 *            fixed at FIXED. Goes below 0 when treatment brings him to better than on arrival.
 *   s.blood  blood lost from the scalp, % of his blood volume. Shows in pulse and pressure only above SHOWS.
 * s.co2 follows from how he is ventilated, and feeds back on s.icp.
 */
window.CASES = window.CASES || {};
window.CASES.case5 = (function () {
  'use strict';

  var KG = 25, EBV = 70 * KG;                 // weight, kg; blood volume, mL
  var FIXED = 180, DEAD = 270;                // on both clocks: second pupil fixed, arrest
  var EASED = -25;                            // s.icp below this: the left pupil has started to come down
  var BLEED = 0.06, SHOWS = 12.6;             // scalp bleeding, %/s; loss at which it shows (3:30 if untouched)
  var STAIN1 = 4, STAIN2 = 9;                 // loss at which the stain under his head appears and spreads
  var MIN_SBP = 86, MIN_SPO2 = 94;            // targets: 70 + 2 x age, and above 94%

  var C = {
    id: 'case5',
    tag: 'Case 5',
    title: 'Bus crash casualty',
    subtitle: '8-year-old boy, 25 kg',
    boardLine: 'Thrown out of the rear door. Unresponsive, snoring breaths.',
    diagnosis: 'Severe head injury with herniation and a hidden scalp wound (D, E)',
    lesson: 'Protect the injured brain: oxygen, blood pressure and normal CO2. Then roll the child, because the wound you have not seen is still bleeding.',
    monitorLabel: '8 Y  25 KG',
    patientLine: '8-year-old boy, 25 kg, thrown out of the rear door',
    duration: 300,
    handover: 'Eight-year-old, ejected, found five meters from the bus, unresponsive. Collar on. Snoring breaths. Left pupil is big. One IV in the right arm.',
    // the GCS is left out on purpose: the player is asked to work it out
    arrivalVitals: [['HR', '58'], ['BP', '148/88'], ['RR', '10, irregular'], ['SpO2', '91% room air'], ['Temp', '35.0 \u00b0C'], ['Responds', 'to pain only']],
    sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026). The 3% saline dose is from the pediatric severe traumatic brain injury guideline (Kochanek et al., Pediatr Crit Care Med 2019), which makes no recommendation on mannitol. The mannitol dose, the end-tidal CO2 targets and the minimum systolic pressure are standard teaching approved by the course physician. Tube size follows the age formula for cuffed tubes. This is a teaching simulation, not a clinical protocol.',
    vent: { mode: 'PRVC', rate: 20, tv: 180, peep: 5, fio2: 1.0, pip: 20 }
  };
  var K = window.CaseKit(C, { he: 'he', him: 'him', his: 'his', kg: KG });
  var A = C.actions, tbl = K.tbl, found = K.found, react = K.react;

  /* Ventilator settings the player can choose, and the end-tidal CO2 each one gives. */
  var MODES = {
    normal: { co2: 37, rate: 20, pip: 20 },
    mild:   { co2: 32, rate: 26, pip: 21 },
    hard:   { co2: 25, rate: 38, pip: 24 }
  };

  var SPO2 = [[-75, 100], [-60, 99], [-40, 97], [-20, 94.5], [0, 91], [90, 80], [180, 68], [240, 57], [DEAD, 50]];        // by s.air
  /* By s.icp: slow pulse and high pressure at first, then collapse. */
  var T = {
    hr:   [[-60, 92], [-30, 82], [0, 58], [90, 51], [FIXED, 47], [225, 48], [250, 50], [DEAD, 38]],
    sbp:  [[-60, 114], [-30, 122], [0, 148], [90, 158], [FIXED, 168], [225, 156], [255, 98], [DEAD, 50]],
    dbp:  [[-60, 68], [-30, 73], [0, 88], [90, 92], [FIXED, 96], [225, 86], [255, 54], [DEAD, 28]],
    rr:   [[-60, 14], [0, 10], [90, 8], [FIXED, 6], [240, 4], [DEAD, 3]],
    perf: [[-60, 0.85], [FIXED, 0.8], [225, 0.6], [255, 0.3], [DEAD, 0.05]]
  };
  /* By s.blood: added to the pulse and the pressure. */
  var LOSS = { hr: [[SHOWS, 0], [18, 42], [25, 65]], sbp: [[SHOWS, 0], [18, -32], [25, -60]], dbp: [[SHOWS, 0], [18, -16], [25, -32]] };
  /* By s.air: the heart fails from lack of oxygen, whatever the pressure in the head. */
  var ASPHYXIA = { hr: [[215, 200], [250, 62], [DEAD, 38]], sbp: [[215, 220], [250, 100], [DEAD, 50]], perf: [[215, 1], [250, 0.3], [DEAD, 0.05]] };
  var IRREGULAR = [1, 0.7, 1.3, 0.8, 1.2, 0.65, 1.35, 0.9];                 // his own breathing speeds up and slows down

  /* ------------------------------------------------------------------ setup */
  C.init = function (G) {
    G.state = K.baseState({
      temp: 35.0, iv: true, air: 0, icp: 0, peak: 0, blood: 0, refill: 0, co2: 53,
      jaw: false, suction: false, bag: false, preox: false, inline: false,       // airway
      mode: 'normal', osm: 0, osmGoal: 0, head: false, hypotonic: false, bag3: false,   // pressure in the head
      rolled: false, dressing: false, staples: false,                            // scalp wound
      lowO2: 0, lowBP: 0, relapse: 0, easedMild: 0, minSpo2: 91
    });
    K.monitor(G);
    G.mon.setAlarmLimits({ spo2: [MIN_SPO2, 100], sbp: [MIN_SBP, 140] });
    vitals(G); push(G); layers(G); animate(G);
  };
  C.onStart = function (G) { G.say('nurse', 'He hasn\u2019t opened his eyes or made a sound since he came in.'); };

  function own(s) { return !s.tube && !s.bag && !s.intubating; }                  // breathing by himself
  function bleeding(s) { return !s.staples && !s.dressing; }
  function gcs(s) { var w = Math.max(s.icp, s.air); return w < 150 ? 6 : w < 200 ? 5 : 3; }
  /** The systolic pressure everybody can see: the last cuff reading. */
  function cuff(G) { var n = G.mon.getDisplayed().nibp; return Math.round(n ? n.sbp : G.state.v.sbp); }
  function low(s) { return s.v.sbp < 95 || s.blood > SHOWS + 0.6; }               // blood loss that can be seen on the monitor
  function pupils(s) {
    var l = s.icp < -38 ? '4 mm, reacts slowly' : s.icp < EASED ? '5 mm, reacts slowly' : '6 mm, no reaction to light';
    var r = s.icp < 130 ? '3 mm, reacts briskly' : s.icp < FIXED ? '4 mm, reacts slowly' : '6 mm, no reaction to light';
    var o = s.icp >= FIXED ? { img: 'closeup_pupils_fixed.jpg', cap: 'Both pupils' } : s.icp >= EASED && s.icp < 130 ? { img: 'closeup_pupils.jpg', cap: 'Pupils' } : {};
    return { text: 'Left pupil ' + l + '. Right pupil ' + r + '.', opts: o };
  }

  /* ------------------------------------------------------------- physiology */
  function physiology(G, dt) {
    var s = G.state, v = s.v;

    // oxygen: either heading for a level (goal) or getting worse at some rate
    var goal = null, rate = 0;
    if (s.tube) goal = -75;
    else if (s.intubating) rate = s.preox ? 0.3 : 2.2;                              // no breaths while the tube goes in
    else if (s.bag) goal = s.suction ? (s.jaw ? -62 : -50) : (s.jaw ? -22 : -5);    // blood in the way spoils it
    else if (s.jaw && s.suction) goal = (s.o2 ? -32 : -4) + 0.35 * Math.max(0, s.icp);   // open, but he breathes less and less
    else rate = 1 - (s.jaw ? 0.35 : 0) - (s.suction ? 0.25 : 0) - (s.o2 ? 0.3 : 0);
    s.air = Math.min(DEAD, goal === null ? s.air + rate * dt : K.ease(s.air, goal, dt, 11));

    // carbon dioxide
    if (s.tube) s.co2 = K.ease(s.co2, s.capno ? MODES[s.mode].co2 : 39, dt, 12);
    else if (s.intubating) s.co2 = K.ease(s.co2, 75, dt, 60);
    else if (s.bag) s.co2 = K.ease(s.co2, s.suction ? 40 : 47, dt, 12);
    else s.co2 = K.ease(s.co2, (s.jaw && s.suction ? 50 : 54) + 0.1 * Math.max(0, s.icp), dt, 30);

    // pressure in the head: what drives it up against what brings it down
    s.osm = K.ease(s.osm, s.osmGoal, dt, 11);
    var bad = Math.max(tbl(v.spo2, [[91, 1], [95, 0]]), tbl(s.co2, [[46, 0], [52, 1]]));
    var vented = s.tube && s.capno, up = 0.6 + 0.4 * bad + tbl(v.spo2, [[65, 0.6], [80, 0]]);        // deep hypoxia undoes the drugs
    var down = s.osm + (s.head ? 0.2 : 0) + (vented && s.mode === 'mild' ? 0.15 : 0);
    var net = Math.min(1, up - down) + (vented && s.mode === 'hard' ? 0.6 : 0) + (s.hypotonic ? 0.25 : 0) + (v.sbp < 90 && s.icp < 200 ? 0.3 : 0);
    if (net >= 0) s.icp += net * dt;
    else {
      var to = tbl(net, [[-0.9, -60], [-0.4, -30], [0, 0]]) + 0.6 * Math.max(0, s.peak - 100);     // late treatment recovers less
      if (to < s.icp) s.icp = K.ease(s.icp, to, dt, 14 / Math.min(1, -net / 0.4));
    }
    s.icp = Math.min(DEAD, s.icp);
    s.peak = Math.max(s.peak, s.icp);

    // blood
    s.blood += (s.staples ? 0 : s.dressing ? 0.2 : 1) * BLEED * dt;
    var inn = Math.min(s.refill, 0.35 * dt); s.refill -= inn; s.blood = Math.max(0, s.blood - inn);

    // temperature
    s.temp = Math.max(33.5, Math.min(37, s.temp + (s.blanket ? 0.3 : s.exposed ? -0.3 : -0.1) * dt / 60));
  }

  function vitals(G) {
    var s = G.state, v = s.v;
    if (s.arrest) { v.hr = 36; v.sbp = v.dbp = v.rr = v.perf = 0; v.spo2 = 45; v.gcs = 3; v.crt = 6; v.etco2 = s.capno ? 12 : 60; return; }
    v.hr = Math.min(tbl(s.icp, T.hr) + tbl(s.blood, LOSS.hr), tbl(s.air, ASPHYXIA.hr));
    v.sbp = Math.min(tbl(s.icp, T.sbp) + tbl(s.blood, LOSS.sbp), tbl(s.air, ASPHYXIA.sbp));
    v.dbp = Math.min(tbl(s.icp, T.dbp) + tbl(s.blood, LOSS.dbp), v.sbp * 0.66);
    v.perf = Math.max(0.05, Math.min(tbl(s.icp, T.perf), tbl(s.air, ASPHYXIA.perf)) - Math.max(0, s.blood - SHOWS) * 0.08);
    v.spo2 = tbl(s.air, SPO2);
    v.etco2 = s.co2;
    v.rr = s.tube ? (s.capno ? MODES[s.mode].rate : 20) : s.intubating ? 0 : s.bag ? 20 : tbl(s.icp, T.rr);
    v.gcs = s.tube || s.intubating ? 3 : gcs(s);
    v.crt = v.perf < 0.35 ? 5 : s.blood > 15 ? 4 : s.blood > SHOWS ? 3 : 2;
  }
  /** The monitor gets an uneven rate while he breathes for himself; findings quote the average. */
  function push(G) {
    var v = G.state.v, rr = v.rr;
    if (own(G.state) && !G.state.arrest) v.rr = rr * IRREGULAR[Math.floor(G.t / 7) % IRREGULAR.length];
    K.push(G);
    v.rr = rr;
  }

  C.tick = function (G, dt) {
    var s = G.state, v = s.v;
    if (!s.arrest) physiology(G, dt);
    vitals(G);
    if (!s.arrest && (s.icp >= DEAD || s.air >= DEAD)) { K.arrest(G); vitals(G); }
    animate(G);
    if (s.arrest) {
      if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; push(G); layers(G); }
      if (G.t - s.arrestAt > 7) G.end('arrest');
      return;
    }

    // what the feedback needs to know about oxygen and blood pressure
    s.minSpo2 = Math.min(s.minSpo2, v.spo2);
    if (v.spo2 < MIN_SPO2 + 0.5) s.lowO2 += dt; else G.mark('sats_ok');
    if (G.has('sats_ok') && v.spo2 < MIN_SPO2 - 0.5 && !s.intubating) s.relapse += dt;
    if (v.sbp < MIN_SBP) s.lowBP += dt;
    var eased = s.icp < EASED;
    if (eased) G.mark('eased');
    if (eased && s.capno && s.mode === 'mild') {
      s.easedMild += dt;
      if (s.easedMild > 60) K.harmOnce(G, 'long_hv', 'Kept hyperventilating after the pupil had improved', 5);
    }

    K.cue(G, 'snore', own(s) && !(s.jaw || s.suction) && G.t >= 14, 'nurse', 'He\u2019s snoring, and something is bubbling in his mouth.');
    K.cue(G, 'sats', own(s) && s.air >= 50, 'nurse', 'His sats are still dropping.');
    K.cue(G, 'slow', own(s) && G.t >= 110, 'nurse', 'Long gaps between his breaths now.');
    K.cue(G, 'pupil', s.icp >= FIXED + 3 && !s.tube, 'nurse', 'His right pupil is big now too.');
    K.cue(G, 'pupil', s.icp >= FIXED + 3, 'anesthesia', 'I\u2019ve just looked at his eyes. The right pupil is big now too.');
    K.cue(G, 'gasp', own(s) && s.icp >= 225, 'nurse', 'He\u2019s hardly breathing at all!');
    K.cue(G, 'guard', s.bag && !s.intubating && s.bagAt && G.t > s.bagAt + 40, 'anesthesia', 'I can keep bagging, but he has no gag. Nothing is protecting this airway.');
    K.cue(G, 'nocheck', s.tube && !s.capno && G.t > G.when('tube') + 15, 'anesthesia', 'We still haven\u2019t proved this tube is in the right place.');
    K.cue(G, 'better', s.tube && eased, 'anesthesia', 'His left pupil is smaller than it was, and it moves a little to light.');
    K.cue(G, 'co2back', s.easedMild > 20, 'anesthesia', 'That pupil is better. Do you want his CO2 back up to normal?');
    K.cue(G, 'drift', bleeding(s) && !s.rolled && s.tube && s.blood > SHOWS + 1.4, 'anesthesia', 'His heart rate is climbing and his pressure is drifting down. Why would that be?');
    K.cue(G, 'wet', bleeding(s) && !s.rolled && s.blood > SHOWS + 2.6, 'nurse', 'The sheet under his head is wet.');
    K.cue(G, 'soaks', s.dressing && !s.staples && G.t > (s.dressAt || 0) + 35, 'nurse', 'That dressing is holding for now, but it is starting to stain.');
    K.cue(G, 'cold', s.temp < 34.8 && !s.blanket, 'nurse', 'He feels cold, and he\u2019s lying here uncovered.');

    if (s.gcsAt && G.t >= s.gcsAt && !G.pauseDepth) { s.gcsAt = 0; G.ask('gcs'); }

    if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; push(G); layers(G); }
  };

  /* --------------------------------------------------------------- pictures */
  function layers(G) {
    var s = G.state, L = [s.exposed ? 'patient_exposed.png' : 'patient_clothed.png', 'ov_monitoring.png', 'ov_iv_right.png'];
    var opened = s.intubating && s.inline;                                // front of the collar off, hands hold the head instead
    if (!opened) L.push('ov_collar.png');
    if (s.blood >= STAIN2) L.push('ov_head_blood_2.png');
    else if (s.blood >= STAIN1) L.push('ov_head_blood_1.png');
    if (s.dressing || s.staples) L.push('ov_head_dressing.png');
    if (s.exposed && !s.blanket) L.push('ov_ecg_leads.png');
    if (s.blanket) L.push('ov_blanket.png');
    if (s.bag3) L.push('ov_fluid_saline.png');
    // one pair of hands at the head at a time
    if (s.tube) L.push('ov_ett.png');
    else if (opened) L.push('ov_inline_hands.png');
    else if (s.bag || s.intubating) L.push('ov_bvm.png');
    else {
      if (s.o2) L.push('ov_o2_mask.png');
      if (s.jaw) L.push('ov_inline_hands.png');
    }
    K.show(G, L);
    K.tint(G, s.arrest ? 0.8 : Math.max(0, Math.min(1, (s.blood - SHOWS) / 10)), Math.max(0, Math.min(1, (90 - s.v.spo2) / 35)));
  }
  K.layers = layers;

  C.anim = {
    cameraAngle: -7.5,
    headLimit: { ov_collar: 0 },
    gcsLevels: [[9, 'obtunded'], [5, 'coma'], [0, 'unresponsive']],
    levels: {
      coma: {                  // eyes closed, no movement of his own, but the arms bend to pain (clip `posture`)
        depth: 0.5, lid: 2, lidRate: 0.5, blink: null, blinkDur: 0.7, opens: null,
        head: null, headSpan: 0, headSpeed: 8, headHold: null, home: 0,
        limb: null, part: null, small: true, limbHold: null, limbSpeed: 1,
        voice: null, pain: 1
      }
    }
  };
  function animate(G) {
    if (!G.anim) return;
    var s = G.state;
    G.anim.setState({
      rr: s.v.rr, depth: own(s) ? tbl(s.icp, [[0, 0.6], [FIXED, 0.5], [240, 0.3]]) : 0.6,
      level: s.tube || s.intubating ? 'sedated' : G.anim.levelFor(s.v.gcs),
      breathing: !s.arrest && s.v.rr > 0, agonal: !s.arrest && own(s) && s.icp >= DEAD - 22
    });
  }

  /* ----------------------------------------------- primary survey: what the examiner finds */
  A.scan = function (G) {
    var s = G.state, t = 'No bleeding seen from the front. Grazes and road dust on the face, arms and legs. ';
    if (s.staples) t += 'The scalp wound is stapled and dry.';
    else if (s.dressing) t += 'The dressing on the back of his head is holding.';
    else if (s.rolled) t += 'The scalp wound at the back of his head is still bleeding into the sheet.';
    else t += (s.blood >= STAIN2 ? 'A dark stain is spreading on the sheet under his head. ' : s.blood >= STAIN1 ? 'There is a small dark stain on the sheet beside his head. ' : '') + 'His back and the back of his head can\u2019t be seen like this.';
    found(G, 'scan', 'x', 'External bleeding', t);
  };
  A.airway = function (G) {
    var s = G.state, t, img = { img: 'closeup_mouth.jpg', cap: 'Mouth' };
    if (s.tube) { t = 'Cuffed 5.5 tube tied at the lips. ' + (s.capno ? 'Steady CO2 waveform.' : 'Position not yet confirmed.') + ' The collar is back on.'; img = {}; }
    else if (s.intubating) { t = 'Anesthesia is passing the tube now.'; img = {}; }
    else {
      t = 'No answer to his name. ';
      if (s.jaw && s.suction) t += 'With the jaw held forward and the mouth cleared, breaths are quiet. The airway stays open only while somebody holds it.';
      else if (s.jaw) t += 'With the jaw held forward the snoring has gone, but he still gurgles. Blood is pooling in his mouth.';
      else if (s.suction) t += 'The mouth is clear of blood, but he snores with every breath. The tongue has fallen back.';
      else t += 'Snoring, gurgling breaths. Blood in the mouth, and the tongue has fallen back.';
      t += ' No gag.';
      if (s.suction) img = {};
    }
    found(G, 'airway', 'A', 'Airway', t, img);
    if (s.tube || s.bag || (s.jaw && s.suction)) G.mark('re_airway');
  };
  A.breathing = function (G) {
    var s = G.state, v = s.v, t;
    if (s.tube) t = 'Chest rises equally with each ' + (s.capno ? 'ventilator breath' : 'squeeze of the bag') + '. Equal breath sounds on both sides, no added sounds.';
    else if (s.intubating) t = 'No breaths while the tube goes in.';
    else if (s.bag) t = (s.suction ? 'Chest rises well with every squeeze of the bag.' : 'The chest rises a little with each squeeze. Blood bubbles under the mask.') + ' Equal breath sounds. Between squeezes he takes only an occasional breath of his own.';
    else t = 'Slow, irregular breathing with long pauses, about ' + Math.round(v.rr) + ' a minute. Equal breath sounds on both sides' + (s.jaw && s.suction ? '.' : ', with noise carried down from the throat.');
    found(G, 'breathing', 'B', 'Breathing', t + ' Trachea midline. No chest wounds.');
    if (s.tube || s.bag) G.mark('re_breathing');
  };
  A.circ = function (G) {
    var s = G.state, v = s.v, p = cuff(G), pace = v.hr < 65 ? 'Slow' : v.hr > 105 ? 'Fast' : 'Regular';
    found(G, 'circ', 'C', 'Circulation', pace + ', ' + K.pulseWord(v) + ' pulse at the wrist, ' + Math.round(v.hr) + ' a minute. Hands ' + (v.crt >= 4 ? 'pale and cold' : v.crt === 3 ? 'cool' : v.spo2 < 86 ? 'cool and dusky' : 'cold from outside, but pink') + ', capillary refill ' + v.crt + ' seconds. '
      + (p >= 130 ? 'His last blood pressure is high for his age.' : p < MIN_SBP ? 'His last blood pressure is too low for his age.' : p < 108 && s.blood > SHOWS ? 'His blood pressure is lower than it was.' : 'His last blood pressure is normal for his age.'));
    if (s.staples || s.dressing) G.mark('re_circ');
  };
  A.disability = function (G) {
    var s = G.state, g = gcs(s), p = pupils(s), t;
    if (s.tube || s.intubating) t = 'Sedated and paralyzed for the tube, so his responses can\u2019t be scored now. ';
    else {
      t = g === 6 ? 'Eyes stay closed to a firm nail-bed squeeze. He moans, but no words. Both elbows bend stiffly and the wrists curl in. '
        : g === 5 ? 'Eyes stay closed to a firm nail-bed squeeze and he makes no sound. Both elbows bend stiffly and the wrists curl in. '
        : 'No response of any kind to a firm nail-bed squeeze. ';
      if (G.answers.gcs) t += 'GCS ' + g + ' (' + K.gcsParts(g) + '). ';
      react(G, 'pain');
    }
    found(G, 'disability', 'D', 'Disability', t + p.text, p.opts);
    if (s.osmGoal || s.head) G.mark('re_disability');
    if (!G.answers.gcs && !s.gcsAt) s.gcsAt = G.t + 4.5;      // the question waits until the arms have bent and gone back
  };
  A.expose = function (G) {
    var s = G.state;
    if (s.exposed) { G.say('nurse', 'His clothes are already off.'); return; }
    s.exposed = true; layers(G);
    found(G, 'expose', 'E', 'Exposure', 'Clothes cut away. Grazes on both forearms and knees. No wounds or bruising on the front of the trunk. His skin is cold, ' + s.temp.toFixed(1) + ' \u00b0C. His back has not been seen yet.', { img: 'closeup_chest.jpg', cap: 'Chest' });
    G.mon.setConnected({ temp: true });
  };
  /* The blueprint puts the log roll under E, so here it counts for exposure as well as for the secondary survey. */
  A.back = function (G) {
    var s = G.state, spine = ' Spine: no step-off or swelling.';
    if (s.intubating) { G.say('anesthesia', 'Not now. Let me get this tube in first.'); return; }
    if (s.staples) found(G, 'back', 'E', 'Log roll', 'Rolled in line. The 6 cm wound on the back of the head is stapled and dry.' + spine, { img: 'closeup_scalp_stapled.jpg', cap: 'Back of the head' });
    else if (s.dressing) found(G, 'back', 'E', 'Log roll', 'Rolled in line. The dressing on the back of the head is holding, with a little staining.' + spine);
    else {
      s.rolled = true;
      found(G, 'back', 'E', 'Log roll', 'Rolled in line with four people, one holding the head. There is a 6 cm laceration at the back of the head, bleeding steadily into the sheet' + (s.blood >= STAIN2 ? ', which is soaked' : '') + '.' + spine + ' No other wounds on the back.', { img: 'logroll.jpg', cap: 'Log roll' });
    }
    if (!s.tube) react(G, 'pain');
  };

  /* ------------------------------------------------------------ secondary survey */
  function sec(id, title, text, img, cap) {
    A[id] = function (G) { found(G, id, '2', title, typeof text === 'function' ? text(G.state) : text, img ? { img: img, cap: cap } : {}); };
  }
  sec('sec_head', 'Head and face', function (s) {
    return 'Boggy swelling and bruising of the scalp above the left ear. Dark blood behind the left eardrum. Grazes on the left cheek. Face bones stable. '
      + (s.staples ? 'The wound at the back of the head is stapled and dry.' : s.dressing ? 'The dressing at the back of the head is holding.' : s.rolled ? 'The wound at the back of the head is still bleeding.' : 'The back of his head is resting on the mattress and has not been seen.');
  }, 'closeup_ear.jpg', 'Left ear');
  sec('sec_neck', 'Neck', 'Collar opened with the head held in line. No swelling, wounds or step-off. Trachea midline, neck veins flat. He can\u2019t tell us if it hurts, so the collar goes back on.');
  sec('sec_chest', 'Chest wall', 'No bruising, crepitus or loose segment. Clavicles and sternum intact.', 'closeup_chest.jpg', 'Chest');
  sec('sec_abdo', 'Abdomen', 'Soft and not distended. No bruising or seat belt mark.', 'closeup_abdomen.jpg', 'Abdomen');
  sec('sec_pelvis', 'Pelvis', 'Stable. No bruising, no blood at the urethral meatus.');
  sec('sec_legs', 'Legs', 'Grazed knees. No deformity or swelling. Pulses present in both feet.');
  sec('sec_larm', 'Left arm', 'Grazes on the forearm. No deformity or swelling. Radial pulse present.');
  sec('sec_rarm', 'Right arm', 'Grazes on the forearm. No deformity or swelling. The IV at the elbow runs well.');
  sec('sample', 'SAMPLE history', 'From his teacher. Symptoms: unresponsive since the crash. Allergies: none. Medications: methylphenidate. Past history: nothing else known. Last meal: 2 hours ago. Events: thrown out of the rear door, found five meters from the bus.');

  /* ------------------------------------------------------------ airway and ventilation */
  function busyTube(G) { if (!G.state.intubating) return false; G.say('anesthesia', 'Give me a few seconds. I\u2019m passing the tube.'); return true; }
  A.jaw = function (G) {
    var s = G.state;
    if (busyTube(G)) return;
    if (s.tube) { G.say('anesthesia', 'The tube is holding his airway open now.'); return; }
    if (s.jaw) { G.say('anesthesia', 'I\u2019m still holding the jaw, with his head in line.'); return; }
    s.jaw = true; G.mark('jaw'); layers(G);
    G.say('anesthesia', 'Jaw forward, head and neck held in line. ' + (s.suction ? 'The snoring has stopped.' : 'Less snoring, but I can hear fluid in his mouth.'));
  };
  A.suction = function (G) {
    var s = G.state;
    if (s.tube) { G.say('nurse', 'A little old blood from the mouth. The tube is clear.'); return; }
    if (s.suction) { G.say('nurse', 'Suctioned again. Only a little more blood.'); return; }
    s.suction = true; G.mark('suction');
    G.say('nurse', 'Blood and saliva cleared from his mouth. He didn\u2019t gag. ' + (s.jaw || s.bag ? 'The gurgling has stopped.' : 'No more gurgling, but he is still snoring.'));
  };
  A.o2 = function (G) {
    var s = G.state;
    if (s.tube || s.bag || s.intubating) { G.say('nurse', 'He is already getting 100% oxygen.'); return; }
    if (s.o2) { G.say('nurse', 'The mask is on, 15 liters.'); return; }
    s.o2 = true; G.mark('o2'); layers(G);
    G.say('nurse', 'Non-rebreather on, 15 liters. He isn\u2019t taking many breaths to use it.');
  };
  A.bvm = function (G) {
    var s = G.state;
    if (busyTube(G)) return;
    if (s.tube) { G.say('anesthesia', 'He has a tube. No need for the mask.'); return; }
    if (s.bag) { G.say('anesthesia', s.suction ? 'Still bagging. Good chest rise.' : 'Still bagging, but there is blood under this mask.'); return; }
    s.bag = true; s.bagAt = G.t; G.mark('bvm'); layers(G);
    G.say('anesthesia', !s.suction ? 'Bagging with 100% oxygen, but I\u2019m blowing against blood. He needs suction.'
      : s.jaw ? 'Bagging with 100% oxygen. Good seal, good chest rise.' : 'Bagging with 100% oxygen. I have to pull his jaw up into the mask to get air in.');
  };
  A.rsi = function (G) {
    var s = G.state;
    function go() {
      var o = {
        setups: [
          'Direct laryngoscope, uncuffed 4.5 tube, head and neck held in line',
          'Video laryngoscope, cuffed 5.5 tube, collar off, head tilted back for a better view',
          'Video laryngoscope, cuffed 5.5 tube, front of the collar off, head and neck held in line',
          'Video laryngoscope, cuffed 7.0 tube, head and neck held in line'
        ],
        right: 2, dur: 16, vent: C.vent,
        possible: function () { return true; },
        chosen: function (G, i) {
          if (!s.suction) { o.dur = 24; G.mark('bloody_view'); }                  // nobody cleared the mouth first
          s.preox = s.bag && s.v.spo2 >= MIN_SPO2;
          if (!s.preox) G.mark('no_preox');
          s.inline = i !== 1; o.acceptWrong = i === 1;
          o.wrongText = i === 0 ? 'That tube is too small. Most of the air leaks back out. It\u2019s out, and I\u2019m back on the bag.' : 'That tube is too big for his cords. I\u2019m back on the bag. I need the right size.';
          if (i === 1) K.harmOnce(G, 'no_inline', 'Intubated without in-line stabilization of the neck', 10);
          s.bag = true; s.bagAt = s.bagAt || G.t;                                 // if this attempt fails he goes back on the bag
        },
        done: function (G) {
          G.mark(s.inline ? 'tube_inline' : 'tube_tilt');
          s.bag = false; s.jaw = false; layers(G);
          G.finding('Intubation', (s.suction ? 'Clear view of the cords on the screen.' : 'Blood over the lens, and a slow, poor view of the cords.') + ' A cuffed 5.5 tube passes. ' + (s.inline ? 'The head and neck stayed in line, and the collar is back on.' : 'Nobody held the neck while the head was tilted back. The collar is back on.'));
        }
      };
      K.intubate(G, o);
    }
    if (s.tube || G.busy('rsi') || G.answers.gcs) { go(); return; }
    G.ask('gcs').then(go);
  };

  function setMode(G, mode) {
    var s = G.state, m = MODES[mode];
    s.mode = mode; G.mon.setVent({ rate: m.rate, pip: m.pip }); vitals(G); push(G);
  }
  A.vent = function (G) {
    var s = G.state;
    if (!s.tube) { G.say('anesthesia', s.intubating ? 'Let me get the tube in first.' : 'There is no tube to connect it to yet.'); return; }
    if (!s.capno) { A.capno(G); return; }
    G.choose('Ventilator', 'What end-tidal CO2 do you want?' + (G.has('vent_set') ? ' It is ' + Math.round(s.co2) + ' now.' : ''), [
      '30 to 35, only until his pupil improves',
      '25, and keep it there',
      '35 to 40',
      '45 to 50'
    ]).then(function (i) {
      if (i < 0) { if (G.mark('vent_default')) G.say('anesthesia', 'I\u2019ll aim for 35 to 40 unless you tell me otherwise.'); return; }
      G.mark('vent_set');
      if (i === 3) { G.say('anesthesia', 'That would swell his brain more. I\u2019ll keep him at 35 to 40.'); G.mark('vent_high'); setMode(G, 'normal'); return; }
      if (i === 1) {
        G.mark('vent_hard'); K.harmOnce(G, 'hard_hv', 'Hyperventilated him to an end-tidal CO2 of 25', 10); setMode(G, 'hard');
        G.say('anesthesia', 'Rate up. That is very low. It will cut the blood flow to his brain.');
        return;
      }
      G.mark('vent_ok');
      if (i === 0 && s.icp < EASED) { setMode(G, 'normal'); G.say('anesthesia', 'His pupil has already improved. I\u2019ll keep him at 35 to 40.'); return; }
      if (i === 0) { G.mark('vent_mild'); setMode(G, 'mild'); G.say('anesthesia', 'Rate up a little, aiming for 30 to 35. I\u2019ll watch his pupil. This is for minutes only.'); return; }
      setMode(G, 'normal'); G.say('anesthesia', 'Aiming for 35 to 40.');
    });
  };
  // the kit's capnography step, followed straight away by the ventilation target
  var kitCapno = A.capno;
  A.capno = function (G) {
    var before = G.state.capno;
    kitCapno(G);
    if (!before && G.state.capno) A.vent(G);
  };
  A.cric = function (G) {
    var s = G.state;
    if (s.tube) { G.say('anesthesia', 'He has a tube. We don\u2019t need to go through the neck.'); return; }
    G.mark('cric'); K.harmOnce(G, 'cric', 'Asked for a needle cricothyroidotomy when the airway could be managed from above', 10);
    G.say('anesthesia', 'I can open this airway from above. I am not going through the neck.');
  };

  /* --------------------------------------------------------- pressure in the head */
  A.hyper = function (G) {
    var s = G.state, mann = G.dropTool === 'mannitol';
    if (K.needAccess(G)) return;
    if (G.busy('hyper')) { G.say('nurse', 'The first dose is still going in.'); return; }
    if (G.has('osm_right')) { G.say('nurse', 'He has had a full dose. Let\u2019s see what it does first.'); return; }
    function dose() {
      G.choose(mann ? 'Mannitol' : '3% saline', 'He weighs 25 kg. How much?', mann
        ? ['2.5 g (0.1 g/kg)', '12.5 g (0.5 g/kg)', '25 g (1 g/kg)', '50 g (2 g/kg)']
        : ['25 mL (1 mL/kg)', '75 mL (3 mL/kg)', '125 mL (5 mL/kg)', '300 mL (12 mL/kg)']).then(function (i) {
        if (i < 0) return;
        if (i === 3) {
          G.mark('osm_high'); K.harmOnce(G, 'osm_high', 'Ordered an overdose of ' + (mann ? 'mannitol' : '3% saline'), 5);
          G.say('nurse', 'That is far above the range on my chart. I\u2019m not giving that. What dose do you want?');
          return;
        }
        var amount = mann ? ['2.5 g', '12.5 g', '25 g'][i] : ['25 mL', '75 mL', '125 mL'][i], name = mann ? 'mannitol' : '3% saline';
        G.mark(i ? 'osm_right' : 'osm_low');
        if (!mann) { s.bag3 = true; layers(G); }
        G.say('nurse', amount + ' of ' + name + ' going in.' + (mann && s.v.sbp < 100 ? ' It will make him pass a lot of urine, so watch that pressure.' : ''));
        G.task('hyper', (mann ? 'Mannitol ' : '3% saline ') + amount, 8, function () {
          if (s.arrest) return;
          s.osmGoal = i ? 1 : 0.3;
          G.say('nurse', i ? 'That\u2019s in.' : 'That\u2019s in. It was a small dose for his weight.');
        });
      });
    }
    if (G.answers.cushing) dose(); else G.ask('cushing').then(dose);
  };
  A.head_up = function (G) {
    var s = G.state;
    if (s.head) { G.say('nurse', 'The head of the bed is at 30 degrees, neck midline.'); return; }
    if (busyTube(G)) return;
    s.head = true; G.mark('head_up');
    G.say('nurse', 'Head of the bed at 30 degrees. His neck is midline and nothing is pressing on the neck veins.');
  };

  /* --------------------------------------------------------------- the scalp wound */
  function atHead(G) { return !G.dropAt || G.dropAt === 'head' || G.dropAt === 'neck'; }
  A.pressure = function (G) {
    var s = G.state;
    if (!atHead(G)) { G.say('nurse', 'There is no bleeding there to press on.'); return; }
    if (!s.rolled) { G.say('nurse', 'I can\u2019t see a wound on his head from here. Where do you want it?'); return; }
    if (s.staples) { G.say('nurse', 'The wound is stapled and dry.'); return; }
    if (s.dressing) { G.say('nurse', 'The dressing is on and I\u2019m keeping the pressure up.'); return; }
    s.dressing = true; s.dressAt = G.t; G.mark('pressure'); layers(G);
    G.finding('Scalp wound', 'Firm pressure and a dressing on the back of the head. The bleeding slows to an ooze. The edges are clean and would close with staples.', { img: 'closeup_scalp_wound.jpg', cap: 'Back of the head' });
  };
  A.staple = function (G) {
    var s = G.state;
    if (!atHead(G)) { G.say('nurse', 'There is no wound to close there.'); return; }
    if (!s.rolled) { G.say('nurse', 'I can\u2019t see a wound on his head from here. Which one do you mean?'); return; }
    if (s.staples) { G.say('nurse', 'The wound is already stapled.'); return; }
    if (s.intubating) { G.say('anesthesia', 'Keep his head still. I\u2019m passing the tube.'); return; }
    if (!G.task('staple', 'Stapling the scalp wound', 10, function () {
      if (s.arrest) return;
      s.staples = true; s.dressing = true; G.mark('staple'); layers(G);
      G.finding('Scalp wound', 'Wound closed with staples, clean dressing on. The bleeding has stopped.', { img: 'closeup_scalp_stapled.jpg', cap: 'Back of the head' });
    })) { G.say('surgeon', 'I\u2019m doing it now.'); return; }
    if (!s.dressing) { s.dressing = true; s.dressAt = G.t; G.mark('pressure'); layers(G); }       // somebody presses while the surgeon staples
    G.say('surgeon', 'Pressure on while I bring the edges together.');
  };

  /* ---------------------------------------------------------------- fluids and drugs */
  A.crystalloid = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (G.busy('cryst')) { G.say('nurse', 'A bolus is already running.'); return; }
    var lr = G.dropTool === 'lr_bag';
    G.choose('IV fluid', 'He weighs 25 kg. Which order?', [
      'Warm 0.9% saline, slowly, to keep the line open',
      'Warm 0.9% saline, 250 mL (10 mL/kg) bolus',
      'Warm 0.9% saline, 500 mL (20 mL/kg) bolus',
      '5% dextrose in 0.45% saline at maintenance rate'
    ]).then(function (i) {
      if (i < 0) return;
      if (i === 3) {
        s.hypotonic = true; G.mark('hypotonic'); K.harmOnce(G, 'hypotonic', 'Gave hypotonic fluid to a child with a brain injury', 10);
        G.say('nurse', 'It\u2019s running. Isn\u2019t that a hypotonic fluid?');
        return;
      }
      G.mark('saline'); s.hypotonic = false;
      var swap = lr ? 'I\u2019ve changed the Ringer\u2019s for 0.9% saline. ' : '';
      if (i === 0) { G.say('nurse', swap + 'Warm saline running slowly.'); return; }
      var ml = i === 1 ? 250 : 500;
      s.refill += 30 * ml / EBV;                                                // about a third of a bolus stays in the vessels
      G.task('cryst', 'Saline ' + ml + ' mL running', 25, function () { if (!s.arrest) G.say('nurse', 'The saline is in.'); });
      G.say('nurse', swap + (low(s) ? ml + ' mL of warm saline going in.' : ml + ' mL of warm saline going in. His pressure isn\u2019t low at the moment.'));
    });
  };
  A.blood = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (G.busy('blood')) { G.say('nurse', 'Blood is already running.'); return; }
    if (!low(s)) { G.say('nurse', 'His last pressure was ' + cuff(G) + '. I\u2019ll keep the unit in the fridge for now.'); return; }
    G.mark('blood'); s.refill += 100 * 250 / EBV;
    G.task('blood', 'Blood 250 mL (10 mL/kg) running', 30, function () { if (!s.arrest) G.say('nurse', 'The blood is in.'); });
    G.say('nurse', '250 mL of O-negative blood, 10 mL/kg, through the warmer.' + (s.rolled ? '' : ' But where is he bleeding from?'));
  };
  A.txa = function (G) { if (!K.needAccess(G)) G.say('surgeon', G.state.rolled ? 'That scalp will stop with pressure and staples. Hold the tranexamic acid.' : 'I don\u2019t see significant bleeding. Hold the tranexamic acid.'); };
  A.fentanyl = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (!s.tube) { G.say('anesthesia', 'Not before I have his airway. It could stop his breathing altogether.'); return; }
    if (!G.mark('fentanyl')) { G.say('nurse', 'He has had fentanyl already.'); return; }
    G.say('nurse', 'Fentanyl ' + KG + ' micrograms given.');
  };
  A.epi = function (G) {
    if (K.needAccess(G)) return;
    var p = cuff(G);
    G.mark('epi'); K.harmOnce(G, 'epi', 'Asked for a vasopressor with no indication', 10);
    G.say('nurse', p < 100 ? 'His pressure is ' + p + '. Shouldn\u2019t we find out why before I start that?' : 'His pressure is ' + p + '. I\u2019m not starting epinephrine on that.');
  };
  A.o2_wean = function (G) { G.say('anesthesia', G.state.tube ? 'I\u2019d keep him on 100% until he is out of the scanner. One dip in oxygen can hurt this brain.' : 'With those sats? I\u2019m not turning anything down.'); };
  A.collar = function (G) { G.mark('collar'); G.say('nurse', 'His collar came on with him. It fits, and it stays on.'); };
  A.binder = function (G) { G.say('nurse', 'His pelvis is stable. I\u2019ll keep the binder ready.'); };

  /* ---------------------------------------------------------------------- tests */
  A.gas = function (G) {
    K.test(G, 'gas', 'Blood gas with lactate', 25, function () {
      var s = G.state, p = Math.round(s.co2 + 3);
      return ['Blood gas', 'pH ' + (7.38 - 0.008 * (p - 40)).toFixed(2) + ', pCO2 ' + p + ', base excess \u22123, lactate ' + (s.blood > SHOWS ? '3.4' : '2.4') + ' mmol/L, sodium 138 mmol/L, Hb ' + (s.blood > SHOWS ? '10.9' : '11.8') + ' g/dL.'];
    });
  };
  A.cxr = function (G) { K.test(G, 'cxr', 'Portable chest X-ray', 20, function () { return ['Chest X-ray', (G.state.tube ? 'Tube tip 2 cm above the carina. ' : '') + 'Clear lungs, no pneumothorax, no rib fractures.']; }); };
  A.fast = function (G) { K.test(G, 'fast', 'FAST scan', 15, function () { return ['FAST', 'No free fluid. No pericardial effusion. Lung sliding on both sides.']; }); };

  /* ---------------------------------------------------------------------- calls */
  A.neurosurgeon = function (G) {
    var s = G.state;
    function talk() {
      G.mark('neurosurgeon');
      G.say('neurosurgery', !s.tube ? 'I\u2019m coming. Get his airway safe first. He can\u2019t lie in a scanner like that.'
        : !s.osmGoal && !G.busy('hyper') ? 'I\u2019m coming. Give him something to bring the pressure in his head down, then get a head CT.'
        : 'Good. Head CT next. I\u2019ll meet you at the scanner, and I\u2019m having an operating room opened.');
    }
    if (G.answers.cushing) talk(); else G.ask('cushing').then(talk);
  };
  A.anesthesia = function (G) {
    var s = G.state;
    G.mark('anesthesia');
    G.say('anesthesia', s.tube ? 'I\u2019ll stay with the tube.' : s.bag ? 'I\u2019m bagging him. Say when you want the tube.' : 'I\u2019m at his head. I don\u2019t like the sound of that airway. What do you want me to do?');
  };
  A.surgeon = function (G) {
    var s = G.state;
    G.mark('surgeon');
    G.say('surgeon', s.staples ? 'His scalp is dry. Chest and abdomen don\u2019t need me.' : s.rolled ? 'That scalp needs pressure, then staples.' : 'Nothing to operate on from the front. Has anyone seen his back?');
  };
  A.burn_center = function (G) { G.mark('burn_center'); G.say('burn', 'No burns? Then he doesn\u2019t need us. Is neurosurgery on the way?'); };

  /* ---------------------------------------------------------------- disposition
   * Best: CT with a secured airway, on the way to the operating room. Going straight to the operating room is
   * accepted when neurosurgery is waiting for him, but costs the detour through the scanner. */
  C.onDispo = function (G, where) {
    if (G.state.tube) return;
    if (where === 'ct') G.harm('ct', 'Sent him to CT without a secured airway', 15);
    else G.harm('unsafe', 'Moved him without securing the airway', 15);
  };
  C.endLine = function (G, reason) {
    var s = G.state, wet = bleeding(s) ? (s.rolled ? ' His scalp is still bleeding.' : ' On the scanner table, the pillow under his head is soaked with blood.') : '';
    if (reason === 'arrest') return { title: 'The child has arrested', text: (s.air >= DEAD - 5 ? 'His airway stayed blocked and the pressure in his head kept rising. ' : 'The pressure in his head pushed the brain down onto the brainstem. ') + 'The team is doing compressions.' };
    if (reason === 'dispo') {
      if (!s.tube) return G.has('dispo_ct') ? { title: 'He is wheeled to CT', text: 'Flat on the scanner table, with nobody able to reach his mouth, he stops breathing.' } : { title: 'He leaves the bay', text: 'In the corridor the pauses between his breaths get longer.' };
      if (G.has('dispo_ct')) {
        if (!G.has('neurosurgeon')) return { title: 'He goes to CT, intubated', text: 'The scan shows a blood clot pressing on the left side of his brain. Nobody has told neurosurgery yet, and the operating room is not ready.' + wet };
        return { title: 'He goes to CT, then straight to the operating room', text: 'The scan shows a blood clot pressing on the left side of his brain. The neurosurgeon reads it at the scanner and takes him on to the operating room.' + wet };
      }
      if (G.has('dispo_or')) return G.has('neurosurgeon')
        ? { title: 'He goes toward the operating room', text: 'The neurosurgeon stops the bed at the CT scanner on the way: \u201cI need to see where to open.\u201d The scan shows a clot on the left. CT first would have saved the detour.' + (bleeding(s) ? ' His scalp is still bleeding.' : '') }
        : { title: 'He goes to the operating room', text: 'The room is empty. Nobody has called neurosurgery, and there is no scan to show where to open.' + (bleeding(s) ? ' His scalp is still bleeding.' : '') };
      return { title: G.has('dispo_burn') ? 'He leaves for the burn center' : 'He goes up to the pediatric ICU', text: 'Whatever is pressing on his brain is still there. He needs a scan and a neurosurgeon now.' + (bleeding(s) ? ' The pillow under his head is soaked with blood.' : '') };
    }
    if (reason === 'presenter') return { title: 'Case stopped', text: 'The case was ended from the presenter controls.' };
    return { title: 'Time is up', text: 'Five minutes have passed. ' + (s.tube ? 'He is intubated, but he has not had his scan.' : 'He still has no secured airway.') + (bleeding(s) ? ' The sheet under his head is soaked with blood.' : '') };
  };

  /* ------------------------------------------------------------------ questions */
  C.questionOrder = ['gcs', 'cushing'];
  C.questions = {
    gcs: {
      stem: 'On arrival his eyes stayed closed to pain, he only moaned, and both arms bent stiffly at the elbows and wrists. What was his GCS?',
      options: ['4', '6', '8', '9'],
      correct: 1,
      explain: 'No eye opening scores 1, moaning without words 2, and abnormal flexion 3. That adds up to 6. At 8 or less a child can\u2019t protect the airway and needs a tube.'
    },
    cushing: {
      stem: 'He arrived with a slow pulse, high blood pressure and irregular breathing. What do the three together mean?',
      options: ['Hemorrhagic shock', 'Spinal cord injury in the neck', 'Raised intracranial pressure with impending herniation', 'Pain'],
      correct: 2,
      explain: 'This is the Cushing response. The pressure rises to push blood into a tight skull, the pulse slows, and breathing fails as the brainstem is squeezed. Treat it now, before the scan.'
    }
  };

  /* -------------------------------------------------------------------- scoring */
  C.score = function (G) {
    var s = G.state, H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    if (bleeding(s) && !s.arrest) K.harmOnce(G, 'open_wound', s.rolled ? 'Left the scalp wound bleeding' : 'Left a bleeding scalp wound that nobody had found', 10);
    var opened = Math.min(W('jaw'), W('bvm')), helped = Math.min(opened, W('suction'));
    var breathing = Math.min(W('bvm'), W('tube'));
    var first = Math.min(W('cat_C'), W('cat_D'), W('cat_E'));
    var slipped = s.lowBP > 10 || s.relapse > 10;
    var sats = W('sats_ok'); if (slipped && sats < Infinity) sats = Math.max(sats, 151);
    var vented = H('vent_ok'), notes = [];
    if (s.lowO2 > 75) notes.push('His SpO2 was 94% or lower for ' + K.fmt(s.lowO2) + ' in total. The lowest was ' + Math.round(s.minSpo2) + '%.');
    if (s.lowBP > 3) notes.push('His systolic pressure was below ' + MIN_SBP + ' for ' + K.fmt(s.lowBP) + ' in total.');
    if (H('no_preox')) notes.push('The tube was attempted before he had been bagged to a safe SpO2, so he started with no reserve.');
    if (H('bloody_view')) notes.push('Nobody had suctioned his mouth before the laryngoscope went in. The view was poor and the attempt took longer.');
    if (H('setup_wrong') && H('tube_failed')) notes.push('The first tube chosen was the wrong size. A cuffed 5.5 fits an 8-year-old.');
    if (H('confirm_wrong')) notes.push('Your first choice for confirming the tube was not capnography.');
    if (H('osm_low')) notes.push('The first dose of hyperosmolar therapy was too small for his weight.');
    if (H('back') && s.blood > SHOWS && W('pressure') > 215) notes.push('By the time the scalp wound was treated he had lost enough blood for his heart rate to climb.');
    var sent = s.tube && (H('dispo_ct') || (H('dispo_or') && H('neurosurgeon')));
    return K.score(G, {
      critical: [
        { label: 'Jaw thrust with the neck held in line', target: '1:00', t: W('jaw'), tiers: [[60, 3], [120, 2], [Infinity, 1]], key: 'open' },
        { label: 'Blood suctioned from the mouth', target: '1:00', t: W('suction'), tiers: [[60, 2], [Infinity, 1]], key: 'open' },
        { label: 'Bag-mask with 100% oxygen', target: '1:15', t: W('bvm'), tiers: [[75, 5], [120, 3], [Infinity, 1]], key: 'bag' },
        { label: 'SpO2 above 94%, systolic above ' + MIN_SBP, target: '1:30, then kept', t: sats, tiers: [[90, 3], [150, 2], [Infinity, 1]], key: 'second' },
        { label: 'Intubated with the neck held in line', target: '2:30', t: W('tube_inline'), tiers: [[150, 6], [210, 4], [Infinity, 2]], key: H('tube_tilt') ? null : 'tube' },
        { label: 'Tube confirmed with capnography', target: 'at once', t: W('capno'), tiers: [[W('tube') + 20, 4], [Infinity, 2]], key: 'capno' },
        { label: 'Ventilation target set, not below 30', target: 'after the tube', t: s.mode === 'hard' ? Infinity : vented ? W('vent_ok') : W('capno'), tiers: vented ? [[Infinity, 3]] : [[-1, 3], [Infinity, 1]], key: 'vent' },
        { label: '3% saline or mannitol, right dose', target: '2:45', t: W('osm_right'), tiers: [[165, 6], [225, 4], [Infinity, 2]], key: 'osm' },
        { label: 'Head of the bed at 30 degrees', target: '3:00', t: W('head_up'), tiers: [[180, 3], [Infinity, 2]], key: 'head' },
        { label: 'Neurosurgery called', target: '4:00', t: W('neurosurgeon'), tiers: [[240, 2], [Infinity, 1]], key: 'neuro' },
        { label: 'Log roll', target: '3:30', t: W('back'), tiers: [[210, 2], [Infinity, 1]], key: 'roll' },
        { label: 'Pressure on the scalp wound', target: '3:45', t: W('pressure'), tiers: [[225, 2], [Infinity, 1]], key: H('back') ? 'scalp' : 'roll' },
        { label: 'Scalp wound closed with staples', target: 'before leaving', t: W('staple'), tiers: [[Infinity, 2]], key: H('back') ? 'scalp' : 'roll' },
        { label: 'Rewarmed', target: 'before leaving', t: W('blanket'), tiers: [[Infinity, 2]], key: 'blanket' }
      ],
      stop: { ok: helped < Infinity && (helped <= first || helped <= W('airway') + 30), note: 'You moved on through the survey before opening his airway.' },
      treated: breathing,
      reassess: [H('re_airway') || H('re_breathing'), H('re_disability')],
      regions: [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'], ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left arm'], ['sec_rarm', 'right arm'], ['back', 'back (log roll)']],
      adjuncts: [[sent, 3, 'dispo'], [s.tube && H('dispo_ct'), 2, 'dispo'], [H('glucose'), 2, 'glucose'], [H('gas'), 2], [H('cxr'), 1]],
      questions: { gcs: 5, cushing: 5 },
      notes: notes,
      teach: {
        arrest: ['A blocked airway finishes what the crash began', 'He arrived with a blocked airway and signs of herniation. Low oxygen and high CO2 raise the pressure in the head further. Open the airway first, then treat the pressure.'],
        open: ['Open the airway without moving the neck', 'An unconscious child\u2019s tongue falls back and blood pools in the mouth. Use a jaw thrust with the head and neck held in line, and suction.'],
        bag: ['Bag him before you tube him', 'He breathes too little to clear CO2, so a mask alone is not enough. Bag with 100% oxygen until the SpO2 is safe, then intubate.'],
        second: ['Protect the brain from a second injury', 'The crash caused the first injury. Low oxygen and low blood pressure cause the second one, and that one can be prevented. Keep SpO2 above 94% and systolic pressure above 70 plus twice the age.'],
        tube: ['GCS 8 or less needs a tube', 'He has no gag and a GCS of 6. Intubate with a cuffed 5.5 tube and video laryngoscope while someone holds the head and neck in line.'],
        vent: ['Aim for a normal CO2', 'Choose the target yourself: end-tidal CO2 35 to 40. Go to 30 to 35 only for a few minutes, while there are signs of herniation.'],
        osm: ['Bring the pressure down with 3% saline or mannitol', 'A blown pupil with a slow pulse and high pressure is herniation. Give 3% saline 2 to 5 mL/kg or mannitol 0.5 to 1 g/kg at once. Don\u2019t wait for the scan.'],
        head: ['Head up 30 degrees, neck midline', 'It costs nothing and lets blood drain from the head. Check that the collar and tube tie don\u2019t press on the neck veins.'],
        neuro: ['Call neurosurgery early', 'A blown pupil needs a neurosurgeon. Call while you treat, so the operating room is ready when the scan is done.'],
        roll: ['Look at the back of every injured child', 'He had a 6 cm scalp wound that could not be seen from the front. Children can lose a lot of blood from the scalp. A pulse that climbs in a child with a head injury means bleeding until proven otherwise.'],
        scalp: ['Stop scalp bleeding at once', 'Press firmly, then close the wound with staples. It takes a minute and protects his blood pressure, which his brain depends on.'],
        blanket: ['Rewarm to normal', 'He arrived at 35.0 \u00b0C. Cold blood clots poorly. Cover him and use warm fluids, but don\u2019t overheat him: fever harms an injured brain.'],
        glucose: ['Check the glucose in every unconscious child', 'Low glucose can cause coma, and it harms an injured brain. A bedside test takes seconds.'],
        dispo: ['CT, then the operating room', 'Once the airway is secure he needs a head CT, then the operating room with neurosurgery. The scan shows the surgeon where to open.'],
        stop: ['Stop at the threat', 'The first threat in this child is A. Open and clear the airway before you go on to circulation and pupils.']
      },
      harm: {
        no_inline: 'A child thrown from a bus has a neck injury until proven otherwise. Take the front of the collar off, and have one person hold the head and neck in line while the tube goes in.',
        hard_hv: 'A very low CO2 narrows the arteries of the brain and starves it of blood. Keep end-tidal CO2 at 35 to 40, or 30 to 35 for a few minutes while herniation signs persist.',
        long_hv: 'Mild hyperventilation only buys time. Go back to an end-tidal CO2 of 35 to 40 as soon as the pupil improves.',
        hypotonic: 'Hypotonic fluid moves water into the brain and makes it swell. Use 0.9% saline in a child with a head injury.',
        osm_high: 'The range is 2 to 5 mL/kg of 3% saline, or 0.5 to 1 g/kg of mannitol.',
        open_wound: 'A scalp wound can bleed a child into shock, and low blood pressure is what an injured brain tolerates least. Log roll, press, and staple before he leaves.',
        ct: 'He had no gag and was breathing less and less. Secure the airway before any scan.',
        unsafe: 'With a GCS of 6 and no gag he can lose his airway at any moment. Intubate before he leaves the bay.'
      },
      priority: ['open', 'stop', 'bag', 'tube', 'osm', 'roll', 'scalp', 'second', 'vent', 'neuro', 'head', 'capno'],
      core: [
        'The first injury is done. Prevent the second one: keep oxygen, blood pressure and CO2 normal.',
        'Slow pulse, high pressure and a blown pupil mean herniation: 3% saline or mannitol, head up, neurosurgery, then CT.',
        'Full exposure includes the back of the head. Log roll every injured child.'
      ],
      outcome: outcome(G)
    });
  };
  function outcome(G) {
    var s = G.state, H = function (id) { return G.has(id); };
    if (H('arrest')) return 'He arrested at ' + K.fmt(s.arrestAt) + (s.tube ? ', intubated, with the pressure in his head still rising.' : ' with no secured airway.');
    var eye = s.icp >= FIXED ? 'Both pupils were fixed' : s.icp < EASED ? 'His left pupil was coming down' : 'His left pupil was still fixed';
    return (s.tube ? 'Intubated at ' + K.fmt(G.when('tube')) + '. ' : 'He was never intubated. ') + eye + ' at the end, with a heart rate of ' + Math.round(s.v.hr) + ' and a pressure of ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + '. '
      + (bleeding(s) ? (s.rolled ? 'His scalp wound was found but not treated.' : 'Nobody had seen the wound on the back of his head.') : 'The scalp wound was found and the bleeding stopped.');
  }

  K.finish();
  // once compressions have started nobody examines or treats anything else
  Object.keys(A).forEach(function (id) {
    var act = A[id];
    A[id] = function (G) { if (G.state.arrest) G.say('nurse', 'We\u2019re doing compressions!'); else act(G); };
  });
  return C;
})();
