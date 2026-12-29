/* Shared parts for the case files: lookup tables, team replies, the full set of equipment and orders,
 * intubation, and scoring. A case file (case2.js is the model) supplies the medicine: findings, physiology,
 * what each treatment does, and the numbers for its rubric.
 *
 *   var K = window.CaseKit(C, { he: 'she', him: 'her', his: 'her', kg: 20 });
 *
 * K adds to C: trayGroups, tray, drop, orders, regions, endLine, and a default for every action in C.actions
 * that the case does not define itself. Every case shows the same equipment and orders, so the menu never
 * gives the diagnosis away. Call K.finish() at the end of the case file to fill the gaps.
 *
 * State the kit reads or writes in G.state (all cases use these names):
 *   v         current vital signs { hr, sbp, dbp, rr, perf, spo2, gcs, crt, temp, etco2 }
 *   temp exposed blanket o2 iv io     as the names say (iv: a working line, io: a working intraosseous needle)
 *   tube      intubated;  capno: tube confirmed and capnography on;  arrest / arrestAt
 *   cues      remarks already made;  picKey: layers now shown
 */
window.CaseKit = function (C, who) {
  'use strict';

  function up(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  var he = who.he, him = who.him, his = who.his, He = up(he), His = up(his);
  var K = { he: he, him: him, his: his, He: He, His: His };
  C.kit = K;                                   // so js/tiers.js can score a case through it
  var A = C.actions = C.actions || {};

  /* ------------------------------------------------------------------ numbers */
  /** Piecewise-linear lookup: pts = [[x, y], ...] with x ascending. */
  K.tbl = function (x, pts) {
    if (x <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        var a = pts[i - 1], b = pts[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return pts[pts.length - 1][1];
  };
  /** Move v towards goal with time constant tau seconds (treatment effects build over 20 to 40 s with tau 10 to 14). */
  K.ease = function (v, goal, dt, tau) { return goal + (v - goal) * Math.exp(-dt / tau); };
  K.fmt = function (t) { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function r1(x) { return Math.round(x * 10) / 10; }
  // eye, verbal and motor scores that add up to the total
  var GCS_PARTS = { 15: 'E4 V5 M6', 14: 'E4 V4 M6', 13: 'E4 V3 M6', 12: 'E3 V3 M6', 11: 'E3 V3 M5', 10: 'E2 V3 M5', 9: 'E2 V2 M5',
    8: 'E2 V2 M4', 7: 'E1 V2 M4', 6: 'E1 V2 M3', 5: 'E1 V1 M3', 4: 'E1 V1 M2', 3: 'E1 V1 M1' };
  K.gcsParts = function (g) { return GCS_PARTS[Math.max(3, Math.min(15, Math.round(g)))]; };
  K.pulseWord = function (v) { return v.perf >= 0.7 ? 'strong' : v.perf >= 0.4 ? 'weak' : v.perf >= 0.12 ? 'thready' : 'not palpable'; };

  /* ------------------------------------------------------------- talking to the engine */
  /** Record an examination and show it. cat: 'x','A'..'E' = primary survey letter, '2' = secondary survey. */
  K.found = function (G, id, cat, title, text, opts) {
    G.mark(id);
    if (cat) G.mark('cat_' + cat);
    G.finding(title, text, opts);
  };
  /** Somebody remarks on a change, once. */
  K.cue = function (G, id, cond, speaker, text) {
    var s = G.state;
    if (cond && !s.cues[id] && !s.arrest) { s.cues[id] = true; G.say(speaker, text); }
  };
  K.react = function (G, kind) { if (G.anim) G.anim.trigger(kind); };       // 'voice', 'pain' or 'calm'
  /** A test with a delay: result(G) returns [title, text, opts] when it comes back. */
  K.test = function (G, id, label, dur, result) {
    if (G.has(id)) { G.say('nurse', 'That has already been done.'); return false; }
    if (!G.task(id, label, dur, function () { var r = result(G); G.finding(r[0], r[1], r[2] || {}); if (r[3]) r[3](); })) return false;
    G.mark(id); return true;
  };
  /** The blood gas card. v = { ph, co2, lact, na, k, ca, glu, hb, note }; bicarbonate, base excess and hematocrit are worked out. */
  K.gasText = function (v) {
    var hco3 = 0.0307 * v.co2 * Math.pow(10, v.ph - 6.1);
    var be = Math.round((1 - 0.014 * v.hb) * (hco3 - 24.8 + (1.43 * v.hb + 7.7) * (v.ph - 7.4)));
    return 'Gas: pH ' + v.ph.toFixed(2) + ', pCO2 ' + Math.round(v.co2) + ', bicarbonate ' + Math.round(hco3) + ', base excess ' + (be < 0 ? '\u2212' + -be : be) + ', lactate ' + v.lact.toFixed(1) + ' mmol/L.\n'
      + 'Electrolytes: sodium ' + v.na + ', potassium ' + v.k.toFixed(1) + ', ionized calcium ' + v.ca.toFixed(2) + ' mmol/L, glucose ' + v.glu + ' mg/dL.\n'
      + 'H/H: hemoglobin ' + v.hb.toFixed(1) + ' g/dL, hematocrit ' + Math.round(v.hb * 3) + '%.' + (v.note ? '\n' + v.note : '');
  };
  K.needAccess = function (G) {
    if (G.state.iv || G.state.io) return false;
    G.say('nurse', 'I can\u2019t give that. We have no IV or IO access yet.');
    return true;
  };
  /** One harmful action, counted once however often it is repeated. */
  K.harmOnce = function (G, id, text, pts) { if (!G.count['harm_' + id]) G.harm(id, text, pts); };
  /** Show exactly these layers (the room is added). Cheap to call often. */
  K.show = function (G, files) {
    var L = ['bay_bg.jpg'].concat(files), key = L.join('|');
    if (key !== G.state.picKey) { G.state.picKey = key; G.setLayers(L); }
  };
  /** Pallor or cyanosis on the skin: k from 0 (none) to 1. */
  K.tint = function (G, pale, blue) {
    var f = 'saturate(' + (1 - 0.3 * pale - 0.25 * blue).toFixed(2) + ') brightness(' + (1 + 0.04 * pale - 0.08 * blue).toFixed(2) + ') hue-rotate(' + (-10 * blue).toFixed(0) + 'deg)';
    ['patient_clothed.png', 'patient_exposed.png'].forEach(function (n) { var e = G.layerEl(n); if (e) e.style.filter = f; });
  };
  K.push = function (G) {
    var s = G.state, v = s.v;
    G.mon.setVitals({
      hr: Math.round(v.hr), rhythm: s.arrest ? 'pea' : 'sinus', spo2: Math.round(v.spo2), perfusion: v.perf,
      sbp: Math.round(v.sbp), dbp: Math.round(v.dbp), rr: Math.round(v.rr), temp: r1(s.temp),
      etco2: s.capno ? Math.round(v.etco2) : null
    });
  };
  K.baseState = function (extra) {
    var s = { v: {}, temp: 36.8, exposed: false, blanket: false, o2: false, iv: false, io: false, tube: false, capno: false,
      arrest: false, arrestAt: 0, cues: {}, picKey: '', lastPush: -1 };
    for (var k in extra) s[k] = extra[k];
    return s;
  };
  K.monitor = function (G) {
    G.mon.setClock(0);
    G.mon.setNIBP({ auto: true, intervalSec: 30 });
    G.mon.setAlarmLimits({ hr: [60, 160], spo2: [92, 100], sbp: [80, 130], rr: [10, 40], etco2: [30, 50] });
    G.mon.setConnected({ ecg: true, spo2: true, nibp: true, resp: true, etco2: false, vent: false, temp: false });
  };
  K.arrest = function (G, remark) {
    var s = G.state;
    s.arrest = true; s.arrestAt = G.t;
    G.banner('No pulse. Cardiac arrest.');
    G.say('nurse', remark || 'I\u2019ve lost the pulse. Starting compressions!');
    G.mark('arrest');
  };

  /* --------------------------------------------------------------- intubation
   * o: { setups: [text, ...], right: index, dur: seconds, block(G): true to refuse, possible(G): can a tube still pass,
   *      done(G): tube is in, fail(G): could not pass, vent: { rate, tv, pip, peep } } */
  K.intubate = function (G, o) {
    var s = G.state;
    if (s.tube) { G.say('anesthesia', 'The tube is already in.'); return; }
    if (G.busy('rsi')) { G.say('anesthesia', 'I\u2019m doing it now.'); return; }
    if (o.block && o.block(G)) return;
    G.choose('Rapid sequence intubation', 'What do you want set up?', o.setups).then(function (i) {
      if (i < 0) return;                          // called off: it does not count as ordered
      G.mark('rsi');
      var right = i === o.right;
      G.mark(right ? 'setup_right' : 'setup_wrong');
      if (right && !G.has('setup_wrong')) G.mark('setup_first');
      if (o.chosen) o.chosen(G, i);
      G.say('anesthesia', 'Drugs are in. Going for the tube.');
      s.intubating = true;
      G.task('rsi', 'Intubating', right ? o.dur : o.dur + 6, function () {
        s.intubating = false;
        if (s.arrest) return;
        if (!o.possible(G)) { G.mark('tube_failed'); o.fail(G); return; }
        if (!right && !o.acceptWrong) { G.mark('tube_failed'); G.say('anesthesia', o.wrongText || 'That set-up isn\u2019t working. I\u2019m back on the bag. We need the right kit for the next attempt.'); return; }
        s.tube = true; G.mark('tube');
        o.done(G);
        K.confirmTube(G);
      });
    });
  };
  K.confirmTube = function (G) {
    G.choose('The tube is in', 'How do you want to confirm it?', ['Chest X-ray before anything else', 'Mist in the tube and equal breath sounds', 'Capnography waveform over several breaths', 'Pulse oximeter reading']).then(function (i) {
      if (i === 2) { A.capno(G); return; }
      if (i >= 0) G.mark('confirm_wrong');
      G.say('anesthesia', i < 0 ? 'Nobody has confirmed this tube yet.' : 'That can be wrong while the tube is in the esophagus. I\u2019d want to see a CO2 waveform.');
    });
  };
  A.capno = function (G) {
    var s = G.state;
    if (s.capno) { G.say('nurse', 'The CO2 waveform is on the monitor.'); return; }
    if (!s.tube) { G.say('nurse', 'There is no tube to confirm yet.'); return; }
    s.capno = true; G.mark('capno');
    G.mon.setConnected({ etco2: true, vent: true });
    G.mon.setVent(Object.assign({ on: true }, C.vent));
    K.push(G);
    G.say('anesthesia', 'Good square waveform, breath after breath. The tube is in the trachea. On the ventilator.');
  };

  /* --------------------------------------------------- replies when something is not needed */
  function say(speaker, text) { return function (G) { G.say(speaker, text); }; }
  function refuse(id, harm, pts, speaker, text) { return function (G) { G.mark(id); K.harmOnce(G, id, harm, pts); G.say(speaker, text); }; }
  var D = {
    temp: function (G) {
      G.mon.setConnected({ temp: true });
      K.found(G, 'temp', null, 'Temperature', r1(G.state.temp).toFixed(1) + ' \u00b0C.');
    },
    nibp: function (G) { G.mon.startNIBP(); G.say('nurse', 'Cycling the blood pressure now.'); },
    blanket: function (G) {
      var s = G.state;
      if (s.blanket) { G.say('nurse', 'The blanket is on already. Click it if you want it off.'); return; }
      s.blanket = true; G.mark('blanket'); if (K.layers) K.layers(G);
      G.say('nurse', 'Warm blanket on.');
    },
    blanket_off: function (G) {
      if (!G.state.blanket) return;
      G.state.blanket = false; if (K.layers) K.layers(G);
      G.say('nurse', 'Blanket off.');
    },
    bolus: function (G) { A.crystalloid(G); },
    // the point of care gas: each case gives its values in C.gas(G), and in C.cohb(G) what co-oximetry adds
    gas: function (G) { K.test(G, 'gas', 'Point of care blood gas', 25, function () { return ['Point of care blood gas', K.gasText(C.gas(G)), { long: true }]; }); },
    cohb: function (G) {
      if (!K.test(G, 'cohb', 'Blood gas with co-oximetry', 20, function () {
        var o = C.cohb ? C.cohb(G) : { text: 'Carboxyhemoglobin 1%, methemoglobin 0.8%.' };
        return ['Blood gas with co-oximetry', 'Co-oximetry: ' + o.text + '\n' + K.gasText(C.gas(G)), { long: true }, o.after];
      })) return;
      G.mark('gas');                       // the same sample gives everything the plain gas does
    },
    pressure: say('nurse', 'There is no bleeding there to press on.'),
    tourniquet: say('nurse', 'I don\u2019t see a limb that is bleeding. I\u2019ll keep the tourniquet to hand.'),
    binder: say('nurse', His + ' pelvis is stable and nothing points to a pelvic injury. I\u2019ll keep the binder ready.'),
    staple: say('nurse', 'There is no wound to close there.'),
    suction: say('nurse', His + ' mouth is clear. Nothing to suction.'),
    jaw: say('nurse', His + ' airway is open without a jaw thrust.'),
    vent: function (G) { if (G.state.tube) A.capno(G); else G.say('nurse', He + ' isn\u2019t intubated, so there is nothing to connect.'); },
    collar: say('nurse', 'No neck pain or midline tenderness. I\u2019ll hold off on a collar unless you find something.'),
    sheets: say('nurse', He + ' has no burns to cover.'),
    burn_fluids: say('nurse', He + ' has no burns.'),
    ice: say('nurse', He + ' has no burns to cool, and ice would make ' + him + ' colder.'),
    hyper: say('nurse', 'What are we treating? ' + His + ' pupils are equal and ' + he + ' has no signs of raised pressure in the head.'),
    head_up: say('nurse', 'I\u2019d keep ' + him + ' flat for now.'),
    fluorescein: function (G) { K.found(G, 'fluorescein', null, 'Eye examination', 'No fluorescein uptake. Both corneas are intact.'); },
    o2_wean: say('nurse', 'I\u2019d rather leave the oxygen alone while we\u2019re still finding out what is wrong.'),
    glucose: function (G) { K.test(G, 'glucose', 'Bedside glucose', 8, function () { return ['Glucose', '128 mg/dL.']; }); },
    cbc: function (G) { K.test(G, 'cbc', 'CBC and coagulation', 40, function () { return ['CBC and coagulation', 'Hb 12.1 g/dL, platelets 260, INR 1.1, fibrinogen 240 mg/dL.']; }); },
    cross: function (G) { K.test(G, 'cross', 'Sending type and crossmatch', 6, function () { return ['Blood bank', 'Type and crossmatch received. O-negative uncrossmatched blood is in the bay fridge now.']; }); },
    pxr: function (G) { K.test(G, 'pxr', 'Portable pelvis X-ray', 20, function () { return ['Pelvis X-ray', 'No fracture.']; }); },
    fentanyl: function (G) {
      if (K.needAccess(G)) return;
      if (!G.mark('fentanyl')) { G.say('nurse', He + ' has had fentanyl already.'); return; }
      G.say('nurse', 'Fentanyl ' + who.kg + ' micrograms given.'); K.react(G, 'calm');
    },
    epi: refuse('epi', 'Started a vasopressor with no indication', 10, 'nurse', 'Epinephrine infusion started. ' + His + ' heart rate is climbing.'),
    txa: function (G) { if (!K.needAccess(G)) G.say('surgeon', 'I don\u2019t see significant bleeding. Hold the tranexamic acid.'); },
    blood: function (G) { if (!K.needAccess(G)) G.say('nurse', 'I don\u2019t see any bleeding. I\u2019ll keep the unit in the fridge.'); },
    mtp: function (G) { G.say('bloodbank', G.mark('mtp') ? 'Massive transfusion protocol noted. Tell us if you still need it.' : 'The pack is already on its way.'); },
    bvm: say('anesthesia', He + ' is breathing for ' + (he === 'he' ? 'himself' : 'herself') + '. I have the bag ready.'),
    needle: refuse('needle', 'Asked for needle decompression with normal breath sounds', 10, 'surgeon', 'Breath sounds are equal and ' + his + ' trachea is midline. I am not putting a needle in that chest.'),
    finger: refuse('finger', 'Asked for a thoracostomy with a normal chest examination', 10, 'surgeon', 'There is no tension here. I am not opening that chest.'),
    chest_tube: refuse('chest_tube', 'Asked for a chest tube with a normal chest examination', 10, 'surgeon', 'There is no pneumothorax or hemothorax here. No chest tube.'),
    cric: refuse('cric', 'Asked for a needle cricothyroidotomy with the airway open', 10, 'anesthesia', 'I can get this airway from above. I am not going through the neck.'),
    iv: function (G) { G.say('nurse', G.state.iv || G.state.io ? 'The line we have is working well.' : 'I\u2019ll look for a vein.'); },
    io: function (G) { G.say('nurse', G.state.iv || G.state.io ? 'We have a working line, so ' + he + ' doesn\u2019t need an IO.' : 'Which leg?'); },
    surgeon: function (G) { G.say('surgeon', G.mark('surgeon') ? 'I\u2019m here. What have you found?' : 'I\u2019m still here.'); },
    anesthesia: function (G) { G.mark('anesthesia'); G.say('anesthesia', 'I\u2019m at the head of the bed if you need the airway.'); },
    neurosurgeon: function (G) { G.mark('neurosurgeon'); G.say('neurosurgery', 'Thanks for the heads-up. Call me back if the head exam changes.'); },
    burn_center: function (G) { G.mark('burn_center'); G.say('burn', 'Burn center here. Tell me the size and depth of the burn.'); }
  };

  /* ---------------------------------------------------------------- the tray */
  var LIMBS = ['l_upper_arm', 'l_forearm_hand', 'r_upper_arm', 'r_forearm_hand', 'l_leg', 'r_leg'];
  var TORSO = ['chest', 'abdomen', 'pelvis'];
  var ANY = ['head', 'neck'].concat(TORSO, LIMBS), LINE = ANY.concat(['pole']);
  var HEAD = ['head', 'neck'], LEGS = ['l_leg', 'r_leg'], ARMS = LIMBS.slice(0, 4);
  K.TORSO = TORSO; K.LIMBS = LIMBS;
  function isLeg(r) { return LEGS.indexOf(r) >= 0; }
  // [picture, tab, label, regions that light up, action (or a function of the region), regions accepted, reply elsewhere]
  var TOOLS = [
    ['stethoscope', 'assess', 'Stethoscope', ['chest', 'abdomen'], function (r) { return r === 'abdomen' ? 'bowel' : 'breathing'; }, ['chest', 'abdomen'], 'Where do you want to listen?'],
    ['penlight', 'assess', 'Penlight', ['head'], 'disability', ['head'], 'The penlight is for ' + his + ' pupils.'],
    ['thermometer', 'assess', 'Thermometer', ['head'], 'temp', HEAD, 'I\u2019ll take it at ' + his + ' ear. Drop the thermometer on ' + his + ' head.'],
    ['bp_cuff', 'assess', 'BP cuff', LIMBS, 'nibp', ANY],
    ['us_probe', 'assess', 'Ultrasound', ['chest', 'abdomen'], 'fast', TORSO, 'Put the probe on ' + his + ' chest or abdomen.'],
    ['nrb_mask', 'airway', 'Oxygen mask', ['head'], 'o2', HEAD, 'The mask goes on ' + his + ' face.'],
    ['suction', 'airway', 'Suction', ['head'], 'suction', HEAD, 'Suction is for the mouth.'],
    ['jaw_thrust', 'airway', 'Jaw thrust', ['head'], 'jaw', HEAD, 'A jaw thrust is done at the head.'],
    ['bvm', 'airway', 'Bag-mask', ['head'], 'bvm', HEAD, 'The bag-mask goes on ' + his + ' face.'],
    ['video_laryngoscope', 'airway', 'Video laryngoscope', ['head'], 'rsi', HEAD, 'That is airway equipment.'],
    ['ett', 'airway', 'ET tube', ['head'], 'rsi', HEAD, 'That is airway equipment.'],
    ['ventilator', 'airway', 'Ventilator', ['head'], 'vent', ANY, 'The ventilator connects to a tube.'],
    ['gauze', 'bleed', 'Trauma dressing', ANY, 'pressure', ANY],
    ['tourniquet', 'bleed', 'Tourniquet', LIMBS, 'tourniquet', ANY],
    ['pelvic_binder', 'bleed', 'Pelvic binder', ['pelvis'], 'binder', ['pelvis', 'abdomen'].concat(LEGS), 'The binder goes round ' + his + ' pelvis.'],
    ['stapler', 'bleed', 'Skin stapler', ANY, 'staple', ANY],
    ['iv_kit', 'access', 'IV cannula', LIMBS, 'iv', LIMBS, 'Which limb do you want the IV in?'],
    ['io_driver', 'access', 'IO drill', LEGS, 'io', LEGS, 'I\u2019d put the IO in ' + his + ' tibia. Drop the drill on a leg.'],
    ['saline_bag', 'access', 'Saline 0.9%', LINE, 'crystalloid', LINE],
    ['lr_bag', 'access', 'Lactated Ringer\u2019s', LINE, 'crystalloid', LINE],
    ['blood_bag', 'access', 'O-negative blood', LINE, 'blood', LINE],
    ['txa_syringe', 'access', 'Tranexamic acid', LINE, 'txa', LINE],
    ['hypertonic', 'access', '3% saline', LINE, 'hyper', LINE],
    ['mannitol', 'access', 'Mannitol', LINE, 'hyper', LINE],
    ['decompression_needle', 'invasive', 'Decompression needle', ['chest'], 'needle', ['chest'], 'That needle is for decompressing a chest.'],
    ['finger_thoracostomy', 'invasive', 'Finger thoracostomy', ['chest'], 'finger', ['chest'], 'A thoracostomy is done on the chest.'],
    ['chest_tube', 'invasive', 'Chest tube', ['chest'], 'chest_tube', ['chest'], 'A chest tube goes in the chest.'],
    ['cric_needle', 'invasive', 'Needle cricothyroidotomy', ['neck'], 'cric', HEAD, 'That one goes through the front of the neck.'],
    ['shears', 'expose', 'Trauma shears', TORSO, 'expose', TORSO.concat(LIMBS), 'Cut ' + his + ' clothes off? Drop the shears on ' + his + ' trunk.'],
    ['c_collar', 'expose', 'Cervical collar', HEAD, 'collar', HEAD, 'The collar goes round ' + his + ' neck.'],
    ['burn_sheet', 'expose', 'Clean dry sheets', TORSO.concat(ARMS), 'sheets', ANY],
    ['blanket', 'expose', 'Warm blanket', TORSO.concat(LEGS), 'blanket', ANY]
  ];
  C.trayGroups = C.trayGroups || [
    { id: 'assess', title: 'Assessment' }, { id: 'airway', title: 'Airway and breathing' }, { id: 'bleed', title: 'Bleeding control' },
    { id: 'access', title: 'IV access and fluids' }, { id: 'invasive', title: 'Invasive procedures' }, { id: 'expose', title: 'Exposure and protection' }
  ];
  D.bowel = function (G) { G.finding('Abdomen', 'Bowel sounds present.'); };

  /** A tool was dropped on a region ('pole' is the IV pole). G.dropAt holds the region for actions that need the side. */
  function drop(G, tool, r) {
    var t = TOOLS.filter(function (x) { return x[0] === tool; })[0];
    if (t[5].indexOf(r) < 0) { G.say('nurse', t[6] || 'Where do you want that?'); return; }
    G.dropAt = r; G.dropTool = tool;
    G.act(typeof t[4] === 'function' ? t[4](r) : t[4]);
    G.dropAt = G.dropTool = null;
  }

  /* ------------------------------------------------------------ the orders menu */
  var ORDERS = [
    { title: 'Assess', items: [
      ['scan', 'Scan head to toe for external bleeding'], ['expose', 'Remove clothing'],
      ['back', 'Log roll and examine the back'], ['sample', 'Take a SAMPLE history'], ['fluorescein', 'Examine the eyes with fluorescein']
    ] },
    { title: 'Tests', items: [
      ['gas', 'Point of care blood gas with electrolytes and H/H'], ['cohb', 'Blood gas with co-oximetry'], ['cross', 'Type and crossmatch'], ['cbc', 'CBC and coagulation'],
      ['glucose', 'Bedside glucose'], ['fast', 'FAST scan (with chest views)'], ['cxr', 'Chest X-ray'], ['pxr', 'Pelvis X-ray']
    ] },
    { title: 'Drugs and treatments', items: [
      ['fentanyl', 'Fentanyl 1 microgram/kg IV'], ['rsi', 'Rapid sequence intubation'], ['capno', 'Confirm the tube with capnography'], ['o2_wean', 'Turn the oxygen down, target SpO2 94 to 98%'],
      ['epi', 'Start an epinephrine infusion'], ['bolus', 'Give an IV fluid bolus'], ['burn_fluids', 'Calculate and start burn fluids'], ['ice', 'Cool burns with ice packs'],
      ['head_up', 'Raise the head of the bed to 30 degrees'], ['mtp', 'Activate massive transfusion protocol']
    ] },
    { title: 'Call for help', items: [
      ['anesthesia', 'Anesthesia'], ['surgeon', 'Trauma surgeon'], ['neurosurgeon', 'Neurosurgery'], ['burn_center', 'Burn center']
    ] },
    { title: 'Send the patient to', items: [
      ['dispo_ct', 'CT scanner'], ['dispo_or', 'Operating room'], ['dispo_picu', 'Pediatric ICU'], ['dispo_burn', 'Burn center transfer']
    ] }
  ];

  /* ------------------------------------------------------------- disposition
   * places: { ct: { to: 'the CT scanner', on(G) }, ... }. on() runs once the player has confirmed. */
  var TO = { ct: 'the CT scanner', or: 'the operating room', picu: 'the pediatric ICU', burn: 'the burn center' };
  function dispo(id) {
    return function (G) {
      G.confirm('Send ' + him + ' to ' + TO[id] + '?', 'This ends the case.', 'Send', 'Not yet').then(function (ok) {
        if (!ok) return;
        G.mark('dispo_' + id); G.mark('dispo');
        if (C.onDispo) C.onDispo(G, id);
        G.end('dispo');
      });
    };
  }

  /** Fill every gap: default actions, tray, drop, orders, regions. Existing entries of the case are kept. */
  K.finish = function () {
    var k;
    ['ct', 'or', 'picu', 'burn'].forEach(function (p) { D['dispo_' + p] = dispo(p); });
    for (k in D) if (!A[k]) A[k] = D[k];
    var own = (C.tray || []).map(function (t) { return t.sprite; }), ownDrop = C.drop;
    C.tray = (C.tray || []).concat(TOOLS.filter(function (t) { return own.indexOf(t[0]) < 0; }).map(function (t) {
      return { sprite: t[0], group: t[1], label: t[2], targets: t[3] };
    }));
    C.drop = ownDrop ? function (G, tool, r) { (own.indexOf(tool) >= 0 ? ownDrop : drop)(G, tool, r); } : drop;
    if (!C.orders) C.orders = [];
    ORDERS.forEach(function (g) {
      var mine = C.orders.filter(function (o) { return o.title === g.title; })[0];
      if (!mine) C.orders.push(mine = { title: g.title, items: [] });
      g.items.forEach(function (it) {
        if (!mine.items.some(function (x) { return x.id === it[0]; })) mine.items.push({ id: it[0], label: it[1] });
        if (!A[it[0]]) throw new Error(C.id + ': no action for order ' + it[0]);
      });
    });
    TOOLS.forEach(function (t) { if (own.indexOf(t[0]) < 0 && typeof t[4] === 'string' && !A[t[4]]) throw new Error(C.id + ': no action for tool ' + t[0]); });
    if (!C.regions) {
      var circ = { id: 'circ', label: 'Pulse, capillary refill and skin' };
      var limb = function (label, id, what) { return { label: label, items: [circ, { id: id, label: 'Examine the ' + what }] }; };
      var ra = limb('Right arm', 'sec_rarm', 'right arm'), la = limb('Left arm', 'sec_larm', 'left arm'), legs = limb('Legs', 'sec_legs', 'legs');
      C.regions = {
        head: { label: 'Head', items: [{ id: 'airway', label: 'Talk to ' + him + ' and check the airway' }, { id: 'disability', label: 'Check GCS and pupils' }, { id: 'sec_head', label: 'Examine the head and face' }] },
        neck: { label: 'Neck', items: [{ id: 'sec_neck', label: 'Examine the neck, trachea and neck veins' }] },
        chest: { label: 'Chest', items: [{ id: 'breathing', label: 'Look, listen and feel: breathing' }, { id: 'sec_chest', label: 'Palpate the chest wall' }] },
        abdomen: { label: 'Abdomen', items: [{ id: 'sec_abdo', label: 'Examine the abdomen' }] },
        pelvis: { label: 'Pelvis', items: [{ id: 'sec_pelvis', label: 'Examine the pelvis and perineum' }] },
        l_upper_arm: la, l_forearm_hand: la, r_upper_arm: ra, r_forearm_hand: ra, l_leg: legs, r_leg: legs
      };
    }
    return C;
  };

  /* ------------------------------------------------------------------- scoring */
  // teaching text used by every case; a case adds its own keys or replaces these
  var TEACH = {
    order: ['Keep the survey in order', 'Work through x, airway, breathing, circulation, disability and exposure in that order, treating each problem before moving on.'],
    stop: ['Stop and treat the threat', 'When the primary survey finds a life threat, treat it before you go on to the next letter.'],
    reassess: ['Reassess after every treatment', 'Go back and examine again after each treatment. The primary survey is a loop.'],
    secondary: ['Finish head to toe', 'The secondary survey covers every region, the back, and a SAMPLE history. Missed injuries hide in the places nobody looked.'],
    early2: ['Secondary survey waits', 'Do not start the head-to-toe examination until the primary survey is complete and the life threats are treated.'],
    capno: ['Confirm every tube with capnography', 'A sustained CO2 waveform is the best evidence that the tube is in the trachea. Breath sounds, mist and the pulse oximeter can all mislead.'],
    dispo: ['Choose the destination with the threat in mind', 'Send the child where the next life-saving step can happen.']
  };
  // The session summary names what was missed in several cases. A step counts as the same one only if it is listed here,
  // and it is described in words that are true for every patient.
  window.CaseKit.COMMON = Object.assign({}, TEACH, {
    o2: ['Oxygen for every badly injured child', 'High-flow oxygen from the start, and keep it on until the threat is dealt with.'],
    surgeon: ['Call the surgeon early', 'Call as soon as you see an injury that needs an operation. Do not wait for the full workup.'],
    blood: ['Give blood early', 'A child in hemorrhagic shock needs blood. Give 10 mL/kg through a warmer, then look for signs of shock again.'],
    txa: ['Tranexamic acid within 3 hours', 'Consider it early in hemorrhagic shock. No pediatric dose is established. This game uses 15 mg/kg, maximum 1 g.'],
    cross: ['Tell the blood bank', 'Send a type and crossmatch with the first blood drawn, so that crossmatched units follow the emergency ones.'],
    gas: ['Lactate and base excess show hidden shock', 'They track how deep the shock is while the pressure and the early hemoglobin still look normal.']
  });
  var EXTRA_ORDER = ['dispo', 'stop', 'order', 'reassess', 'early2', 'secondary', 'capno'];
  /**
   * q = {
   *   critical: [{ label, target: 'text', t: seconds or Infinity, tiers: [[by, points], ...], key }]   adds up to 45; first tier is full marks
   *   stop: { ok: bool, note: 'shown when not ok' }        6 points: the threat was treated before moving on
   *   reassess: [bool, bool]                               2 points each
   *   treated: seconds                                     when the life threat was dealt with (for "secondary too early")
   *   regions: [[action id, name], ...]                    12 points shared; SAMPLE adds 3
   *   adjuncts: [[bool, points, teach key or null], ...]   adds up to 10
   *   questions: { id: points }                            adds up to 10
   *   notes: [], teach: { key: [title, text] }, harm: { id: text }, priority: [teach keys, most important first],
   *   core: [three sentences], outcome: 'text'
   * }
   */
  K.score = function (G, q) {
    if (G.spec) q = window.Tiers.hook(G, q, K, C);          // easy and medium: their own rubric and harm points
    var H = function (id) { return G.has(id); }, W = function (id) { return G.when(id); };
    var T = Object.assign({}, TEACH, q.teach), teach = [], timeline = [], notes = (q.notes || []).slice();
    function need(k) {
      if (!k || teach.some(function (t) { return t.key === k; })) return;
      if (!T[k]) throw new Error(C.id + ': no teaching text for ' + k);
      teach.push({ key: k, title: T[k][0], text: T[k][1] });
    }
    if (H('arrest')) need('arrest');

    var crit = 0;
    q.critical.forEach(function (c) {
      var full = c.tiers[0][1], pts = 0;
      for (var i = 0; i < c.tiers.length && !pts; i++) if (c.t <= c.tiers[i][0] && c.t < Infinity) pts = c.tiers[i][1];
      crit += pts;
      timeline.push({ label: c.label, target: c.target, actual: c.t === Infinity ? '\u2014' : K.fmt(c.t), status: pts === full ? 'ok' : pts ? 'late' : 'miss' });
      if (pts < full) need(c.key);
    });

    var letters = ['x', 'A', 'B', 'C', 'D', 'E'], missing = letters.filter(function (l) { return !H('cat_' + l); }), pairs = 0, i;
    for (i = 0; i < 5; i++) if (H('cat_' + letters[i]) && H('cat_' + letters[i + 1]) && W('cat_' + letters[i]) < W('cat_' + letters[i + 1])) pairs++;
    var seq = pairs * 2;
    if (pairs < 5) need('order');
    if (missing.length) notes.push('Primary survey steps not assessed: ' + missing.join(', ') + '.');
    else if (pairs < 5) notes.push('The primary survey was assessed out of order.');
    if (q.stop.ok) seq += 6; else { need('stop'); if (q.stop.note) notes.push(q.stop.note); }
    q.reassess.forEach(function (ok) { if (ok) seq += 2; });
    if (q.reassess.some(function (ok) { return !ok; })) need('reassess');
    var primaryDone = Math.max.apply(null, [q.treated].concat(letters.map(function (l) { return W('cat_' + l); })));
    if (H('cat_2') && W('cat_2') < primaryDone) {
      seq = Math.max(0, seq - 3); need('early2');
      notes.push('The secondary survey was started at ' + K.fmt(W('cat_2')) + ', before the primary survey was complete and the life threat treated.');
    }

    var sec = H('sample') ? 3 : 0, missed = [];
    q.regions.forEach(function (r) { if (H(r[0])) sec += 12 / q.regions.length; else missed.push(r[1]); });
    if (!H('sample')) missed.push('SAMPLE history');
    if (missed.length) { need('secondary'); notes.push('Secondary survey not done: ' + missed.join(', ') + '.'); }

    var adj = 0; q.adjuncts.forEach(function (a) { if (a[0]) adj += a[1]; else need(a[2]); });
    var qs = 0; Object.keys(q.questions).forEach(function (k) { if (G.answers[k] && G.answers[k].correct) qs += q.questions[k]; });

    var harmPts = 0;
    G.harms.forEach(function (h) {
      harmPts += h.pts;
      if (!q.harm[h.id] && !HARM[h.id]) throw new Error(C.id + ': no teaching text for harm ' + h.id);
      teach.push({ key: 'harm_' + h.id, harm: true, title: 'Harmful: ' + h.text.charAt(0).toLowerCase() + h.text.slice(1) + ' (\u2212' + h.pts + ')', text: q.harm[h.id] || HARM[h.id] });
    });

    var total = Math.max(0, Math.min(100, Math.round(crit + seq + sec + adj + qs - harmPts)));
    var grade = total >= 90 ? 'A' : total >= 80 ? 'B' : total >= 70 ? 'C' : total >= 60 ? 'D' : 'F', capped = false;
    if (H('arrest') && /[ABC]/.test(grade)) { grade = 'D'; capped = true; }

    // the points for the room are the case's own lessons; what was missed is listed above them and is not repeated
    var pri = ['arrest'].concat(q.priority, EXTRA_ORDER), top3 = q.core.slice(0, 3);
    function rank(t) { var n = pri.indexOf(t.key); return t.harm ? -1 : n < 0 ? 99 : n; }
    teach.sort(function (a, b) { return rank(a) - rank(b); });

    return {
      total: total, grade: grade, capped: capped, harmPts: harmPts,
      outcome: q.outcome + (capped ? ' An arrest caps the grade at D.' : ''),
      parts: [
        { name: 'Critical actions', max: 45, pts: r1(crit) }, { name: 'Sequence', max: 20, pts: r1(seq) },
        { name: 'Secondary survey', max: 15, pts: r1(sec) }, { name: 'Adjuncts and disposition', max: 10, pts: r1(adj) },
        { name: 'Questions', max: 10, pts: r1(qs) }
      ],
      timeline: timeline, notes: notes, teach: teach.slice(0, 7), missed: teach, top3: top3
    };
  };
  var HARM = {
    epi: 'A vasopressor treats low vascular tone. Find out why the child is unstable and treat that first.',
    needle: 'Decompress a chest for a tension pneumothorax diagnosed on examination. Equal breath sounds and a midline trachea rule it out here.',
    finger: 'A thoracostomy is for a tension pneumothorax or a hemothorax. The chest examination was normal.',
    chest_tube: 'A chest tube needs a pneumothorax or hemothorax. The chest examination was normal.',
    cric: 'A needle cricothyroidotomy is the rescue when a child under 12 can be neither intubated nor ventilated. While the airway can be reached from above, use a tube.'
  };
  K.HARM = HARM;
  return K;
};
