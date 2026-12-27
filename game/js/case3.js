/* Case 3: tension pneumothorax (the B in xABCDE).
 *
 * 12-year-old, 40 kg, thrown chest-first into a seat frame. Air is trapped under pressure on the right.
 * Clinical content follows the approved blueprint (spec/BLUEPRINTS.md). Built on js/kit.js like case2.js.
 *
 * One number drives the whole case: s.x, how severe the tension is, in seconds of the untreated course.
 * 0 = no pressure in the chest, ARRIVE = as he arrives, DEAD = arrest. It runs with the clock while the chest is
 * shut, runs faster with positive pressure, and falls away in about 30 seconds once the right chest is open.
 */
window.CASES = window.CASES || {};
window.CASES.case3 = (function () {
  'use strict';

  var KG = 40;
  var ARRIVE = 60, DEAD = ARRIVE + 180;      // arrest 3 minutes after arrival
  var TENSE = 40, SOME = 15;                 // from here on: the full set of signs; the first signs
  var PPV_S = 27;                            // positive pressure into a shut chest: seconds to arrest
  var NEEDLE_S = 8, FINGER_S = 15, TUBE_S = 40, TUBE_HOLE_S = 25;   // how long each procedure takes (tube through a finger thoracostomy: shorter)
  var HOLD = 60, HOLD_PPV = 30;              // seconds before the needle blocks: breathing for himself, on positive pressure
  var RETURN = 0.6, RETURN_PPV = 1.5;        // how fast the pressure then builds again
  var FLUID_ALONE = 30;                      // fluid with no move to decompress for this long counts as fluid alone
  var SEEN_BY = 45;                          // the signs are plain by now even if nobody examined the chest

  var C = {
    id: 'case3',
    tag: 'Case 3',
    title: 'Bus crash casualty',
    subtitle: '12-year-old boy, 40 kg',
    boardLine: 'No seat belt, hit the seat in front. Chest pain, short of breath.',
    diagnosis: 'Right tension pneumothorax (B)',
    lesson: 'No breath sounds on one side with shock: decompress that side now. The X-ray comes after the chest tube.',
    monitorLabel: '12 Y  40 KG',
    patientLine: '12-year-old boy, 40 kg, thrown against the seat in front',
    duration: 300,
    handover: 'Twelve-year-old, unrestrained, hit the seat in front. Right-sided chest pain and getting more short of breath on the way in. Sats were 94 at the scene, now 86 on a non-rebreather. One IV in the right arm.',
    arrivalVitals: [['HR', '142'], ['BP', '84/52'], ['RR', '40'], ['SpO2', '86% on oxygen'], ['Temp', '36.6 \u00b0C'], ['GCS', '13']],
    sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026). The second-space needle site is from Abady et al. (Int J Emerg Med 2026). The lateral needle site, the chest tube site and the tube size are standard teaching. This is a teaching simulation, not a clinical protocol.',
    vent: { mode: 'PRVC', rate: 18, tv: 280, peep: 5, fio2: 1.0, pip: 22 }
  };
  var K = window.CaseKit(C, { he: 'he', him: 'him', his: 'his', kg: KG });
  var A = C.actions, tbl = K.tbl, found = K.found, react = K.react;

  /* Vital signs by severity of tension. Arrival is at 60; 90 seconds, 2 minutes and 3 minutes untreated are 150, 180 and 240. */
  var T = {
    hr:   [[0, 110], [ARRIVE, 142], [150, 158], [180, 160], [205, 140], [225, 90], [DEAD, 56]],
    sbp:  [[0, 106], [ARRIVE, 84], [150, 69], [180, 60], [215, 46], [DEAD, 32]],
    dbp:  [[0, 66], [ARRIVE, 52], [150, 37], [180, 30], [DEAD, 18]],
    rr:   [[0, 24], [ARRIVE, 40], [150, 46], [185, 38], [220, 14], [DEAD, 6]],
    spo2: [[0, 97], [ARRIVE, 86], [150, 70], [180, 62], [DEAD, 45]],
    perf: [[0, 0.85], [ARRIVE, 0.48], [150, 0.36], [180, 0.24], [215, 0.12], [DEAD, 0.06]],
    gcs:  [[0, 15], [15, 15], [30, 14], [50, 13], [100, 13], [150, 11], [180, 9], [210, 6], [DEAD, 3]],
    crt:  [[0, 2], [ARRIVE, 4], [180, 6]],
    etco2: [[0, 39], [ARRIVE, 30], [180, 20], [DEAD, 10]]
  };
  var EFFORT = [[0, 0.5], [30, 0.75], [ARRIVE, 0.95], [150, 1], [190, 0.7], [225, 0.3]];     // how hard he works, share of the deepest breath

  /* ------------------------------------------------------------------ setup */
  C.init = function (G) {
    G.state = K.baseState({
      temp: 36.6, o2: true, iv: true, x: ARRIVE,
      needle: null, needleUntil: 0, finger: false, drain: false,       // needle: 'front' or 'side'
      left: null,                                                      // what was done to the good side by mistake
      ppv: false, ppvRate: 1, asleep: false, bolus: null, analgesia: false, mod: { hr: 0, sbp: 0, rr: 0, spo2: 0 }, seen: {}
    });
    K.monitor(G);
    G.mon.setAlarmLimits({ rr: [10, 45], sbp: [90, 130] });
    vitals(G, 0); K.push(G); layers(G); animate(G);
  };
  C.onStart = function (G) { G.say('patient', '(gasping) Can\u2019t... breathe.'); };

  /** The right chest is open to the outside and air can leave. */
  function open(G) { var s = G.state; return s.drain || s.finger || (!!s.needle && G.t < s.needleUntil); }
  /** Pressure in the chest with no way out: the state that must not be missed. */
  function tense(G) { return !open(G) && G.state.x >= TENSE; }
  function untreated(G) { return !G.has('dec'); }
  function pushed(s) { return s.tube || s.ppv; }           // somebody or something is pushing air in

  /* ------------------------------------------------------------- physiology */
  function vitals(G, dt) {
    var s = G.state, v = s.v, m = s.mod, k;
    if (s.arrest) { v.hr = 48; v.sbp = v.dbp = v.perf = 0; v.rr = pushed(s) ? 20 : 0; v.spo2 = 42; v.gcs = 3; v.crt = 6; v.etco2 = 8; return; }
    var easier = s.x < TENSE;
    var want = {
      hr: (s.drain ? -6 : 0) + (s.analgesia && easier ? -8 : 0) + (G.has('epi') ? 12 : 0),
      sbp: (s.bolus ? 3 : 0) + (G.has('epi') ? 6 : 0) + (s.drain ? 3 : 0),
      rr: easier ? (s.drain ? -2 : 0) + (s.analgesia ? -2 : 0) : 0,
      spo2: s.drain ? 2 : 0
    };
    for (k in m) m[k] = K.ease(m[k], want[k], dt, 11);
    for (k in T) if (k !== 'rr') v[k] = tbl(s.x, T[k]) + (m[k] || 0);
    v.spo2 = Math.min(100, v.spo2);
    v.dbp = Math.min(v.dbp + m.sbp * 0.6, v.sbp - 8);
    var rr = s.tube ? C.vent.rate : s.ppv ? 20 : tbl(s.x, T.rr) + m.rr;
    v.rr = dt ? K.ease(v.rr, rr, dt, 1.5) : rr;
    v.gcs = s.asleep ? 3 : Math.round(v.gcs);
    v.crt = Math.round(v.crt);
  }

  C.tick = function (G, dt) {
    var s = G.state;
    if (!s.arrest) {
      if (open(G)) s.x = K.ease(s.x, 0, dt, 10);                                   // he recovers over about 30 seconds
      else if (G.has('dec')) s.x += dt * (pushed(s) ? RETURN_PPV : RETURN);   // the needle has blocked
      else s.x += dt * (pushed(s) ? s.ppvRate : 1);
      s.temp = Math.max(34, Math.min(37, s.temp + (s.blanket ? 0.08 : s.exposed ? -0.25 : -0.08) * dt / 60));
      if (s.ppv && !s.asleep && open(G) && s.x < 25) { s.ppv = false; G.say('anesthesia', 'He is breathing well for himself again. The oxygen mask is back on.'); }
    }
    vitals(G, dt);
    if (!s.arrest && s.x >= DEAD) K.arrest(G, 'There\u2019s still a rhythm on the monitor but I can\u2019t feel a pulse. Starting compressions!');
    animate(G);
    if (s.arrest && G.t - s.arrestAt > 7) { G.end('arrest'); return; }

    var shut = !open(G), first = shut && untreated(G);
    if (first && !working(G) && G.t > G.when('fluid') + FLUID_ALONE) G.harms.forEach(function (h) { if (h.id === 'fluid') h.pts = 10; });
    if (G.has('dec') && shut && s.x >= SOME) G.mark('returned');
    K.cue(G, 'plate', first && G.has('breathing') && !G.has('cxr') && !working(G) && G.t > G.when('breathing') + 10, 'radiology', 'The portable X-ray is at the door. Do you want a film?');
    K.cue(G, 'sats', first && s.x >= ARRIVE + 30, 'nurse', 'The oxygen is wide open and his sats are still dropping.');
    K.cue(G, 'worse', first && !s.asleep && s.x >= ARRIVE + 75, 'nurse', 'He\u2019s stopped fighting the mask. He looks worn out.');
    K.cue(G, 'pulse', shut && s.x >= ARRIVE + 125, 'nurse', 'I can hardly feel his pulse. We are losing him.');
    K.cue(G, 'stiff', shut && s.ppv && !s.tube && s.x >= TENSE && G.t > s.ppvAt + 5, 'anesthesia', 'This bag is getting stiff. I can hardly push any air in.');
    K.cue(G, 'peak', shut && s.tube && s.capno && s.x >= TENSE, 'anesthesia', 'Airway pressures are very high and his pressure is falling. It started when we took over his breathing.');
    K.cue(G, 'up', open(G) && !s.asleep && s.x < 20, 'patient', 'That\u2019s better. I can breathe.');
    K.cue(G, 'again', G.has('dec') && shut && s.x >= SOME, 'nurse', 'The hissing at the needle has stopped, and his sats are slipping again.');
    K.cue(G, 'again2', G.has('dec') && shut && !pushed(s) && s.x >= TENSE + 5, 'nurse', 'He\u2019s working hard to breathe again, just like when he came in.');
    K.cue(G, 'cold', s.temp < 35.9 && !s.blanket, 'nurse', 'He\u2019s getting cold lying there uncovered.');
    // the second question belongs to the moment the numbers have come up; it waits if the team is about to finish something
    if ((s.needle || s.finger) && open(G) && !s.drain && !s.arrest && s.v.spo2 >= 96.5 && !G.answers.next && !G.busy('chest_tube') && !G.pauseDepth
      && G.tasks.every(function (t) { return t.left > 0.5; })) G.ask('next');

    if (s.capno) { var pip = s.x >= TENSE ? 46 : C.vent.pip; if (pip !== s.pip) { s.pip = pip; G.mon.setVent({ pip: pip }); } }
    if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; K.push(G); layers(G); }
  };
  function working(G) { return G.busy('needle') || G.busy('finger') || G.busy('chest_tube'); }

  /* --------------------------------------------------------------- pictures */
  function layers(G) {
    var s = G.state, L = [s.exposed ? 'patient_exposed.png' : 'patient_clothed.png', 'ov_monitoring.png', 'ov_iv_right.png'];
    if (s.exposed && !s.blanket) L.push('ov_ecg_leads.png');
    if (s.blanket) L.push('ov_blanket.png');
    if (s.bolus) L.push(s.bolus === 'blood' ? 'ov_fluid_blood.png' : 'ov_fluid_saline.png');
    if (s.drain) L.push('ov_chest_tube.png');
    else if (s.needle === 'front') L.push('ov_needle.png');          // the art has the front site only
    if (s.tube) L.push('ov_ett.png');
    else L.push(s.ppv && G.M.layers['ov_bvm.png'] ? 'ov_bvm.png' : 'ov_o2_mask.png');
    K.show(G, L);
    K.tint(G, s.arrest ? 0.8 : Math.max(0, Math.min(0.6, (0.45 - s.v.perf) * 1.5)), Math.max(0, Math.min(1, (90 - s.v.spo2) / 35)));
    if (G.anim) G.anim.setVariant('breath', open(G) || s.x < 30 ? 'breath_sym' : null);
  }
  K.layers = layers;

  C.anim = {
    cameraAngle: -7.5,
    headLimit: { ov_ett: 0, ov_bvm: 0 },
    gcsLevels: [[13, 'alert'], [10, 'drowsy'], [7, 'obtunded'], [0, 'unresponsive']]
  };
  function animate(G) {
    if (!G.anim) return;
    var s = G.state;
    G.anim.setState({
      rr: s.v.rr, depth: pushed(s) ? (tense(G) ? 0.35 : 0.6) : tbl(s.x, EFFORT),
      level: s.asleep ? 'sedated' : G.anim.levelFor(s.v.gcs),
      breathing: !s.arrest, agonal: !s.arrest && !pushed(s) && s.x >= DEAD - 22
    });
  }

  /* ----------------------------------------------- what the chest and neck show now */
  function trachea(G) { var x = G.state.x; return x >= TENSE ? 'Trachea shifted to the left' : x >= SOME ? 'Trachea slightly to the left' : 'Trachea midline'; }
  function veins(G) { var x = G.state.x; return x >= TENSE ? 'neck veins distended' : x >= SOME ? 'neck veins still a little full' : 'neck veins flat'; }
  function chestText(G) {
    var s = G.state, x = s.x, rate = Math.round(s.v.rr), t;
    var how = s.tube ? 'On the ventilator' : s.ppv ? 'Being bagged' : x >= 200 ? 'Slow, shallow gasps, rate ' + rate : (rate > 30 ? 'Fast, labored breathing' : rate > 24 ? 'Slightly fast breathing' : 'Comfortable breathing') + ', rate ' + rate;
    if (tense(G)) {
      t = '. The right chest is full and hardly moves' + (pushed(s) ? ', and it takes high pressure to get any air in' : '') + '. Bruising and crepitus on the right. No breath sounds on the right, clear on the left. Right side hyperresonant to percussion. ';
    } else if (open(G) && x >= 30) {
      t = s.drain ? '. Air is bubbling out through the tube and the right chest has started to move. Faint breath sounds on the right, clear on the left. '
        : '. Air is ' + (s.needle && !s.finger ? 'hissing out of the needle' : 'escaping through the opening') + ' and the right chest has started to move. Faint breath sounds on the right, clear on the left. ';
    } else if (s.drain) {
      t = '. Both sides rise together. Good breath sounds on the right now, as clear as the left. Bruising and crepitus on the right. The drain bubbles and swings. ';
    } else if (open(G)) {
      t = '. The right chest moves again. Breath sounds are back on the right but quieter than on the left. Bruising and crepitus on the right. Percussion still a little resonant. ';
    } else {
      t = '. The right chest moves less than it did a minute ago. Breath sounds on the right are getting fainter, and it sounds more hollow to percussion. No air is coming from the needle. ';
    }
    return how + t + trachea(G) + ', ' + veins(G) + '.' + (s.left ? ' Small dressing over the wound on the left, where air entry is still good.' : '');
  }
  function chestPicture(G) {
    var s = G.state;
    return s.needle === 'front' && !s.drain ? { img: 'closeup_chest_needle.jpg', cap: 'Needle in the right chest' }
      : tense(G) ? { img: 'closeup_chest.jpg', cap: 'Chest' } : {};
  }

  /* ----------------------------------------------- primary survey: what the examiner finds */
  A.scan = function (G) { found(G, 'scan', 'x', 'External bleeding', 'No external bleeding from head to toe. Abrasions over the right flank that are not bleeding.'); };
  A.airway = function (G) {
    var s = G.state, g = s.v.gcs, t;
    if (s.tube) t = 'Cuffed 6.5 tube tied at the lips. ' + (s.capno ? 'CO2 waveform on every breath.' : 'Position not yet confirmed.');
    else if (s.asleep) t = 'Sedated and paralyzed. Being bagged through a mask. Mouth clear.';
    else if (s.x < SOME) t = 'Speaks in full sentences. Airway clear, nothing in the mouth.';
    else if (s.x < TENSE) t = 'Speaks in short sentences and stops for breath. Airway clear, nothing in the mouth.';
    else if (g >= 12) t = 'Speaks in two-word phrases. Airway clear: no stridor, no blood, nothing in the mouth.';
    else if (g >= 10) t = 'Single words only. Airway clear: no stridor, no blood, nothing in the mouth.';
    else t = (g >= 6 ? 'Moans but no words.' : 'No voice.') + ' The airway itself is clear, with nothing in the mouth.';
    found(G, 'airway', 'A', 'Airway', t);
    if (G.has('dec')) G.mark('re_airway');
    if (!s.asleep) react(G, 'voice');
    if (!s.asleep && untreated(G) && g >= 12 && !s.cues.talk) { s.cues.talk = true; G.say('patient', '(gasping) Chest... hurts.'); }
  };
  A.breathing = function (G) {
    var s = G.state;
    found(G, 'breathing', 'B', 'Breathing', chestText(G) + ' SpO2 ' + Math.round(s.v.spo2) + '%.', chestPicture(G));
    if (G.has('dec')) G.mark('re_breathing');
  };
  A.circ = function (G) {
    var v = G.state.v, crt = v.crt;
    found(G, 'circ', 'C', 'Circulation', (crt <= 2 ? 'Warm hands and feet.' : crt === 3 ? 'Hands and feet are cool but warming.' : 'Cold, clammy hands and feet.') + ' Capillary refill ' + crt + ' seconds. Radial pulse '
      + K.pulseWord(v) + ', rate ' + Math.round(v.hr) + '. No bleeding to see. ' + veins(G).replace(/^n/, 'N') + '.');
    if (G.has('dec')) G.mark('re_circ');
  };
  A.disability = function (G) {
    var s = G.state, g = s.v.gcs;
    found(G, 'disability', 'D', 'Disability', (s.asleep ? 'Sedated and paralyzed, so GCS cannot be scored.'
      : (g >= 15 ? 'Awake and calm. Knows where he is.' : g === 14 ? 'Awake, still a little confused.' : g >= 12 ? 'Agitated and pulling at the mask. Says odd words but follows commands.' : g >= 9 ? 'Drowsy and hard to rouse.' : 'Does not respond to voice.')
        + ' GCS ' + g + ' (' + K.gcsParts(g) + ').') + ' Pupils 4 mm, equal and reactive.' + (g >= 13 ? ' Moves all four limbs.' : ''),
      { img: 'closeup_pupils.jpg', cap: 'Pupils equal and reactive' });
    if (!s.asleep) react(G, 'voice');
  };
  A.expose = function (G) {
    var s = G.state;
    if (G.has('expose')) { G.say('nurse', 'His shirt is already off.'); return; }
    var off = s.exposed; s.exposed = true; layers(G);
    found(G, 'expose', 'E', 'Exposure', (off ? 'The shirt was already cut away. ' : 'Shirt cut off. ') + 'Bruising over the front and side of the right chest, abrasions over the right flank. No open wounds' + (s.left || s.needle || s.finger || s.drain ? ' apart from ours' : '') + '.',
      { img: 'closeup_flank.jpg', cap: 'Right flank' });
  };

  /* ------------------------------------------------------------ secondary survey */
  function sec(id, title, text, img, cap) {
    A[id] = function (G) { found(G, id, '2', title, typeof text === 'function' ? text(G) : text, img ? { img: img, cap: cap } : {}); };
  }
  function awake(G, yes, no) { return G.state.asleep || G.state.v.gcs < 13 ? no : yes; }
  sec('sec_head', 'Head and face', function (G) { return 'Scalp intact, no swelling. Face stable. Ears and nose clear.' + (G.state.v.spo2 < 88 ? ' Lips and gums look gray.' : ' Lips and gums pink.'); }, 'closeup_face.jpg', 'Face');
  sec('sec_abdo', 'Abdomen', function (G) { return 'Soft, not distended' + awake(G, ' and not tender', '') + '. No seat belt mark. Abrasions over the right flank.'; }, 'closeup_abdomen.jpg', 'Abdomen');
  sec('sec_pelvis', 'Pelvis', function (G) { return 'Stable' + awake(G, ' and not tender', '') + '. No bruising, no blood.'; });
  sec('sec_legs', 'Legs', function (G) { return 'No deformity or wounds. Foot pulses ' + K.pulseWord(G.state.v) + '.' + awake(G, ' Moves both feet.', ''); });
  sec('sec_larm', 'Left arm', function (G) { return 'No deformity or wounds. Radial pulse ' + K.pulseWord(G.state.v) + '.'; });
  sec('sec_rarm', 'Right arm', function (G) { return 'No deformity or wounds. The IV runs well. Radial pulse ' + K.pulseWord(G.state.v) + '.'; });
  sec('sample', 'SAMPLE history', 'From his mother on the phone and a friend from the bus. Symptoms: right chest pain and shortness of breath since the crash. Allergies: none. Medications: none. Past history: healthy. Last meal: 2 hours ago. Events: no seat belt, thrown chest-first into the seat frame in front.');
  // The neck and chest wall belong to B while the chest is under pressure, so looking there early is not "secondary survey too soon".
  A.sec_neck = function (G) {
    var s = G.state, effort = s.x >= SOME && s.x < 200 && !pushed(s) ? ' He is using his neck muscles to breathe.' : '';
    found(G, 'sec_neck', untreated(G) ? null : '2', 'Neck', trachea(G) + '. ' + veins(G).replace(/^n/, 'N') + '.' + effort + awake(G, ' No midline tenderness.', ' No step-off along the spine.'),
      tense(G) ? { img: 'closeup_neck.jpg', cap: 'Neck' } : {});
  };
  A.sec_chest = function (G) {
    found(G, 'sec_chest', untreated(G) ? null : '2', 'Chest wall', 'Bruising over the right chest. ' + awake(G, 'Tender with crepitus', 'Crepitus') + ' over right ribs 4 to 7, and a crackling feel under the skin around them. No open wound' + (G.state.drain || G.state.finger || G.state.needle ? ' apart from ours' : '') + '. Left side ' + (G.state.left ? 'has a small dressing over the puncture and is otherwise normal.' : 'normal.'),
      G.state.exposed ? { img: 'closeup_chest.jpg', cap: 'Chest' } : {});
    if (!G.state.asleep) react(G, 'pain');
  };
  A.back = function (G) {
    if (tense(G)) { G.say('nurse', 'With that pressure I don\u2019t want to roll him. Can we do it once he is steadier?'); return; }
    found(G, 'back', '2', 'Log roll', 'Rolled in line with three people. No wounds or bruising on the back. Spine: no step-off' + awake(G, ', not tender', '') + '.', { img: 'logroll.jpg', cap: 'Log roll' });
  };

  /* ------------------------------------------------------------------ opening the chest */
  /** What the player thinks is wrong. Asked once, the first time a chest procedure or a film is ordered. */
  function diagnose(G, then) {
    if (G.has('dx')) { then(); return; }
    G.choose('Name the problem', 'What do you think is wrong in this chest?', ['Massive hemothorax on the right', 'Cardiac tamponade', 'Tension pneumothorax on the right', 'Bruised lung on the right']).then(function (i) {
      if (i < 0) return;
      G.mark('dx'); G.mark(i === 2 ? 'dx_right' : 'dx_wrong');
      if (i === 2 && G.has('breathing')) G.mark('dx_exam');
      if (i !== 2) G.say('surgeon', 'Does that fit with what you hear, percuss and see in the neck?');
      then();
    });
  }
  function cutShirt(G) {
    if (G.state.exposed) return;
    G.state.exposed = true; layers(G); G.say('nurse', 'I\u2019ve cut his shirt open for you.');
  }
  /** Air gets out of the right chest. */
  function released(G) {
    var s = G.state;
    G.mark('dec'); s.x = Math.min(s.x, DEAD - 1);
    layers(G); G.mon.startNIBP();
  }
  /** The good side was opened. It does nothing for him and costs time. */
  function wrongSide(G, id, label, dur) {
    if (!G.task(id, label, dur, function () {
      var s = G.state;
      if (s.arrest) return;
      s.left = id; cutShirt(G);
      K.harmOnce(G, 'wrong_side', 'Opened the left side of the chest, the side with normal breath sounds', 15);
      if (!open(G)) s.x += 10;
      G.finding('Left chest', id === 'needle' ? 'No rush of air. The needle is out and the puncture is covered. Nothing on the monitor has improved.'
        : 'No rush of air. The lung is up against the finger. The wound is closed with a dressing. Nothing on the monitor has improved.');
      G.say('surgeon', 'That was the wrong side. This lung is up.');
    })) return;
    G.mark('wrong_side');
  }

  A.needle = function (G) {
    var s = G.state;
    if (s.drain) { G.say('surgeon', 'The chest tube is draining well. A needle adds nothing.'); return; }
    if (s.finger) { G.say('surgeon', 'Air is already coming out of that opening. A needle adds nothing.'); return; }
    if (G.busy('needle')) { G.say('surgeon', 'I\u2019m doing it now.'); return; }
    if (s.needle && open(G)) { G.say('surgeon', 'The needle in there is still letting air out.'); return; }
    diagnose(G, function () {
      G.choose('Needle decompression', 'Which side and where?', [
        'Left 2nd intercostal space, midclavicular line',
        'Right 2nd intercostal space, midclavicular line',
        'Left 4th or 5th intercostal space, near the anterior axillary line',
        'Right 4th or 5th intercostal space, near the anterior axillary line'
      ]).then(function (i) {
        if (i < 0) return;
        if (i === 0 || i === 2) { wrongSide(G, 'needle', 'Needle into the left chest', NEEDLE_S); return; }
        G.mark('dec_call');
        G.task('needle', 'Needle into the right chest', NEEDLE_S, function () {
          if (s.arrest || s.drain) return;
          var again = !!s.needle;
          cutShirt(G);
          s.needle = i === 1 ? 'front' : 'side';
          s.needleUntil = G.t + (s.asleep ? HOLD_PPV : HOLD);
          G.mark('needle'); released(G);
          G.finding('Right chest', (again ? 'New needle in. Air hisses out again' : 'A long rush of air through the needle') + ', and the right chest starts to move.', chestPicture(G));
          G.say('surgeon', 'Air is coming out.');
        });
      });
    });
  };
  var HOLES = ['Left 5th intercostal space, just in front of the midaxillary line', 'Right 2nd intercostal space, midclavicular line',
    'Right 5th intercostal space, just in front of the midaxillary line', 'Right 9th intercostal space, posterior axillary line'];
  /** Finger thoracostomy and chest tube share the site question. Says no to the two poor sites on the right. */
  function hole(G, title, go, left) {
    G.choose(title, 'Which side and where?', HOLES).then(function (i) {
      if (i < 0) return;
      if (i === 0) { left(); return; }
      if (i === 2) { go(); return; }
      G.mark('site_wrong');
      G.say('surgeon', i === 1 ? 'I don\u2019t want to cut there, through the muscle at the front. I\u2019d go lower and to the side. Tell me again where.' : 'That low I could hit the liver. I\u2019d go higher. Tell me again where.');
    });
  }
  A.finger = function (G) {
    var s = G.state;
    if (s.drain || s.finger) { G.say('surgeon', s.drain ? 'The chest tube is draining well. There is nothing more to open.' : 'The chest is already open there.'); return; }
    if (G.busy('finger')) { G.say('surgeon', 'I\u2019m doing it now.'); return; }
    if (G.busy('chest_tube')) { G.say('surgeon', 'I\u2019m already going into that chest for the tube.'); return; }
    diagnose(G, function () {
      hole(G, 'Finger thoracostomy', function () {
        G.mark('dec_call');
        G.task('finger', 'Finger thoracostomy, right', FINGER_S, function () {
          if (s.arrest || s.drain) return;
          cutShirt(G); s.finger = true; s.needle = null; G.mark('finger'); released(G);
          G.finding('Right chest', 'A rush of air as the pleura opens. The lung comes up to meet the finger, and the right chest starts to move.');
          G.say('surgeon', 'I\u2019m in. Air is out, and I can feel the lung.');
        });
      }, function () { wrongSide(G, 'finger', 'Finger thoracostomy, left', FINGER_S); });
    });
  };
  A.chest_tube = function (G) {
    var s = G.state;
    if (s.drain) { G.say('surgeon', 'The chest tube is in and draining well.'); return; }
    if (G.busy('chest_tube')) { G.say('surgeon', 'I\u2019m putting it in now.'); return; }
    if (G.busy('finger')) { G.say('surgeon', 'One moment. I\u2019ll finish opening the chest first.'); return; }
    diagnose(G, function () {
      hole(G, 'Chest tube', function () {
        G.mark('dec_call');
        G.say('surgeon', s.finger ? 'It goes through the opening I made.' : tense(G) ? 'I\u2019ll set up. It takes me a good half minute, and he looks bad now.' : 'Setting up for the tube.');
        G.task('chest_tube', 'Chest tube, right', s.finger ? TUBE_HOLE_S : TUBE_S, function () {
          if (s.arrest) return;
          cutShirt(G);
          var rush = !open(G) && s.x >= SOME;
          s.drain = true; s.needle = null; G.mark('drain'); released(G);
          G.finding('Chest tube', 'Tube in the right 5th space, tied in and dressed. ' + (rush ? 'A rush of air, then steady bubbling' : 'Air bubbles') + ' in the drain, and the water level swings with each breath. No blood.');
          G.say('surgeon', 'Tube is in and working.' + (G.has('needle') ? ' The needle is out.' : ''));
        });
      }, function () { wrongSide(G, 'chest_tube', 'Opening the left chest', FINGER_S); });
    });
  };

  /* ------------------------------------------------------------------ airway and pressure */
  function pushAir(G) {
    var s = G.state;
    if (s.ppv) return;
    s.ppv = true; s.ppvAt = G.t; s.ppvRate = Math.max(1.5, (DEAD - s.x) / PPV_S);
    if (!open(G) && (untreated(G) || s.x >= TENSE)) { G.mark('ppv'); K.harmOnce(G, 'ppv', 'Gave positive pressure ventilation before decompressing the chest', 15); }
  }
  A.rsi = function (G) {
    K.intubate(G, {
      setups: ['Direct laryngoscope, uncuffed 5.0 tube', 'Laryngeal mask airway', 'Video laryngoscope, cuffed 6.5 tube, with a 6.0 open and ready', 'Video laryngoscope, cuffed 8.0 tube, no spare'],
      right: 2, dur: 15,
      block: function (G) {
        var s = G.state;
        if (s.asleep || !(open(G) || (G.has('dec') && s.x < TENSE))) return false;
        G.say('anesthesia', s.x < SOME ? 'He is talking and his sats are ' + Math.round(s.v.spo2) + '%. He doesn\u2019t need a tube.' : 'His numbers are moving the right way. Let\u2019s see how he does before I put him to sleep.');
        return true;
      },
      chosen: function (G) { G.state.asleep = true; pushAir(G); layers(G); },
      possible: function () { return true; },
      wrongText: 'That isn\u2019t the right kit for him. I\u2019m back on the bag. Give me the video laryngoscope and a cuffed 6.5.',
      fail: function () {},
      done: function (G) {
        layers(G);
        G.finding('Intubation', 'Clear view of normal cords. A cuffed 6.5 tube passes at the first look. ' + (tense(G) ? 'The bag is very stiff, and only the left chest rises.' : 'Both sides of the chest rise.'));
      }
    });
  };
  A.bvm = function (G) {
    var s = G.state;
    if (s.tube) { G.say('anesthesia', 'He is intubated. No need to bag by mask.'); return; }
    if (s.ppv) { G.say('anesthesia', 'I\u2019m bagging him already.'); return; }
    if (open(G) || s.x < TENSE) { G.say('anesthesia', 'He is breathing for himself and his sats are ' + Math.round(s.v.spo2) + '%. I\u2019ll keep the bag ready.'); return; }
    pushAir(G); layers(G);
    G.say('anesthesia', 'I\u2019m bagging him. The right side isn\u2019t coming up.');
  };
  A.o2 = function (G) {
    var s = G.state;
    G.mark('o2');
    if (s.tube) { G.say('nurse', 'He is on 100% oxygen through the tube.'); return; }
    if (s.ppv && !s.asleep) { s.ppv = false; layers(G); G.say('anesthesia', 'I\u2019ve stopped bagging. The non-rebreather is back on, and he is breathing for himself.'); return; }
    G.say('nurse', s.asleep ? 'He is being bagged with 100% oxygen.' : 'He is on 100% oxygen, 15 liters by non-rebreather.');
  };
  A.o2_wean = function (G) {
    var s = G.state;
    if (s.drain && s.x < SOME) { G.say('nurse', 'His sats are ' + Math.round(s.v.spo2) + '% with the tube in. I\u2019d leave the oxygen on until he has been scanned.'); return; }
    G.mark('o2_wean'); K.harmOnce(G, 'o2_wean', 'Asked to turn the oxygen down while the chest was not yet drained', 5);
    G.say('nurse', s.v.spo2 < 92 ? 'His sats are ' + Math.round(s.v.spo2) + '%. I\u2019m leaving it wide open.' : 'He was blue a moment ago and there is no chest tube in. I\u2019m leaving it on.');
  };
  A.jaw = function (G) { G.say('anesthesia', G.state.tube ? 'He has a tube in. No need for a jaw thrust.' : G.state.v.gcs < 9 ? 'Jaw is forward and the airway is clear. It makes no difference to his sats.' : 'His airway is open. That isn\u2019t why he is short of breath.'); };
  A.suction = function (G) { G.say('nurse', G.state.tube ? 'Nothing comes up the tube.' : 'His mouth is clear. Nothing to suction.'); };

  /* ------------------------------------------------------------------ circulation and drugs */
  function volume(kind) {
    return function (G) {
      var s = G.state, bag = kind === 'blood' ? 'blood' : 'fluid';
      if (tense(G) && !working(G)) {
        if (s.bolus === kind) { G.say('nurse', 'The ' + bag + ' is already running as fast as it will go. It isn\u2019t helping.'); return; }
        s.bolus = kind; G.mark('fluid'); layers(G);
        K.harmOnce(G, 'fluid', 'Treated the low pressure with fluid or blood before decompressing the chest', 5);     // 10 if nothing else is done, see tick
        G.say('nurse', 'The ' + bag + ' is running wide open. His pressure hasn\u2019t really changed. His neck veins look full, not empty.');
        return;
      }
      if (kind === 'blood') { G.say('surgeon', (s.drain ? 'No blood in the drain or anywhere else.' : 'I can\u2019t see any blood loss.') + ' Keep that unit in the fridge.'); return; }
      G.say('nurse', open(G) && s.x < SOME ? 'His pressure is ' + Math.round(s.v.sbp) + ' over ' + Math.round(s.v.dbp) + ' and holding. I\u2019ll keep the fluid ready in case it drops.' : open(G) ? 'His pressure is coming back by itself, ' + Math.round(s.v.sbp) + ' over ' + Math.round(s.v.dbp) + ' now. I\u2019ll have the fluid ready if it stalls.' : 'I\u2019ll have the fluid ready. Let\u2019s see what the chest does first.');
    };
  }
  A.crystalloid = volume('saline');
  A.blood = volume('blood');
  A.fentanyl = function (G) {
    var s = G.state;
    if (s.analgesia) { G.say('nurse', 'He has had fentanyl already.'); return; }
    if (s.x >= TENSE) { G.say('nurse', 'With his pressure and sats like this? I\u2019ll draw it up and give it when he\u2019s breathing better.'); return; }
    s.analgesia = true; G.mark('fentanyl');
    G.say('nurse', 'Fentanyl ' + KG + ' micrograms given.' + (s.asleep ? '' : ' He says it hurts less when he breathes in.')); react(G, 'calm');
  };
  A.collar = function (G) {
    G.say('nurse', G.state.asleep ? 'I\u2019ll hold his neck in line. We can\u2019t ask him about pain now.' : G.state.x >= TENSE ? 'He won\u2019t tolerate a collar while he can\u2019t get his breath. I\u2019ll hold his head in line for now.' : 'No neck pain and no midline tenderness, and he moves everything. I\u2019ll hold off on a collar.');
  };
  A.head_up = function (G) { G.say('nurse', G.state.x >= TENSE ? 'With that pressure I\u2019d keep him flat.' : 'His back hasn\u2019t been cleared on a scan yet. I\u2019ll keep him flat for now.'); };

  /* ---------------------------------------------------------------------- tests */
  /** Imaging can be repeated after something has changed. Films before and after count differently. */
  function stageNow(G) { var s = G.state; return s.drain ? 'tube' : tense(G) ? 'tense' + (G.has('dec') ? 2 : '') : G.has('dec') ? 'open' : 'none'; }
  function image(G, id, label, dur, result, after) {
    var s = G.state, now = stageNow(G);
    if (G.busy(id)) { G.say('nurse', 'That is being done now.'); return; }
    if (s.seen[id] === now) { G.say('nurse', 'That has already been done, and nothing has changed since.'); return; }
    s.seen[id] = now; G.mark(id); G.mark(id + (s.drain ? '_tube' : G.has('dec') ? '_open' : '_early'));
    G.task(id, label, dur, function () {
      if (s.arrest) return;
      var r = result(G); G.finding(r[0], r[1]);
      if (after) after(G);
    });
  }
  A.cxr = function (G) {
    function shoot(after) {
      image(G, 'cxr', 'Portable chest X-ray', 20, function (G) {
        var s = G.state;
        return ['Chest X-ray', (s.tube ? 'Breathing tube 2 cm above the carina. ' : '') + (s.drain ? 'Chest tube in good position. The right lung is up. Heart and trachea central.'
          : s.x >= TENSE ? 'The right lung is collapsed, with black air around it. Heart and trachea pushed to the left, right diaphragm pushed down.'
          : 'The right lung is partly up, with a rim of air around it. Heart and trachea ' + (s.x < SOME ? 'central.' : 'slightly to the left.')) + ' Fractures of right ribs 4 to 7, with air under the skin. Left lung clear.'];
      }, after);
    }
    if (!G.has('dec')) {
      if (G.busy('cxr') || G.state.seen.cxr) { shoot(); return; }
      diagnose(G, function () {
        if (!working(G)) K.harmOnce(G, 'cxr', 'Ordered a chest X-ray before decompressing the chest', 10);
        G.say('radiology', 'The plate is going under him now. About 20 seconds.');
        shoot(function (G) { if (!G.pauseDepth) G.ask('before'); });
      });
      return;
    }
    if (G.answers.before || G.busy('cxr') || G.state.seen.cxr === stageNow(G)) shoot(); else G.ask('before').then(function () { shoot(); });
  };
  A.fast = function (G) {
    image(G, 'fast', 'Extended FAST scan', 15, function (G) {
      var s = G.state;
      return ['Extended FAST', (s.drain ? 'Lung sliding is back on the right and present on the left.' : tense(G) || s.x >= TENSE ? 'No lung sliding on the right. Lung sliding present on the left.'
        : 'Still no lung sliding at the front of the right chest, but it can be seen at the side. Lung sliding present on the left.')
        + ' No fluid in either chest. No pericardial effusion' + (s.x >= TENSE ? ', and the heart is small and poorly filled' : '') + '. No free fluid in the abdomen or pelvis.'];
    });
  };
  A.gas = function (G) {
    K.test(G, 'gas', 'Blood gas with lactate', 25, function () {
      var x = G.state.x;
      return ['Blood gas', x >= TENSE ? 'pH 7.18, pCO2 59, base excess \u22127, PaO2 46 mmHg, lactate 5.2 mmol/L. Not enough oxygen, not enough ventilation, and poor perfusion.'
        : 'pH 7.33, pCO2 43, base excess \u22123, lactate 2.9 mmol/L, PaO2 above 100 mmHg. Lactate should clear now that he is perfusing.'];
    });
  };

  /* ---------------------------------------------------------------------- calls */
  A.surgeon = function (G) {
    G.mark('surgeon');
    G.say('surgeon', G.state.drain ? 'The chest tube is working. Scan him, then I\u2019ll see him in intensive care.' : open(G) ? 'I\u2019m here. That buys us a few minutes.' : G.has('breathing') ? 'I\u2019m gloved. What do you want done about that chest?' : 'I\u2019m here. What have you found?');
  };
  A.anesthesia = function (G) {
    G.mark('anesthesia');
    G.say('anesthesia', G.state.tube ? 'I\u2019ll stay with the tube.' : tense(G) ? 'I\u2019m at his head. His airway is clear. I\u2019d rather not take over his breathing until we know why that side doesn\u2019t move.' : 'I\u2019m at his head. His airway is fine.');
  };
  A.burn_center = function (G) { G.mark('burn_center'); G.say('burn', 'Burn center here. If he has no burns, he doesn\u2019t need us.'); };

  /* ---------------------------------------------------------------- disposition */
  C.onDispo = function (G, where) {
    var s = G.state;
    if (s.drain) return;
    if (where === 'ct' && !open(G) && (untreated(G) || s.x >= TENSE)) G.harm('ct', 'Sent him to CT before decompressing the chest', 15);
    else if (tense(G)) G.harm('unsafe', 'Moved him with the chest still under pressure', 15);
    else G.harm('needle_only', 'Moved him without a chest tube', 10);
  };
  C.endLine = function (G, reason) {
    var s = G.state;
    if (reason === 'arrest') return { title: 'The child has arrested', text: 'There is an organized rhythm on the monitor but no pulse. Air under pressure in the right chest stopped blood returning to his heart. The team is doing compressions and opening the chest.' };
    if (reason === 'dispo') {
      if (tense(G)) return { title: G.has('dispo_ct') ? 'He is wheeled to CT' : 'He leaves the bay', text: G.has('dispo_ct') ? 'He loses his pulse on the scanner table.' : 'He loses his pulse in the corridor.' };
      if (!s.drain) return { title: G.has('dispo_ct') ? 'He is wheeled to CT' : 'He leaves the bay', text: 'On the way his sats begin to fall again. The surgeon has to put a chest tube in outside the bay.' };
      if (G.has('dispo_ct')) return { title: 'He goes to CT with the team', text: 'The scan shows the right rib fractures and a lung that is fully up. No injury in the abdomen. He goes on to the pediatric ICU.' };
      if (G.has('dispo_or')) return { title: 'He goes to the operating room', text: 'There is nothing to operate on. He is moved on to CT and then intensive care.' };
      if (G.has('dispo_burn')) return { title: 'The burn center sends him back', text: 'He has no burns. He goes to CT and then intensive care.' };
      return { title: 'He goes up to the pediatric ICU', text: 'The chest tube is working. The intensive care team asks for a CT of his chest and abdomen and sends him down again.' };
    }
    if (reason === 'presenter') return { title: 'Case stopped', text: 'The case was ended from the presenter controls.' };
    return { title: 'Time is up', text: 'Five minutes have passed. ' + (s.drain ? 'The chest tube is working and he is steady.' : s.finger ? 'His chest is open, but there is no chest tube in it yet.' : tense(G) ? 'The pressure in his chest is building again.' : 'There is only a needle in his chest.') };
  };

  /* ------------------------------------------------------------------ questions */
  C.questionOrder = ['before', 'next'];
  C.questions = {
    before: {
      stem: 'What must happen before the chest X-ray in a child like this one?',
      options: ['A fluid bolus to bring the pressure up', 'Intubation to protect the airway', 'An extended FAST scan to confirm the diagnosis', 'Decompression of the right chest'],
      correct: 3,
      explain: 'Tension pneumothorax is a clinical diagnosis. Absent breath sounds, a hyperresonant chest and shock are enough to act on. Waiting for a film costs time he does not have.'
    },
    next: {
      stem: function (G) { return G.state && G.state.finger ? 'The thoracostomy released air and the sats are back above 95%. What next?' : 'The needle released air and the sats are back above 95%. What next?'; },
      options: ['Watch him, since the problem is solved', 'Place a right chest tube', 'Intubate him while he is stable', 'Take him to CT now'],
      correct: 1,
      explain: 'A needle is temporary. It kinks or blocks within minutes, and the lung is still leaking air. A chest tube is the definitive treatment, and a finger thoracostomy needs one too.'
    }
  };

  /* -------------------------------------------------------------------- scoring */
  C.score = function (G) {
    var s = G.state, H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    var seen = Math.min(W('breathing'), SEEN_BY), deadline = seen + 60, dec = W('dec'), call = W('dec_call');
    var first = Math.min(W('cat_C'), W('cat_D'), W('cat_E'));
    var film = H('cxr_tube') ? W('cxr_tube') : W('cxr_open'), scan = H('fast_tube') ? W('fast_tube') : W('fast');
    var ONLY_PART = [[-1, 4], [Infinity, 2]];                 // done, but not after the tube
    var notes = [];
    if (H('dx_wrong')) notes.push('The first diagnosis you named did not fit the examination: absent breath sounds, hyperresonance, a shifted trachea and full neck veins.');
    if (H('dx_right') && !H('dx_exam')) notes.push('You named the diagnosis before examining the chest.');
    if (H('returned')) notes.push('The needle blocked and the tension began to return at ' + K.fmt(W('returned')) + '.');
    if (H('drain') && !H('needle') && !H('finger')) notes.push('The chest tube was the first thing to release the pressure. A needle or finger thoracostomy is quicker.');
    if (H('drain') && H('cxr_open') && !H('cxr_tube')) notes.push('The X-ray was taken before the chest tube and not repeated afterward.');
    if (H('drain') && H('fast') && !H('fast_tube')) notes.push('The extended FAST was done before the chest tube and not repeated afterward.');
    if (H('site_wrong')) notes.push('The first site you chose for opening the chest was not a safe one.');
    if (H('confirm_wrong')) notes.push('Your first choice for confirming the tube was not capnography.');
    return K.score(G, {
      critical: [
        { label: '100% oxygen kept on', target: 'throughout', t: H('o2_wean') ? Infinity : 0, tiers: [[0, 4]], key: 'o2' },
        { label: 'Diagnosis named from the examination', target: 'before any film', t: W('dx_right'), tiers: H('dx_exam') ? [[Infinity, 6]] : [[-1, 6], [Infinity, 3]], key: 'dx' },
        { label: 'Right chest decompressed', target: K.fmt(deadline), t: dec, tiers: [[deadline, 14], [deadline + 30, 8], [Infinity, 4]], key: 'early' },
        { label: 'Chest examined again afterward', target: 'within 1 minute', t: W('re_breathing'), tiers: [[dec + 60, 5], [Infinity, 3]], key: 'again' },
        { label: 'Right chest tube placed', target: 'before tension returns', t: W('drain'), tiers: [[W('returned'), 8], [Infinity, 5]], key: 'drain' },
        { label: 'Chest X-ray after the tube', target: 'before leaving', t: film, tiers: H('cxr_tube') ? [[Infinity, 4]] : ONLY_PART, key: 'film' },
        { label: 'Extended FAST after the tube', target: 'before leaving', t: scan, tiers: H('fast_tube') ? [[Infinity, 4]] : ONLY_PART, key: 'efast' }
      ],
      stop: { ok: call < Infinity && (call <= first || call <= W('breathing') + 30), note: 'You moved on through the survey before treating the chest.' },
      treated: dec,
      reassess: [H('re_breathing'), H('re_circ')],
      regions: [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'], ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left arm'], ['sec_rarm', 'right arm'], ['back', 'back (log roll)']],
      adjuncts: [[(H('dispo_ct') || H('dispo_picu')) && s.drain, 3, 'dispo'], [H('dispo_ct') && s.drain, 2, 'dispo'], [H('gas'), 2], [H('cross') || H('cbc'), 1], [H('fentanyl'), 2, 'analgesia']],
      questions: { before: 5, next: 5 },
      notes: notes,
      teach: {
        arrest: H('ppv') ? ['Positive pressure makes tension worse', 'Bagging or intubating pushed more air into a chest that could not empty. Blood stopped returning to the heart within half a minute. Decompress first.']
          : ['Tension pneumothorax kills in minutes', 'Trapped air collapses the lung and stops blood returning to the heart. The arrest rhythm is pulseless electrical activity. Decompression takes seconds and reverses it.'],
        early: ['Decompress on the clinical signs', 'Absent breath sounds, hyperresonance and shock in an injured child mean tension pneumothorax. Decompress that side within a minute of finding it, by needle or finger thoracostomy.'],
        dx: ['Make the diagnosis with your hands and ears', 'Air: hyperresonant, trachea pushed away, neck veins full. Blood: dull to percussion, neck veins flat. Tamponade: breath sounds equal on both sides.'],
        o2: ['Keep 100% oxygen on', 'Stay on high-flow oxygen until the chest is drained and the lung is up. A good number after the needle can fall again.'],
        again: ['Listen again after the needle', 'Check breath sounds, trachea, neck veins, SpO2 and blood pressure right after decompression. If nothing has changed, the needle is in the wrong place or too short.'],
        drain: ['The needle buys time, the tube treats', 'A needle can kink or block within minutes and the tension comes back. Place a chest tube in the 5th space, just in front of the midaxillary line.'],
        film: ['X-ray after the tube', 'The film shows where the tube lies, whether the lung is up, and which ribs are broken. Its place is after treatment.'],
        efast: ['Finish with an extended FAST', 'Once the tube is in, scan both sides of the chest, the heart and the abdomen for other injuries.'],
        analgesia: ['Treat the pain once he is safe', 'Broken ribs hurt with every breath, and a child who will not breathe deeply loses lung volume. Give small IV opioid doses once breathing and pressure have recovered.'],
        dispo: ['CT once stable, then intensive care', 'With the chest tube in and the numbers steady, CT of the chest and abdomen looks for what the examination cannot show. Then he goes to the pediatric ICU.'],
        stop: ['Stop at the threat', 'The threat in this child is B. Decompress the chest when you find it, then go on to circulation.']
      },
      harm: {
        cxr: 'The film took 20 seconds and he got worse while it was taken. The examination had already given the answer.',
        ppv: 'Positive pressure drives more air into the closed chest and stops blood returning to the heart. The heart stops within about 30 seconds. Once the chest is decompressed, a child who breathes well needs no breathing tube.',
        fluid: 'His pressure was low because blood could not get back to the heart, not because he had lost it. Full neck veins are the clue. Only releasing the air fixes it.',
        wrong_side: 'It wasted time and injured the good side. Say the side out loud before the needle goes in: the side with no breath sounds, away from the shifted trachea.',
        o2_wean: 'He needs all the oxygen he can get until the chest is drained. A good reading after the needle may not last.',
        ct: 'A child with tension pneumothorax can die in the scanner. Decompress on clinical signs, place the tube, and scan once he is stable.',
        unsafe: 'Pressure in the chest will stop his heart within minutes. Decompress before he goes anywhere.',
        needle_only: 'The decompression is temporary and the tension can return on the way. Place the chest tube before he leaves the bay.'
      },
      priority: ['early', 'dx', 'drain', 'stop', 'again', 'film', 'efast', 'o2'],
      core: [
        'Absent breath sounds on one side with shock: decompress that side on clinical signs.',
        'Never give positive pressure to a tension pneumothorax before you have decompressed it.',
        'The needle is temporary. Place the chest tube, then take the X-ray.'
      ],
      outcome: H('arrest') ? (H('ppv') ? 'He was given positive pressure with the chest still shut and lost his pulse at ' : H('dec') ? 'The tension came back and he lost his pulse at ' : 'The tension in his chest was never released and he lost his pulse at ') + K.fmt(s.arrestAt) + '.'
        : !H('dec') ? 'He left the bay with the tension in his chest untreated.'
        : 'The right chest was decompressed at ' + K.fmt(dec) + (s.drain ? (W('drain') > dec ? ', with a chest tube in at ' + K.fmt(W('drain')) : ' by the chest tube') : ', but no chest tube was placed')
          + '. When the case ended his SpO2 was ' + Math.round(s.v.spo2) + '% and his blood pressure ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + '.'
    });
  };

  K.finish();

  /* Once the pulse is lost the case is over in a few seconds, whatever is ordered. */
  Object.keys(A).forEach(function (id) {
    var act = A[id];
    A[id] = function (G) {
      if (!G.state.arrest) { act(G); return; }
      if (/^(needle|finger|chest_tube)$/.test(id)) G.say('surgeon', 'I\u2019m opening the chest now, but he has already lost his pulse.');
      else if (id === 'circ') G.say('nurse', 'No pulse. We are doing compressions.');
      else G.say('nurse', 'We are doing compressions. I can\u2019t do that now.');
    };
  });
  return C;
})();
