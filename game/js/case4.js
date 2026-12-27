/* Case 4: bleeding from blunt abdominal injury (the C in xABCDE).
 *
 * 4-year-old, 16 kg, lap belt. Compensated shock on arrival: the pressure still reads normal for two minutes.
 * Clinical content follows the approved blueprint (spec/BLUEPRINTS.md). Built on js/kit.js; case2.js is the model.
 *
 * One number drives everything: s.deficit, the share of blood volume lost (%). Nothing the player does in the bay
 * stops the bleeding, so it keeps rising until she goes to the operating room; blood takes it down again.
 * s.eff is what her circulation feels: the deficit less the short-lived effect of crystalloid (s.cryst).
 */
window.CASES = window.CASES || {};
window.CASES.case4 = (function () {
  'use strict';

  var KG = 16, EBV = 70 * KG;                // weight, kg; blood volume, mL (70 mL/kg, as in case 1)
  var BLOOD_ML = 160, BLOOD_S = 35;          // one transfusion of 10 mL/kg, and how long it takes under pressure
  var CRYST_S = 30, CRYST_EFFECT = 0.12, CRYST_FADE_S = 100, CRYST_MAX = 4.5;   // bolus time, share that acts as volume, fading, ceiling (%)
  var START = 25, FALLING = 32.5, FAILING = 38.5, DEAD = 42.6;                  // deficit on arrival, pressure dropping, heart slowing, arrest
  var MIN_SBP = 78;                          // 70 + 2 x age in years

  var C = {
    id: 'case4',
    tag: 'Case 4',
    title: 'Bus crash casualty',
    subtitle: '4-year-old girl, 16 kg',
    boardLine: 'Front row, lap belt. Tummy pain, now quiet. No IV access.',
    diagnosis: 'Bleeding from blunt abdominal injury (C)',
    lesson: 'Hypotension is late in children. Call shock from heart rate, skin and mental state, and give blood early.',
    monitorLabel: '4 Y  16 KG',
    patientLine: '4-year-old girl, 16 kg, from the front row',
    duration: 300,
    handover: 'Four-year-old, lap belt, front row, head-on impact. Complaining of tummy pain, now quiet. Heart rate 160s, pressure has been fine. No access, two failed attempts.',
    arrivalVitals: [['HR', '168'], ['BP', '88/60'], ['RR', '34'], ['SpO2', '98% room air'], ['Temp', '35.8 \u00b0C'], ['GCS', '14']],
    sources: 'Graded to the ATLS 11th edition xABCDE sequence as summarized by Ramasamy (Injury 2026), with pediatric points from the Pediatric Traumatic Hemorrhagic Shock Consensus Conference (Russell et al., J Trauma Acute Care Surg 2023). Doses were approved by the course physician. No pediatric tranexamic acid dose is established; this game uses 15 mg/kg, maximum 1 g. This is a teaching simulation, not a clinical protocol.'
  };
  var K = window.CaseKit(C, { he: 'she', him: 'her', his: 'her', kg: KG });
  var A = C.actions, tbl = K.tbl, found = K.found, react = K.react;

  /* Vital signs by effective deficit. Untreated it is 25 on arrival, 30 at 2:00, 35 at 3:00, 40 at 4:00 and 42.6 at 4:30. */
  var T = {
    hr:   [[0, 98], [10, 106], [15, 118], [18, 127], [22, 147], [25, 168], [30, 185], [35, 192], [37, 178], [39, 95], [40, 58], [41.5, 46], [DEAD, 38]],
    sbp:  [[0, 102], [10, 100], [18, 96], [25, 88], [30, 84], [32, 76], [35, 62], [38, 48], [40, 38], [DEAD, 26]],
    dbp:  [[0, 60], [18, 61], [25, 60], [30, 61], [32, 53], [35, 38], [38, 29], [40, 23], [DEAD, 15]],
    rr:   [[0, 24], [15, 26], [20, 30], [25, 34], [30, 40], [36, 44], [38, 32], [40, 16], [DEAD, 5]],
    spo2: [[0, 99], [25, 98], [30, 97], [35, 94], [40, 86], [DEAD, 74]],
    perf: [[0, 0.9], [15, 0.75], [20, 0.6], [25, 0.44], [30, 0.3], [35, 0.15], [40, 0.07], [DEAD, 0.03]],
    crt:  [[0, 2], [14, 2], [18, 3], [22, 4], [25, 5], [35, 6], [40, 7]],
    gcs:  [[0, 15], [16, 15], [19, 14], [29, 14], [32, 13], [35, 10], [38, 7], [40, 4], [DEAD, 3]]
  };
  var BLEED = [[27, 0.0333], [31, 0.078]];               // % of blood volume per second; faster once she stops clotting well
  var BLOOD_WORKS = [[35, 1], [39, 0.15]];                // a failing heart no longer responds: blood can come too late

  /* ------------------------------------------------------------------ setup */
  C.init = function (G) {
    G.state = K.baseState({
      temp: 35.8, deficit: START, cryst: 0, eff: START, inf: [], bag: null,
      crystN: 0, crystMl: 0, crystOk: false, crystDone: 0, bloodN: 0, bloodDone: 0,
      txa: false, epi: false, analgesia: false, backSeen: false, fluidSeen: false, askAt: 0
    });
    K.monitor(G);
    G.mon.setAlarmLimits({ sbp: [MIN_SBP, 130] });
    vitals(G); K.push(G); layers(G); animate(G);
  };
  C.onStart = function (G) { G.say('patient', '(weak cry) Tummy hurts.'); };

  function shocked(s) { return s.eff >= 20; }

  /* ------------------------------------------------------------- physiology */
  function vitals(G) {
    var s = G.state, v = s.v, k;
    s.eff = Math.max(0, Math.min(46, s.deficit - s.cryst));
    if (s.arrest) { v.hr = 36; v.sbp = v.dbp = v.rr = v.perf = 0; v.spo2 = 40; v.gcs = 3; v.crt = 8; return; }
    for (k in T) v[k] = tbl(s.eff, T[k]);
    if (s.o2) v.spo2 = Math.min(100, v.spo2 + 3);
    if (s.analgesia) v.hr -= 4;
    if (s.epi) { v.hr += 12; v.sbp += 5; v.dbp += 5; v.perf *= 0.65; v.crt += 1; }      // squeezes empty vessels
    v.gcs = Math.round(v.gcs); v.crt = Math.round(v.crt);
  }
  function bleedRate(s) {
    var cold = 1 + 0.25 * Math.max(0, 35.8 - s.temp), thin = 1 + 0.12 * Math.min(2, Math.max(0, s.crystMl - 320) / 320);
    return tbl(s.eff, BLEED) * cold * thin * (s.txa ? 0.8 : 1);
  }

  C.tick = function (G, dt) {
    var s = G.state, i;
    if (!s.arrest) {
      s.deficit += bleedRate(s) * dt;
      for (i = s.inf.length - 1; i >= 0; i--) {                   // what is running in
        var f = s.inf[i], ml = Math.min(f.ml - f.given, f.ml * dt / f.dur), pct = 100 * ml / EBV;
        f.given += ml;
        if (f.blood) s.deficit -= pct * tbl(s.eff, BLOOD_WORKS); else s.cryst = Math.min(CRYST_MAX, s.cryst + pct * CRYST_EFFECT);
        if (f.given >= f.ml - 1e-6) s.inf.splice(i, 1);
      }
      s.cryst *= Math.exp(-dt / CRYST_FADE_S);
      s.deficit = Math.max(4, s.deficit);
      var warm = s.blanket ? 0.15 : s.exposed ? -0.3 : -0.1;
      s.temp = Math.max(33.5, Math.min(37, s.temp + warm * dt / 60));
    }
    vitals(G);
    if (!s.arrest && s.eff >= DEAD) { K.arrest(G); vitals(G); }
    animate(G);
    if (s.arrest) {
      if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; K.push(G); layers(G); }
      if (G.t - s.arrestAt > 7) G.end('arrest');
      return;
    }

    var v = s.v, dry = !s.bloodN;
    K.cue(G, 'quiet', G.t > 25 && dry, 'nurse', 'She was crying in the ambulance. She\u2019s very quiet now.');
    K.cue(G, 'line', G.t > 50 && !s.io && !G.busy('io') && !G.busy('iv'), 'nurse', 'We still have no line. Both her elbows have been tried.');
    K.cue(G, 'climb', dry && s.eff >= 28.5 && s.eff < 31.5, 'nurse', 'Her heart rate is ' + Math.round(v.hr) + ' and still climbing. The cuff says ' + cuff(G) + '.');
    K.cue(G, 'drop', s.eff >= FALLING, 'nurse', 'Her pressure is dropping! I can hardly feel a pulse at her wrist.');
    K.cue(G, 'slow', s.eff >= FAILING, 'nurse', 'Her heart rate is falling and she isn\u2019t answering me!');
    K.cue(G, 'cold', s.exposed && !s.blanket && s.temp < 35.4, 'nurse', 'She\u2019s lying here uncovered and she feels cold.');
    K.cue(G, 'pink', s.bloodDone > 0 && s.eff < 19, 'patient', 'I want my mommy.');
    if (s.cues.pink) K.cue(G, 'creep', s.eff > 21, 'nurse', 'Her heart rate is creeping up again.');

    if (G.t - s.lastPush >= 0.5) { s.lastPush = G.t; K.push(G); layers(G); }
    if (s.askAt && G.t >= s.askAt) { s.askAt = 0; if (!G.answers.shock) G.ask('shock'); }
  };
  /** The pressure as the cuff last read it, which is what the room can see. */
  function cuff(G) {
    var r = G.mon.getDisplayed().nibp, v = G.state.v;
    return r ? r.sbp + '/' + r.dbp : Math.round(v.sbp) + '/' + Math.round(v.dbp);
  }

  /* --------------------------------------------------------------- pictures */
  function layers(G) {
    var s = G.state, L = [s.exposed ? 'patient_exposed.png' : 'patient_clothed.png', 'ov_monitoring.png'];
    if (s.exposed && !s.blanket) L.push('ov_ecg_leads.png');
    if (s.io) L.push('ov_io_tibia.png');
    if (s.blanket) L.push('ov_blanket.png');
    if (s.o2) L.push('ov_o2_mask.png');
    if (s.io && s.bag) L.push(s.bag === 'blood' ? 'ov_fluid_blood.png' : 'ov_fluid_saline.png');
    K.show(G, L);
    // the pictures show her as pale as she arrives: color comes back below that deficit and drains above it
    K.tint(G, s.arrest ? 1 : Math.max(-0.5, Math.min(1, (s.eff - START) / 15)), s.arrest ? 0.4 : Math.max(0, Math.min(0.4, (s.eff - 35) / 15)));
  }
  K.layers = layers;

  C.anim = {
    cameraAngle: -7.5,
    headLimit: { ov_o2_mask: 0.65 },
    // eyes open by themselves down to 13, to voice at 11 to 12, to pain at 9 to 10, as in K.gcsParts
    gcsLevels: [[15, 'subdued'], [13, 'lethargic'], [11, 'drowsy'], [9, 'obtunded'], [0, 'unresponsive']],
    levels: {
      subdued: {                 // after blood: awake, tired, looking for her mother
        depth: 0.65, lid: 0.15, lidRate: 3, blink: [2.5, 6], blinkDur: 0.28, opens: null,
        head: [10, 20], headSpan: 0.7, headSpeed: 32, headHold: [2, 5], home: 0,
        limb: [9, 18], part: [0.45, 0.7], small: false, limbHold: [0.4, 1.5], limbSpeed: 0.7,
        voice: { lid: 0, hold: [2.5, 4.5], delay: 0.3, head: true }, pain: 0.8
      },
      lethargic: {               // on arrival: eyes open but heavy, small slow movements
        depth: 0.75, lid: 0.5, lidRate: 1.2, blink: [3, 7], blinkDur: 0.45, opens: null,
        head: [16, 32], headSpan: 0.5, headSpeed: 20, headHold: [2.5, 6], home: 0,
        limb: [13, 26], part: [0.3, 0.5], small: false, limbHold: [0.4, 1.4], limbSpeed: 0.55,
        voice: { lid: 0, hold: [1.8, 3.2], delay: 0.5, head: true }, pain: 0.6
      }
    }
  };
  var DEPTH = [[0, 0.65], [18, 0.7], [25, 0.8], [35, 0.85], [38, 0.6], [40, 0.35]];      // fast belly breathing, share of a deep breath
  function animate(G) {
    if (!G.anim) return;
    var s = G.state;
    G.anim.setState({ rr: s.v.rr, depth: tbl(s.eff, DEPTH), level: G.anim.levelFor(s.v.gcs), breathing: !s.arrest, agonal: !s.arrest && s.eff >= 40.5 });
  }

  /* ----------------------------------------------- primary survey: what the examiner finds */
  function skin(v) { return v.crt >= 4 ? 'Hands and feet are cool, and the skin of her arms and legs is mottled.' : v.crt === 3 ? 'Hands are cool. The mottling is fading.' : 'Hands and feet are warm.'; }
  var AWAY = {                   // the same examinations once she has no pulse
    airway: 'No response and no breath of her own. The airway is open with a jaw thrust.',
    breathing: 'No breathing. The chest rises on both sides with the bag.', circ: 'No pulse at the groin or the neck. Compressions are running.',
    disability: 'Unresponsive. GCS 3 (E1 V1 M1).'
  };
  A.scan = function (G) { found(G, 'scan', 'x', 'External bleeding', 'No external bleeding from head to toe. Gauze taped over both elbow creases from the IV attempts.'); };
  A.airway = function (G) {
    var s = G.state, g = s.v.gcs;
    found(G, 'airway', 'A', 'Airway', g >= 15 ? 'Cries and asks for her mother in short sentences. Mouth clear, no stridor or gurgling. Airway is open.'
      : g >= 13 ? 'Weak cry, one or two words at a time: \u201cTummy hurts.\u201d Mouth clear, no stridor or gurgling. Airway is open.'
      : g >= 9 ? 'Only moans. No stridor or gurgling. Airway is still open.'
      : 'No answer and no cry, even to a firm squeeze. Airway is open with a jaw thrust, but she is not protecting it.');
    react(G, 'voice');
    if (g >= 13 && !s.cues.talk) { s.cues.talk = true; G.say('patient', 'Want Mommy.'); }
  };
  A.breathing = function (G) {
    var v = G.state.v, rate = Math.round(v.rr);
    found(G, 'breathing', 'B', 'Breathing', (rate < 20 ? 'Slow, shallow breaths, rate ' : rate >= 32 ? 'Fast, quiet breathing, rate ' : 'Breathing easily, rate ') + rate
      + (rate >= 32 ? ', with no extra effort. ' : '. ') + 'Chest rises equally. Breath sounds are equal and clear on both sides. Trachea midline.');
  };
  A.circ = function (G) {
    var s = G.state, v = s.v, pulse = K.pulseWord(v), gap = Math.round(v.sbp - v.dbp);
    if (G.busy('blood') && !s.bloodDone || s.crystDone && !s.bloodDone) G.mark('re_fluid');
    if (s.bloodDone) { G.mark('re_blood'); if (!s.crystN) G.mark('re_fluid'); }
    found(G, 'circ', 'C', 'Circulation', skin(v) + ' Capillary refill ' + v.crt + ' seconds. '
      + (pulse === 'not palpable' ? 'No radial or pedal pulse; the femoral is faint' : 'Radial and pedal pulses ' + pulse) + ', rate ' + Math.round(v.hr) + '.'
      + (gap <= 30 ? ' Narrow pulse pressure.' : '') + ' The pelvis is stable to one gentle press.',
      v.crt >= 4 && !s.blanket ? { img: 'closeup_legs_mottled.jpg', cap: 'Legs' } : {});
    if (!G.answers.shock) s.askAt = G.t + 2.5;                    // time to read the finding first
  };
  A.disability = function (G) {
    var s = G.state, g = s.v.gcs;
    if (s.bloodDone) G.mark('re_blood');
    found(G, 'disability', 'D', 'Disability', (g >= 15 ? 'Awake and looking around for her mother.' : g >= 13 ? 'Lethargic. Eyes open, cries weakly when touched, then drifts off.' : g >= 9 ? 'Hard to rouse. Moans.' : 'Unresponsive to voice.')
      + ' GCS ' + g + ' (' + K.gcsParts(g) + '). Pupils 4 mm, equal and ' + (s.eff >= 38 ? 'sluggish.' : 'reactive.') + (g >= 13 ? ' Moves all four limbs.' : ''),
      { img: 'closeup_pupils.jpg', cap: 'Pupils' });
    react(G, 'voice');
  };
  var BELLY = 'A red-purple bruise runs straight across the lower abdomen where the lap belt sat. The abdomen is distended';
  function tender(G) {
    var g = G.state.v.gcs;
    react(G, 'pain');
    return g >= 9 ? ' and tender' + (g >= 13 ? ', and she pushes your hand away.' : '. She grimaces when you press.') : ' and firm. She does not react when you press.';
  }
  A.expose = function (G) {
    var s = G.state;
    if (s.exposed) { G.say('nurse', 'Her clothes are already off.'); return; }
    s.exposed = true; layers(G);
    G.mon.setConnected({ temp: true }); G.mark('temp');
    found(G, 'expose', 'E', 'Exposure', BELLY + tender(G) + ' No other wounds on the front of the body. Temperature ' + (Math.round(s.temp * 10) / 10).toFixed(1) + ' \u00b0C.', { img: 'closeup_seatbelt.jpg', cap: 'Lower abdomen' });
  };

  /* ------------------------------------------------------------ secondary survey */
  // text may be a function of G; cat 'C' findings are part of looking for the source once circulation has been examined
  function sec(id, title, text, img, cap, source) {
    A[id] = function (G) {
      var s = G.state, pic = img && (s.exposed || img === 'closeup_face.jpg' || img === 'logroll.jpg');
      found(G, id, source && G.has('cat_C') ? null : '2', title, typeof text === 'function' ? text(G) : text, pic ? { img: img, cap: cap } : {});
    };
  }
  function limp(G) { return G.state.v.gcs < 9; }
  sec('sec_head', 'Head and face', 'Scalp intact with no swelling. No wounds or bony tenderness of the face. Ears and nose clear. Lips are dry.', 'closeup_face.jpg', 'Face');
  sec('sec_neck', 'Neck', function (G) { return 'No belt mark or swelling. ' + (limp(G) ? 'She does not react when you press along the midline, so tenderness cannot be judged.' : 'No midline step-off and she does not flinch, but ' + (G.state.v.gcs >= 15 ? 'she has too much pain elsewhere' : 'she is too drowsy') + ' to rely on that.') + ' Trachea midline, neck veins flat.'; });
  sec('sec_chest', 'Chest wall', 'No bruising, crepitus or deformity. Clavicles, ribs and sternum feel intact.', 'closeup_chest.jpg', 'Chest');
  sec('sec_abdo', 'Abdomen', function (G) { return BELLY + tender(G); }, 'closeup_seatbelt.jpg', 'Lower abdomen', true);
  sec('sec_pelvis', 'Pelvis', 'Stable and not tender. No perineal bruising and no blood at the urethral opening.', null, null, true);
  sec('sec_legs', 'Legs', function (G) {
    var s = G.state;
    return 'No deformity or swelling. ' + (limp(G) ? 'No movement to touch.' : 'Moves her feet and pulls away from a light touch on both sides.') + (s.v.crt >= 4 ? ' Cool and mottled.' : s.v.crt === 3 ? ' Still cool.' : ' Warm.')
      + (s.io ? ' The IO in the right shin is firm and the calf is soft.' : '');
  }, 'closeup_legs_mottled.jpg', 'Legs');
  function arm(G) { return 'Gauze over the elbow crease from a failed IV attempt. No deformity or tenderness. ' + (G.state.v.crt >= 4 ? 'The hand is cool with flat veins.' : G.state.v.crt === 3 ? 'The hand is cool.' : 'The hand is warm.'); }
  sec('sec_larm', 'Left arm', arm);
  sec('sec_rarm', 'Right arm', arm);
  A.back = function (G) {
    var s = G.state;
    s.backSeen = true;
    found(G, 'back', '2', 'Log roll', 'Rolled in line with four people. Bruising over the lumbar spine with a step-off you can feel' + (limp(G) ? '. She does not react when it is pressed.' : ', and she cries out when it is touched.') + ' No wounds.', { img: 'logroll.jpg', cap: 'Log roll' });
    react(G, 'pain');
    G.say('nurse', 'We\u2019re keeping up spinal motion restriction: flat, in line, log roll only.');
  };
  A.sample = function (G) {
    found(G, 'sample', '2', 'SAMPLE history', 'From her mother by phone and the bus driver. Symptoms: tummy pain, then quiet. Allergies: none. Medications: none. Past history: healthy. Last meal: 1 hour ago. Events: front row with only a lap belt, thrown forward over it when the bus hit the barrier head-on.');
  };
  A.bowel = function (G) { G.finding('Abdomen', 'Bowel sounds are faint. ' + (limp(G) ? 'The abdomen is distended.' : 'The abdomen is distended and she winces when the stethoscope touches it.')); };

  /* -------------------------------------------------------------------- access */
  A.iv = function (G) {
    var s = G.state;
    if (s.io) { G.say('nurse', 'The IO is running well. I\u2019ll look for a vein again once she\u2019s fuller.'); return; }
    if (!G.task('iv', 'Third IV attempt', 20, function () {
      if (s.arrest) return;
      G.mark('iv_failed'); react(G, 'pain');
      G.say('nurse', s.io ? 'No luck with that vein. We have the IO.' : 'It blew. That\u2019s three failed attempts and her veins are flat. We need another way in.');
    })) { G.say('nurse', 'I\u2019m still looking for a vein.'); return; }
    G.mark('iv_try'); G.mark('access_call');
    G.say('nurse', 'They\u2019ve missed twice already, but I\u2019ll try once more.');
  };
  A.io = function (G) {
    var s = G.state, left = G.dropAt === 'l_leg';
    if (s.io) { G.say('nurse', 'The IO is already in and running.'); return; }
    if (!G.task('io', 'Placing IO, right tibia', 10, function () {
      if (s.arrest) return;
      s.io = true; G.mark('access'); layers(G); react(G, 'pain');
      G.say('nurse', 'IO is in the right proximal tibia and it flushes well. I\u2019ve drawn blood for the lab.');
      if (s.v.gcs >= 13) G.say('patient', '(cries) Ow! Mommy!');
    })) { G.say('nurse', 'I\u2019m drilling now.'); return; }
    G.mark('access_call');
    G.say('nurse', left ? 'The cuff is on that leg, so I\u2019ll use the right tibia. Drilling now.' : 'Going into the right tibia.');
  };

  /* ------------------------------------------------------------------ treatment */
  /** The first order for volume is a natural moment to say whether she is in shock. */
  function thenVolume(G, go) {
    if (G.answers.shock) { go(); return; }
    G.state.askAt = 0;
    G.ask('shock').then(go);
  }
  A.o2 = function (G) {
    var s = G.state;
    if (s.o2) { G.say('nurse', 'Oxygen is already on.'); return; }
    s.o2 = true; G.mark('o2'); layers(G);
    G.say('nurse', 'Non-rebreather on at 15 liters.');
  };
  A.o2_wean = function (G) { G.say('nurse', G.state.o2 ? 'I\u2019d rather leave the oxygen on while she looks like this.' : 'She isn\u2019t on any oxygen yet.'); };
  A.crystalloid = function (G) {
    var s = G.state, fluid = G.dropTool === 'lr_bag' ? 'lactated Ringer\u2019s' : 'saline';
    thenVolume(G, function () {
      if (K.needAccess(G)) return;
      if (G.busy('cryst')) { G.say('nurse', 'A bolus is already running.'); return; }
      if (G.busy('blood')) { G.say('nurse', 'Blood is going through that line. I don\u2019t want to slow it down for ' + fluid + '.'); return; }
      G.choose('Crystalloid bolus', 'She weighs 16 kg. How much?', ['80 mL', '160 mL', '320 mL', '1000 mL']).then(function (i) {
        if (i < 0) return;
        var ml = [80, 160, 320, 1000][i];
        s.crystN++; s.crystMl += ml; s.bag = 'saline'; G.mark('cryst'); layers(G);
        if (s.crystN === 1) s.crystOk = i === 1 || i === 2;
        if (i === 3) { G.mark('cryst_liter'); K.harmOnce(G, 'liter', 'Gave a 1 liter crystalloid bolus to a 16 kg child', 10); }
        if (s.crystN === 3) G.harm('cryst3', 'Gave a third crystalloid bolus', 10);
        s.inf.push({ ml: ml, dur: CRYST_S, given: 0 });
        var line = ml + ' mL of ' + fluid + ' going in through the warmer.';
        G.say('nurse', s.crystN >= 3 ? line + ' That\u2019s bolus number ' + s.crystN + '. There is nothing in this bag that carries oxygen.'
          : s.crystN === 2 ? line + ' That\u2019s her second bolus. There is O-negative in the fridge.'
          : i === 3 ? line + ' That\u2019s more than 60 mL per kilo.' : i === 0 ? line + ' That\u2019s only 5 mL per kilo.' : line);
        G.task('cryst', 'Crystalloid ' + ml + ' mL running', CRYST_S, function () {
          if (s.arrest) return;
          s.crystDone++;
          G.say('nurse', 'The ' + fluid + ' is in.');
          if (!s.bloodN && !G.answers.after_bolus) G.ask('after_bolus');
        });
      });
    });
  };
  A.blood = function (G) {
    var s = G.state;
    thenVolume(G, function () {
      if (K.needAccess(G)) return;
      if (G.busy('blood')) { G.say('nurse', 'Blood is already running.'); return; }
      if (s.eff < 10) { G.say('nurse', 'Her hands are warm and her pulse has settled. The next unit is checked and ready if she needs it.'); return; }
      if (s.bloodN >= 3 && !G.has('mtp')) { G.say('nurse', 'The fridge is empty. We need the blood bank to send more.'); return; }
      s.bloodN++; s.bag = 'blood'; G.mark('blood'); layers(G);
      s.inf.push({ blood: true, ml: BLOOD_ML, dur: BLOOD_S, given: 0 });
      G.say('nurse', s.bloodN === 1 ? '160 mL of O-negative blood, 10 mL/kg, going through the warmer.' : 'Another 160 mL of blood going through the warmer.');
      G.task('blood', 'Blood 160 mL (10 mL/kg) running', BLOOD_S, function () {
        if (s.arrest) return;
        s.bloodDone++;
        G.say('nurse', s.eff < 22 ? 'The blood is in. There\u2019s some color in her lips.' : 'The blood is in. She still looks awful.');
      });
    });
  };
  A.mtp = function (G) {
    G.say('bloodbank', G.mark('mtp') ? 'Massive transfusion protocol activated for a 16 kg child. Pack one is coming: red cells, plasma and platelets.' : 'Pack one is already on its way.');
  };
  A.txa = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (s.txa) { G.say('nurse', 'She has already had tranexamic acid.'); return; }
    G.choose('Tranexamic acid', 'She weighs 16 kg and was injured less than an hour ago. Which order?', ['1 g IV', '240 mg IV over 10 minutes', 'Hold it until the coagulation results are back']).then(function (i) {
      if (i < 0) return;
      if (i === 1) { s.txa = true; G.mark('txa'); G.say('nurse', 'Tranexamic acid 240 mg running over 10 minutes.'); return; }
      G.mark(i ? 'txa_wait' : 'txa_adult');
      G.say('nurse', i ? 'OK, it\u2019s drawn up when you want it.' : 'That\u2019s the adult dose. I\u2019m not giving that to a 16 kg child. Tell me the dose for her weight.');
    });
  };
  A.epi = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (s.epi) { G.say('nurse', 'The epinephrine is already running.'); return; }
    s.epi = true; G.mark('epi');
    G.harm('epi', s.bloodN ? 'Added a vasopressor while she was still bleeding' : 'Started a vasopressor before giving blood', 10);
    G.say('nurse', 'Epinephrine infusion started. Her heart rate is even higher and her hands have gone white.');
  };
  A.fentanyl = function (G) {
    var s = G.state;
    if (K.needAccess(G)) return;
    if (s.analgesia) { G.say('nurse', 'She has had fentanyl already.'); return; }
    if (s.v.gcs < 13) { G.say('nurse', 'She\u2019s hardly responding. I don\u2019t want to give her an opioid now.'); return; }
    s.analgesia = true; G.mark('fentanyl');
    G.say('nurse', 'Fentanyl 16 micrograms given.'); react(G, 'calm');
  };
  A.rsi = function (G) {
    var s = G.state;
    G.mark('rsi');
    if (shocked(s)) {
      K.harmOnce(G, 'rsi', 'Asked for intubation before restoring her blood volume', 5);
      G.say('anesthesia', s.v.gcs >= 9 ? 'She has an open airway. If I give her induction drugs in this state she could arrest. Get some volume into her first.' : 'I\u2019ll bag her for now. If I induce her this empty she\u2019ll arrest. She needs volume first.');
    } else G.say('anesthesia', 'She\u2019s awake, breathing well and protecting her airway. I\u2019ll put her to sleep in the operating room, not here.');
  };
  A.bvm = function (G) { G.say('anesthesia', G.state.v.gcs >= 9 ? 'She is breathing for herself and moving air well. I have the bag ready.' : 'I\u2019m supporting her breaths. The chest is moving, but that isn\u2019t what is wrong with her.'); };
  A.jaw = function (G) { G.say('nurse', G.state.v.gcs >= 9 ? 'Her airway is open without a jaw thrust.' : 'Holding a jaw thrust. Her airway is open.'); };
  A.collar = function (G) {
    G.mark('collar');
    G.say('nurse', G.state.backSeen ? 'With that step-off she stays flat and in line, log roll only. Anesthesia has her head. I\u2019ll fit the collar for the move.'
      : 'We\u2019re keeping her flat, and anesthesia is holding her head in line. I\u2019ll fit the collar for the move, so it doesn\u2019t hold up anything else.');
  };
  A.head_up = function (G) { G.say('nurse', G.state.backSeen ? 'Not with that spine. She stays flat.' : 'I\u2019d keep her flat for now.'); };
  A.binder = function (G) { G.say('nurse', 'Her pelvis is stable when I press on it. I\u2019ll keep the binder ready.'); };

  /* ---------------------------------------------------------------------- tests */
  A.fast = function (G) {
    K.test(G, 'fast', 'FAST scan', 15, function () {
      G.state.fluidSeen = true;
      return ['FAST', 'Free fluid in the right upper quadrant: a dark stripe between the liver and the right kidney. No pericardial effusion. Lung sliding on both sides.'];
    });
  };
  A.gas = function (G) {
    K.test(G, 'gas', 'Blood gas with lactate', 25, function () {
      var d = Math.max(10, G.state.deficit);                      // follows the loss, not the effect of saline
      return ['Blood gas', 'pH ' + (7.4 - (d - 10) * 0.008).toFixed(2) + ', pCO2 31, base excess \u2212' + ((d - 8) * 0.6).toFixed(0) + ', lactate ' + (2 + (d - 10) * 0.25).toFixed(1) + ' mmol/L, Hb 10.6 g/dL. An early hemoglobin does not show how much has been lost.'];
    });
  };
  A.cbc = function (G) { K.test(G, 'cbc', 'CBC and coagulation', 40, function () { return ['CBC and coagulation', 'Hb 10.2 g/dL, platelets 230, INR 1.4, fibrinogen 170 mg/dL.']; }); };
  A.cxr = function (G) { K.test(G, 'cxr', 'Portable chest X-ray', 20, function () { return ['Chest X-ray', 'Clear lungs. No pneumothorax, hemothorax or rib fractures.']; }); };
  A.pxr = function (G) { K.test(G, 'pxr', 'Portable pelvis X-ray', 20, function () { return ['Pelvis X-ray', 'No pelvic fracture. The film does not cover the lumbar spine.']; }); };

  /* ---------------------------------------------------------------------- calls */
  A.surgeon = function (G) {
    var s = G.state, first = G.mark('surgeon');
    if (s.fluidSeen) G.say('surgeon', 'Free fluid and a heart rate like that? I\u2019m opening an operating room now. Keep her warm and keep the blood going.');
    else G.say('surgeon', first ? 'On my way down. Tell me her heart rate and perfusion, and what the ultrasound shows.' : 'I\u2019m here. What does the ultrasound show?');
  };
  A.neurosurgeon = function (G) {
    G.mark('neurosurgeon');
    G.say('neurosurgery', G.state.backSeen ? 'A lumbar step-off, and she moves her legs? Keep her flat, log roll only. I\u2019ll see her once the bleeding is dealt with.' : 'Thanks for the heads-up. Call me back if you find something in her head or spine.');
  };
  A.burn_center = function (G) { G.say('burn', 'Burn center here. No burns? Then she needs your surgeons, not us.'); };

  /* ---------------------------------------------------------------- disposition */
  A.dispo_burn = function (G) { G.say('nurse', 'She has no burns. Where else could she go?'); };
  C.onDispo = function (G, where) {
    var s = G.state;
    if (where === 'ct') { if (shocked(s) || !s.bloodN) G.harm('ct', 'Sent a child in shock to CT', 15); else G.harm('ct_steady', 'Sent a child who was still bleeding to CT', 5); }
    if (where === 'picu') G.harm('picu', 'Sent a bleeding child to intensive care instead of the operating room', 10);
  };
  C.endLine = function (G, reason) {
    var s = G.state;
    if (reason === 'arrest') return { title: 'The child has arrested', text: 'She bled into her abdomen until her heart stopped. The team is doing compressions and pushing in blood while the surgeon opens her abdomen.' };
    if (reason === 'dispo') {
      if (G.has('dispo_or')) return { title: 'On the way to the operating room', text: !s.bloodN ? 'She leaves without having had any blood. The anesthesiologist asks for some before the doors close.' : shocked(s) ? 'The surgeon takes her, still in shock, with the blood running.' : 'The surgeon takes her, pinker and asking for her mother, with more blood on the way.' };
      if (G.has('dispo_ct')) return { title: 'She is wheeled to CT', text: shocked(s) || !s.bloodN ? 'On the table her pressure cannot be measured. The surgeon is at the other end of the building.' : 'The scan shows a torn mesentery and a belly full of blood. She is rushed back toward the operating room, her heart rate climbing again.' };
      return { title: 'She goes up to the pediatric ICU', text: 'Nothing there can stop the bleeding. The intensive care team calls the surgeon from the elevator.' };
    }
    if (reason === 'presenter') return { title: 'Case stopped', text: 'The case was ended from the presenter controls.' };
    return { title: 'Time is up', text: 'Five minutes have passed and she is still bleeding inside. The trauma surgeon takes over.' };
  };

  /* ------------------------------------------------------------------ questions */
  C.questionOrder = ['shock', 'after_bolus'];
  C.questions = {
    shock: {
      stem: function (G, debrief) {
        return debrief || G.state.v.sbp < MIN_SBP ? 'On arrival her blood pressure was 88/60. Was this child in shock?' : 'The blood pressure is ' + cuff(G) + '. Is this child in shock?';
      },
      options: [
        'No. The blood pressure is normal for a 4-year-old',
        'Not yet. Recheck the pressure and treat if the systolic falls below 78',
        'Yes. Children hold their blood pressure until a large share of blood volume is lost',
        'It cannot be said until the lactate and hemoglobin are back'
      ],
      correct: 2,
      explain: 'Heart rate 168, capillary refill of 5 seconds, mottled skin and lethargy are shock. Children tighten their blood vessels and hold their pressure until a large share of blood volume is lost. By the time it falls, arrest is close.'
    },
    after_bolus: {
      stem: function (G, debrief) {
        if (debrief) return 'After one bolus the heart rate is still 170. What next?';
        var v = G.state.v;
        return 'The bolus is in. The heart rate is ' + Math.round(v.hr) + ' and capillary refill is ' + v.crt + ' seconds. What next?';
      },
      options: ['A second crystalloid bolus of 20 mL/kg', 'Start an epinephrine infusion', 'CT of the abdomen to find the source', 'Blood at 10 mL/kg'],
      correct: 3,
      explain: 'One crystalloid bolus is the limit. If the child has not settled, give blood at 10 mL/kg. More crystalloid dilutes clotting factors and cools the child, and a vasopressor does not replace what was lost.'
    }
  };

  /* -------------------------------------------------------------------- scoring */
  C.score = function (G) {
    var s = G.state, H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    var said = G.answers.shock, stated = said && !said.debrief, blood = W('blood'), call = W('access_call'), next = Math.min(W('cat_D'), W('cat_E'));
    var bolus = s.crystN === 1 && s.crystOk ? W('cryst') : !s.crystN ? blood : Infinity;
    var notes = [];
    if (!stated) notes.push('Nobody said during the case whether she was in shock.');
    else if (!said.correct) notes.push('At ' + K.fmt(said.t) + ' you were asked whether she was in shock, and the answer was wrong.');
    if (H('iv_try')) notes.push('A third IV attempt was ordered after two had failed. It took 20 seconds and failed too.');
    if (s.crystN && !s.crystOk) notes.push('The first crystalloid bolus was the wrong size. For 16 kg, 10 to 20 mL/kg is 160 to 320 mL.');
    if (s.crystN > 1) notes.push('She had ' + s.crystN + ' crystalloid boluses. One is the limit before blood.');
    if (!s.crystN && H('blood')) notes.push('You went straight to blood without crystalloid. That is accepted here.');
    if (H('txa_adult')) notes.push('The adult dose of tranexamic acid was ordered first. The nurse caught it.');
    if (H('dispo_or') && !H('surgeon')) notes.push('She was sent to the operating room without a call to the surgeon.');
    return K.score(G, {
      critical: [
        { label: 'Said she is in shock at a normal pressure', target: '1:15', t: stated && said.correct ? said.t : Infinity, tiers: [[75, 8], [120, 5], [Infinity, 2]], key: 'recognize' },
        { label: 'Access: IO in the tibia', target: '1:30', t: W('access'), tiers: [[90, 8], [120, 5], [Infinity, 2]], key: 'access' },
        { label: 'Only one crystalloid bolus, 160 to 320 mL, or straight to blood', target: '2:30', t: bolus, tiers: [[150, 4], [Infinity, 3]], key: 'bolus' },
        { label: 'Blood 160 mL (10 mL/kg)', target: '2:45', t: blood, tiers: [[165, 9], [205, 6], [Infinity, 3]], key: 'blood' },
        { label: 'Massive transfusion protocol', target: 'before leaving', t: W('mtp'), tiers: [[Infinity, 3]], key: 'mtp' },
        { label: 'Tranexamic acid 240 mg', target: 'before leaving', t: W('txa'), tiers: [[Infinity, 3]], key: 'txa' },
        { label: 'FAST scan', target: '3:00', t: W('fast'), tiers: [[180, 4], [Infinity, 2]], key: 'fast' },
        { label: 'Surgeon called', target: '3:00', t: W('surgeon'), tiers: [[180, 3], [Infinity, 2]], key: 'surgeon' },
        { label: 'Kept warm', target: 'before leaving', t: W('blanket'), tiers: [[Infinity, 3]], key: 'blanket' }
      ],
      stop: { ok: call <= Math.max(next, W('circ') + 30) && call < Infinity && (H('cryst') || H('blood')), note: 'You moved on through the survey before treating what the circulation showed.' },
      treated: blood,
      reassess: [H('re_fluid'), H('re_blood')],
      regions: [['sec_head', 'head and face'], ['sec_neck', 'neck'], ['sec_chest', 'chest wall'], ['sec_abdo', 'abdomen'], ['sec_pelvis', 'pelvis'], ['sec_legs', 'legs'], ['sec_larm', 'left arm'], ['sec_rarm', 'right arm'], ['back', 'back (log roll)']],
      adjuncts: [[H('dispo_or'), 5, 'dispo'], [H('cross'), 2, 'cross'], [H('gas'), 2, 'gas'], [H('o2'), 1, 'o2']],
      questions: { shock: 5, after_bolus: 5 },
      notes: notes,
      teach: {
        arrest: ['Hypotension is late in children', 'Her pressure stayed near normal for two minutes while she bled. Once it fell, she arrested within 90 seconds. Act on heart rate, capillary refill and mental state.'],
        recognize: ['Shock with a normal blood pressure is still shock', 'Heart rate 168, a 5-second refill, mottled skin, a narrow pulse pressure and a quiet child. Say \u201cshock\u201d aloud as soon as you have felt her hands. Do not wait for the pressure to fall.'],
        access: ['After two failed IV attempts, go to IO', 'An intraosseous needle in the tibia takes seconds and takes fluid, blood and drugs. In a shocked child, aim for access within 90 seconds.'],
        bolus: ['One crystalloid bolus, 10 to 20 mL/kg', 'For 16 kg that is 160 to 320 mL, warmed. Then reassess. If she has not settled, the next thing in the line is blood.'],
        blood: ['Give blood early', 'Give 10 mL/kg, 160 mL for this child, as soon as one bolus has not settled the heart rate. Repeat it while she bleeds. The pediatric consensus puts blood products ahead of more crystalloid.'],
        mtp: ['Activate the massive transfusion protocol', 'A child bleeding inside will need more than one unit. The protocol brings red cells, plasma and platelets together.'],
        txa: ['Tranexamic acid within 3 hours', 'Consider it early in hemorrhagic shock. No pediatric dose is established. This game uses 15 mg/kg, maximum 1 g: 240 mg for 16 kg.'],
        fast: ['FAST finds the source at the bedside', 'In a child too unstable for CT, free fluid on FAST points to the abdomen and to the operating room. A negative scan would not rule bleeding out.'],
        surgeon: ['Call the surgeon early', 'Blood buys time. Only surgery stops this bleeding, so call as soon as you see shock with an abdominal injury.'],
        blanket: ['Keep the child warm', 'She arrived at 35.8 \u00b0C. Cold blood clots poorly. Cover her between examinations and warm every fluid.'],
        dispo: ['The operating room, not the scanner', 'A child in shock with free fluid in the abdomen goes to the operating room with blood running.'],
        cross: ['Tell the blood bank', 'Send a type and crossmatch with the first blood drawn, so that crossmatched units follow the emergency ones.'],
        gas: ['Lactate and base excess show hidden shock', 'They track how deep the shock is while the pressure and the early hemoglobin still look normal.'],
        o2: ['Oxygen for every child in shock', 'High-flow oxygen raises oxygen delivery while blood is on its way.'],
        stop: ['Stop at the threat', 'The threat in this child is C. Once you have felt cold, mottled hands, get access and give volume before you go on to disability and exposure.']
      },
      harm: {
        cryst3: 'Repeated crystalloid dilutes clotting factors, cools the child and does not carry oxygen. After one bolus, give blood.',
        liter: '1000 mL is more than 60 mL/kg for this child. It dilutes clotting factors and red cells. Work every bolus out by weight: 10 to 20 mL/kg, once.',
        epi: 'Vasopressors are not first-line treatment for hemorrhagic shock. Her vessels were already tight. She needed blood and a surgeon.',
        rsi: 'Induction drugs and positive pressure can stop an empty heart. Her airway was open. Restore volume first, then intubate in the operating room.',
        ct: 'CT is for children who are stable. If she crashes in the scanner, she is far from the surgeon. FAST gives the answer at the bedside.',
        ct_steady: 'She looked better only because blood was running in. With shock on arrival and free fluid in the abdomen, the next step is the operating room.',
        picu: 'Intensive care cannot stop bleeding inside the abdomen. She needs the operating room first.'
      },
      priority: ['recognize', 'blood', 'access', 'stop', 'bolus', 'fast', 'surgeon', 'mtp', 'blanket', 'txa'],
      core: [
        'Hypotension is late in children. Heart rate, refill, skin and mental state tell you about shock first.',
        'Two failed IV attempts in a shocked child: go to IO.',
        'One crystalloid bolus at most, then blood at 10 mL/kg, and the operating room instead of the scanner.'
      ],
      outcome: H('arrest') ? 'She bled into her abdomen and arrested at ' + K.fmt(s.arrestAt) + '.'
        : !s.bloodN ? 'She had no blood. She left the bay still in shock, with a heart rate of ' + Math.round(s.v.hr) + ' and a blood pressure of ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + '.'
        : (shocked(s) ? 'Blood was started at ' + K.fmt(blood) + ', but she was still in shock when the case ended: ' : 'Blood was started at ' + K.fmt(blood) + ' and brought her back: ')
          + 'heart rate ' + Math.round(s.v.hr) + ', blood pressure ' + Math.round(s.v.sbp) + '/' + Math.round(s.v.dbp) + ', capillary refill ' + s.v.crt + ' seconds.'
    });
  };

  K.finish();
  /* Once she has no pulse the case is about to end: examinations say so and orders wait for the compressions. */
  Object.keys(A).forEach(function (id) {
    var act = A[id];
    A[id] = function (G) {
      if (!G.state.arrest) { act(G); return; }
      if (AWAY[id]) G.finding('No pulse', AWAY[id]); else G.say('nurse', 'We\u2019re doing compressions!');
    };
  });
  return C;
})();
