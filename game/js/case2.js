/* Case 2: airway burn and smoke inhalation (the A in xABCDE).
 *
 * 6-year-old, 20 kg, about ten minutes in smoke. The airway is open on arrival and swells shut over 3:30.
 * Clinical content follows the approved blueprint (spec/BLUEPRINTS.md). Built on js/kit.js, which holds
 * everything the cases share; this file is the model for cases 3 to 5.
 *
 * One number drives the untreated course: s.swell, seconds of swelling so far. It runs with the clock until
 * the airway is secured by a tube or a needle cricothyroidotomy.
 */
window.CASES = window.CASES || {};
window.CASES.case2 = (function () {
  'use strict';

  var KG = 20, BURN = 15;                    // weight, kg; burned share of body surface, %
  var LOUD = 120, CLOSED = 210, DEAD = 270;  // seconds of swelling: loud stridor, airway shut, arrest
  var TUBE_S = 18;                           // time an intubation takes
  var STRIDOR_HEARD_BY = 45;                 // stridor can be heard by now even if nobody examined the airway

  var C = {
    id: 'case2',
    tag: 'Case 2',
    title: 'Bus crash casualty',
    subtitle: '6-year-old girl, 20 kg',
    boardLine: 'Back of the bus. Ten minutes in smoke. Burns, hoarse voice.',
    diagnosis: 'Airway burn with smoke inhalation (A)',
    lesson: 'Hoarseness, stridor and soot mean the airway is closing. Intubate early, while a tube still fits.',
    monitorLabel: '6 Y  20 KG',
    patientLine: '6-year-old girl, 20 kg, from the back of the bus',
    duration: 300,
    handover: 'Six-year-old pulled from the back of the bus, about ten minutes in smoke. Burns to the face, neck, chest and right arm. Hoarse voice, coughing up black sputum. On a non-rebreather. One IV in the left hand.',
    arrivalVitals: [['HR', '136'], ['BP', '104/66'], ['RR', '32'], ['SpO2', '99% on oxygen'], ['Temp', '36.9 \u00b0C'], ['GCS', '14']],
    sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarised by Ramasamy (Injury 2026), with pediatric and burn points from Abady et al. (Int J Emerg Med 2026). Tube size, burn fluid formula and the needle cricothyroidotomy age limit are standard teaching approved by the course physician. This is a teaching simulation, not a clinical protocol.',
    vent: { mode: 'PRVC', rate: 22, tv: 140, peep: 5, fio2: 1.0, pip: 24 }
  };
  var K = window.CaseKit(C, { he: 'she', him: 'her', his: 'her', kg: KG });
  var A = C.actions, tbl = K.tbl, found = K.found, react = K.react;

  /* Vital signs while the airway is unprotected, by seconds of swelling. */
  var T = {
    hr:   [[0, 136], [LOUD, 148], [150, 156], [CLOSED, 162], [235, 110], [255, 58], [DEAD, 40]],
    sbp:  [[0, 104], [LOUD, 110], [CLOSED, 116], [235, 90], [255, 60], [DEAD, 40]],
    dbp:  [[0, 66], [LOUD, 70], [CLOSED, 74], [235, 55], [255, 35], [DEAD, 22]],
    rr:   [[0, 32], [LOUD, 40], [170, 44], [CLOSED, 30], [235, 14], [DEAD, 5]],
    spo2: [[0, 99], [150, 98], [180, 92], [CLOSED, 82], [235, 64], [DEAD, 45]],
    perf: [[0, 0.85], [CLOSED, 0.7], [235, 0.35], [DEAD, 0.05]],
    gcs:  [[0, 14], [140, 14], [175, 12], [CLOSED, 9], [230, 6], [DEAD, 3]]
  };
  var SECURED = { hr: 112, sbp: 100, dbp: 62, rr: C.vent.rate, spo2: 100, perf: 0.85, etco2: 39 };    // where she settles

  /* ------------------------------------------------------------------ setup */
  C.init = function (G) {
    G.state = K.baseState({ temp: 36.9, o2: true, iv: true, swell: 0, cric: false, sheets: false, fluids: false, bolusMl: 0, iced: false, analgesia: false });
    K.monitor(G);
    G.mon.setAlarmLimits({ rr: [10, 45] });
    vitals(G, 0); K.push(G); layers(G); animate(G);
  };
  C.onStart = function (G) { G.say('patient', '(hoarse) My throat hurts. It\u2019s hard to breathe.'); };

  function secured(s) { return s.tube || s.cric; }
  function shut(s) { return !secured(s) && s.swell >= CLOSED; }
  function stridor(s) { return s.swell >= CLOSED ? 'none' : s.swell >= LOUD ? 'loud' : s.swell >= 40 ? 'clear' : 'faint'; }

  /* ------------------------------------------------------------- physiology */
  function vitals(G, dt) {
    var s = G.state, v = s.v, k;
    if (s.arrest) { v.hr = 36; v.sbp = v.dbp = v.rr = v.perf = 0; v.spo2 = 40; v.gcs = 3; v.crt = 6; return; }
    if (secured(s)) {
      for (k in SECURED) v[k] = K.ease(v[k] == null ? SECURED[k] : v[k], SECURED[k], dt, k === 'rr' ? 2 : 11);
      if (s.cric && !s.tube) v.spo2 = Math.min(v.spo2, 95);         // a needle airway oxygenates but does not ventilate well
      v.gcs = 3; v.crt = 2;
      return;
    }
    for (k in T) v[k] = tbl(s.swell, T[k]);
    v.hr -= s.analgesia ? 6 : 0;
    v.gcs = Math.round(v.gcs); v.crt = s.swell < CLOSED ? 2 : 4; v.etco2 = 45;
  }

  C.tick = function (G, dt) {
    var s = G.state;
    if (!s.arrest) {
      if (!secured(s) && !(s.intubating && s.swell < CLOSED)) s.swell += dt;      // the bag holds her while the tube goes in
      var rate = s.iced ? -1.2 : s.blanket ? 0.08 : s.exposed && !s.sheets ? -0.3 : s.exposed ? -0.12 : -0.05;
      s.temp = Math.max(33.5, Math.min(37, s.temp + rate * dt / 60));
    }
    vitals(G, dt);
    if (!s.arrest && s.swell >= DEAD && !secured(s)) K.arrest(G);
    animate(G);
    if (s.arrest && G.t - s.arrestAt > 7) { G.end('arrest'); return; }

    var open = !secured(s) && !s.intubating;
    K.cue(G, 'louder', open && s.swell >= 60, 'nurse', 'That noise when she breathes in is getting louder.');
    K.cue(G, 'loud', open && s.swell >= LOUD, 'nurse', 'I can hear the stridor from the end of the bed now. She can hardly speak.');
    K.cue(G, 'drop', open && s.swell >= 165, 'nurse', 'Her sats are dropping and she\u2019s getting sleepy.');
    K.cue(G, 'shut', open && shut(s), 'anesthesia', 'There is no air moving at all. Her airway has closed!');
    K.cue(G, 'cannot', shut(s) && G.has('tube_failed') && s.swell > CLOSED + 5, 'anesthesia', 'I can\u2019t intubate and I can\u2019t ventilate her from above.');
    K.cue(G, 'smolder', !s.exposed && G.t > 100, 'nurse', 'Her top is still smoldering at the shoulder.');
    K.cue(G, 'nocheck', s.tube && !s.capno && G.t > G.when('tube') + 15, 'anesthesia', 'We still haven\u2019t proved this tube is in the right place.');

    if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; K.push(G); layers(G); }
  };

  /* --------------------------------------------------------------- pictures */
  function layers(G) {
    var s = G.state, L = [s.exposed ? 'patient_exposed.png' : 'patient_clothed.png', 'ov_monitoring.png', 'ov_iv_left.png'];
    if (s.exposed && !s.blanket) L.push('ov_ecg_leads.png');
    if (s.sheets) L.push('ov_burn_sheets.png');
    if (s.blanket) L.push('ov_blanket.png');
    if (s.fluids || s.bolusMl) L.push('ov_fluid_saline.png');
    if (s.tube) L.push('ov_ett.png');
    else if (s.cric) L.push('ov_cric.png');
    else if (s.intubating || G.t < (s.bagUntil || 0)) L.push('ov_bvm.png');
    else L.push('ov_o2_mask.png');
    K.show(G, L);
    var blue = secured(s) ? 0 : Math.max(0, Math.min(1, (90 - s.v.spo2) / 35));
    K.tint(G, s.arrest ? 0.8 : 0, blue);
    if (G.anim) G.anim.setVariant('breath', secured(s) ? 'breath_vent' : null);
  }
  K.layers = layers;

  C.anim = {
    cameraAngle: -7.5,
    headLimit: { ov_ett: 0, ov_cric: 0, ov_bvm: 0 },         // the head stays straight with an airway device in
    gcsLevels: [[14, 'alert'], [11, 'drowsy'], [9, 'obtunded'], [0, 'unresponsive']]
  };
  var EFFORT = [[0, 0.65], [LOUD, 0.95], [170, 1], [CLOSED, 0.75], [235, 0.3]];       // how hard she works, share of the deepest breath
  function animate(G) {
    if (!G.anim) return;
    var s = G.state;
    G.anim.setState({
      rr: s.v.rr, depth: secured(s) ? 0.6 : tbl(s.swell, EFFORT),
      level: secured(s) || s.intubating ? 'sedated' : G.anim.levelFor(s.v.gcs),
      breathing: !s.arrest, agonal: !s.arrest && !secured(s) && s.swell >= DEAD - 22
    });
  }

  /* ----------------------------------------------- primary survey: what the examiner finds */
  A.scan = function (G) { found(G, 'scan', 'x', 'External bleeding', 'No external bleeding from head to toe. Burns to the face, neck, chest and right arm, with a scorched top.'); };
  A.airway = function (G) {
    var s = G.state, n = stridor(s), t, img = { img: 'closeup_mouth.jpg', cap: 'Mouth and nose' };
    if (s.tube) t = 'Cuffed 5.0 tube tied at the lips. ' + (s.capno ? 'Steady CO2 waveform.' : 'Position not yet confirmed.');
    else if (s.cric) t = 'Needle through the cricothyroid membrane, oxygen going in. Nothing passes from above. This buys minutes, not hours.';
    else if (n === 'none') t = 'No voice, no stridor and no air movement. The lips and tongue are grossly swollen. The airway has closed.';
    else t = 'Hoarse voice, ' + (n === 'loud' ? 'only single words. Loud stridor on every breath in' : n === 'clear' ? 'short phrases. Clear stridor on breathing in' : 'speaks in sentences. Faint stridor on breathing in')
      + '. Soot in the mouth and nose, singed eyebrows, black sputum, swollen lips.';
    found(G, 'airway', 'A', 'Airway', t, secured(s) ? {} : img);
    if (secured(s)) { G.mark('re_airway'); return; }
    react(G, 'voice');
    if (n === 'faint' && !s.cues.talk) { s.cues.talk = true; G.say('patient', '(hoarse) It hurts to swallow.'); }
  };
  A.breathing = function (G) {
    var s = G.state, v = s.v, t;
    if (secured(s)) { t = 'Chest rises equally with each ventilator breath. Equal air entry with scattered wheeze.'; G.mark('re_breathing'); }
    else if (shut(s)) t = 'She is straining but the chest draws in and no air enters. Silent on both sides.';
    else t = 'Fast breathing, rate ' + Math.round(v.rr) + ', with the notch above the breastbone drawing in. Equal air entry, scattered wheeze on both sides. Trachea midline.';
    found(G, 'breathing', 'B', 'Breathing', t + (s.cohb ? '' : ' The pulse oximeter reads ' + Math.round(v.spo2) + '%.'));
  };
  A.circ = function (G) {
    var v = G.state.v;
    found(G, 'circ', 'C', 'Circulation', (v.crt <= 2 ? 'Warm hands and feet.' : 'Dusky, cooling hands.') + ' Capillary refill ' + v.crt + ' seconds. Left radial pulse ' + K.pulseWord(v) + ', rate ' + Math.round(v.hr) + '. No sign of hemorrhagic shock.');
  };
  A.disability = function (G) {
    var s = G.state, g = s.v.gcs;
    found(G, 'disability', 'D', 'Disability', secured(s) ? 'Sedated and paralysed for the airway. Pupils 3 mm, equal and reactive.'
      : (g >= 14 ? 'Drowsy but answers questions.' : g >= 9 ? 'Hard to rouse and confused.' : 'Unresponsive.') + ' GCS ' + g + ' (' + K.gcsParts(g) + '). Pupils 4 mm, equal and reactive.' + (g >= 13 ? ' Moves all four limbs.' : ''),
      { img: 'closeup_pupils.jpg', cap: 'Pupils equal and reactive' });
    if (!secured(s)) react(G, 'voice');
  };
  A.expose = function (G) {
    var s = G.state;
    if (s.exposed) { G.say('nurse', 'Her burned clothes are already off.'); return; }
    s.exposed = true; layers(G);
    found(G, 'expose', 'E', 'Exposure', 'Smoldering top and a metal bracelet removed. Moist, blistered partial-thickness burns of the face, neck, upper chest and right arm, about ' + BURN + '% of body surface.', { img: 'closeup_chest.jpg', cap: 'Neck and chest burns' });
  };

  /* ------------------------------------------------------------ secondary survey */
  function sec(id, title, text, img, cap) { A[id] = function (G) { found(G, id, '2', title, text, img ? { img: img, cap: cap } : {}); }; }
  sec('sec_head', 'Head and face', 'Partial-thickness burns of the lower face, singed eyebrows and lashes, soot round the nostrils. Scalp intact with no swelling. Ears clear.', 'closeup_face.jpg', 'Face');
  sec('sec_neck', 'Neck', 'Burns across the front of the neck, not circumferential. No midline tenderness. Trachea midline, neck veins flat.');
  sec('sec_chest', 'Chest wall', 'Partial-thickness burns of the upper chest, not circumferential, so they do not limit chest movement. No tenderness or crepitus.', 'closeup_chest.jpg', 'Chest');
  sec('sec_abdo', 'Abdomen', 'Soft and not tender. No burns, bruising or seat belt mark.', 'closeup_abdomen.jpg', 'Abdomen');
  sec('sec_pelvis', 'Pelvis', 'Stable and not tender. No burns, no blood.');
  sec('sec_legs', 'Legs', 'No burns, deformity or tenderness. Feet are warm with good pulses.');
  sec('sec_larm', 'Left arm', 'No burns. The IV in the back of the hand runs well.');
  sec('sec_rarm', 'Right arm', 'Moist, blistered partial-thickness burns from the shoulder to the forearm, not circumferential. Radial pulse strong, fingers warm. No escharotomy needed.', 'closeup_burn_arm.jpg', 'Right arm');
  sec('back', 'Log roll', 'Rolled in line with three people. No burns on the back. Spine: no step-off, bruising or tenderness.', 'logroll.jpg', 'Log roll');
  sec('sample', 'SAMPLE history', 'From her older brother. Symptoms: sore throat, cough. Allergies: none. Medications: albuterol inhaler. Past history: asthma. Last meal: 3 hours ago. Events: trapped at the back of the bus in thick smoke for about ten minutes.');
  A.fluorescein = function (G) { found(G, 'fluorescein', null, 'Eye examination', 'No fluorescein uptake. Both corneas are intact.', { img: 'closeup_eye_fluorescein.jpg', cap: 'Fluorescein under blue light' }); };

  /* ------------------------------------------------------------------ treatment */
  A.rsi = function (G) {
    function go() {
      K.intubate(G, {
        setups: [
          'Direct laryngoscope, uncuffed 6.5 tube',
          'Video laryngoscope, cuffed 5.0 tube, with a 4.5 and a 4.0 open and ready',
          'Video laryngoscope, cuffed 6.5 tube, no spare',
          'Laryngeal mask airway'
        ],
        right: 1, dur: TUBE_S,
        possible: function (G) { return G.state.swell < CLOSED; },
        wrongText: 'It won\u2019t pass. The cords are too swollen for that. Back on the bag. I need a smaller cuffed tube and the video laryngoscope.',
        fail: function (G) { G.say('anesthesia', 'I can\u2019t see an opening at all. The swelling has closed over the cords. I can\u2019t get a tube in!'); },
        done: function (G) {
          layers(G);
          G.finding('Intubation', 'Red, swollen, sooty cords with a narrow opening. A cuffed 5.0 tube passes at the first look.', { img: 'closeup_vl_view.jpg', cap: 'Video laryngoscope view' });
        }
      });
    }
    var s = G.state;
    if (s.tube || G.busy('rsi') || G.answers.predict) { go(); return; }
    G.ask('predict').then(go);
  };
  A.bvm = function (G) {
    var s = G.state;
    if (secured(s)) { G.say('anesthesia', 'She is secured. No need to bag by mask.'); return; }
    if (shut(s)) { s.bagUntil = G.t + 6; layers(G); G.say('anesthesia', 'Two hands on the mask and nothing is going in.'); return; }
    G.say('anesthesia', 'She is still moving air herself. Bagging won\u2019t stop that swelling.');
  };
  A.jaw = function (G) { G.say('anesthesia', shut(G.state) ? 'It makes no difference. The swelling is at the cords.' : 'Her airway isn\u2019t blocked by the tongue. A jaw thrust won\u2019t help swelling.'); };
  A.suction = function (G) { G.say('nurse', 'Black, sooty secretions cleared. The stridor hasn\u2019t changed.'); };
  A.cric = function (G) {
    var s = G.state;
    if (s.cric || s.tube) { G.say('anesthesia', 'Her airway is already secured.'); return; }
    if (!shut(s)) {
      G.mark('cric_early');
      K.harmOnce(G, 'cric', 'Asked for a needle cricothyroidotomy while a tube could still be passed', 5);
      G.say('anesthesia', 'She is still moving air. Let me intubate from above while there is room.');
      return;
    }
    if (!G.task('cric', 'Needle cricothyroidotomy', 8, function () {
      if (s.arrest) return;
      s.cric = true; G.mark('cric'); layers(G);
      G.say('anesthesia', 'Needle is in and oxygen is flowing. Her sats are coming up. This is a bridge to a surgical airway.');
    })) return;
    G.say('anesthesia', 'Going through the cricothyroid membrane.');
  };
  A.o2 = function (G) { G.mark('o2'); G.say('nurse', 'She is on 100% oxygen, 15 litres by non-rebreather. I\u2019ll keep it on whatever the sats say.'); };
  A.o2_wean = function (G) {
    G.mark('o2_wean'); K.harmOnce(G, 'o2_wean', 'Turned the oxygen down because the pulse oximeter read normal', 10);
    G.say('nurse', 'She\u2019s been in smoke for ten minutes. Are you sure we can believe that number? I\u2019m leaving the mask on.');
    G.ask('spo2');
  };
  A.sheets = function (G) {
    var s = G.state;
    if (s.sheets) { G.say('nurse', 'The burns are already covered.'); return; }
    if (!s.exposed) { G.say('nurse', 'Her top is still smoldering. It has to come off before I cover anything.'); return; }
    s.sheets = true; s.iced = false; G.mark('sheets'); layers(G);
    G.say('nurse', 'Clean dry sheets over the burns.');
  };
  A.ice = function (G) {
    var s = G.state;
    G.mark('ice'); K.harmOnce(G, 'ice', 'Cooled the burns with ice', 10);
    s.iced = true;
    G.say('nurse', 'Ice packs on. She is shivering hard.');
  };
  A.crystalloid = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (G.busy('cryst')) { G.say('nurse', 'A bolus is already running.'); return; }
    G.choose('IV fluid bolus', 'She weighs 20 kg. What do you want to give?', [
      '200 mL of warm crystalloid (10 mL/kg)',
      '400 mL of warm crystalloid (20 mL/kg)',
      'No bolus. Calculate burn fluids instead'
    ]).then(function (i) {
      if (i < 0) return;
      if (i === 2) { A.burn_fluids(G); return; }
      var ml = i ? 400 : 200;
      s.bolusMl += ml; G.mark('bolus'); layers(G);
      G.task('cryst', 'Bolus ' + ml + ' mL running', 20, function () { if (!s.arrest) G.say('nurse', 'The bolus is in.'); });
      if (s.bolusMl <= 200) { G.say('nurse', '200 mL going in. Her hands are warm and her pressure is normal, so she doesn\u2019t look shocked to me.'); return; }
      G.harm('bolus', 'Gave a large fluid bolus with no sign of shock', 5);
      G.say('nurse', 'It\u2019s running. She has warm hands and a normal pressure, though. Extra fluid will make that airway swell faster.');
      if (!secured(s)) s.swell += 8;
    });
  };
  A.burn_fluids = function (G) {
    var s = G.state;
    if (s.fluids) { G.say('nurse', 'Burn fluids are already running by the formula.'); return; }
    G.choose('Burn fluid calculation', 'She weighs 20 kg with partial-thickness burns over ' + BURN + '% of her body, less than an hour old. Which lactated Ringer\u2019s order is right?', [
      '450 mL over 24 hours, half in the first 8 hours: about 28 mL/hour',
      '900 mL over 24 hours, half in the first 8 hours: about 56 mL/hour',
      '1800 mL over 24 hours, half in the first 8 hours: about 113 mL/hour'
    ]).then(function (i) {
      if (i < 0) return;
      if (i !== 1) {
        G.mark('calc_wrong');
        G.say('nurse', 'I make that ' + (i ? '6' : '1.5') + ' mL per kilo for each percent burned. The formula says 3 to 4. Can you work it out again before I start it?');
        return;
      }
      s.fluids = true; G.mark('fluids'); layers(G);
      G.say('nurse', '3 mL times 20 kilos times ' + BURN + ' is 900 mL. Warm lactated Ringer\u2019s running at 56 mL an hour. We\u2019ll adjust to her urine output.');
    });
  };
  A.fentanyl = function (G) {
    var s = G.state;
    if (s.analgesia) { G.say('nurse', 'She has had fentanyl already.'); return; }
    s.analgesia = true; G.mark('fentanyl');
    G.say('nurse', 'Fentanyl 20 micrograms given.'); react(G, 'calm');
  };

  /* ---------------------------------------------------------------------- tests */
  C.gas = function (G) {
    return { ph: secured(G.state) ? 7.29 : 7.25, co2: secured(G.state) ? 41 : 49, lact: 4.1, na: 138, k: 4.1, ca: 1.20, glu: 128, hb: 12.1,
      note: 'PaO2 310 mmHg. A normal PaO2 does not rule out carbon monoxide. Raised lactate after smoke: think of cyanide too.' };
  };
  C.cohb = function (G) {
    G.state.cohb = true;
    return {
      text: 'carboxyhemoglobin 28%, methemoglobin 0.8%. True oxygen saturation is about 71% while the pulse oximeter reads ' + Math.round(G.state.v.spo2) + '%.',
      after: function () { if (!G.answers.spo2) G.ask('spo2'); }
    };
  };
  A.cxr = function (G) { K.test(G, 'cxr', 'Portable chest X-ray', 20, function () { return ['Chest X-ray', (G.state.tube ? 'Tube tip 2 cm above the carina. ' : '') + 'Lungs clear for now. No pneumothorax or rib fractures. Early films are often normal after smoke inhalation.']; }); };
  A.fast = function (G) { K.test(G, 'fast', 'FAST scan', 15, function () { return ['FAST', 'No free fluid. No pericardial effusion. Lung sliding on both sides.']; }); };

  /* ---------------------------------------------------------------------- calls */
  A.burn_center = function (G) {
    if (!G.mark('burn_center')) { G.say('burn', 'We have a bed ready for her.'); return; }
    G.say('burn', secured(G.state) ? 'We\u2019ll take her. Dry sheets only, and send the carboxyhemoglobin with her.' : 'We\u2019ll take her. With stridor she needs a tube before she goes anywhere.');
  };
  A.anesthesia = function (G) { G.mark('anesthesia'); G.say('anesthesia', secured(G.state) ? 'I\u2019ll stay with the tube.' : 'I\u2019m at the head of the bed. I don\u2019t like that voice. Say when you want the tube.'); };
  A.surgeon = function (G) { G.mark('surgeon'); G.say('surgeon', 'No surgical bleeding that I can see. Sort out that airway first.'); };

  /* ---------------------------------------------------------------- disposition */
  C.onDispo = function (G, where) {
    var s = G.state;
    if (where === 'ct') { if (secured(s)) G.harm('ct', 'Sent her to CT with nothing to look for', 5); else G.harm('ct', 'Sent a child with a threatened airway to CT', 15); }
    else if (!secured(s)) G.harm('unsafe', 'Moved the child without securing the airway', 15);
  };
  C.endLine = function (G, reason) {
    var s = G.state, safe = secured(s);
    if (reason === 'arrest') return { title: 'The child has arrested', text: 'Her airway swelled shut and no oxygen reached her lungs. The team is doing compressions while the surgeon opens her neck.' };
    if (reason === 'dispo') {
      if (G.has('dispo_ct')) return { title: 'She is wheeled to CT', text: safe ? 'The scan shows nothing that changes her care. Her burns and smoke injury still need intensive care.' : 'Halfway there, the stridor stops.' };
      if (!safe) return { title: 'She leaves the bay', text: 'The stridor gets louder in the corridor.' };
      if (G.has('dispo_burn')) return { title: 'On the way to the burn center', text: s.tube ? 'The transport team takes her, intubated and on 100% oxygen.' : 'The transport team is uneasy. A needle airway may not last the journey.' };
      if (G.has('dispo_or')) return { title: 'She goes to the operating room', text: 'There is nothing to operate on today. She is moved on to intensive care.' };
      return { title: 'She goes up to the pediatric ICU', text: s.tube ? 'She is intubated and on 100% oxygen. The burn center transfer is being arranged.' : 'The needle in her neck is holding for now. The ENT surgeon is on the way to give her a definitive airway.' };
    }
    if (reason === 'presenter') return { title: 'Case stopped', text: 'The case was ended from the presenter controls.' };
    return { title: 'Time is up', text: safe ? 'Five minutes have passed. The intensive care team takes over an intubated child.' : 'Five minutes have passed.' };
  };

  /* ------------------------------------------------------------------ questions */
  C.questionOrder = ['predict', 'spo2'];
  C.questions = {
    predict: {
      stem: 'Which finding best predicts that she will lose her airway?',
      options: ['A respiratory rate of 32', 'Partial-thickness burns of the arm', 'Hoarseness and stridor with soot in the airway', 'An SpO2 of 99% on oxygen'],
      correct: 2,
      explain: 'Hoarseness, stridor and soot mean the upper airway itself is burned and swelling. It will get narrower over minutes to hours, so intubate while a tube still fits.'
    },
    spo2: {
      stem: 'The pulse oximeter read 99% on arrival. Why was that not reassuring in this child?',
      options: [
        'The probe reads low on cold fingers',
        'A standard pulse oximeter reads carboxyhemoglobin as oxygenated hemoglobin',
        'Oxygen by mask always raises the reading to 99%',
        'Burned skin blocks the light from the probe'
      ],
      correct: 1,
      explain: 'Carboxyhemoglobin absorbs red light much like oxyhemoglobin, so SpO2 looks normal while oxygen delivery is poor. Measure carboxyhemoglobin with co-oximetry and keep 100% oxygen on.'
    }
  };

  /* -------------------------------------------------------------------- scoring */
  C.score = function (G) {
    var s = G.state, H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    var call = W('rsi'), heard = Math.min(W('airway'), STRIDOR_HEARD_BY), deadline = heard + 90;
    var secure = Math.min(W('tube'), W('cric'));
    var first = Math.min(W('cat_C'), W('cat_D'), W('cat_E'));
    var notes = [];
    if (H('tube_failed') && s.cric) notes.push('Intubation was tried after the airway had closed. The needle cricothyroidotomy rescued her.');
    if (H('setup_wrong')) notes.push('The first set-up chosen could not pass the swollen cords.');
    if (H('calc_wrong')) notes.push('The first burn fluid rate you chose was wrong. 3 mL \u00d7 20 kg \u00d7 15% is 900 mL over 24 hours, half of it in the first 8 hours.');
    if (s.bolusMl === 200) notes.push('She had one 10 mL/kg bolus. She had no signs of shock, so burn fluids by formula were enough.');
    if (H('confirm_wrong')) notes.push('Your first choice for confirming the tube was not capnography.');
    return K.score(G, {
      critical: [
        { label: '100% oxygen kept on', target: 'throughout', t: H('o2_wean') ? Infinity : 0, tiers: [[0, 3]], key: 'o2' },
        { label: 'Called for intubation', target: K.fmt(deadline), t: call, tiers: [[deadline, 9], [CLOSED - TUBE_S, 5], [Infinity, 1]], key: 'early' },
        { label: 'Airway secured', target: 'before it closes', t: secure, tiers: [[CLOSED - 5, 7], [Infinity, 3]], key: 'early' },
        { label: 'Video laryngoscope, cuffed 5.0, smaller tube ready', target: 'first attempt', t: H('setup_first') ? W('setup_first') : Infinity, tiers: [[Infinity, 5]], key: 'setup' },
        { label: 'Tube confirmed with capnography', target: 'at once', t: W('capno'), tiers: [[W('tube') + 20, 5], [Infinity, 3]], key: 'capno' },
        { label: 'Blood gas with co-oximetry', target: 'before leaving', t: W('cohb'), tiers: [[Infinity, 4]], key: 'cohb' },
        { label: 'Burning clothes and jewelry off', target: '3:00', t: W('expose'), tiers: [[180, 3], [Infinity, 2]], key: 'clothes' },
        { label: 'Burns covered with clean dry sheets', target: 'before leaving', t: W('sheets'), tiers: [[Infinity, 2]], key: 'sheets' },
        { label: 'Burn fluids by formula', target: 'before leaving', t: W('fluids'), tiers: [[Infinity, 4]], key: 'fluids' },
        { label: 'IV analgesia', target: 'before leaving', t: W('fentanyl'), tiers: [[Infinity, 1]], key: 'analgesia' },
        { label: 'Burn center called', target: 'before leaving', t: W('burn_center'), tiers: [[Infinity, 2]], key: 'burn_center' }
      ],
      stop: { ok: call < Infinity && (call <= first || call <= W('airway') + 30), note: 'You moved on through the survey before acting on the airway.' },
      treated: secure,
      reassess: [H('re_airway'), H('re_breathing')],
      regions: [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'], ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left arm'], ['sec_rarm', 'right arm'], ['back', 'back (log roll)']],
      adjuncts: [[(H('dispo_picu') || (H('dispo_burn') && H('burn_center'))) && secured(s), 5, 'dispo'], [H('gas'), 2], [H('cxr'), 2], [H('fluorescein'), 1]],
      questions: { predict: 5, spo2: 5 },
      notes: notes,
      teach: {
        arrest: ['A burned airway closes fast', 'The airway was open when she arrived. Swelling closed it within minutes. The time to intubate is when you first hear hoarseness or stridor.'],
        early: ['Intubate early, before the swelling wins', 'Hoarseness, stridor and soot in the mouth mean the upper airway is burned. Call for intubation as soon as you hear them, while a tube still fits.'],
        setup: ['Best kit for the first attempt', 'ATLS 11 favors video laryngoscopy. Use a cuffed tube, 5.0 for this 6-year-old, with smaller tubes open in case the cords are swollen.'],
        o2: ['100% oxygen, whatever the pulse oximeter says', 'High-flow oxygen speeds the clearance of carbon monoxide. Do not wean it on a normal SpO2.'],
        cohb: ['Measure carboxyhemoglobin', 'A standard pulse oximeter cannot tell carboxyhemoglobin from oxyhemoglobin. After smoke in a closed space, send co-oximetry.'],
        clothes: ['Stop the burning', 'Take off smoldering clothes and jewelry early. They hold heat, and rings and bracelets become tight as tissue swells.'],
        sheets: ['Cover burns with clean dry sheets', 'Dry sheets ease pain and protect the burn. Do not use wet or iced dressings.'],
        fluids: ['Burn fluids by formula', 'From about 15% body surface, start warm lactated Ringer\u2019s at 3 to 4 mL/kg for each percent burned over 24 hours, half in the first 8 hours. For her, 3 mL \u00d7 20 kg \u00d7 15 is 900 mL, or about 56 mL/hour to start. Then follow the urine output.'],
        analgesia: ['Treat the pain', 'Partial-thickness burns are very painful. Give small IV opioid doses early.'],
        burn_center: ['Call the burn center early', 'Burns of the face and airway in a child need a burn center. Call as soon as the airway is safe.'],
        dispo: ['Intensive care, then the burn center', 'She needs a secured airway, a ventilator and 100% oxygen. Nothing in this case needs a CT scan now.'],
        stop: ['Stop at the threat', 'The threat in this child is A. Call for the tube when you hear the stridor, then go on to breathing and circulation.']
      },
      harm: {
        o2_wean: 'SpO2 is falsely high in carbon monoxide poisoning. Her carboxyhemoglobin was 28%, so she needs 100% oxygen until it is cleared.',
        cric: 'The needle is the rescue for a child under 12 who can be neither intubated nor ventilated. While she still moves air, intubate from above.',
        ice: 'Ice deepens the burn and chills a small child. Cover with clean dry sheets instead.',
        bolus: 'She had warm hands, a 2-second refill and a normal pressure. Extra fluid worsens airway and tissue swelling. Use the burn formula.',
        ct: 'No scan is worth losing an airway for. Secure it first, and only scan if the result will change what you do.',
        unsafe: 'An airway that is swelling will close on the way. Secure it before the child leaves the bay.'
      },
      priority: ['early', 'stop', 'cohb', 'setup', 'o2', 'capno', 'fluids', 'clothes', 'sheets'],
      core: [
        'Hoarseness, stridor and soot: call for the tube now, while it still fits.',
        'A normal SpO2 means nothing after smoke. Send co-oximetry and keep 100% oxygen on.',
        'Cover burns with clean dry sheets and work out her fluids by the burn formula.'
      ],
      outcome: H('arrest') ? 'Her airway swelled shut and she arrested at ' + K.fmt(s.arrestAt) + '.'
        : s.tube ? 'Intubated at ' + K.fmt(W('tube')) + ', before the airway closed. She left the bay with a heart rate of ' + Math.round(s.v.hr) + (H('cohb') ? ', on 100% oxygen for a carboxyhemoglobin of 28%.' : '. Nobody had measured her carboxyhemoglobin.')
        : s.cric ? 'The airway closed before a tube was passed. A needle cricothyroidotomy at ' + K.fmt(W('cric')) + ' saved her.'
        : 'She left the bay with a closing airway and no tube.'
    });
  };

  K.finish();
  /* Once the pulse is lost the case ends in a few seconds, whatever is ordered. */
  Object.keys(A).forEach(function (id) {
    var act = A[id];
    A[id] = function (G) {
      if (!G.state.arrest) { act(G); return; }
      G.say('nurse', id === 'circ' ? 'No pulse. We are doing compressions.' : 'We\u2019re doing compressions!');
    };
  });
  return C;
})();
