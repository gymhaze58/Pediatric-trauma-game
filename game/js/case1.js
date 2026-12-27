/* Case 1: arterial bleeding from the arm (the x in xABCDE).
 *
 * 9-year-old, 30 kg, deep glass laceration of the left upper arm with pulsatile bleeding.
 * Clinical content follows the approved blueprint ("Pediatric trauma game: case blueprints"),
 * graded to the ATLS 11th edition xABCDE sequence. Every dose and threshold here appears in the
 * blueprint's "Numbers to verify" table and was confirmed by the course physician.
 *
 * The engine (js/game.js) calls: init, onStart, tick, drop, actions[id], score, endLine.
 */
window.CASES = window.CASES || {};
window.CASES.case1 = (function () {
  'use strict';

  var KG = 30;
  var EBV = 70 * KG;                 // estimated blood volume, mL (70 mL/kg)
  var BLEED_RATE = 0.11;             // % of blood volume lost per second with the artery uncontrolled
  var PRESSURE_FACTOR = 0.25;        // direct pressure slows the bleeding to a quarter
  var CRYSTALLOID_EFFECT = 0.3;      // fraction of a crystalloid bolus that acts as volume, and it fades
  var CRYSTALLOID_FADE_S = 100;

  /* piecewise-linear lookup: pts = [[x, y], ...] with x ascending */
  function tbl(x, pts) {
    if (x <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return pts[pts.length - 1][1];
  }
  /* Vital signs as a function of the effective blood volume deficit (% of blood volume).
     22% is the arrival state. Untreated, the deficit reaches about 32% at 90 s and 45% (arrest) at 3:30. */
  var T = {
    hr:   [[0, 95], [10, 108], [15, 122], [22, 148], [32, 170], [39, 182], [41, 160], [43, 95], [44.5, 50], [45, 40]],
    sbp:  [[0, 108], [10, 106], [15, 102], [22, 92], [32, 70], [40, 55], [44, 42], [45, 35]],
    dbp:  [[0, 64], [10, 64], [15, 63], [22, 58], [32, 40], [40, 32], [44, 25], [45, 20]],
    rr:   [[0, 20], [10, 22], [22, 28], [32, 36], [39, 40], [42, 24], [44.5, 8], [45, 4]],
    perf: [[0, 0.9], [10, 0.8], [22, 0.5], [32, 0.2], [40, 0.08], [44, 0.03]],
    spo2: [[0, 99], [22, 97], [32, 93], [40, 88], [44, 80]],
    crt:  [[0, 2], [10, 2], [15, 3], [22, 4], [32, 5], [40, 6]],
    gcs:  [[0, 15], [14, 15], [18, 14], [30, 13], [34, 11], [40, 8], [44, 4], [45, 3]]
  };

  var C = {
    id: 'case1',
    tag: 'Case 1',
    title: 'Bus crash casualty',
    boardLine: 'Window seat. Arm went through the glass. Heavy bleeding on scene.',
    diagnosis: 'Arterial bleeding from the arm (x)',
    lesson: 'Stop exsanguinating bleeding before the airway: pressure, then a tourniquet above the wound.',
    subtitle: '9-year-old boy, 30 kg',
    monitorLabel: '9 Y  30 KG',
    patientLine: '9-year-old boy, 30 kg, from the window seat',
    duration: 300,
    handover: 'Nine-year-old, window seat, arm went through the glass. Deep cut above the left elbow, heavy bleeding, pressure dressing is soaked through. Awake and talking. No access yet.',
    arrivalVitals: [['HR', '148'], ['BP', '92/58'], ['RR', '28'], ['SpO2', '97% room air'], ['Temp', '36.4 \u00b0C'], ['GCS', '14']],
    sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarised by Ramasamy (Injury 2026), with pediatric points from the Pediatric Traumatic Hemorrhagic Shock Consensus Conference (Russell et al., J Trauma Acute Care Surg 2023) and Abady et al. (Int J Emerg Med 2026). Doses were approved by the course physician. No pediatric tranexamic acid dose is established; this game uses 15 mg/kg, maximum 1 g. This is a teaching simulation, not a clinical protocol.'
  };

  /* ------------------------------------------------------------------ setup */
  C.init = function (G) {
    lastKey = '';
    G.state = {
      deficit: 22, crystEff: 0, eff: 22,
      pressure: false, tq: false, tqAt: null, loosenUntil: 0,
      o2: false, iv: false, io: false, inf: [], crystBoluses: 0, bloodUnits: 0, bloodDone: 0, crystDone: 0,
      exposed: false, blanket: false, temp: 36.4, tempShown: false, analgesia: false, txa: false,
      arrest: false, arrestAt: 0, fluidBag: null, lastPush: -1, cues: {}, v: {}
    };
    G.mon.setClock(0);
    G.mon.setNIBP({ auto: true, intervalSec: 30 });
    G.mon.setAlarmLimits({ hr: [60, 160], spo2: [92, 100], sbp: [80, 130], rr: [10, 40], etco2: [30, 50] });
    G.mon.setConnected({ ecg: true, spo2: true, nibp: true, resp: true, etco2: false, vent: false, temp: false });
    vitals(G.state);
    pushVitals(G);
    layers(G);
    animate(G);
  };
  C.onStart = function (G) {
    G.say('patient', 'My arm! It really hurts. Am I going to be OK?');
  };

  function hasAccess(s) { return s.iv || s.io; }

  /* ------------------------------------------------------------ physiology */
  function vitals(s) {
    var d = Math.max(0, Math.min(46, s.deficit - s.crystEff));
    s.eff = d;
    var v = s.v;
    v.hr = tbl(d, T.hr) + (s.tq && !s.analgesia ? 5 : 0) - (s.analgesia ? 3 : 0);
    v.sbp = tbl(d, T.sbp); v.dbp = tbl(d, T.dbp);
    v.rr = tbl(d, T.rr);
    v.perf = tbl(d, T.perf);
    v.spo2 = Math.min(100, tbl(d, T.spo2) + (s.o2 ? 3 : 0));
    v.crt = Math.round(tbl(d, T.crt));
    v.gcs = Math.round(tbl(d, T.gcs));
    v.temp = s.temp;
    if (s.arrest) { v.hr = 38; v.sbp = 0; v.dbp = 0; v.rr = 0; v.perf = 0; v.gcs = 3; }
  }
  function pushVitals(G) {
    var s = G.state, v = s.v;
    G.mon.setVitals({
      hr: Math.round(v.hr), rhythm: s.arrest ? 'pea' : 'sinus', spo2: Math.round(v.spo2), perfusion: v.perf,
      sbp: Math.round(v.sbp), dbp: Math.round(v.dbp), rr: Math.round(v.rr), temp: Math.round(v.temp * 10) / 10
    });
  }
  function bleedFactor(G) {
    var s = G.state;
    if (s.tq && G.t >= s.loosenUntil) return 0;
    if (s.tq) return 1;                              // loosened to look: bleeding again
    return s.pressure ? PRESSURE_FACTOR : 1;
  }

  C.tick = function (G, dt) {
    var s = G.state;
    if (!s.arrest) {
      s.deficit += bleedFactor(G) * BLEED_RATE * dt;
      for (var i = s.inf.length - 1; i >= 0; i--) {              // running infusions
        var f = s.inf[i];
        var ml = Math.min(f.ml - f.given, f.ml * dt / f.dur);
        f.given += ml;
        if (f.type === 'blood') s.deficit -= 100 * ml / EBV;
        else s.crystEff += 100 * ml / EBV * CRYSTALLOID_EFFECT;
        if (f.given >= f.ml - 1e-6) s.inf.splice(i, 1);
      }
      s.crystEff *= Math.exp(-dt / CRYSTALLOID_FADE_S);
      s.deficit = Math.max(4, s.deficit);
      // temperature drifts down; faster when exposed without a blanket; a warm blanket brings it back
      var rate = s.blanket ? 0.05 : (s.exposed ? -0.3 : -0.1);
      s.temp = Math.max(34, Math.min(36.8, s.temp + rate * dt / 60));
    }
    vitals(s);

    if (!s.arrest && s.eff >= 45) {
      s.arrest = true; s.arrestAt = G.t;
      G.banner('No pulse. Cardiac arrest.');
      G.say('nurse', 'I\u2019ve lost the pulse. Starting compressions!');
      G.mark('arrest');
    }
    animate(G);
    if (s.arrest && G.t - s.arrestAt > 7) { G.end('arrest'); return; }

    // the team speaks up as things change (what a real nurse would say)
    cue(G, 'soaked', G.t > 40 && !s.tq && !s.pressure, 'nurse', 'That dressing is soaked through again. He is still bleeding.');
    cue(G, 'ooze', G.t > 75 && !s.tq && s.pressure, 'nurse', 'I\u2019m pressing as hard as I can and it is still coming through.');
    cue(G, 'drowsy', s.eff >= 32, 'nurse', 'He\u2019s getting drowsy and his hands are cold.');
    cue(G, 'agonal', s.eff >= 40, 'nurse', 'He is barely responding now!');
    cue(G, 'better', s.tq && s.bloodDone > 0 && s.eff < 14, 'patient', 'Can I have some water? My arm still hurts.');
    cue(G, 'cold', s.exposed && !s.blanket && s.temp < 36.0, 'nurse', 'He is shivering. He\u2019s lying here uncovered.');

    if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; pushVitals(G); layers(G); }
  };
  function cue(G, id, cond, who, text) {
    var s = G.state;
    if (cond && !s.cues[id] && !s.arrest) { s.cues[id] = true; G.say(who, text); }
  }

  /* --------------------------------------------------------------- pictures */
  var lastKey = '';
  function layers(G) {
    var s = G.state, L = ['bay_bg.jpg', s.exposed ? 'patient_exposed.png' : 'patient_clothed.png', 'ov_monitoring.png'];
    var bleeding = bleedFactor(G) > 0;
    L.push(s.tq && !bleeding ? 'ov_wound_controlled.png' : 'ov_wound_bleeding.png');
    if (s.tq) L.push('ov_tourniquet.png');
    else if (s.pressure) L.push('ov_pressure_hand.png');
    if (s.o2) L.push('ov_o2_mask.png');
    if (s.iv) L.push('ov_iv_right.png');
    if (s.io && !s.blanket) L.push('ov_io_tibia.png');
    if (s.exposed && !s.blanket) L.push('ov_ecg_leads.png');
    if (s.blanket) L.push('ov_blanket.png');
    if (s.iv && s.fluidBag === 'blood') L.push('ov_fluid_blood.png');
    if (s.iv && s.fluidBag === 'saline') L.push('ov_fluid_saline.png');
    var key = L.join('|');
    if (key !== lastKey) { lastKey = key; G.setLayers(L); }
    var b = G.layerEl('ov_wound_bleeding.png');
    if (b) b.classList.toggle('bleeding', bleedFactor(G) === 1);
    // pallor deepens with shock
    var k = Math.max(0, Math.min(1, (s.eff - 15) / 25));
    var filt = 'saturate(' + (1 - 0.3 * k).toFixed(2) + ') brightness(' + (1 + 0.04 * k).toFixed(2) + ')';
    ['patient_clothed.png', 'patient_exposed.png'].forEach(function (f) { var e = G.layerEl(f); if (e) e.style.filter = filt; });
  }

  /* -------------------------------------------------------------- movement */
  // How he breathes, moves and looks follows the physiology above; js/anim.js does the moving.
  // Overrides for PatientAnim's settings (js/anim.js, DEFAULTS and LEVELS).
  C.anim = {
    cameraAngle: -7.5,
    headLimit: { ov_o2_mask: 0.65 },               // the reservoir bag kinks if he turns further
    // eyes open spontaneously down to 13, to voice at 11 to 12, to pain at 9 to 10: the same as gcsParts below
    gcsLevels: [[14, 'alert'], [13, 'tired'], [11, 'drowsy'], [9, 'obtunded'], [0, 'unresponsive']],
    levels: {
      tired: {
        depth: 0.8, lid: 0.35, lidRate: 1.5, blink: [2.5, 5.5], blinkDur: 0.38, opens: null,
        head: [12, 24], headSpan: 0.8, headSpeed: 32, headHold: [2, 5], home: 0,
        limb: [9, 18], part: [0.6, 0.9], small: false, limbHold: [0.4, 1.5], limbSpeed: 0.8,
        voice: { lid: 0, hold: [2.5, 4], delay: 0.35, head: true }, pain: 0.8
      }
    }
  };
  var BREATH_DEPTH = [[0, 0.6], [15, 0.7], [22, 0.85], [32, 0.95], [36, 0.7], [39, 0.38]];     // by deficit, share of a deep breath
  var AGONAL_FROM = 43.5;            // deficit at which breathing turns to gasps, about 14 s before arrest if untreated
  function animate(G) {
    if (!G.anim) return;
    var s = G.state;
    G.anim.setState({
      rr: s.v.rr, depth: tbl(s.eff, BREATH_DEPTH), level: G.anim.levelFor(s.v.gcs),
      breathing: !s.arrest, agonal: !s.arrest && s.eff >= AGONAL_FROM
    });
  }
  function react(G, kind) { if (G.anim) G.anim.trigger(kind); }       // 'voice', 'pain' or 'calm'

  /* ------------------------------------------------------- finding helpers */
  // cat: 'x','A','B','C','D','E' = primary survey letter, '2' = secondary survey
  function found(G, id, cat, title, text, opts) {
    G.mark(id);
    if (cat) G.mark('cat_' + cat);
    G.finding(title, text, opts);
  }
  // eye, verbal and motor scores that add up to the total
  var GCS_PARTS = { 15: 'E4 V5 M6', 14: 'E4 V4 M6', 13: 'E4 V3 M6', 12: 'E3 V3 M6', 11: 'E3 V3 M5', 10: 'E2 V3 M5', 9: 'E2 V2 M5',
    8: 'E2 V2 M4', 7: 'E1 V2 M4', 6: 'E1 V1 M4', 5: 'E1 V1 M3', 4: 'E1 V1 M2', 3: 'E1 V1 M1' };
  function gcsParts(g) { return GCS_PARTS[clampGcs(g)]; }
  function clampGcs(g) { return Math.max(3, Math.min(15, Math.round(g))); }
  function pulseWord(v) { return v.perf >= 0.7 ? 'strong' : v.perf >= 0.4 ? 'weak' : v.perf >= 0.12 ? 'thready' : 'not palpable'; }
  function woundText(G) {
    var s = G.state, b = bleedFactor(G);
    if (s.tq && b === 0) return 'Tourniquet is tight above the wound. The dressing is no longer soaking through. No other external bleeding.';
    if (s.tq) return 'The tourniquet has been loosened and bright red blood is pumping from the wound again.';
    if (s.pressure) return 'Deep laceration above the left elbow. With firm pressure the bleeding has slowed, but blood still seeps through the dressing.';
    return 'Bright red blood is pulsing through the soaked dressing above the left elbow and pooling on the sheet. No other external bleeding.';
  }
  function woundImg(G) {
    var s = G.state;
    if (s.tq) return { img: 'closeup_wound_tourniquet.jpg', cap: 'Left arm, tourniquet on' };
    if (!s.pressure) return { img: 'closeup_wound_bleeding.jpg', cap: 'Left arm on arrival' };
    return {};
  }

  /* ---------------------------------------------------------------- actions */
  var A = C.actions = {};

  // ----- primary survey assessments
  A.scan = function (G) {
    found(G, 'scan', 'x', 'External bleeding', woundText(G), woundImg(G));
    if (G.state.tq) G.mark('reassess_wound');
  };
  A.wound = function (G) {
    found(G, 'wound', 'x', 'Left arm wound', woundText(G), woundImg(G));
    if (G.state.tq) G.mark('reassess_wound');
  };
  A.airway = function (G) {
    var g = G.state.v.gcs, t;
    if (g >= 14) t = 'He answers in full sentences: \u201cMy arm hurts. I\u2019m scared.\u201d Clear voice, no stridor, mouth clear. Airway is open.';
    else if (g >= 10) t = 'He mumbles a few confused words. No stridor or gurgling. Airway is still open.';
    else if (g <= 6) t = 'No answer and no sound to a sternal rub. Airway is open with a jaw thrust but he is not protecting it.';
    else t = 'He only moans to a sternal rub. Airway is open with a jaw thrust but he is not protecting it.';
    found(G, 'airway', 'A', 'Airway', t);
    react(G, 'voice');
    if (g >= 14 && !G.state.cues.talk) { G.state.cues.talk = true; G.say('patient', 'My arm hurts. I\u2019m scared.'); }
  };
  A.breathing = function (G) {
    var v = G.state.v;
    found(G, 'breathing', 'B', 'Breathing', 'Chest rises equally. Breath sounds are equal and clear on both sides. Trachea midline. Respiratory rate ' + Math.round(v.rr) + '. No chest wall wounds.');
  };
  A.circ = function (G) {
    var s = G.state, v = s.v;
    var skin = v.crt >= 4 ? 'Pale, cool hands and feet.' : v.crt === 3 ? 'Hands are cool.' : 'Warm and pink.';
    found(G, 'circ', 'C', 'Circulation', skin + ' Capillary refill ' + v.crt + ' seconds. Right radial pulse ' + pulseWord(v) + ', rate ' + Math.round(v.hr) + '.');
    if (s.bloodDone > 0 || s.crystDone > 0) G.mark('reassess_circ');
  };
  A.disability = function (G) {
    var g = G.state.v.gcs;
    var mood = g >= 15 ? 'Alert.' : g === 14 ? 'Anxious and a little confused.' : g >= 11 ? 'Drowsy and confused.' : 'Barely responsive.';
    var moves = g >= 13 ? 'Moves all four limbs.' : g >= 9 ? 'Moves all four limbs, but weakly and less often.' : 'No spontaneous movement.';
    found(G, 'disability', 'D', 'Disability', mood + ' GCS ' + g + ' (' + gcsParts(g) + '). Pupils 4 mm, equal and reactive. ' + moves, { img: 'closeup_pupils.jpg', cap: 'Pupils equal and reactive' });
    react(G, 'voice');
  };
  A.expose = function (G) {
    var s = G.state;
    if (s.exposed) { G.say('nurse', 'His clothes are already off.'); return; }
    s.exposed = true; layers(G);
    found(G, 'expose', 'E', 'Exposure', 'Clothing cut away. Small superficial glass cuts on the left cheek and left forearm. No other wounds or bruising on the front of the body.', { img: 'closeup_chest.jpg', cap: 'Chest and abdomen' });
  };
  A.temp = function (G) {
    var s = G.state;
    s.tempShown = true; G.mon.setConnected({ temp: true });
    found(G, 'temp', null, 'Temperature', (Math.round(s.temp * 10) / 10).toFixed(1) + ' \u00b0C.');
  };

  // ----- secondary survey
  A.sec_head = function (G) { found(G, 'sec_head', '2', 'Head and face', 'Scalp intact, no boggy swelling. Small superficial cuts on the left cheek with a few glass fragments. No facial bony tenderness. Ears and nose clear.', { img: 'closeup_face.jpg', cap: 'Face' }); react(G, 'voice'); };
  A.sec_neck = function (G) { found(G, 'sec_neck', '2', 'Neck', 'No midline cervical tenderness. Trachea midline. Neck veins flat. No wounds or swelling.'); };
  A.sec_chest = function (G) { found(G, 'sec_chest', '2', 'Chest wall', 'No tenderness, crepitus or bruising. Clavicles and sternum intact.'); };
  A.sec_abdo = function (G) { found(G, 'sec_abdo', '2', 'Abdomen', 'Soft, not distended, not tender. No bruising or seat belt mark.', G.state.exposed ? { img: 'closeup_abdomen.jpg', cap: 'Abdomen' } : {}); };
  A.sec_pelvis = function (G) { found(G, 'sec_pelvis', '2', 'Pelvis', 'Stable and not tender. No blood at the urethral meatus, no perineal bruising.'); };
  A.sec_legs = function (G) { found(G, 'sec_legs', '2', 'Legs', 'No deformity, swelling or tenderness. Moves both legs. Feet are ' + (G.state.v.crt >= 4 ? 'cool' : 'warm') + ' with pedal pulses present.'); };
  A.sec_rarm = function (G) { found(G, 'sec_rarm', '2', 'Right arm', 'No wounds, deformity or tenderness. Moves the arm normally.'); };
  A.sec_larm = function (G) {
    var s = G.state;
    found(G, 'sec_larm', '2', 'Left forearm and hand', s.tq
      ? 'Below the tourniquet the hand is pale and pulseless. This is expected: document the tourniquet time. Superficial glass cuts on the forearm. He can move his fingers.'
      : 'Hand is pale and cool with a weak radial pulse. Superficial glass cuts on the forearm. He can move his fingers and feel light touch.');
  };
  A.back = function (G) {
    var s = G.state;
    found(G, 'back', '2', 'Log roll', 'Rolled in line with three people. Back and spine: no wounds, bruising, step-off or tenderness.', s.tq ? { img: 'logroll.jpg', cap: 'Log roll' } : {});
  };
  A.sample = function (G) {
    found(G, 'sample', '2', 'SAMPLE history', 'Symptoms: arm pain, thirsty. Allergies: none. Medications: none. Past history: healthy, immunisations up to date. Last meal: lunch 2 hours ago. Events: window seat, arm went through the glass as the bus rolled.');
    react(G, 'voice');
  };

  // ----- treatments
  A.pressure = function (G) {
    var s = G.state;
    if (s.tq) { G.say('nurse', 'The tourniquet is holding. I\u2019ve reinforced the dressing.'); return; }
    if (s.pressure) { G.say('nurse', 'I\u2019m already pressing on it.'); return; }
    s.pressure = true; G.mark('pressure'); G.mark('cat_x'); layers(G);
    G.say('nurse', 'Firm direct pressure on the wound. It has slowed, but it is still coming through.');
  };
  A.tourniquet = function (G) {
    var s = G.state;
    if (s.tq) { G.say('nurse', 'The tourniquet is already on.'); return; }
    function apply() {
      s.tq = true; s.tqAt = G.t; s.pressure = false; G.mark('tq'); G.mark('cat_x'); layers(G);
      G.say('nurse', 'Tourniquet is on above the wound and tight. The bleeding has stopped.');
      react(G, 'pain');
      if (!s.analgesia) G.say('patient', 'Ow! That\u2019s too tight, it really hurts!');
    }
    if (G.answers.tq_site) { apply(); return; }
    G.ask('tq_site').then(function (ok) {
      if (ok) apply();
      else { G.mark('tq_wrong'); G.say('nurse', 'It\u2019s on where you said, but he is still bleeding.'); }
    });
  };
  A.tq_time = function (G) {
    var s = G.state;
    if (!s.tq) { G.say('nurse', 'There is no tourniquet on.'); return; }
    if (G.mark('tq_time')) G.say('nurse', 'Tourniquet time written on the strap: applied at ' + G.fmt(s.tqAt) + '.');
  };
  A.tq_loosen = function (G) {
    var s = G.state;
    if (!s.tq) { G.say('nurse', 'There is no tourniquet on.'); return; }
    s.loosenUntil = G.t + 8; G.mark('tq_loosen'); layers(G);
    G.harm('tq_loosen', 'Loosened the tourniquet to look at the wound', 10);
    G.say('nurse', 'It\u2019s pumping again! I\u2019m tightening it back up.');
    react(G, 'pain');
  };
  A.o2 = function (G) {
    var s = G.state;
    if (s.o2) { G.say('nurse', 'Oxygen is already on.'); return; }
    s.o2 = true; G.mark('o2'); layers(G);
    G.say('nurse', 'Non-rebreather on at 15 litres.');
  };
  A.iv_right = function (G) {
    var s = G.state;
    if (s.iv) { G.say('nurse', 'He already has an IV in the right arm.'); return; }
    if (!G.task('iv', 'Placing IV, right arm', 20, function () {
      s.iv = true; G.mark('access'); layers(G); react(G, 'pain');
      G.say('nurse', 'IV is in, right antecubital, 20 gauge. Bloods drawn.');
    })) { G.say('nurse', 'I\u2019m still working on that line.'); return; }
    G.mark('iv_try');
    G.say('nurse', 'Going for a line in the right arm.');
  };
  A.iv_left = function (G) {
    G.mark('iv_left');
    G.harm('iv_left', 'Asked for the IV in the injured arm', 5);
    G.say('nurse', 'That\u2019s the injured arm, and it is below the wound. I won\u2019t put a line there.');
  };
  A.iv_leg = function (G) {
    var s = G.state;
    if (s.iv || s.io) { G.say('nurse', 'We already have access.'); return; }
    G.say('nurse', 'His feet are cold and the veins are flat. An arm vein or an IO would be quicker.');
  };
  A.io = function (G) {
    var s = G.state;
    if (s.io) { G.say('nurse', 'The IO is already in.'); return; }
    if (!G.task('io', 'Placing IO, right tibia', 10, function () {
      s.io = true; G.mark('access'); layers(G); react(G, 'pain');
      G.say('nurse', 'IO is in the right proximal tibia and flushes well.');
    })) { G.say('nurse', 'The IO is going in now.'); return; }
    G.say('nurse', 'Drilling an IO into the right tibia.');
  };
  function needAccess(G) {
    if (hasAccess(G.state)) return false;
    G.say('nurse', 'I can\u2019t give that. We have no IV or IO access yet.');
    return true;
  }
  A.crystalloid = function (G) {
    var s = G.state;
    if (needAccess(G)) return;
    if (G.busy('cryst')) { G.say('nurse', 'A bolus is already running.'); return; }
    G.choose('Crystalloid bolus', 'He weighs 30 kg. How much warmed 0.9% saline?', ['300 mL (10 mL/kg)', '600 mL (20 mL/kg)', '1000 mL']).then(function (i) {
      if (i < 0) return;
      var ml = [300, 600, 1000][i];
      s.crystBoluses++; G.mark('cryst'); s.fluidBag = 'saline'; layers(G);
      if (s.crystBoluses === 1 && ml === 1000) G.mark('cryst_1l');
      if (s.crystBoluses >= 2) G.harm('cryst_' + s.crystBoluses, s.crystBoluses === 2 ? 'Gave a second crystalloid bolus to a bleeding child' : 'Gave another crystalloid bolus', 5);
      s.inf.push({ type: 'cryst', ml: ml, dur: 30, given: 0 });
      G.say('nurse', ml + ' mL of warm saline going in under pressure.');
      G.task('cryst', 'Saline ' + ml + ' mL running', 30, function () {
        s.crystDone++;
        G.say('nurse', 'The saline is in.');
        if (!G.answers.after_bolus) G.ask('after_bolus');
      });
    });
  };
  A.blood = function (G) {
    var s = G.state;
    if (needAccess(G)) return;
    if (G.busy('blood')) { G.say('nurse', 'Blood is already running.'); return; }
    s.bloodUnits++; s.fluidBag = 'blood'; layers(G);
    if (G.mark('blood')) s.crystAtBlood = s.crystBoluses;
    s.inf.push({ type: 'blood', ml: 300, dur: 40, given: 0 });
    G.say('nurse', '300 mL of O-negative blood, 10 mL/kg, going through the warmer.');
    G.task('blood', 'Blood 300 mL (10 mL/kg) running', 40, function () {
      s.bloodDone++;
      G.say('nurse', 'The blood is in. His colour is better.');
    });
  };
  A.txa = function (G) {
    var s = G.state;
    if (needAccess(G)) return;
    if (s.txa) { G.say('nurse', 'He has already had tranexamic acid.'); return; }
    function give() { s.txa = true; G.mark('txa'); G.say('nurse', 'Tranexamic acid 450 mg running over 10 minutes.'); }
    if (G.answers.txa) { give(); return; }
    G.ask('txa').then(give);
  };
  A.fentanyl = function (G) {
    var s = G.state;
    if (needAccess(G)) return;
    if (s.analgesia) { G.say('nurse', 'He has had fentanyl already.'); return; }
    s.analgesia = true; G.mark('fentanyl');
    G.say('nurse', 'Fentanyl 30 micrograms given.');
    react(G, 'calm');
  };
  A.blanket = function (G) {
    var s = G.state;
    if (s.blanket) { G.say('nurse', 'He is already covered.'); return; }
    s.blanket = true; G.mark('blanket'); layers(G);
    G.say('nurse', 'Warm blanket on.');
  };
  A.mtp = function (G) {
    if (!G.mark('mtp')) { G.say('bloodbank', 'The massive transfusion pack is already on its way.'); return; }
    G.say('bloodbank', 'Massive transfusion protocol activated. Pack one is coming: red cells, plasma and platelets.');
  };
  A.epi = function (G) {
    if (needAccess(G)) return;
    G.mark('epi');
    G.harm('epi', 'Started a vasopressor for hemorrhagic shock', 10);
    G.say('nurse', 'Epinephrine infusion started. His hands look even whiter.');
  };
  function airwayProcedure(G, what) {
    var s = G.state;
    if (!s.tq) {
      G.mark('airway_early');
      if (!G.count.harm_airway_early) G.harm('airway_early', 'Started an airway procedure before controlling the bleeding', 10); else G.count.harm_airway_early++;
      G.say('nurse', 'He\u2019s talking to us, and that arm is still pumping blood!');
    } else {
      G.say('anesthesia', 'He is awake, talking and saturating well. He doesn\u2019t need ' + what + ' right now.');
    }
  }
  A.rsi = function (G) { airwayProcedure(G, 'intubating'); };
  A.bvm = function (G) { airwayProcedure(G, 'bagging'); };
  A.collar = function (G) { G.mark('collar'); G.say('nurse', 'He is alert with no neck pain or midline tenderness. I\u2019ll hold off on a collar unless you find something.'); };
  A.binder = function (G) { G.mark('binder'); G.say('nurse', 'His pelvis is stable and nothing points to a pelvic injury. I\u2019ll keep the binder ready.'); };
  A.needle = function (G) {
    G.mark('needle'); G.harm('needle', 'Asked for needle decompression with normal breath sounds', 10);
    G.say('surgeon', 'Breath sounds are equal and his trachea is midline. I am not putting a needle in that chest.');
  };
  A.chest_tube = function (G) {
    G.mark('chest_tube'); G.harm('chest_tube', 'Asked for a chest tube with a normal chest examination', 10);
    G.say('surgeon', 'There is no pneumothorax or hemothorax here. No chest tube.');
  };
  A.nibp = function (G) { G.mon.startNIBP(); G.say('nurse', 'Cycling the blood pressure now.'); };

  // ----- tests
  function test(G, id, label, dur, result) {
    if (G.has(id)) { G.say('nurse', 'That has already been done.'); return; }
    if (!G.task(id, label, dur, function () { var r = result(G); G.finding(r[0], r[1], r[2] || {}); })) return;
    G.mark(id);
  }
  A.cross = function (G) {
    test(G, 'cross', 'Sending type and crossmatch', 6, function () {
      return ['Blood bank', 'Type and crossmatch received. O-negative uncrossmatched blood is in the bay fridge now. Crossmatched units in about 40 minutes.'];
    });
  };
  A.gas = function (G) {
    var d = G.state.eff;
    var lact = (2 + (d - 10) * 0.25).toFixed(1), be = (-(d - 8) * 0.6).toFixed(0), ph = (7.40 - (d - 10) * 0.008).toFixed(2);
    test(G, 'gas', 'Venous gas with lactate', 25, function () {
      return ['Blood gas', 'pH ' + ph + ', pCO2 32, base excess ' + be + ', lactate ' + lact + ' mmol/L, Hb 11.0 g/dL. The early hemoglobin does not show how much he has lost.'];
    });
  };
  A.cbc = function (G) {
    test(G, 'cbc', 'CBC and coagulation', 40, function () {
      return ['CBC and coagulation', 'Hb 10.6 g/dL, platelets 240, INR 1.3, fibrinogen 180 mg/dL.'];
    });
  };
  A.glucose = function (G) {
    test(G, 'glucose', 'Bedside glucose', 8, function () { return ['Glucose', '142 mg/dL.']; });
  };
  A.fast = function (G) {
    test(G, 'fast', 'FAST scan', 15, function () {
      return ['FAST', 'No free fluid in the abdomen or pelvis. No pericardial effusion. Lung sliding present on both sides.'];
    });
  };
  A.cxr = function (G) {
    test(G, 'cxr', 'Portable chest X-ray', 20, function () { return ['Chest X-ray', 'Clear lungs, no pneumothorax, no rib fractures, normal mediastinum.']; });
  };
  A.pxr = function (G) {
    test(G, 'pxr', 'Portable pelvis X-ray', 20, function () { return ['Pelvis X-ray', 'No fracture.']; });
  };

  // ----- calls
  A.surgeon = function (G) {
    if (!G.mark('surgeon')) { G.say('surgeon', 'I\u2019m on my way down.'); return; }
    G.say('surgeon', G.state.tq
      ? 'On my way. Keep that tourniquet on, get blood into him, and we will explore the artery in theatre.'
      : 'On my way. Get that bleeding stopped first, then blood. We\u2019ll take him to theatre.');
  };
  A.anesthesia = function (G) { G.mark('anesthesia'); G.say('anesthesia', 'I\u2019m at the head of the bed if you need the airway.'); };

  // ----- disposition (ends the case)
  function dispo(G, id, where) {
    G.confirm('Send him to ' + where + '?', 'This ends the case.', 'Send', 'Not yet').then(function (ok) {
      if (!ok) return;
      G.mark(id); G.mark('dispo');
      if (id === 'dispo_ct') G.harm('ct', 'Sent an unstable, bleeding child to CT', 15);
      G.end('dispo');
    });
  }
  A.dispo_or = function (G) { dispo(G, 'dispo_or', 'the operating room with vascular surgery'); };
  A.dispo_ct = function (G) { dispo(G, 'dispo_ct', 'the CT scanner'); };
  A.dispo_picu = function (G) { dispo(G, 'dispo_picu', 'the pediatric ICU'); };

  /* -------------------------------------------- what you can click on the body */
  var rightArm = { label: 'Right arm', items: [{ id: 'circ', label: 'Pulse, capillary refill and skin' }, { id: 'sec_rarm', label: 'Examine the right arm' }] };
  var legs = { label: 'Legs', items: [{ id: 'circ', label: 'Pulses, capillary refill and skin' }, { id: 'sec_legs', label: 'Examine the legs' }] };
  C.regions = {
    head: { label: 'Head', items: [{ id: 'airway', label: 'Talk to him and check the airway' }, { id: 'disability', label: 'Check GCS and pupils' }, { id: 'sec_head', label: 'Examine the head and face' }] },
    neck: { label: 'Neck', items: [{ id: 'sec_neck', label: 'Examine the neck and trachea' }] },
    chest: { label: 'Chest', items: [{ id: 'breathing', label: 'Look, listen and feel: breathing' }, { id: 'sec_chest', label: 'Palpate the chest wall' }] },
    abdomen: { label: 'Abdomen', items: [{ id: 'sec_abdo', label: 'Examine the abdomen' }] },
    pelvis: { label: 'Pelvis', items: [{ id: 'sec_pelvis', label: 'Examine the pelvis and perineum' }] },
    l_upper_arm: { label: 'Left upper arm', items: [{ id: 'wound', label: 'Inspect the wound and dressing' }, { id: 'sec_larm', label: 'Check the left hand: colour, pulse, movement' }] },
    l_forearm_hand: { label: 'Left forearm and hand', items: [{ id: 'sec_larm', label: 'Check the left hand: colour, pulse, movement' }, { id: 'wound', label: 'Inspect the wound and dressing' }] },
    r_upper_arm: rightArm, r_forearm_hand: rightArm, l_leg: legs, r_leg: legs
  };

  /* ---------------------------------------------------------------- the tray */
  var LIMBS = ['l_upper_arm', 'l_forearm_hand', 'r_upper_arm', 'r_forearm_hand', 'l_leg', 'r_leg'];
  var ANY = ['head', 'neck', 'chest', 'abdomen', 'pelvis'].concat(LIMBS);
  var TORSO = ['chest', 'abdomen', 'pelvis'];
  C.trayGroups = [
    { id: 'assess', title: 'Assessment' },
    { id: 'airway', title: 'Airway and breathing' },
    { id: 'bleed', title: 'Bleeding control' },
    { id: 'access', title: 'IV access and fluids' },
    { id: 'invasive', title: 'Invasive procedures' },
    { id: 'expose', title: 'Exposure and protection' }
  ];
  C.tray = [
    { sprite: 'stethoscope', group: 'assess', label: 'Stethoscope', targets: ['chest', 'abdomen'] },
    { sprite: 'penlight', group: 'assess', label: 'Penlight', targets: ['head'] },
    { sprite: 'shears', group: 'expose', label: 'Trauma shears', targets: TORSO },
    { sprite: 'thermometer', group: 'assess', label: 'Thermometer', targets: ['head'] },
    { sprite: 'bp_cuff', group: 'assess', label: 'BP cuff', targets: LIMBS },
    { sprite: 'us_probe', group: 'assess', label: 'Ultrasound', targets: ['chest', 'abdomen'] },
    { sprite: 'nrb_mask', group: 'airway', label: 'Oxygen mask', targets: ['head'] },
    { sprite: 'bvm', group: 'airway', label: 'Bag-mask', targets: ['head'] },
    { sprite: 'video_laryngoscope', group: 'airway', label: 'Video laryngoscope', targets: ['head'] },
    { sprite: 'ett', group: 'airway', label: 'ET tube', targets: ['head'] },
    { sprite: 'c_collar', group: 'expose', label: 'Cervical collar', targets: ['head', 'neck'] },
    { sprite: 'gauze', group: 'bleed', label: 'Trauma dressing', targets: ANY },
    { sprite: 'tourniquet', group: 'bleed', label: 'Tourniquet', targets: LIMBS },
    { sprite: 'pelvic_binder', group: 'bleed', label: 'Pelvic binder', targets: ['pelvis'] },
    { sprite: 'decompression_needle', group: 'invasive', label: 'Decompression needle', targets: ['chest'] },
    { sprite: 'chest_tube', group: 'invasive', label: 'Chest tube', targets: ['chest'] },
    { sprite: 'iv_kit', group: 'access', label: 'IV cannula', targets: LIMBS },
    { sprite: 'io_driver', group: 'access', label: 'IO drill', targets: ['l_leg', 'r_leg'] },
    { sprite: 'saline_bag', group: 'access', label: 'Saline 0.9%', targets: ANY.concat(['pole']) },
    { sprite: 'blood_bag', group: 'access', label: 'O-negative blood', targets: ANY.concat(['pole']) },
    { sprite: 'txa_syringe', group: 'access', label: 'Tranexamic acid', targets: ANY.concat(['pole']) },
    { sprite: 'blanket', group: 'expose', label: 'Warm blanket', targets: TORSO.concat(['l_leg', 'r_leg']) }
  ];
  function isLeftArm(r) { return r === 'l_upper_arm' || r === 'l_forearm_hand'; }
  function isRightArm(r) { return r === 'r_upper_arm' || r === 'r_forearm_hand'; }
  function isLeg(r) { return r === 'l_leg' || r === 'r_leg'; }
  function nope(G, text) { G.say('nurse', text); }

  /** A tool from the tray was dropped on a body region (or on the IV pole, region 'pole'). */
  C.drop = function (G, tool, r) {
    switch (tool) {
      case 'stethoscope':
        if (r === 'chest') A.breathing(G); else if (r === 'abdomen') G.finding('Abdomen', 'Bowel sounds present.'); else nope(G, 'Where do you want to listen?');
        break;
      case 'penlight': if (r === 'head') A.disability(G); else nope(G, 'The penlight is for his pupils.'); break;
      case 'shears': if (TORSO.indexOf(r) >= 0 || isLeg(r)) A.expose(G); else nope(G, 'Cut his clothes off? Drop the shears on his trunk.'); break;
      case 'thermometer': if (r === 'head' || r === 'neck') A.temp(G); else nope(G, 'I\u2019ll take it at his ear. Drop the thermometer on his head.'); break;
      case 'bp_cuff': A.nibp(G); break;
      case 'us_probe': if (r === 'chest' || r === 'abdomen' || r === 'pelvis') A.fast(G); else nope(G, 'Put the probe on his chest or abdomen for a FAST scan.'); break;
      case 'nrb_mask': if (r === 'head' || r === 'neck') A.o2(G); else nope(G, 'The mask goes on his face.'); break;
      case 'bvm': if (r === 'head' || r === 'neck') A.bvm(G); else nope(G, 'The bag-mask goes on his face.'); break;
      case 'video_laryngoscope': case 'ett': if (r === 'head' || r === 'neck') A.rsi(G); else nope(G, 'That is airway equipment.'); break;
      case 'c_collar': if (r === 'head' || r === 'neck') A.collar(G); else nope(G, 'The collar goes round his neck.'); break;
      case 'gauze':
        if (isLeftArm(r)) A.pressure(G); else nope(G, 'There is no bleeding there. Where do you want the pressure?');
        break;
      case 'tourniquet':
        if (isLeftArm(r)) A.tourniquet(G); else nope(G, 'I don\u2019t see bleeding there. Which limb do you want it on?');
        break;
      case 'pelvic_binder': if (r === 'pelvis' || r === 'abdomen' || isLeg(r)) A.binder(G); else nope(G, 'The binder goes round his pelvis.'); break;
      case 'decompression_needle': if (r === 'chest') A.needle(G); else nope(G, 'That needle is for decompressing a chest.'); break;
      case 'chest_tube': if (r === 'chest') A.chest_tube(G); else nope(G, 'A chest tube goes in the chest.'); break;
      case 'iv_kit':
        if (isRightArm(r)) A.iv_right(G); else if (isLeftArm(r)) A.iv_left(G); else if (isLeg(r)) A.iv_leg(G); else nope(G, 'Which limb do you want the IV in?');
        break;
      case 'io_driver': if (isLeg(r)) A.io(G); else nope(G, 'I\u2019d put the IO in his tibia. Drop the drill on a leg.'); break;
      case 'saline_bag': A.crystalloid(G); break;
      case 'blood_bag': A.blood(G); break;
      case 'txa_syringe': A.txa(G); break;
      case 'blanket': if (r !== 'pole') A.blanket(G); break;
    }
  };

  /* ------------------------------------------------------------ orders menu */
  C.orders = [
    { title: 'Assess', items: [
      { id: 'scan', label: 'Scan head to toe for external bleeding' },
      { id: 'expose', label: 'Remove clothing' },
      { id: 'back', label: 'Log roll and examine the back' },
      { id: 'sample', label: 'Take a SAMPLE history' }
    ] },
    { title: 'Tests', items: [
      { id: 'gas', label: 'Blood gas with lactate' },
      { id: 'cross', label: 'Type and crossmatch' },
      { id: 'cbc', label: 'CBC and coagulation' },
      { id: 'glucose', label: 'Bedside glucose' },
      { id: 'fast', label: 'FAST scan' },
      { id: 'cxr', label: 'Chest X-ray' },
      { id: 'pxr', label: 'Pelvis X-ray' }
    ] },
    { title: 'Drugs and treatments', items: [
      { id: 'fentanyl', label: 'Fentanyl 1 microgram/kg IV' },
      { id: 'epi', label: 'Start an epinephrine infusion' },
      { id: 'rsi', label: 'Rapid sequence intubation' },
      { id: 'tq_time', label: 'Write the time on the tourniquet' },
      { id: 'tq_loosen', label: 'Loosen the tourniquet to check the wound' },
      { id: 'mtp', label: 'Activate massive transfusion protocol' }
    ] },
    { title: 'Call for help', items: [
      { id: 'anesthesia', label: 'Anesthesia' },
      { id: 'surgeon', label: 'Trauma or vascular surgeon' }
    ] },
    { title: 'Send the patient to', items: [
      { id: 'dispo_ct', label: 'CT scanner' },
      { id: 'dispo_or', label: 'Operating room with vascular surgery' },
      { id: 'dispo_picu', label: 'Pediatric ICU' }
    ] }
  ];

  /* -------------------------------------------------------------- questions */
  C.questionOrder = ['tq_site', 'after_bolus', 'txa'];
  C.questions = {
    tq_site: {
      stem: 'Where should the tourniquet go?',
      options: [
        'Directly over the wound, on top of the dressing',
        'On the upper arm a few centimeters above the wound, tightened until the bleeding stops',
        'On the forearm, below the wound',
        'Above the wound, loose enough to keep a radial pulse'
      ],
      correct: 1,
      explain: 'Place it on the limb above the wound, not over the elbow, and tighten until the bleeding stops and the distal pulse is gone. Then note the time.'
    },
    after_bolus: {
      stem: function (G, debrief) {
        if (debrief) return 'A bleeding 30 kg child has had one fluid bolus. The heart rate is still 150 and capillary refill is 4 seconds. What next?';
        var v = G.state.v;
        return 'The fluid bolus is in. Heart rate is ' + Math.round(v.hr) + ' and capillary refill is ' + v.crt + ' seconds. What next?';
      },
      options: [
        'A second crystalloid bolus of 20 mL/kg',
        'Blood at 10 mL/kg',
        'Start an epinephrine infusion',
        'Repeat the blood pressure in 5 minutes before deciding'
      ],
      correct: 1,
      explain: 'ATLS 11 allows one crystalloid bolus. If the child is still not stable, give blood at 10 mL/kg and do not repeat crystalloid. Vasopressors are not first-line in hemorrhagic shock.'
    },
    txa: {
      stem: 'Tranexamic acid for this 30 kg child, 20 minutes after injury. Which order is right?',
      options: [
        'Hold it until the coagulation results are back',
        '1 g IV push, the adult dose',
        '450 mg IV (15 mg/kg) over 10 minutes, now',
        'It only helps if started more than 3 hours after injury'
      ],
      correct: 2,
      explain: 'Give it early, within 3 hours of injury, without waiting for laboratory results. No pediatric dose is established. This game uses 15 mg/kg up to a maximum of 1 g.'
    }
  };

  /* ---------------------------------------------------------------- the end */
  C.endLine = function (G, reason) {
    var s = G.state;
    if (reason === 'arrest') return { title: 'The child has arrested', text: 'He bled until his heart stopped. The team is doing compressions and pouring in blood while the surgeon clamps the artery.' };
    if (reason === 'dispo') {
      if (G.has('dispo_or')) return { title: 'On the way to the operating room', text: s.tq ? 'The vascular team takes him with the tourniquet on.' : 'The surgeon takes him, with a nurse still pressing on the wound.' };
      if (G.has('dispo_ct')) return { title: 'He is wheeled to CT', text: 'The scanner is a long way from blood, help and an operating table.' };
      return { title: 'He goes up to the pediatric ICU', text: 'The artery has not been repaired.' };
    }
    if (reason === 'presenter') return { title: 'Case stopped', text: 'The case was ended from the presenter controls.' };
    return { title: 'Time is up', text: 'Five minutes have passed. The trauma surgeon takes over.' };
  };

  /* ---------------------------------------------------------------- scoring */
  var TEACH = {
    control: ['Stop the bleeding first', 'ATLS 11 puts exsanguinating external hemorrhage ahead of the airway: xABCDE. Direct pressure takes seconds and should start the moment you see arterial bleeding.'],
    tq: ['Tourniquet for limb bleeding that pressure does not stop', 'Apply a commercial tourniquet above the wound, not over a joint, and tighten until the bleeding stops. Used before shock sets in, tourniquets in children were associated with less transfusion and better survival.'],
    tq_time: ['Note the tourniquet time', 'Write the time of application on the tourniquet and say it aloud. The surgeon needs it to judge limb ischemia.'],
    o2: ['Oxygen for every child in shock', 'High-flow oxygen by non-rebreather costs nothing and raises oxygen delivery while blood is on its way.'],
    access: ['Get access early', 'Use the uninjured arm. If two IV attempts fail in a shocked child, go straight to an intraosseous needle.'],
    blood: ['Blood, not more saline', 'For a child over 20 kg, one crystalloid bolus is acceptable. If the child is still not stable, give blood at 10 mL/kg. The pediatric consensus is to prioritise blood products over crystalloid.'],
    txa: ['Tranexamic acid within 3 hours', 'Consider tranexamic acid early in hemorrhagic shock. No pediatric dose is established. This game uses 15 mg/kg, maximum 1 g.'],
    cross: ['Tell the blood bank', 'Send a type and crossmatch with the first line so crossmatched blood follows the emergency units.'],
    gas: ['Lactate and base excess show hidden shock', 'An early hemoglobin can be normal after acute blood loss. Lactate and base excess track how deep the shock is.'],
    blanket: ['Keep the child warm', 'Children lose heat quickly. Hypothermia worsens coagulopathy, so cover the child as soon as the examination allows.'],
    surgeon: ['Call the surgeon early', 'A tourniquet is a bridge. The artery needs repair in the operating room.'],
    dispo: ['The operating room, not the scanner', 'A child with an arterial injury and a tourniquet goes to the operating room. CT is for patients who are stable.'],
    xfirst: ['x comes before A', 'You assessed other things before controlling the arterial bleeding. Massive hemorrhage kills faster than airway loss, so it goes first.'],
    order: ['Keep the survey in order', 'After the bleeding is controlled, work through airway, breathing, circulation, disability and exposure in that order, treating each problem before moving on.'],
    reassess: ['Reassess after every treatment', 'Look at the wound again after the tourniquet and check perfusion again after blood. The primary survey is a loop.'],
    secondary: ['Finish head to toe', 'The secondary survey covers every region, the back, and a SAMPLE history. Missed injuries hide in the places nobody looked.'],
    early2: ['Secondary survey waits', 'Do not start the head-to-toe examination until the primary survey is complete and the life threats are treated.'],
    arrest: ['Hypotension is late in children', 'This child held his blood pressure until about a third of his blood volume was gone, then collapsed quickly. Act on heart rate, capillary refill and mental state.']
  };
  function r1(x) { return Math.round(x * 10) / 10; }
  function tstr(t) { return t === Infinity || t == null ? '\u2014' : C_fmt(t); }
  function C_fmt(t) { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

  C.score = function (G) {
    var s = G.state, W = function (id) { return G.when(id); }, H = function (id) { return G.has(id); };
    var teach = [], timeline = [], notes = [];
    function need(key) { if (!teach.some(function (t) { return t.key === key; })) teach.push({ key: key, title: TEACH[key][0], text: TEACH[key][1] }); }
    function row(label, target, t, status) { timeline.push({ label: label, target: target, actual: tstr(t), status: status }); }

    /* --- critical actions, 45 --- */
    var crit = 0;
    var tControl = Math.min(W('pressure'), W('tq'));
    var p = tControl <= 15 ? 8 : tControl <= 30 ? 4 : tControl < Infinity ? 2 : 0;
    crit += p; row('Direct pressure or tourniquet on the wound', '0:15', tControl, p === 8 ? 'ok' : p ? 'late' : 'miss'); if (p < 8) need('control');
    var tTq = W('tq');
    p = tTq <= 60 ? 10 : tTq <= 120 ? 6 : tTq < Infinity ? 3 : 0;
    crit += p; row('Tourniquet above the wound', '1:00', tTq, p === 10 ? 'ok' : p ? 'late' : 'miss'); if (p < 10) need('tq');
    p = H('tq_time') ? 2 : 0;
    crit += p; row('Tourniquet time noted', 'after tourniquet', W('tq_time'), p ? 'ok' : 'miss'); if (!p && H('tq')) need('tq_time');
    p = W('o2') <= 120 ? 3 : H('o2') ? 2 : 0;
    crit += p; row('Oxygen', '2:00', W('o2'), p === 3 ? 'ok' : p ? 'late' : 'miss'); if (p < 3) need('o2');
    p = W('access') <= 120 ? 5 : H('access') ? 3 : 0;
    crit += p; row('IV or IO access', '2:00', W('access'), p === 5 ? 'ok' : p ? 'late' : 'miss'); if (p < 5) need('access');
    var tBlood = W('blood');
    p = !H('blood') ? 0 : (s.crystBoluses >= 2 || tBlood > 180) ? 6 : 8;
    crit += p; row('Blood 10 mL/kg', '3:00', tBlood, p === 8 ? 'ok' : p ? 'late' : 'miss'); if (p < 8) need('blood');
    p = H('txa') ? 3 : 0;
    crit += p; row('Tranexamic acid', 'before leaving', W('txa'), p ? 'ok' : 'miss'); if (!p) need('txa');
    p = H('cross') ? 2 : 0; crit += p; row('Type and crossmatch', 'before leaving', W('cross'), p ? 'ok' : 'miss'); if (!p) need('cross');
    p = H('gas') ? 1 : 0; crit += p; row('Blood gas with lactate', 'before leaving', W('gas'), p ? 'ok' : 'miss'); if (!p) need('gas');
    p = H('blanket') ? 1 : 0; crit += p; row('Warm blanket', 'before leaving', W('blanket'), p ? 'ok' : 'miss'); if (!p) need('blanket');
    p = H('surgeon') ? 2 : 0; crit += p; row('Surgeon called', 'before leaving', W('surgeon'), p ? 'ok' : 'miss'); if (!p) need('surgeon');

    /* --- sequence, 20 --- */
    var seq = 0;
    var tx = W('cat_x'), letters = ['A', 'B', 'C', 'D', 'E'];
    var firstOther = Math.min.apply(null, letters.map(function (k) { return W('cat_' + k); }));
    if (tx < Infinity && tx <= firstOther) seq += 8; else need('xfirst');
    var pairsOk = 0, missing = [];
    letters.forEach(function (k) { if (W('cat_' + k) === Infinity) missing.push(k); });
    for (var i = 0; i < letters.length - 1; i++) {
      var a = W('cat_' + letters[i]), b = W('cat_' + letters[i + 1]);
      if (a < Infinity && b < Infinity && a < b) pairsOk++;
    }
    seq += pairsOk * 2;
    if (pairsOk < 4) need('order');
    if (missing.length) notes.push('Primary survey steps not assessed: ' + missing.join(', ') + '.');
    else if (pairsOk < 4) notes.push('The primary survey was assessed out of order.');
    var re = (H('reassess_wound') ? 2 : 0) + (H('reassess_circ') ? 2 : 0);
    seq += re; if (re < 4) need('reassess');
    var tPrimaryDone = Math.max(tTq, Math.max.apply(null, letters.map(function (k) { return W('cat_' + k); })));
    var t2 = W('cat_2');
    if (t2 < Infinity && t2 < tPrimaryDone) { seq = Math.max(0, seq - 3); need('early2'); notes.push('The secondary survey was started at ' + C_fmt(t2) + ', before the primary survey was complete and the bleeding controlled.'); }

    /* --- secondary survey, 15 --- */
    var sec = H('sample') ? 3 : 0;
    var regs = [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'], ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left hand'], ['back', 'back (log roll)']];
    var missed = [];
    regs.forEach(function (r) { if (H(r[0])) sec += 1.5; else missed.push(r[1]); });
    if (!H('sample')) missed.push('SAMPLE history');
    if (missed.length) { need('secondary'); notes.push('Secondary survey not done: ' + missed.join(', ') + '.'); }

    /* --- adjuncts and disposition, 10 --- */
    var adj = 0;
    if (H('dispo_or') && s.tq) adj += 5; else need('dispo');
    if (H('cbc')) adj += 2;
    if (H('glucose')) adj += 1;
    if (H('fast') || H('cxr')) adj += 2;

    /* --- questions, 10 --- */
    var qpts = { tq_site: 4, after_bolus: 3, txa: 3 }, qs = 0;
    Object.keys(qpts).forEach(function (k) { if (G.answers[k] && G.answers[k].correct) qs += qpts[k]; });

    /* --- harm --- */
    var harmPts = 0;
    G.harms.forEach(function (h) { harmPts += h.pts; teach.push({ key: 'harm_' + h.id, harm: true, title: 'Harmful: ' + h.text.charAt(0).toLowerCase() + h.text.slice(1) + ' (\u2212' + h.pts + ')', text: HARM_TEXT[h.id] || HARM_TEXT[h.id.replace(/_\d+$/, '')] || '' }); });
    if (H('cryst_1l')) notes.push('You gave 1000 mL of saline, 33 mL/kg. The ATLS 11 summary allows a 1 L bolus over 20 kg; this course prefers no more than 20 mL/kg before blood.');
    if (H('tq_wrong')) notes.push('The first tourniquet was placed in the wrong position and did not stop the bleeding.');

    var arrested = H('arrest');
    if (arrested) need('arrest');
    var total = Math.max(0, Math.round(crit + seq + sec + adj + qs - harmPts));
    var grade = total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : total >= 60 ? 'D' : 'F';
    var capped = false;
    if (arrested && (grade === 'A' || grade === 'B' || grade === 'C')) { grade = 'D'; capped = true; }

    var outcome;
    if (arrested) outcome = 'The child arrested at ' + C_fmt(s.arrestAt) + ' from uncontrolled bleeding.' + (capped ? ' An arrest caps the grade at D.' : '');
    else if (!s.tq) outcome = 'The arterial bleeding was never controlled with a tourniquet. He left the bay with a blood volume deficit of about ' + Math.round(s.eff) + '%.';
    else if (s.eff < 15) outcome = 'Bleeding controlled at ' + C_fmt(tTq) + ' and volume restored with blood. He left the bay with a heart rate of ' + Math.round(s.v.hr) + ' and a blood pressure of ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + '.';
    else outcome = 'Bleeding controlled at ' + C_fmt(tTq) + ', but he was still in shock when the case ended: heart rate ' + Math.round(s.v.hr) + ', capillary refill ' + s.v.crt + ' seconds.';

    // the three points for the room: the most important things missed, padded with the case's core lessons
    var core = [
      'xABCDE: control exsanguinating external bleeding before the airway. Pressure, then a tourniquet above the wound.',
      'In a child, a normal blood pressure does not rule out shock. Heart rate, capillary refill and mental state change first.',
      'One crystalloid bolus at most, then blood at 10 mL/kg. Give tranexamic acid within 3 hours.'
    ];
    var top3 = [];
    var pri = ['arrest', 'control', 'tq', 'xfirst', 'blood', 'access', 'dispo', 'reassess', 'order', 'secondary'];
    pri.forEach(function (k) { if (top3.length < 3 && teach.some(function (t) { return t.key === k; })) top3.push(TEACH[k][1]); });
    G.harms.slice(0, 1).forEach(function (h) { if (top3.length < 3 && HARM_TEXT[h.id]) top3.push(HARM_TEXT[h.id]); });
    core.forEach(function (c) { if (top3.length < 3) top3.push(c); });

    // show the most important teaching first and keep the panel readable
    var order = ['arrest', 'control', 'tq', 'xfirst', 'blood', 'access', 'o2', 'txa', 'tq_time', 'dispo', 'surgeon', 'order', 'reassess', 'early2', 'secondary', 'cross', 'gas', 'blanket'];
    teach.sort(function (a, b) {
      var ia = a.harm ? -1 : order.indexOf(a.key), ib = b.harm ? -1 : order.indexOf(b.key);
      return ia - ib;
    });

    return {
      total: total, grade: grade, capped: capped, outcome: outcome, harmPts: harmPts,
      parts: [
        { name: 'Critical actions', max: 45, pts: r1(crit) },
        { name: 'Sequence', max: 20, pts: r1(seq) },
        { name: 'Secondary survey', max: 15, pts: r1(sec) },
        { name: 'Adjuncts and disposition', max: 10, pts: r1(adj) },
        { name: 'Questions', max: 10, pts: r1(qs) }
      ],
      timeline: timeline, notes: notes, teach: teach.slice(0, 7), missed: teach, top3: top3
    };
  };
  var HARM_TEXT = {
    tq_loosen: 'Once a tourniquet has stopped arterial bleeding, leave it tight until the surgeon is ready to control the vessel. Every loosening costs blood the child cannot spare.',
    iv_left: 'Do not place a line in an injured limb, and never below an arterial injury or a tourniquet. Fluid given there will not reach the circulation.',
    epi: 'Vasopressors are not first-line treatment for hemorrhagic shock. The treatment is to stop the bleeding and replace blood.',
    airway_early: 'This child was talking, so the airway was open. Securing an airway while an artery bleeds lets the child exsanguinate during the procedure.',
    needle: 'Decompress a chest for a tension pneumothorax diagnosed on examination. Equal breath sounds and a midline trachea rule it out here.',
    chest_tube: 'A chest tube needs a pneumothorax or hemothorax. The chest examination was normal.',
    ct: 'CT is for patients who are stable. A child with an arterial injury and ongoing shock belongs in the operating room.',
    cryst: 'Each crystalloid bolus after the first was associated with more ventilator and intensive care days in injured children. Give blood.'
  };
  C.teach = TEACH; C.harmText = HARM_TEXT;

  // the equipment and orders added for the later cases, with the replies they get here
  var K = window.CaseKit(C, { he: 'he', him: 'him', his: 'his', kg: KG });
  A.dispo_burn = function (G) { G.say('nurse', 'He has no burns. Where else could he go?'); };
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
