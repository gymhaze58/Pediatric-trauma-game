/* PatientAnim: plays the patient's sprite-sheet animation and decides when he moves.
 *
 * Two halves:
 *   - the MODEL: a small seeded simulation (fixed 1/120 s steps) of breathing, eyelids, head turns and
 *     limb movements. It knows nothing about the case, only the state it is fed (setState) and the
 *     events it is told about (trigger).
 *   - the PLAYER: one <canvas> per animated layer. Inside each channel's rectangle the layer's pixels are
 *     replaced by the current frame of the sprite sheet, and only when that frame changes.
 *
 * The file format is described in spec/ANIM_SPEC.md; window.ANIM (js/anim_manifest.js) is generated
 * from assets/anim/anim.json by tools/make_anim_manifest.py. Behaviour is tuned in LEVELS below.
 *
 *   var a = new PatientAnim(sceneEl, window.ANIM, { seed: 1 });
 *   a.hasLayer('patient_clothed.png')         does any channel animate this layer?
 *   a.addLayer('patient_clothed.png', url)    make its canvas (added to sceneEl)
 *   a.setLayers({ 'patient_clothed.png': true })   which layers are shown now
 *   a.setState({ rr: 28, depth: 0.6, level: 'alert', breathing: true, agonal: false })
 *   a.trigger('voice' | 'pain' | 'calm')
 *   a.advance(seconds)                        run the model and redraw
 *   a.setVariant('breath', 'breath_sym')      use another set of sheets for a channel (null = the normal one)
 *   a.snapshot()                              what he is doing now, and counts so far
 */
(function () {
  'use strict';

  var DT = 1 / 120;            // model step, s
  var BLEND_STEPS = 16;        // cross-fades are rounded to this many steps, so nothing is redrawn needlessly
  var VARIANT_S = 1.5;         // cross-fade when a channel changes to another set of sheets
  var FADE_S = 0.4;            // a layer that is switched off keeps moving while CSS fades it out

  /* ---------------------------------------------------------------- behaviour per level of consciousness
   * Lid positions: 0 open, 1 half closed, 2 closed. Ranges are [min, max] and drawn at random.
   *   depth      breath depth used when the state does not give one (0..1 of the inhale clip)
   *   lid        resting lid position;  lidRate: how fast the lids drift there, lid positions per second
   *   blink      seconds between blinks;  blinkDur: length of one blink, s
   *   opens      now and then the eyes open to `lid` for `hold` seconds, every `every` seconds
   *   head       seconds between head turns;  headSpan: share of the full range used;  headSpeed: deg/s
   *   headHold   seconds he keeps looking that way before turning back
   *   home       where the head rests: 0 = the static pose, 1 = rolled fully to one side
   *   limb       seconds between limb movements;  part: share of the clip played;  small: hands and feet only
   *   limbHold   seconds the limb stays there;  limbSpeed: 1 = 24 frames per second
   *   voice      response to being spoken to: eyes to `lid` for `hold` s after `delay` s, head turns if `head`
   *   pain       size of the response to pain (0 = none)
   */
  var LEVELS = {
    alert: {
      depth: 0.6, lid: 0, lidRate: 6, blink: [2, 6], blinkDur: 0.2, opens: null,
      head: [8, 18], headSpan: 1, headSpeed: 55, headHold: [1.5, 4], home: 0,
      limb: [6, 14], part: [1, 1], small: false, limbHold: [0.5, 2], limbSpeed: 1,
      voice: { lid: 0, hold: [2.5, 4.5], delay: 0.15, head: true }, pain: 1
    },
    drowsy: {
      depth: 0.6, lid: 1, lidRate: 0.8, blink: [4, 9], blinkDur: 0.7, opens: { every: [12, 25], lid: 0, hold: [0.6, 1.6] },
      head: [20, 45], headSpan: 0.6, headSpeed: 22, headHold: [2, 5], home: 0,
      limb: [15, 30], part: [0.4, 0.6], small: false, limbHold: [0.3, 1], limbSpeed: 0.6,
      voice: { lid: 0, hold: [2, 3.5], delay: 0.6, head: true }, pain: 0.6
    },
    obtunded: {
      depth: 0.5, lid: 2, lidRate: 0.6, blink: null, blinkDur: 0.7, opens: { every: [25, 50], lid: 1, hold: [1.5, 3] },
      head: null, headSpan: 0, headSpeed: 9, headHold: null, home: 0.6,
      limb: [25, 50], part: [0.25, 0.25], small: true, limbHold: [0.05, 0.25], limbSpeed: 0.8,
      voice: { lid: 1, hold: [1.2, 2.2], delay: 0.8, head: false }, pain: 0.35
    },
    unresponsive: {
      depth: 0.35, lid: 2, lidRate: 0.5, blink: null, blinkDur: 0.7, opens: null,
      head: null, headSpan: 0, headSpeed: 8, headHold: null, home: 0.9,
      limb: null, part: null, small: true, limbHold: null, limbSpeed: 1,
      voice: null, pain: 0
    },
    sedated: {                 // anaesthetised for intubation: eyes closed, head straight, no movement
      depth: 0.6, lid: 2, lidRate: 3, blink: null, blinkDur: 0.7, opens: null,
      head: null, headSpan: 0, headSpeed: 20, headHold: null, home: 0,
      limb: null, part: null, small: true, limbHold: null, limbSpeed: 1,
      voice: null, pain: 0
    }
  };
  var DEFAULTS = {
    levels: LEVELS,
    depthJitter: 0.12,         // breath to breath variation in depth
    calmSeconds: 90,           // how long 'calm' lasts
    calmFactor: 2,             // while calm, head and limb movements are this much rarer
    headLimit: {},             // layer name -> share of the head's range allowed while that layer is shown
    gcsLevels: [[14, 'alert'], [12, 'drowsy'], [9, 'obtunded'], [0, 'unresponsive']],   // lowest GCS for each level
    cameraAngle: 0,            // head angle (as in the channel's `angles`) at which he looks at the camera
    smallMoves: /hand|finger|foot|feet|toe|twitch/i,   // channels or clips that count as "hands and feet"
    painOnly: /pain|posture/i,         // clips kept for the response to pain
    path: 'assets/anim/'
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function smooth(u) { return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); }
  function merge(a, b) {       // a deep copy of a with b's values on top; arrays and patterns are replaced whole
    var o = {}, k;
    for (k in a) o[k] = a[k];
    for (k in b || {}) {
      var plain = b[k] && a[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && !(b[k] instanceof RegExp);
      o[k] = plain ? merge(a[k], b[k]) : b[k];
    }
    return o;
  }
  function baseName(file) { return file.replace(/\.[a-z0-9]+$/i, ''); }

  /* ------------------------------------------------------------------ reading the manifest */
  function readChannel(name, c) {
    var r = c.rect, g = c.grid, bad = null;
    if (!r || r.length !== 4) bad = 'rect';
    else if (!g || g.length !== 2 || !(g[0] * g[1] >= c.count)) bad = 'grid';
    else if (!(c.count > 0)) bad = 'count';
    var ch = {
      name: name, kind: 'limb', x: bad ? 0 : r[0], y: bad ? 0 : r[1], w: bad ? 0 : r[2], h: bad ? 0 : r[3],
      cols: bad ? 1 : g[0], count: c.count, rest: c.rest || 0, sheets: c.sheets || {}, blockedBy: c.blockedBy || [],
      clips: [], cells: null, key: '', atRest: true, group: c.variantOf || name
    };
    Object.keys(c.clips || {}).forEach(function (k) {
      var clip = c.clips[k], frames = Array.isArray(clip) ? clip : clip && clip.frames;
      if (!frames || frames.length < 2) return;
      if (frames.some(function (f) { return !(f >= 0 && f < c.count); })) { bad = bad || 'clip ' + k; return; }
      ch.clips.push({ name: k, frames: frames, channel: ch, blockedBy: ch.blockedBy.concat(clip.blockedBy || []) });
    });
    if (c.poses || c.lids) {
      ch.kind = 'head';
      ch.lids = c.lids || 1;
      ch.poses = c.poses || Math.floor(c.count / ch.lids);
      ch.restPose = c.restPose != null ? c.restPose : Math.floor(ch.rest / ch.lids);
      ch.angles = c.angles && c.angles.length === ch.poses ? c.angles : null;
      if (ch.poses * ch.lids > c.count) bad = bad || 'poses x lids';
    } else if (name === 'breath' || c.variantOf === 'breath' || (c.clips && c.clips.inhale)) {
      ch.kind = 'breath';
      if (!ch.clips.length) bad = bad || 'inhale clip';
    }
    if (bad) { console.warn('Animation channel "' + name + '" is ignored: bad ' + bad); return null; }
    setCells(ch, [[ch.rest, 1]]);
    return ch;
  }
  /* What a channel shows now: a list of [frame, weight], weights adding up to 1. */
  function setCells(ch, cells) {
    ch.cells = cells;
    ch.key = cells.map(function (c) { return c[0] + '*' + c[1]; }).join('+');
    ch.atRest = cells.length === 1 && cells[0][0] === ch.rest;
  }
  function crisp(pos) {        // spend less time half-way between two poses, where hair and lashes would show double
    var i = Math.floor(pos); return i + smooth((pos - i - 0.2) / 0.6);
  }
  function between(pos) {      // split a fractional position into its two neighbours, rounded to BLEND_STEPS
    var q = Math.round(pos * BLEND_STEPS) / BLEND_STEPS, i = Math.floor(q);
    return [i, q - i];
  }

  /* ------------------------------------------------------------------------- constructor */
  function PatientAnim(el, anim, opts) {
    var self = this;
    opts = opts || {};
    this.el = el || null;
    this.p = merge(DEFAULTS, opts);
    this.channels = [];
    var defs = (anim && anim.channels) || {};
    Object.keys(defs).forEach(function (k) { var ch = readChannel(k, defs[k]); if (ch) self.channels.push(ch); });
    this.breathCh = this.channels.filter(function (c) { return c.kind === 'breath'; });
    this.headCh = this.channels.filter(function (c) { return c.kind === 'head'; })[0] || null;
    this.limbClips = [];
    this.channels.forEach(function (c) { if (c.kind === 'limb') self.limbClips = self.limbClips.concat(c.clips); });

    this.variant = {};         // channel group -> { now, was, u }: which set of sheets is shown
    this.channels.forEach(function (c) { if (c.group === c.name) self.variant[c.name] = { now: c.name, was: null, u: 1 }; });

    this.layers = {};          // file -> { canvas, g, ready, on, drawn }
    this.shown = {};           // layer base name -> true
    this.sheets = {};          // sheet file -> { pic } once loaded
    this.setSeed(opts.seed != null ? opts.seed : Math.floor(Math.random() * 4294967296));
  }

  var P = PatientAnim.prototype;

  /** Restart the model from the beginning with a given random seed. */
  P.setSeed = function (seed) {
    this.rng = seed >>> 0;
    this.n = 0; this.t = 0; this.carry = 0;
    this.s = { rr: 20, depth: null, level: 'alert', breathing: true, agonal: false };
    this.L = this.p.levels.alert;
    this.counts = { breaths: 0, gasps: 0, blinks: 0, opens: 0, heads: 0, limbs: 0, clips: {} };
    this.calmUntil = -1;
    // breathing: pos is the chest position, 0 = end of expiration, 1 = end of the deepest inspiration
    this.br = { phase: 0, amp: 0, pos: 0, active: false, gasp: false, gt: 0, gapEnd: 0, out: 0 };
    this.drive = null;
    // eyelids
    this.lid = 0; this.blinkAt = -1; this.blinkLen = 0.2;
    this.wake = null;          // { from, until, lid }: eyes opened for a while
    this.squeezeUntil = -1;
    // head
    this.home = this.headCh ? this.headCh.restPose : 0;
    this.headPos = this.home;
    this.turn = null; this.turnBack = null; this.headDue = null;
    // limbs
    this.limb = null; this.limbNext = null; this.lastClip = null;
    this.due = {};
    this._schedule();
    this._pose();
    this._draw();
  };

  P._rand = function () {      // mulberry32
    var a = this.rng = (this.rng + 0x6D2B79F5) >>> 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  P._pick = function (range) { return range[0] + this._rand() * (range[1] - range[0]); };

  /* --------------------------------------------------------------------------- inputs */
  /** GCS to level name: 14-15 alert, 12-13 drowsy, 9-11 obtunded, 8 or less unresponsive. */
  PatientAnim.levelFromGcs = function (g) { return g >= 14 ? 'alert' : g >= 12 ? 'drowsy' : g >= 9 ? 'obtunded' : 'unresponsive'; };

  /** The level for a GCS by this patient's own table (option gcsLevels). */
  P.levelFor = function (g) {
    var list = this.p.gcsLevels, i;
    for (i = 0; i < list.length; i++) if (g >= list[i][0]) return list[i][1];
    return list[list.length - 1][1];
  };
  /** Breathe in step with something else, such as the monitor's Resp trace: its position now, 0 to 1, or null for his own rhythm. */
  P.setDrive = function (pos) { this.drive = pos; };

  /** Show another set of sheets for a channel: the name of a channel with variantOf, or null for the normal one. */
  P.setVariant = function (group, name) {
    var v = this.variant[group]; name = name || group;
    if (!v || v.now === name || !this.channels.some(function (c) { return c.name === name && c.group === group; })) return;
    v.was = v.now; v.now = name; v.u = 0;
  };

  /** Feed the current physiology. Any subset of { rr, depth, level, breathing, agonal }. */
  P.setState = function (st) {
    var k, s = this.s, before = s.level;
    for (k in st) if (k in s && st[k] !== undefined) s[k] = st[k];
    if (!this.p.levels[s.level]) s.level = before;
    if (s.level !== before) this._levelChanged();
  };

  /** Something happens to him: 'voice', 'pain' or 'calm'. */
  P.trigger = function (kind) {
    var L = this.L;
    if (kind === 'calm') { this.calmUntil = this.t + this.p.calmSeconds; this._schedule(true); return; }
    if (!this.s.breathing) return;
    if (kind === 'voice' && L.voice) {
      var from = this.t + L.voice.delay;
      this.wake = { from: from, until: from + this._pick(L.voice.hold), lid: L.voice.lid };
      if (L.voice.head && this.headCh) this.headDue = { at: from, kind: 'voice' };
    }
    if (kind === 'pain') this._pain(L.pain * (this.t < this.calmUntil ? 0.5 : 1));
  };

  P._pain = function (gain) {
    if (gain <= 0) return;
    this.squeezeUntil = this.t + 0.35 + 0.5 * gain;
    this.wake = null;
    if (this.headCh) this.headDue = { at: this.t + 0.05, kind: 'pain', gain: gain };
    // a clip made for pain if there is one, otherwise any leg, hand or arm clip, played fast
    var re = this.p.painOnly, pool = this._available(), own = pool.filter(function (c) { return re.test(c.name) || re.test(c.channel.name); });
    if (own.length) pool = own;
    if (!pool.length) return;
    var clip = pool[Math.floor(this._rand() * pool.length)];
    // posturing takes all limbs at once: the posture clips of the other channels run along with this one
    var also = !/posture/i.test(clip.name) ? [] : own.filter(function (c) { return c.channel !== clip.channel && c.name === clip.name; });
    this.limbNext = { clip: clip, also: also, part: clamp(gain, 0.2, 1), hold: 0.15 + 0.35 * gain, speed: 1.2 + 0.8 * gain };
    if (this.limb) this._limbBack(0.2);
  };

  P._levelChanged = function () {
    this.L = this.p.levels[this.s.level];
    this._schedule();
    this.headDue = null;
    if (this.wake && this.wake.lid < this.L.lid && !this.L.voice) this.wake = null;
    var h = this.headCh;
    if (!h) return;
    // the head drifts to where it rests at this level: the middle, or rolled to the side it already favours
    var side = this.headPos > h.restPose + 0.5 ? 1 : this.headPos < h.restPose - 0.5 ? -1 : (this._rand() < 0.5 ? -1 : 1);
    var room = side > 0 ? h.poses - 1 - h.restPose : h.restPose;
    if (!room) { side = -side; room = side > 0 ? h.poses - 1 - h.restPose : h.restPose; }
    this.home = h.restPose + side * Math.round(this.L.home * room);
    if (this.home !== this.headPos) this._turn(this.home, Math.max(1.2, this._degrees(this.headPos, this.home) / this.L.headSpeed), null);
  };

  /* Draw the times of the next spontaneous events. */
  P._schedule = function (keepLids) {
    var L = this.L, d = this.due, slow = this.t < this.calmUntil ? this.p.calmFactor : 1;
    if (!keepLids) {
      d.blink = L.blink ? this.t + this._pick(L.blink) : Infinity;
      d.open = L.opens ? this.t + this._pick(L.opens.every) : Infinity;
    }
    d.head = L.head && this.headCh ? this.t + this._pick(L.head) * slow : Infinity;
    d.limb = L.limb ? this.t + this._pick(L.limb) * slow : Infinity;
  };

  /* -------------------------------------------------------------------------- the model */
  /** Run forward by `sec` seconds, then redraw (unless quiet). */
  P.advance = function (sec, quiet) {
    this.carry += sec;
    var steps = Math.floor(this.carry / DT + 1e-6);
    this.carry -= steps * DT;
    for (var i = 0; i < steps; i++) this._step();
    if (!quiet) this.render();
  };
  P.render = function () { this._pose(); this._draw(); };

  P._step = function () {
    this.n++; this.t = this.n * DT;
    this._stepBreath();
    for (var g in this.variant) { var v = this.variant[g]; if (v.u < 1) v.u = Math.min(1, v.u + DT / VARIANT_S); }
    this.br.out += clamp(this.br.pos - this.br.out, -5 * DT, 5 * DT);      // never jumps, even when the rhythm changes hands
    this._stepLids();
    this._stepHead();
    this._stepLimb();
  };

  /* --- breathing --- */
  P._stepBreath = function () {
    var b = this.br, s = this.s, e;
    if (!s.breathing || (!(s.rr > 0) && !s.agonal)) {          // breathes out and stays still
      b.active = b.gasp = false; b.phase = 0; b.gapEnd = 0;
      b.pos = Math.max(0, b.pos - (b.pos * 3 + 0.03) * DT);
      return;
    }
    if (b.gasp) {                                              // agonal: a quick deep gasp, then a long pause
      b.gt += DT;
      e = b.gt < 0.5 ? smooth(b.gt / 0.5) : 1 - smooth((b.gt - 0.5) / 1.1);
      b.pos = b.amp * e;
      if (b.gt >= 1.6) { b.gasp = false; b.pos = 0; }
      return;
    }
    if (this.drive != null && !s.agonal) {                     // in step with the monitor
      if (!b.active || (b.low && this.drive > 0.1)) this._newBreath();
      b.low = this.drive < 0.05;
      b.phase = this.drive > (b.last || 0) ? 0.2 : 0.6; b.last = this.drive;
      b.pos = clamp((s.depth != null ? s.depth : this.L.depth) * this.drive, 0, 1);
      return;
    }
    if (!b.active) {
      if (b.pos > 0) { b.pos = Math.max(0, b.pos - (b.pos * 3 + 0.03) * DT); return; }
      if (s.agonal) {
        if (this.t < b.gapEnd) return;
        b.gasp = true; b.gt = 0; b.amp = 0.9 + 0.1 * this._rand();
        b.gapEnd = this.t + clamp(60 / Math.max(1, s.rr), 3, 8) * (0.85 + 0.3 * this._rand());
        this.counts.gasps++;
        return;
      }
      this._newBreath();
    }
    b.phase += s.rr / 60 * DT;
    if (b.phase >= 1) {
      b.phase -= 1;
      if (s.agonal) { b.active = false; b.pos = 0; b.phase = 0; b.gapEnd = this.t + 1; return; }
      this._newBreath();
    }
    // 40 % in, 60 % out; at very slow rates the breath keeps a normal length and a pause follows it
    var T = 60 / s.rr, ti = Math.min(0.4 * T, 1.6), te = Math.min(0.6 * T, 2.4), x = b.phase * T;
    if (x < ti) e = 0.5 - 0.5 * Math.cos(Math.PI * x / ti);
    else if (x < ti + te) e = 0.5 + 0.5 * Math.cos(Math.PI * Math.pow((x - ti) / te, 0.8));
    else e = 0;
    b.pos = b.amp * e;
  };
  P._newBreath = function () {
    var b = this.br, d = this.s.depth != null ? this.s.depth : this.L.depth;
    b.active = true;
    b.amp = clamp(d * (1 + this.p.depthJitter * (2 * this._rand() - 1)), 0, 1);
    this.counts.breaths++;
  };

  /* --- eyelids --- */
  P._stepLids = function () {
    var L = this.L, w = this.wake, t = this.t, goal = L.lid, rate = L.lidRate;
    if (!this.s.breathing) { goal = 2; rate = 1; w = this.wake = null; this.blinkAt = -1; }
    if (w && t > w.until) w = this.wake = null;
    if (w && t >= w.from) { goal = Math.min(goal, w.lid); rate = Math.max(1.5, L.lidRate * 3); }
    if (t < this.squeezeUntil) { goal = 2; rate = 16; }
    else if (goal < this.lid) rate = Math.max(rate, 1.5);
    this.lid = this.lid < goal ? Math.min(goal, this.lid + rate * DT) : Math.max(goal, this.lid - rate * DT);

    if (!this.s.breathing) return;
    if (t >= this.due.open) {
      this.due.open = t + this._pick(L.opens.every);
      if (!w) { this.wake = { from: t, until: t + 0.5 + this._pick(L.opens.hold), lid: L.opens.lid }; this.counts.opens++; }
    }
    if (t >= this.due.blink) {
      this.due.blink = t + this._pick(L.blink);
      if (this.lid < 1.5) this._blink();
    }
    if (this.blinkAt >= 0 && t - this.blinkAt > this.blinkLen) this.blinkAt = -1;
  };
  P._blink = function () { this.blinkAt = this.t; this.blinkLen = this.L.blinkDur; this.counts.blinks++; };
  P._lidNow = function () {
    if (this.blinkAt < 0) return this.lid;
    var u = (this.t - this.blinkAt) / this.blinkLen;           // shut by 40 %, closed to 60 %, open again at the end
    var shut = u < 0.4 ? u / 0.4 : u < 0.6 ? 1 : Math.max(0, (1 - u) / 0.4);
    return this.lid + (2 - this.lid) * shut;
  };

  /* --- head --- */
  P._degrees = function (a, b) {
    var h = this.headCh;
    if (!h.angles) return Math.abs(a - b) * 3;
    function at(p) { var i = clamp(Math.floor(p), 0, h.poses - 1), j = Math.min(h.poses - 1, i + 1); return h.angles[i] + (h.angles[j] - h.angles[i]) * (p - i); }
    return Math.abs(at(a) - at(b));
  };
  P._cameraPose = function () {
    var h = this.headCh, i, best = h.restPose;
    if (!h.angles) return best;
    for (i = 0; i < h.poses; i++) if (Math.abs(h.angles[i] - this.p.cameraAngle) < Math.abs(h.angles[best] - this.p.cameraAngle)) best = i;
    return best;
  };
  P._headRange = function () {  // the poses allowed now: some equipment only sits well over part of the range
    var h = this.headCh, share = 1, k;
    for (k in this.p.headLimit) if (this.shown[k]) share = Math.min(share, this.p.headLimit[k]);
    return [Math.ceil(h.restPose * (1 - share)), Math.floor(h.restPose + share * (h.poses - 1 - h.restPose))];
  };
  P._turn = function (to, dur, back) {
    var r = this._headRange();
    to = clamp(Math.round(to), r[0], r[1]);
    this.turn = { from: this.headPos, to: to, t: 0, dur: Math.max(0.15, dur) };
    this.turnBack = back;      // { hold, to, dur } or null
  };
  P._stepHead = function () {
    var h = this.headCh, L = this.L, t = this.t, m = this.turn, to, i;
    if (!h) return;
    if (!this.s.breathing) this.headDue = null;
    if (m) {
      m.t += DT;
      this.headPos = m.from + (m.to - m.from) * smooth(m.t / m.dur);
      if (m.t >= m.dur) { this.headPos = m.to; this.turn = null; }
    } else if (this.turnBack) {
      this.turnBack.hold -= DT;
      if (this.turnBack.hold <= 0) this._turn(this.turnBack.to, this.turnBack.dur, null);
    }
    var due = this.headDue, range = this._headRange();
    if (!this.turn && (this.headPos < range[0] || this.headPos > range[1])) this._turn(this.headPos, 0.8, this.turnBack);
    if (due && t >= due.at) {
      this.headDue = null;
      if (due.kind === 'pain') {
        var jerk = Math.max(1, Math.round((h.poses - 1) * 0.22 * due.gain)), dir = this._rand() < 0.5 ? -1 : 1;
        to = this.headPos + dir * jerk;
        if (to < 0 || to > h.poses - 1) to = this.headPos - dir * jerk;
        this._turn(to, 0.2, { hold: 0.35, to: this.home, dur: 0.8 });
      } else {
        to = this._cameraPose();
        if (Math.abs(this.headPos - to) < 1) to += this._rand() < 0.5 ? -1 : 1;    // already facing us: a small nod
        this._turn(to, 0.3 + this._degrees(this.headPos, to) / L.headSpeed, { hold: L.voice ? L.voice.hold[1] : 2, to: this.home, dur: 1 });
      }
      this.due.head = Math.max(this.due.head, t + 5);
      this.counts.heads++;
    }
    if (this.s.breathing && t >= this.due.head) {
      this.due.head = t + this._pick(L.head) * (t < this.calmUntil ? this.p.calmFactor : 1);
      if (this.turn || this.turnBack) return;
      var lo = Math.ceil(h.restPose - L.headSpan * h.restPose), hi = Math.floor(h.restPose + L.headSpan * (h.poses - 1 - h.restPose)), poses = [];
      for (i = lo; i <= hi; i++) if (Math.abs(i - this.headPos) >= Math.min(2, (hi - lo) / 2)) { if (i >= range[0] && i <= range[1]) poses.push(i); }
      if (!poses.length) return;
      to = poses[Math.floor(this._rand() * poses.length)];
      var dur = 0.3 + this._degrees(this.headPos, to) / L.headSpeed;
      this._turn(to, dur, { hold: this._pick(L.headHold), to: this.home, dur: dur * 1.2 });
      this.counts.heads++;
    }
  };

  /* --- limbs: one clip at a time (posturing: one clip in every channel, in step) --- */
  P._blocked = function (clip) {
    var shown = this.shown;
    return clip.blockedBy.some(function (l) { return shown[baseName(l)]; });
  };
  P._available = function () { var self = this; return this.limbClips.filter(function (c) { return !self._blocked(c); }); };
  P._limbStart = function (clip, part, hold, speed, also) {
    var end = clamp(Math.round(part * (clip.frames.length - 1)), 1, clip.frames.length - 1);
    var dur = Math.max(0.12, end / 24 / speed);
    this.limb = { clip: clip, also: also || [], end: end, pos: 0, phase: 'out', t: 0, dur: dur, hold: hold, back: dur * 1.15, from: end };
    this.lastClip = clip;
    this.counts.limbs++;
    var id = clip.channel.name + '.' + clip.name;
    this.counts.clips[id] = (this.counts.clips[id] || 0) + 1;
  };
  P._limbBack = function (dur) {
    var m = this.limb;
    if (m.phase === 'back' && m.dur - m.t <= dur) return;
    m.phase = 'back'; m.t = 0; m.dur = dur; m.from = m.pos;
  };
  P._stepLimb = function () {
    var m = this.limb, L = this.L, t = this.t, u;
    if (m && (this._blocked(m.clip) || m.also.some(this._blocked, this))) this._limbBack(0.25);      // the blanket went on: back to rest under it, quickly
    if (m) {
      m.t += DT; u = Math.min(1, m.t / m.dur);
      if (m.phase === 'out') { m.pos = m.end * (0.5 * u + 0.5 * smooth(u)); if (u >= 1) { m.phase = 'hold'; m.t = 0; m.dur = Math.max(DT, m.hold); m.pos = m.end; } }
      else if (m.phase === 'hold') { if (u >= 1) this._limbBack(m.back); }
      else { m.pos = m.from * (1 - (0.5 * u + 0.5 * smooth(u))); if (u >= 1) this.limb = null; }
      if (this.limb) return;
    }
    if (!this.s.breathing || L.pain <= 0) this.limbNext = null;
    if (this.limbNext) {
      var q = this.limbNext; this.limbNext = null;
      this.due.limb = Math.max(this.due.limb, t + 4);
      if (!this._blocked(q.clip)) this._limbStart(q.clip, q.part, q.hold, q.speed, q.also.filter(function (c) { return !this._blocked(c); }, this));
      return;
    }
    if (!this.s.breathing || t < this.due.limb) return;
    this.due.limb = t + this._pick(L.limb) * (t < this.calmUntil ? this.p.calmFactor : 1);
    var p = this.p, last = this.lastClip, pool = this._available().filter(function (c) { return !p.painOnly.test(c.name) && !p.painOnly.test(c.channel.name); });
    if (L.small) {
      pool = pool.filter(function (c) { return p.smallMoves.test(c.name) || p.smallMoves.test(c.channel.name); });
    }
    if (pool.length > 1) pool = pool.filter(function (c) { return c !== last; });
    if (!pool.length) return;
    this._limbStart(pool[Math.floor(this._rand() * pool.length)], this._pick(L.part), this._pick(L.limbHold), L.limbSpeed);
  };

  /* --- model to frames --- */
  P._pose = function () {
    var self = this;
    this.channels.forEach(function (ch) {
      var a, b, f, n, cells;
      if (ch.kind === 'breath') {
        f = ch.clips[0].frames; n = f.length - 1;
        a = between(self.br.out * n);
        cells = a[1] ? [[f[a[0]], 1 - a[1]], [f[a[0] + 1], a[1]]] : [[f[a[0]], 1]];
      } else if (ch.kind === 'head') {
        a = between(crisp(clamp(self.headPos, 0, ch.poses - 1)));
        b = between(clamp(self._lidNow(), 0, ch.lids - 1));
        cells = [];
        [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (c) {
          var w = (c[0] ? a[1] : 1 - a[1]) * (c[1] ? b[1] : 1 - b[1]);
          if (w > 0) cells.push([(a[0] + c[0]) * ch.lids + b[0] + c[1], w]);
        });
      } else {
        var m = self.limb, clip = !m ? null : m.clip.channel === ch ? m.clip : m.also.filter(function (c) { return c.channel === ch; })[0];
        if (!clip) cells = [[ch.rest, 1]];
        else {
          f = clip.frames; a = between(m.pos / (m.clip.frames.length - 1) * (f.length - 1));
          cells = a[1] ? [[f[a[0]], 1 - a[1]], [f[a[0] + 1], a[1]]] : [[f[a[0]], 1]];
        }
      }
      setCells(ch, cells);
    });
  };

  /** What he is doing now. Positions are fractional while a cross-fade is running. */
  P.snapshot = function () {
    var frames = {}, m = this.limb;
    this._pose();
    this.channels.forEach(function (c) { frames[c.name] = c.cells; });
    return {
      t: this.t, level: this.s.level, breathing: this.s.breathing, rr: this.s.rr,
      breath: this.br.out, gasping: this.br.gasp, lid: this._lidNow(), head: this.headPos, headMoving: !!this.turn,
      limb: m ? { channel: m.clip.channel.name, clip: m.clip.name, pos: m.pos, end: m.end, phase: m.phase } : null,
      frames: frames, counts: JSON.parse(JSON.stringify(this.counts))
    };
  };

  /* ------------------------------------------------------------------------- the player */
  P.hasLayer = function (file) {
    var name = baseName(file);
    return this.channels.some(function (c) { return !!c.sheets[name]; });
  };

  /** Create the canvas for one layer. src = the static picture. */
  P.addLayer = function (file, src) {
    var self = this, cv = document.createElement('canvas'), name = baseName(file);
    cv.width = 1920; cv.height = 1080;
    var L = this.layers[file] = { file: file, name: name, src: src, canvas: cv, g: cv.getContext('2d'), ready: false, on: false, offAt: -1, chans: [], drawn: {} };
    L.g.imageSmoothingEnabled = false;                         // sheet cells are copied 1:1
    this.channels.forEach(function (c) {
      if (c.sheets[name]) L.chans.push({ ch: c, sheet: self._sheet(c, c.sheets[name]) });
    });
    this._base(L);
    // the browser may drop canvas contents if the graphics driver resets
    cv.addEventListener('contextlost', function () { L.ready = false; });
    cv.addEventListener('contextrestored', function () { self._base(L); });
    if (this.el) this.el.appendChild(cv);
    return cv;
  };
  P._base = function (L) {
    var self = this, img = new Image();
    img.onload = function () {
      L.g.imageSmoothingEnabled = false;
      L.g.clearRect(0, 0, 1920, 1080);
      L.g.drawImage(img, 0, 0, 1920, 1080);
      L.ready = true;
      self._trim(L, img);
      L.drawn = {};
      self._drawLayer(L);
    };
    img.onerror = function () { console.warn('Layer picture did not load: ' + L.src); };
    img.src = L.src;
  };
  /* Clip the canvas element to the part that has a picture in it. Nothing visible changes, but the browser
     then runs the CSS filters (pallor, pulsing blood) on that part only, which matters without a fast GPU. */
  P._trim = function (L, img) {
    var cv = document.createElement('canvas'), g, d, x, y, i, x0 = 1920, y0 = 1080, x1 = 0, y1 = 0;
    cv.width = 1920; cv.height = 1080;
    g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 1920, 1080);
    try { d = g.getImageData(0, 0, 1920, 1080).data; } catch (e) { return; }      // page opened from a file: no clipping
    for (y = 0, i = 3; y < 1080; y++) for (x = 0; x < 1920; x++, i += 4) if (d[i]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    L.chans.forEach(function (q) {
      var c = q.ch;
      x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.w); y1 = Math.max(y1, c.y + c.h);
    });
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(1920, x1 + 3); y1 = Math.min(1080, y1 + 3);
    if (x1 > x0 && y1 > y0) L.canvas.style.clipPath = 'inset(' + y0 + 'px ' + (1920 - x1) + 'px ' + (1080 - y1) + 'px ' + x0 + 'px)';
    cv.width = 0;
  };
  P._sheet = function (ch, file) {
    var self = this, s = this.sheets[file];
    if (s) return s;
    s = this.sheets[file] = { file: file, pic: null, w: 0, h: 0, failed: false };
    var img = new Image();
    function ready(pic) { s.pic = pic; self._draw(); }
    img.onload = function () {
      s.w = img.naturalWidth; s.h = img.naturalHeight;
      if (s.w < ch.cols * ch.w || s.h < Math.ceil(ch.count / ch.cols) * ch.h) {
        s.failed = true; console.warn('Animation sheet ' + file + ' is smaller than its grid'); return;
      }
      // an ImageBitmap stays decoded, so the first frame drawn from a big sheet does not stutter
      if (window.createImageBitmap) window.createImageBitmap(img).then(ready, function () { ready(img); });
      else ready(img);
    };
    img.onerror = function () { s.failed = true; console.warn('Animation sheet did not load: ' + file); };
    img.src = this.p.path + file;
    return s;
  };

  /** Tell the player which layers are shown (map of file name -> true). Newly shown ones are drawn at once. */
  P.setLayers = function (want) {
    var self = this;
    this.shown = {};
    Object.keys(want).forEach(function (f) { if (want[f]) self.shown[baseName(f)] = true; });
    Object.keys(this.layers).forEach(function (f) {
      var L = self.layers[f], on = !!want[f];
      if (L.on && !on) L.offAt = self.t;
      L.on = on;
    });
    this.render();
  };

  P._draw = function () {
    for (var f in this.layers) {
      var L = this.layers[f];
      if (L.on || (L.offAt >= 0 && this.t - L.offAt < FADE_S)) this._drawLayer(L);
    }
  };
  /* Limb rectangles may overlap, so channels at rest are drawn first and the moving one last. */
  P._drawLayer = function (L) {
    if (!L.ready) return;
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < L.chans.length; i++) {
        var d = L.chans[i], list = this._sources(L, d);
        if (!list || d.ch.atRest !== (pass === 0)) continue;
        var key = list.map(function (q) { return q.d.ch.name + ':' + q.w + ':' + q.key; }).join('/');
        if (L.drawn[d.ch.group] === key) continue;
        if (list.some(function (q) { return !q.d.sheet.pic; })) continue;
        this._drawCells(L.g, d.ch, list);
        L.drawn[d.ch.group] = key;
      }
    }
  };
  /* What to draw for a channel on this layer: its own sheet, or a mix of two while the variant changes.
     A layer with no sheet for the current variant keeps the rest frame of the normal one. */
  P._sources = function (L, d) {
    var v = this.variant[d.ch.group];
    function on(name) { return L.chans.filter(function (q) { return q.ch.name === name; })[0]; }
    function src(name, w) {
      var q = on(name), base = q || on(d.ch.group);
      return base && { d: base, w: w, cells: q ? q.ch.cells : [[base.ch.rest, 1]], key: q ? q.ch.key : base.ch.rest + '*1' };
    }
    if (!v) return [{ d: d, w: 1, cells: d.ch.cells, key: d.ch.key }];
    var first = L.chans.filter(function (q) { return q.ch.group === d.ch.group; })[0];
    if (first !== d) return null;                              // one entry per group does the drawing
    var u = Math.round(smooth(v.u) * BLEND_STEPS) / BLEND_STEPS;
    var a = src(v.now, u), b = u < 1 && v.was ? src(v.was, 1 - u) : null;
    if (!b || !a) { a = a || b; if (a) a.w = 1; return a ? [a] : null; }
    return u > 0 ? [b, a] : (b.w = 1, [b]);
  };
  P._drawCells = function (g, ch, list) {
    g.clearRect(ch.x, ch.y, ch.w, ch.h);
    var n = 0;
    list.forEach(function (q) {
      q.cells.forEach(function (c) {
        var f = c[0], k = q.d.ch;
        g.globalAlpha = c[1] * q.w;
        if (n++ === 1) g.globalCompositeOperation = 'lighter';
        g.drawImage(q.d.sheet.pic, (f % k.cols) * k.w, Math.floor(f / k.cols) * k.h, k.w, k.h, k.x, k.y, k.w, k.h);
      });
    });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };

  /** Size of what is held in memory, for tests and the console. */
  P.memory = function () {
    var n = Object.keys(this.layers).length, px = 0, loaded = 0, all = Object.keys(this.sheets), self = this;
    all.forEach(function (f) { var s = self.sheets[f]; if (s.pic) { loaded++; px += s.w * s.h; } });
    return { canvases: n, canvasMB: Math.round(n * 1920 * 1080 * 4 / 1048576), sheets: all.length, sheetsLoaded: loaded, sheetMB: Math.round(px * 4 / 1048576) };
  };

  /** Let go of the pictures when another patient is loaded. */
  P.destroy = function () {
    var f;
    for (f in this.layers) this.layers[f].canvas.width = 0;
    for (f in this.sheets) { if (this.sheets[f].pic && this.sheets[f].pic.close) this.sheets[f].pic.close(); this.sheets[f].pic = null; }
    this.layers = {};
  };

  PatientAnim.LEVELS = LEVELS;
  window.PatientAnim = PatientAnim;
})();
