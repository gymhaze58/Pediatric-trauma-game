/*
 * TraumaMonitor - a simulated bedside patient monitor drawn on one <canvas>.
 *
 * Plain script, no dependencies, no network. Exposes window.TraumaMonitor.
 * API: see README.md.
 *
 * How the file is organised
 *   1. constants (colours, timings, alarm rules)
 *   2. small helpers
 *   3. AudioOut         - WebAudio synthesis: QRS beep, alarm pulses, cuff pump hum
 *   4. TraumaMonitor    - public API
 *                       - simulation (fixed 4 ms step driven by one clock, this.t)
 *                       - alarms
 *                       - layout and drawing
 *
 * Timing rule: NOTHING here uses wall-clock time except the requestAnimationFrame loop,
 * which converts elapsed real time into fixed simulation steps. Pausing stops the steps;
 * advance(s) runs the same steps without waiting (and without sound).
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ 1. constants

  const DT = 1 / 250;            // simulation step, s (250 Hz, a typical monitor ECG sample rate)
  const REF_W = 580, REF_H = 520; // the size all layout numbers are written for
  const PX_PER_SEC = 80;         // reference px per second of ECG: this is "25 mm/s"

  const COL = {
    bg: '#000000', rule: '#20262c', text: '#c9d1d8', dim: '#7f8a94',
    ecg: '#19f03c', spo2: '#22d7ff', nibp: '#ff8f9c', resp: '#ffe63b',
    co2: '#f4f4f4', temp: '#ffb765', paw: '#ffe63b', flow: '#b9a5ff',
    red: '#e8101c', yellow: '#ffe000', inop: '#7fe3ff', header: '#14202b'
  };

  const FONT = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif';

  // Cuff cycle timing, s
  const NIBP_INFLATE = 4.0, NIBP_DEFLATED = 11.4, NIBP_TOTAL = 12.0, NIBP_STEPS = 13;

  // Red ("***") alarm margins beyond the configured yellow ("**") limits
  const EXTREME = { hrLow: 10, hrHigh: 30, spo2Low: 7, sbpLow: 20 };
  const ALARM_HOLD = 2;          // an alarm ends after its cause has been absent this long, so a value on the limit does not chatter
  const ASYSTOLE_SEC = 4, VFIB_SEC = 3, APNEA_SEC = 20;

  const RHYTHMS = { sinus: 1, pea: 1, vfib: 1, asystole: 1 };

  // ------------------------------------------------------------------ 2. helpers

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const isNum = (v) => typeof v === 'number' && isFinite(v);

  /** Gaussian bump; s = standard deviation. Cheap early exit far from the centre. */
  function bump(x, centre, s) {
    const z = (x - centre) / s;
    return z > 4 || z < -4 ? 0 : Math.exp(-0.5 * z * z);
  }

  /** Gamma-shaped pulse with peak 1 at x = a; n sets how sharp it is. */
  function gammaPulse(x, a, n) {
    if (x <= 0) return 0;
    const r = x / a;
    return Math.exp(n * (Math.log(r) + 1 - r));
  }

  function mmss(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60), r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  // ------------------------------------------------------------------ 3. audio

  /**
   * All sounds are one-shot oscillators scheduled a few ms ahead, one per beat or alarm pulse.
   * Alarm bursts are emitted pulse by pulse from the simulation clock, so pausing the monitor
   * stops a burst in the middle instead of letting it play out.
   */
  class AudioOut {
    constructor(volume) {
      this.ctx = null;
      this.volume = volume;
      this.open = true;          // false while paused or muted
    }

    enable() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = this.ctx = new AC();
        this.master = ctx.createGain();
        this.master.gain.value = this.open ? this.volume : 0;
        // Gentle limiter so a beep landing on an alarm pulse cannot clip.
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.ratio.value = 6;
        this.master.connect(comp);
        comp.connect(ctx.destination);

        // Timbres. IEC 60601-1-8 asks for a fundamental plus at least four harmonics
        // in alarm pulses; the beep is close to a pure tone.
        const wave = (h) => ctx.createPeriodicWave(new Float32Array(h.length), new Float32Array(h));
        this.alarmWave = wave([0, 1, 0.55, 0.45, 0.3, 0.2, 0.1]);
        this.beepWave = wave([0, 1, 0.12, 0.06]);

        // Cuff pump: low buzz through a low-pass, gated by pump(true/false).
        this.pumpGain = ctx.createGain();
        this.pumpGain.gain.value = 0;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 260;
        this.pumpOsc = ctx.createOscillator();
        this.pumpOsc.type = 'sawtooth';
        this.pumpOsc.frequency.value = 74;
        this.pumpOsc.connect(lp);
        lp.connect(this.pumpGain);
        this.pumpGain.connect(this.master);
        this.pumpOsc.start();
        this.pumping = false;
      }
      if (this.ctx.state === 'suspended') {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    }

    get ready() { return !!this.ctx && this.ctx.state === 'running' && this.open; }

    setOpen(open) {
      this.open = open;
      this._applyGain();
    }

    setVolume(v) {
      this.volume = v;
      this._applyGain();
    }

    _applyGain() {
      if (this.ctx) this.master.gain.setTargetAtTime(this.open ? this.volume : 0, this.ctx.currentTime, 0.01);
    }

    /** One tone. `lateBy` = how long ago (s) the event happened within this animation frame. */
    tone(wave, freq, dur, level, attack, lateBy) {
      const ctx = this.ctx;
      const t0 = ctx.currentTime + Math.max(0.002, 0.03 - lateBy);
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.setPeriodicWave(wave);
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(level, t0 + attack);
      g.gain.setValueAtTime(level, t0 + dur - attack * 1.5);
      g.gain.linearRampToValueAtTime(0, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.onended = () => { osc.disconnect(); g.disconnect(); };
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    /**
     * QRS beep. Pitch follows the DISPLAYED saturation: half a semitone per percent,
     * 880 Hz at 100 %, 659 Hz at 90 %, 494 Hz at 80 %. With no SpO2 value the beep is a
     * short neutral tick, so it cannot be mistaken for a good saturation.
     */
    beat(spo2, lateBy) {
      if (!this.ready) return;
      if (spo2 === null) this.tone(this.beepWave, 523, 0.035, 0.22, 0.003, lateBy);
      else this.tone(this.beepWave, AudioOut.beepHz(spo2), 0.075, 0.32, 0.005, lateBy);
    }

    static beepHz(spo2) { return 880 * Math.pow(2, (clamp(spo2, 50, 100) - 100) / 24); }

    alarmPulse(level, lateBy) {
      if (!this.ready) return;
      if (level === 'red') this.tone(this.alarmWave, 784, 0.14, 0.3, 0.012, lateBy);
      else this.tone(this.alarmWave, 523, 0.2, 0.2, 0.022, lateBy);
    }

    pump(on) {
      if (!this.ctx || on === this.pumping) return;
      this.pumping = on;
      this.pumpGain.gain.setTargetAtTime(on ? 0.09 : 0, this.ctx.currentTime, 0.06);
    }

    destroy() {
      if (this.ctx) { this.pumpOsc.stop(); this.ctx.close().catch(() => {}); }
      this.ctx = null;
    }
  }

  // IEC 60601-1-8 style bursts: pulse onset times (s) within a burst, and burst repeat period.
  // High priority = 3 + 2 pulses, played twice. Medium priority = 3 slower pulses.
  const BURST = {
    red: { at: [0, 0.24, 0.48, 0.92, 1.16, 1.9, 2.14, 2.38, 2.82, 3.06], period: 7 },
    yellow: { at: [0, 0.42, 0.84], period: 9 }
  };

  // ------------------------------------------------------------------ 4. the monitor

  class TraumaMonitor {
    /**
     * @param {HTMLElement} container
     * @param {{width?:number, height?:number, bed?:string, patient?:string, volume?:number,
     *          pixelRatio?:number, autoStart?:boolean}} [opts]
     */
    constructor(container, opts) {
      opts = opts || {};
      this.width = opts.width || REF_W;
      this.height = opts.height || REF_H;
      this.bed = opts.bed || 'TRAUMA 1';
      this.patient = opts.patient || 'PEDIATRIC TRAUMA';
      this._fixedRatio = opts.pixelRatio || 0;
      this.onAlarm = null;

      this.canvas = document.createElement('canvas');
      this.canvas.style.display = 'block';
      this.canvas.setAttribute('role', 'img');
      this.canvas.setAttribute('aria-label', 'Patient monitor');
      container.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d', { alpha: false });

      this.audio = new AudioOut(isNum(opts.volume) ? opts.volume : 0.5);
      this._muted = false;
      this._paused = false;
      this._destroyed = false;
      this._live = false;        // true only while stepping in real time (= sound allowed)

      this._initState();
      this._lanes = {};          // waveform buffers by key, kept across layout changes
      this._layout();

      this._frame = this._frame.bind(this);
      this._lastFrame = 0;
      this._carry = 0;
      this._ratioCheck = 0;
      this._raf = requestAnimationFrame(this._frame);
    }

    _initState() {
      this.n = 0;                // step counter; the clock is always n * DT
      this.t = 0;
      this._seed = 0x2f6e2b1;
      this.caseClock = null;     // set by setClock(); until then the monitor's own time is shown

      this.con = { ecg: false, spo2: false, nibp: false, resp: false, etco2: false, vent: false, temp: false };
      this.v = { hr: null, rhythm: 'sinus', spo2: null, perfusion: 1, sbp: null, dbp: null, rr: null, etco2: null, temp: null };
      this.vent = { on: false, mode: 'PRVC', rate: 20, tv: 180, peep: 5, fio2: 1.0, pip: 22, ie: '1:2' };
      this.limits = { hr: [60, 160], spo2: [92, 100], sbp: [80, 130], rr: [10, 40], etco2: [30, 50] };

      // Heart. `beats` is a small ring of recent beats plus the one already scheduled;
      // knowing the next beat in advance is what lets its P wave be drawn before it.
      this.beats = [];
      for (let i = 0; i < 6; i++) this.beats.push({ r: -100, pr: 0.12, qt: 0.35, w: 1, amp: 1, pulse: 0, ptt: 0.2, sc: 1 });
      this.beatIdx = 0;
      this.hasNext = false;
      this.lastR = 0;
      this.rrHist = new Float64Array(6);
      this.rrCount = 0;
      this.rhythmSince = 0;
      this.ecgOnAt = 0;
      this.vfEnv = 0; this.vfPh1 = 0; this.vfPh2 = 1; this.vfPh3 = 2; this.vfAm = 0; this.vfF = 5;
      this.emg = 0; this.drift = 0;

      // Pulse oximeter
      this.perf = 0; this.plethBase = 0; this.pleth = 0; this.pNoise = 0; this.pNoise2 = 0;
      this.sat1 = 0; this.sat2 = 0; this.satOk = false; this.satGood = 0; this.satLost = 0;

      // Breathing
      this.b = { start: -10, T: 2, Ti: 0.8, amp: 1, active: false, trig: false };
      this.brHist = new Float64Array(4);
      this.brCount = 0;
      this.lastBreath = 0;
      this.co2a = 0; this.co2b = 0; this.co2Breaths = 0;
      this.flowLp = 0;

      // NIBP
      this.nibp = { auto: true, interval: 30, nextAt: 0, running: false, start: 0, peak: 130, low: 40, cuff: 0, reading: null, failed: false };

      // Values as shown on the screen
      this.d = { hr: null, spo2: null, rr: null, etco2: null, temp: null, pulse: null };
      this.tempEase = null;

      // Alarms: one record per possible alarm id, created on first use and then reused
      this.alarms = {};
      this.active = [];
      this.silenceUntil = -1;
      this.burst = null; this.burstAt = 0; this.burstIdx = 0;
    }

    // ---------------------------------------------------------------- public API

    setConnected(map) {
      let changed = false;
      for (const k in map) {
        if (!(k in this.con) || this.con[k] === !!map[k]) continue;
        this.con[k] = !!map[k];
        changed = true;
        this._onConnection(k, this.con[k]);
      }
      if (changed) this._layout();
    }

    setVitals(vit) {
      const v = this.v;
      const prevHr = v.hr, prevRhythm = v.rhythm, prevRr = v.rr;
      for (const k in vit) {
        if (!(k in v) || vit[k] === undefined) continue;
        if (k === 'rhythm') { if (RHYTHMS[vit.rhythm]) v.rhythm = vit.rhythm; }
        else if (vit[k] === null || isNum(vit[k])) v[k] = vit[k];
      }
      if (v.perfusion === null) v.perfusion = 0;
      if (v.rhythm !== prevRhythm) this.rhythmSince = this.t;
      if (v.hr !== prevHr || v.rhythm !== prevRhythm) this._retimeNextBeat();
      if (v.rr !== prevRr) this._retimeBreath();
    }

    setNIBP(o) {
      const nb = this.nibp;
      if (isNum(o.intervalSec)) {
        const iv = Math.max(NIBP_TOTAL + 3, o.intervalSec);
        nb.nextAt += iv - nb.interval;
        nb.interval = iv;
      }
      if (typeof o.auto === 'boolean' && o.auto !== nb.auto) {
        nb.auto = o.auto;
        nb.nextAt = this.t + 1;
      }
      if (nb.nextAt < this.t) nb.nextAt = this.t;
    }

    startNIBP() {
      const nb = this.nibp;
      if (!this.con.nibp || nb.running) return;
      nb.running = true;
      nb.failed = false;
      nb.start = this.t;
      nb.nextAt = this.t + nb.interval;
      // Inflate above the last systolic, as real cuffs do; a first reading uses a paediatric default.
      const sys = this.v.sbp || 0;
      nb.peak = Math.max(nb.reading ? nb.reading.sbp + 30 : 130, sys + 18);
      nb.low = Math.max(15, (this.v.dbp || 45) - 12);
    }

    setVent(o) {
      for (const k in o) if (k in this.vent && o[k] !== undefined && o[k] !== null) this.vent[k] = o[k];
      this._retimeBreath();
    }

    setAlarmLimits(lim) {
      for (const k in lim) if (k in this.limits && Array.isArray(lim[k])) this.limits[k] = [lim[k][0], lim[k][1]];
    }

    setClock(seconds) { this.caseClock = seconds; }

    setPaused(p) {
      this._paused = !!p;
      this._carry = 0;
      this._gateAudio();
      if (this._paused) this.audio.pump(false);
    }

    setMuted(m) { this._muted = !!m; this._gateAudio(); }

    /** Silences the alarms active now; an alarm that starts later still sounds. 0 cancels. */
    silenceAlarms(seconds) {
      const s = isNum(seconds) ? seconds : 120;
      this.silenceUntil = s > 0 ? this.t + s : -1;
      for (let i = 0; i < this.active.length; i++) this.active[i].silenced = s > 0;
      this.burst = null;
      this.burstAt = this.t;
    }

    enableAudio() { this.audio.enable(); }

    advance(seconds) {
      const steps = Math.round(seconds / DT);
      this._live = false;
      for (let i = 0; i < steps && !this._destroyed; i++) this._step();
      if (!this._destroyed) this._render();
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
      this._layout();
      this._render();
    }

    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      cancelAnimationFrame(this._raf);
      this.audio.destroy();
      if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    }

    getDisplayed() {
      const d = this.d, r = this.nibp.reading;
      return {
        hr: d.hr, spo2: d.spo2,
        nibp: r ? { sbp: r.sbp, dbp: r.dbp, map: r.map, ageSec: Math.floor(this._sinceRead(r)) } : null,
        rr: d.rr, etco2: d.etco2, temp: d.temp
      };
    }

    // Extras (documented in the README)
    setPatient(bed, patient) {
      if (bed) this.bed = bed;
      if (patient) this.patient = patient;
    }
    setVolume(v) { this.audio.setVolume(clamp(v, 0, 1)); }
    getAlarms() { return this.active.map((a) => ({ param: a.param, level: a.level, text: a.text })); }

    // ---------------------------------------------------------------- frame loop

    _frame(now) {
      if (this._destroyed) return;
      this._raf = requestAnimationFrame(this._frame);
      const real = this._lastFrame ? (now - this._lastFrame) / 1000 : 0;
      this._lastFrame = now;

      if (!this._paused) {
        // A long gap means the tab was hidden: freeze over it rather than racing to catch up.
        this._carry += real > 0.5 ? DT : real;
        this._live = true;
        while (this._carry >= DT && !this._destroyed) { this._carry -= DT; this._step(); }
        this._live = false;
        if (this._destroyed) return;
      }
      // Follow browser zoom and CSS scaling of the page around us, checked about once a second.
      if (++this._ratioCheck >= 60) {
        this._ratioCheck = 0;
        if (Math.abs(this._wantedRatio() - this.ratio) > 0.02) this._layout();
      }
      this._render();
    }

    _gateAudio() { this.audio.setOpen(!this._paused && !this._muted); }

    /** Deterministic noise in [-1, 1), so screenshots are repeatable. */
    _rand() {
      let s = this._seed;
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      this._seed = s;
      return s / 2147483648;
    }

    // ---------------------------------------------------------------- simulation

    _step() {
      this.n++;
      this.t = this.n * DT;
      this.emg += (this._rand() - this.emg) * 0.55;      // shared electrical / turbulence noise
      this._stepBreath();
      this._stepHeart();
      this._stepPleth();
      this._stepNibp();
      if (this.n % 250 === 0) this._updateNumerics();
      if (this.n % 25 === 0) this._updateAlarms();
      this._stepAlarmSound();
      this._sampleLanes();
    }

    _onConnection(k, on) {
      // Unplugging a sensor ends its alarms at once.
      if (!on) for (const id in this.alarms) if (this.alarms[id].param === (k === 'ecg' ? 'hr' : k)) this.alarms[id].on = false;
      if (k === 'ecg') { this.rrCount = 0; this.lastR = this.t; this.ecgOnAt = this.t; this.d.hr = null; }
      if (k === 'spo2') { this.satOk = false; this.satGood = 0; this.satLost = 0; this.d.spo2 = this.d.pulse = null; }
      if (k === 'resp' || k === 'etco2' || k === 'vent') {
        this.co2Breaths = 0;
        if (k === 'etco2') this.d.etco2 = null;
        if (!this._rrSource()) this.d.rr = null;
        // A newly attached sensor needs a couple of breaths before it can show a rate.
        if (on && this.d.rr === null) { this.brCount = 0; this.lastBreath = this.t; }
        this._retimeBreath();
      }
      if (k === 'nibp') {
        const nb = this.nibp;
        nb.running = false; nb.cuff = 0; nb.reading = null; nb.failed = false;
        nb.nextAt = this.t + 1;
      }
      if (k === 'temp') { this.tempEase = null; this.d.temp = null; }
    }

    // --- heart ---

    _hasBeats() { return (this.v.rhythm === 'sinus' || this.v.rhythm === 'pea') && this.v.hr >= 5; }
    _hasPulse() { return this.v.rhythm === 'sinus' && this.v.hr >= 5; }

    _scheduleBeat(at, rr) {
      this.beatIdx = (this.beatIdx + 1) % this.beats.length;
      const b = this.beats[this.beatIdx], hr = 60 / rr;
      b.r = at;
      b.pulse = 0;
      b.pr = clamp(0.13 - (hr - 60) * 0.04 / 120, 0.085, 0.15);   // PR shortens with rate
      b.qt = Math.min(0.47, 0.41 * Math.sqrt(rr));                // Bazett, QTc 410 ms
      b.amp = 1 + 0.03 * this._rand();
      // Slow, poorly perfused hearts conduct slowly: widen the QRS as the rate falls below 60.
      const slow = clamp((60 - hr) / 35, 0, 1);
      b.w = 1 + slow * (this.v.rhythm === 'pea' ? 0.9 : this.v.perfusion < 0.15 ? 0.5 : 0.1);
      b.ptt = 0.17 + 0.05 * (1 - this.perf);                      // pulse reaches the finger later in shock
      b.sc = clamp(Math.sqrt(rr / 0.6), 0.72, 1.3);
      this.hasNext = true;
    }

    /** HR or rhythm changed: move the pending beat, unless its P wave is already on the screen. */
    _retimeNextBeat() {
      if (!this.hasNext) return;
      const b = this.beats[this.beatIdx], lead = b.pr + 0.08;
      if (b.r - this.t <= lead) return;
      if (!this._hasBeats()) { b.r = -100; this.hasNext = false; return; }
      const rr = 60 / this.v.hr, at = Math.max(this.t + lead, this.lastR + rr);
      this.beatIdx = (this.beatIdx + this.beats.length - 1) % this.beats.length;
      this._scheduleBeat(at, rr);
    }

    _stepHeart() {
      const t = this.t;
      if (this.hasNext && t >= this.beats[this.beatIdx].r) {
        const b = this.beats[this.beatIdx], rr = b.r - this.lastR;
        this.hasNext = false;
        if (rr < ASYSTOLE_SEC) {
          for (let i = this.rrHist.length - 1; i > 0; i--) this.rrHist[i] = this.rrHist[i - 1];
          this.rrHist[0] = rr;
          if (this.rrCount < this.rrHist.length) this.rrCount++;
        } else this.rrCount = 0;
        this.lastR = b.r;
        if (this._hasPulse()) {
          // Stroke volume swings with breathing, more so when the child is volume depleted.
          const swing = (0.04 + 0.16 * (1 - this.perf)) * (this._respShape() - 0.5);
          b.pulse = Math.pow(this.perf, 0.7) * (1 - swing) * (1 + 0.03 * this._rand());
        }
        if (this._live && this.con.ecg) this.audio.beat(this.d.spo2, t - b.r);
        if (this._live && !this.con.ecg && this.con.spo2 && b.pulse > 0 && this.d.spo2 !== null) this.audio.beat(this.d.spo2, t - b.r);
      }
      if (!this.hasNext && this._hasBeats()) {
        const rr = 60 / this.v.hr;
        const varied = rr * (1 + 0.008 * this._rand() - 0.012 * (this._respShape() - 0.5));
        this._scheduleBeat(Math.max(t + 0.02, this.lastR + varied, t - this.lastR > 2.5 ? t + 0.3 : 0), rr);
      }
      const vf = this.v.rhythm === 'vfib' ? 1 : 0;
      this.vfEnv += (vf - this.vfEnv) * DT / 0.25;
    }

    /** Lead II, millivolts. */
    _ecg() {
      const t = this.t;
      let mv = 0;
      for (let i = 0; i < this.beats.length; i++) {
        const b = this.beats[i], x = t - b.r;
        if (x < -0.35 || x > 0.75) continue;
        const w = b.w, tachy = clamp((0.36 - b.qt) / 0.12, 0, 1);
        const pAt = -(b.pr - 0.012) - (w - 1) * 0.02;
        const tR = 0.105 * b.qt, tL = 0.17 * b.qt;        // T wave: slow upstroke, faster descent
        const tAt = b.qt - 0.025 - 2 * tR + (w - 1) * 0.03;
        mv += b.amp * (
          (0.13 + 0.03 * tachy) * bump(x, pAt, 0.0165)
          - 0.09 * bump(x, -0.021 * w, 0.0065 * w)
          + 1.18 * bump(x, 0, 0.0092 * w)
          - 0.26 * bump(x, 0.0235 * w, 0.0082 * w)
          + (0.27 - 0.05 * tachy) * bump(x, tAt, x < tAt ? tL : tR));
      }

      if (this.vfEnv > 0.001) {
        // Three wandering oscillators make a chaotic trace with no repeating pattern;
        // it starts coarse and becomes finer over a few minutes.
        this.vfF += (this._rand() * 2.2 + (5 - this.vfF)) * DT * 3;
        this.vfAm += (this._rand() * 6 - this.vfAm) * DT * 2.2;
        this.vfPh1 += 2 * Math.PI * this.vfF * DT;
        this.vfPh2 += 2 * Math.PI * (this.vfF * 0.63 + 0.8 * Math.sin(t * 0.9)) * DT;
        this.vfPh3 += 2 * Math.PI * (this.vfF * 1.71) * DT;
        const amp = 0.18 + 0.28 * Math.exp(-(t - this.rhythmSince) / 150);
        const am = 0.75 + 0.35 * Math.sin(t * 1.7 + Math.sin(t * 0.61)) + 0.8 * this.vfAm;
        const vf = amp * am * (Math.sin(this.vfPh1) + 0.6 * Math.sin(this.vfPh2) + 0.22 * Math.sin(this.vfPh3));
        mv += this.vfEnv * (0.12 + 0.75 * Math.tanh(vf / 0.75));   // soft limit keeps it inside the lane
      }

      // Baseline: breathing, slow electrode drift, a little muscle noise, and a settling
      // swing when the leads have just gone on.
      this.drift += this._rand() * 0.0022 - this.drift * DT * 0.6;
      const since = t - this.ecgOnAt;
      const settle = since < 2 ? 0.9 * Math.exp(-since / 0.25) * Math.cos(since * 9) : 0;
      return mv + 0.05 * (this._respShape() - 0.4) + this.drift + 0.011 * this.emg + settle;
    }

    // --- pulse oximeter ---

    _stepPleth() {
      const t = this.t;
      this.perf += (clamp(this.v.perfusion, 0, 1) - this.perf) * DT / 2;
      let raw = 0;
      for (let i = 0; i < this.beats.length; i++) {
        const b = this.beats[i];
        if (!b.pulse) continue;
        const x = t - b.r - b.ptt;
        if (x <= 0 || x > 1.6) continue;
        // Systolic peak plus the reflected wave after aortic closure (dicrotic notch between them).
        raw += b.pulse * (gammaPulse(x, 0.125 * b.sc, 2.6) + 0.40 * gammaPulse(x - 0.17 * b.sc, 0.13 * b.sc, 3.2));
      }
      this.plethBase += (raw - this.plethBase) * DT / 1.2;       // AC coupling, as in real oximeters
      this.pNoise += (this._rand() - this.pNoise) * 0.08;
      this.pNoise2 += (this._rand() - this.pNoise2) * 0.008;
      const poor = clamp((0.35 - this.perf) / 0.35, 0, 1);
      this.pleth = raw - this.plethBase + (0.012 + 0.05 * poor) * this.pNoise + (0.03 + 0.24 * poor) * this.pNoise2;

      if (!this.con.spo2) return;
      const target = this.v.spo2;
      const good = this._hasPulse() && this.perf >= 0.08 && target !== null;
      if (good) {
        this.satLost = 0;
        this.satGood += DT;
        if (!this.satOk && this.satGood > 5) { this.satOk = true; this.sat1 = this.sat2 = target; }
        // Averaging plus lung-to-finger delay: two cascaded lags, about 6 s in all.
        this.sat1 += (target - this.sat1) * DT / 3;
        this.sat2 += (this.sat1 - this.sat2) * DT / 3;
      } else {
        this.satGood = 0;
        this.satLost += DT;
        if (this.satLost > 8) this.satOk = false;     // holds the last value briefly, then "--"
      }
    }

    /** Status text under the SpO2 number, or ''. */
    _satMessage() {
      if (!this.con.spo2) return 'SENSOR OFF';
      if (this.satLost > 3) return this._hasPulse() ? 'LOW PERF' : 'NO PULSE';
      if (!this.satOk) return 'SEARCHING';
      return this.perf < 0.15 ? 'LOW PERF' : '';
    }

    // --- breathing, capnography, ventilator ---

    _ventilated() { return this.con.vent && this.vent.on; }
    _rrSource() { return this.con.resp || this.con.etco2 || this.con.vent; }

    /** Breaths per minute actually delivered. On the ventilator the set rate is the minimum. */
    _breathRate() {
      const own = this.v.rr || 0;
      return this._ventilated() ? Math.max(+this.vent.rate || 0, own) : own;
    }

    _inspFraction() {
      if (this._ventilated()) {
        const p = String(this.vent.ie).split(':'), i = parseFloat(p[0]), e = parseFloat(p[1]);
        if (i > 0 && e > 0) return i / (i + e);
        return 1 / 3;
      }
      return 0.4;
    }

    _retimeBreath() {
      const b = this.b, rate = this._breathRate(), x = this.t - b.start;
      if (b.active && rate > 0 && x > b.Ti) b.T = Math.max(x + 0.05, 60 / rate);
    }

    _stepBreath() {
      const b = this.b, t = this.t;
      if (t < b.start + b.T) return;
      const rate = this._breathRate();
      if (b.active) {
        // The breath that just finished gives this breath's end-tidal value.
        if (this.con.etco2 && ++this.co2Breaths >= 2 && this.v.etco2 !== null) this.d.etco2 = Math.round(this.v.etco2);
      }
      if (rate <= 0) { b.active = false; b.start = t - 10; b.T = 0; b.Ti = 0; return; }
      const gap = t - this.lastBreath;
      if (b.active) {
        for (let i = this.brHist.length - 1; i > 0; i--) this.brHist[i] = this.brHist[i - 1];
        this.brHist[0] = gap;
        if (this.brCount < this.brHist.length) this.brCount++;
      } else this.brCount = 0;
      this.lastBreath = t;
      const machine = this._ventilated();
      const jitter = machine ? 0 : this._rand();
      b.active = true;
      b.start = t;
      b.T = 60 / rate * (1 + 0.05 * jitter);
      b.Ti = b.T * this._inspFraction();
      b.amp = machine ? 1 : 1 + 0.13 * this._rand();
      b.trig = machine && this.v.rr > this.vent.rate;
    }

    /** Lung volume shape, 0 (end expiration) to 1 (end inspiration). */
    _respShape() {
      const b = this.b;
      if (!b.active) return 0;
      const x = this.t - b.start;
      if (x < b.Ti) return b.amp * (0.5 - 0.5 * Math.cos(Math.PI * x / b.Ti));
      const e = Math.min(1, (x - b.Ti) / (b.T - b.Ti) * 1.25);
      return b.amp * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow(e, 0.8)));
    }

    /** Where the breath drawn on the Resp trace is right now, 0 to about 1.1. For a patient picture that breathes in step. */
    respPosition() { return this._respShape(); }

    /** Capnogram, mmHg: zero baseline, steep rise, gently rising plateau, sharp fall on inspiration. */
    _capno(dt) {
      const b = this.b, x = this.t - b.start;
      let target = 0;
      if (b.active && x > b.Ti + 0.1) {
        const e = (x - b.Ti) / (b.T - b.Ti);
        target = (this.v.etco2 || 0) * (0.9 + 0.1 * e);
      }
      const tau = this._ventilated() ? 0.05 : 0.08;
      this.co2a += (target - this.co2a) * dt / tau;
      this.co2b += (this.co2a - this.co2b) * dt / tau;
      return this.co2b;
    }

    _volumeMode() { return /VC/i.test(this.vent.mode) && !/PRVC/i.test(this.vent.mode); }

    /** Airway pressure, cmH2O. */
    _airwayPressure() {
      if (!this._ventilated()) return 0;
      const v = this.vent, b = this.b, x = this.t - b.start, dp = v.pip - v.peep;
      let p;
      if (x < b.Ti) {
        p = this._volumeMode()
          ? v.peep + dp * (0.25 * (1 - Math.exp(-x / 0.03)) + 0.75 * x / b.Ti)
          : v.peep + dp * (1 - Math.exp(-x / 0.05));
      } else p = v.peep + dp * Math.exp(-(x - b.Ti) / 0.1);
      if (b.trig) p -= 1.8 * bump(x, b.T - 0.04, 0.04);       // patient effort before a triggered breath
      return p + 0.12 * this.emg;
    }

    /** Airway flow, L/min. Inspiration up. Pressure-type modes decelerate; volume modes are square. */
    _airwayFlow(dt) {
      let f = 0;
      if (this._ventilated()) {
        const b = this.b, x = this.t - b.start, tc = 0.32, tv = this.vent.tv / 1000 * 60;
        const Te = Math.max(0.1, b.T - b.Ti);
        if (x < b.Ti) {
          f = this._volumeMode() ? tv / b.Ti : tv / (tc * (1 - Math.exp(-b.Ti / tc))) * Math.exp(-x / tc);
        } else f = -tv / (tc * (1 - Math.exp(-Te / tc))) * Math.exp(-(x - b.Ti) / tc);
      }
      this.flowLp += (f - this.flowLp) * dt / 0.04;
      return this.flowLp + 0.25 * this.emg;
    }

    // --- NIBP ---

    _stepNibp() {
      const nb = this.nibp, t = this.t;
      if (!this.con.nibp) return;
      if (!nb.running) {
        if (nb.auto && t >= nb.nextAt) this.startNIBP();
        else return;
      }
      const x = t - nb.start;
      if (x < NIBP_INFLATE) {
        nb.cuff = nb.peak * (1 - Math.pow(1 - x / NIBP_INFLATE, 1.5));
      } else if (x < NIBP_DEFLATED) {
        const k = Math.floor((x - NIBP_INFLATE) / (NIBP_DEFLATED - NIBP_INFLATE) * NIBP_STEPS);
        nb.cuff = nb.peak - (nb.peak - nb.low) * k / (NIBP_STEPS - 1);
      } else nb.cuff = Math.max(0, nb.cuff - nb.cuff * DT / 0.12);
      if (this._live) this.audio.pump(x < NIBP_INFLATE);
      if (x < NIBP_TOTAL) return;

      nb.running = false;
      nb.cuff = 0;
      const s = this.v.sbp, d = this.v.dbp;
      // Oscillometry needs a pulse: no pulse, no reading.
      if (this._hasPulse() && s !== null && d !== null && s >= 30 && this.perf > 0.02) {
        nb.reading = { sbp: Math.round(s), dbp: Math.round(d), map: Math.round(d + (s - d) / 3), at: t, clock: this._caseTime() };
      } else {
        nb.reading = null;
        nb.failed = true;
      }
    }

    _caseTime() { return this.caseClock === null ? this.t : this.caseClock; }

    // --- numerics (once a second, like real monitors) ---

    _updateNumerics() {
      const d = this.d, v = this.v, t = this.t;

      if (!this.con.ecg || (v.hr === null && v.rhythm !== 'asystole')) d.hr = null;
      else if (v.rhythm === 'vfib') { d.hr = null; this.rrCount = 0; }
      else if (t - this.lastR > ASYSTOLE_SEC) d.hr = 0;
      else if (this.rrCount >= 3) d.hr = this._rateFrom(this.rrHist, this.rrCount);

      if (!this.con.spo2 || !this.satOk) d.spo2 = null;
      else if (this.satLost === 0) d.spo2 = clamp(Math.round(this.sat2), 0, 100);
      d.pulse = d.spo2 !== null && this.satLost < 3 && this.rrCount >= 3 ? this._rateFrom(this.rrHist, this.rrCount) : null;

      if (!this._rrSource() || (v.rr === null && !this._ventilated())) d.rr = null;
      else if (t - this.lastBreath > APNEA_SEC) { d.rr = 0; if (this.con.etco2) d.etco2 = 0; }
      else if (this.brCount >= 2) d.rr = this._rateFrom(this.brHist, this.brCount);
      if (v.etco2 === null) d.etco2 = null;

      if (!this.con.temp || v.temp === null) { this.tempEase = null; d.temp = null; }
      else {
        this.tempEase = this.tempEase === null ? v.temp : this.tempEase + (v.temp - this.tempEase) / 10;
        d.temp = Math.round(this.tempEase * 10) / 10;
      }
    }

    _rateFrom(hist, count) {
      let sum = 0;
      for (let i = 0; i < count; i++) sum += hist[i];
      return Math.round(60 * count / sum);
    }

    // ---------------------------------------------------------------- alarms

    /**
     * Declare whether alarm `id` is present now. It starts after `delay` s of being present.
     * Each parameter has one id per direction and level, so escalating yellow -> red is a new alarm.
     */
    _check(id, param, level, present, delay, text) {
      let a = this.alarms[id];
      if (!present) {
        if (!a) return;
        a.since = -1;
        if (a.on && ++a.gone * 25 * DT >= ALARM_HOLD) a.on = false;
        return;
      }
      if (!a) a = this.alarms[id] = { id, param, level, text: '', on: false, since: -1, gone: 0, silenced: false };
      a.gone = 0;
      if (a.since < 0) a.since = this.t;
      if (a.text !== text) a.text = text;
      if (!a.on && this.t - a.since >= delay) {
        a.on = true;
        a.silenced = false;
        this._started.push(a);
      }
    }

    _updateAlarms() {
      const d = this.d, L = this.limits, v = this.v, nb = this.nibp.reading;
      const started = this._started = [];

      const ecg = this.con.ecg;
      const vf = ecg && v.rhythm === 'vfib' && this.t - Math.max(this.rhythmSince, this.ecgOnAt) > VFIB_SEC;
      const asys = ecg && v.rhythm !== 'vfib' && d.hr === 0;
      this._check('vfib', 'hr', 'red', vf, 0, '*** V-FIB');
      this._check('asystole', 'hr', 'red', asys, 0, '*** ASYSTOLE');

      const hr = asys ? null : d.hr;
      const brady = L.hr[0] - EXTREME.hrLow, tachy = L.hr[1] + EXTREME.hrHigh;
      const xb = hr !== null && hr < brady, xt = hr !== null && hr > tachy;
      this._check('xbrady', 'hr', 'red', xb, 1, '*** EXTREME BRADY ' + hr + ' < ' + brady);
      this._check('xtachy', 'hr', 'red', xt, 1, '*** EXTREME TACHY ' + hr + ' > ' + tachy);
      this._check('hrlow', 'hr', 'yellow', hr !== null && hr < L.hr[0] && !xb, 2, '** HR LOW ' + hr + ' < ' + L.hr[0]);
      this._check('hrhigh', 'hr', 'yellow', hr !== null && hr > L.hr[1] && !xt, 2, '** HR HIGH ' + hr + ' > ' + L.hr[1]);

      const s = d.spo2, desat = L.spo2[0] - EXTREME.spo2Low;
      this._check('desat', 'spo2', 'red', s !== null && s < desat, 2, '*** DESAT ' + s + ' < ' + desat);
      this._check('spo2low', 'spo2', 'yellow', s !== null && s < L.spo2[0] && s >= desat, 3, '** SpO2 LOW ' + s + ' < ' + L.spo2[0]);
      this._check('spo2high', 'spo2', 'yellow', s !== null && s > L.spo2[1], 3, '** SpO2 HIGH ' + s + ' > ' + L.spo2[1]);

      const p = nb ? nb.sbp : null, crisis = L.sbp[0] - EXTREME.sbpLow;
      this._check('sbpcrisis', 'nibp', 'red', p !== null && p < crisis, 0, '*** NIBP SYS LOW ' + p + ' < ' + crisis);
      this._check('sbplow', 'nibp', 'yellow', p !== null && p < L.sbp[0] && p >= crisis, 0, '** NIBP SYS LOW ' + p + ' < ' + L.sbp[0]);
      this._check('sbphigh', 'nibp', 'yellow', p !== null && p > L.sbp[1], 0, '** NIBP SYS HIGH ' + p + ' > ' + L.sbp[1]);

      const r = d.rr;
      this._check('apnea', 'rr', 'red', r === 0, 0, '*** APNEA');
      this._check('rrlow', 'rr', 'yellow', r !== null && r > 0 && r < L.rr[0], 3, '** RR LOW ' + r + ' < ' + L.rr[0]);
      this._check('rrhigh', 'rr', 'yellow', r !== null && r > L.rr[1], 3, '** RR HIGH ' + r + ' > ' + L.rr[1]);

      const c = r === 0 ? null : d.etco2;
      this._check('co2low', 'etco2', 'yellow', c !== null && c < L.etco2[0], 3, '** etCO2 LOW ' + c + ' < ' + L.etco2[0]);
      this._check('co2high', 'etco2', 'yellow', c !== null && c > L.etco2[1], 3, '** etCO2 HIGH ' + c + ' > ' + L.etco2[1]);

      // Rebuild the active list: arrest rhythms, other reds, yellows.
      this.active.length = 0;
      const A = this.alarms;
      if (A.vfib && A.vfib.on) this.active.push(A.vfib);
      if (A.asystole && A.asystole.on) this.active.push(A.asystole);
      for (const id in this.alarms) if (A[id].on && A[id].level === 'red' && !this._isArrest(A[id])) this.active.push(this.alarms[id]);
      for (const id in this.alarms) if (this.alarms[id].on && this.alarms[id].level === 'yellow') this.active.push(this.alarms[id]);
      if (this.silenceUntil >= 0 && this.t >= this.silenceUntil) {
        this.silenceUntil = -1;
        for (let i = 0; i < this.active.length; i++) this.active[i].silenced = false;
      }

      for (let i = 0; i < started.length; i++) {
        const a = started[i];
        if (typeof this.onAlarm !== 'function') break;
        // A mistake in the game's handler must not stop the monitor.
        try { this.onAlarm({ param: a.param, level: a.level, text: a.text }); } catch (e) { console.error(e); }
      }
    }

    _isArrest(a) { return a.id === 'vfib' || a.id === 'asystole'; }

    /** Highest unsilenced level, or null. */
    _soundLevel() {
      for (let i = 0; i < this.active.length; i++) if (!this.active[i].silenced) return this.active[i].level;
      return null;
    }

    _alarmFor(param) {
      for (let i = 0; i < this.active.length; i++) if (this.active[i].param === param) return this.active[i];
      return null;
    }

    _stepAlarmSound() {
      const t = this.t, level = this._soundLevel();
      if (level !== this.burst) {
        // A new higher priority starts at once; dropping to a lower one waits a moment.
        this.burstAt = level === 'red' || this.burst === null ? t : t + 1.5;
        this.burst = level;
        this.burstIdx = 0;
      }
      if (!level) return;
      const pat = BURST[level], x = t - this.burstAt;
      if (this.burstIdx < pat.at.length && x >= pat.at[this.burstIdx]) {
        this.burstIdx++;
        if (this._live) this.audio.alarmPulse(level, 0);
      } else if (x >= pat.period) { this.burstAt = t; this.burstIdx = 0; }
    }

    // ---------------------------------------------------------------- waveform lanes

    /**
     * Each lane stores one screen-width of samples. The write position runs round the buffer
     * and is also the sweep position on screen; a gap of NaN kept ahead of it is the erase bar.
     */
    _lane(key, sweepSec, decim) {
      const n = Math.round(sweepSec / DT / decim);
      let L = this._lanes[key];
      if (!L || L.n !== n) {
        L = this._lanes[key] = { key, n, decim, sweepSec, buf: new Float32Array(n).fill(NaN), head: 0, drawn: 0, fresh: 0, full: true };
        // All lanes share one sweep phase, so gaps line up when lanes have equal speed.
        L.head = L.drawn = Math.floor(this.n / decim) % n;
      }
      L.gap = Math.max(4, Math.round(n * 0.028));
      L.full = true;
      return L;
    }

    _sampleLanes() {
      for (let i = 0; i < this.rows.length; i++) {
        const L = this.rows[i].lane;
        if (this.n % L.decim) continue;
        let y = NaN;
        switch (L.key) {
          case 'ecg': if (this.con.ecg) y = this._ecg(); break;
          case 'pleth': if (this.con.spo2) y = this.pleth; break;
          case 'resp': if (this.con.resp && this.v.rr !== null) y = this._respShape() + 0.03 * Math.sin((this.t - this.lastR) * 14) * Math.exp(-(this.t - this.lastR) * 5) + 0.012 * this.emg; break;
          case 'co2': y = this._capno(L.decim * DT); break;
          case 'paw': y = this._airwayPressure(); break;
          case 'flow': y = this._airwayFlow(L.decim * DT); break;
        }
        L.buf[L.head] = y;
        L.head = (L.head + 1) % L.n;
        L.buf[(L.head + L.gap) % L.n] = NaN;
        L.fresh++;
      }
    }

    // ---------------------------------------------------------------- layout

    /** Device pixels per CSS px, including any CSS transform applied to an ancestor. */
    _wantedRatio() {
      if (this._fixedRatio) return this._fixedRatio;
      const box = this.canvas.getBoundingClientRect();
      const scale = box.width > 1 ? box.width / this.width : 1;
      return clamp((window.devicePixelRatio || 1) * scale, 0.5, 4);
    }

    /** Compute all rectangles, in device pixels. Called on size, connection and zoom changes. */
    _layout() {
      const cv = this.canvas;
      cv.style.width = this.width + 'px';
      cv.style.height = this.height + 'px';
      this.ratio = this._wantedRatio();
      const W = Math.round(this.width * this.ratio), H = Math.round(this.height * this.ratio);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      this.W = W; this.H = H;
      const U = this.U = Math.min(W / REF_W, H / REF_H);   // one reference px in device px
      const R = Math.round;

      const top = R(50 * U), bottom = R(106 * U), numW = R(176 * U);
      const rowsH = H - top - bottom, laneW = W - numW - R(6 * U);
      const sweep = laneW / U / PX_PER_SEC;

      // Which waveforms are on screen. ECG and pleth always have a lane. Slow signals sweep
      // slower, as on real monitors: breathing 6.25 mm/s, ventilator 12.5 mm/s.
      const con = this.con, defs = [];
      defs.push({ key: 'ecg', h: 1.22, sweep, decim: 1, colour: COL.ecg });
      defs.push({ key: 'pleth', h: 1, sweep, decim: 1, colour: COL.spo2 });
      if (con.etco2) defs.push({ key: 'co2', h: 0.95, sweep: sweep * 4, decim: 4, colour: COL.co2 });
      if (con.vent) {
        defs.push({ key: 'paw', h: 0.9, sweep: sweep * 2, decim: 2, colour: COL.paw });
        defs.push({ key: 'flow', h: 0.9, sweep: sweep * 2, decim: 2, colour: COL.flow });
      } else defs.push({ key: 'resp', h: 0.9, sweep: sweep * 4, decim: 4, colour: COL.resp });
      let total = 0;
      for (const d of defs) total += d.h;

      this.rows = [];
      const at = {};
      let y = top;
      for (const d of defs) {
        const h = d === defs[defs.length - 1] ? H - bottom - y : R(rowsH * d.h / total);
        const label = R(15 * U);
        const row = { key: d.key, colour: d.colour, x: R(4 * U), w: laneW, y0: y, y: y + label, h: h - label - R(3 * U), rowH: h, lane: this._lane(d.key, d.sweep, d.decim) };
        at[d.key] = row;
        this.rows.push(row);
        y += h;
      }

      // Text cells. Each is repainted only when the string from sig() changes.
      const nx = W - numW;
      const cells = this.cells = [];
      const cell = (x, cy, w, h, sig, draw) => cells.push({ x, y: cy, w, h, sig, draw, last: null });
      cell(0, 0, W, R(23 * U), this._sigHeader, this._drawHeader);
      cell(0, R(23 * U), W, top - R(23 * U), this._sigAlarmBar, this._drawAlarmBar);
      cell(nx, at.ecg.y0, numW, at.ecg.rowH, this._sigHr, this._drawHr);
      cell(nx, at.pleth.y0, numW, at.pleth.rowH, this._sigSpo2, this._drawSpo2);
      if (at.co2) cell(nx, at.co2.y0, numW, at.co2.rowH, this._sigCo2, this._drawCo2);
      if (at.resp) cell(nx, at.resp.y0, numW, at.resp.rowH, this._sigRr, this._drawRr);
      if (at.paw) cell(nx, at.paw.y0, numW, at.paw.rowH + at.flow.rowH, this._sigVent, this._drawVent);
      const by = H - bottom, small = R(112 * U);
      const nibpW = W - small * (con.etco2 ? 1 : 2);
      cell(0, by, nibpW, bottom, this._sigNibp, this._drawNibp);
      if (!con.etco2) cell(nibpW, by, small, bottom, this._sigCo2Off, this._drawCo2Off);
      cell(W - small, by, small, bottom, this._sigTemp, this._drawTemp);

      // Two tiny live indicators, repainted every frame when they change.
      this.heart = { x: nx + R(29 * U), y: at.ecg.y0 + R(3 * U), s: R(11 * U), on: null };
      this.bar = { x: nx + R(5 * U), y: at.pleth.y0 + R(20 * U), w: R(6 * U), h: at.pleth.rowH - R(28 * U), level: -1 };

      this._paintStatic();
    }

    /** Background, separators and lane captions: only changes with the layout. */
    _paintStatic() {
      const g = this.g, U = this.U;
      g.fillStyle = COL.bg;
      g.fillRect(0, 0, this.W, this.H);
      const px = Math.max(1, Math.round(U));
      for (const row of this.rows) {
        let name = '', extra = '';
        if (row.key === 'ecg') { name = 'II'; extra = '25 mm/s'; }
        if (row.key === 'pleth') name = 'Pleth';
        if (row.key === 'resp') { name = 'Resp'; extra = '6.25 mm/s'; }
        if (row.key === 'co2') { name = 'CO2'; extra = 'mmHg   6.25 mm/s'; }
        if (row.key === 'paw') { name = 'Paw'; extra = 'cmH2O   12.5 mm/s'; }
        if (row.key === 'flow') { name = 'Flow'; extra = 'L/min   12.5 mm/s'; }
        this._text(name, row.x + 4 * U, row.y0 + 12.5 * U, 12, row.colour, 'left', true);
        g.font = this._font(12, true);
        const nameW = g.measureText(name).width;
        if (extra) this._text(extra, row.x + 12 * U + nameW, row.y0 + 12.5 * U, 9.5, COL.dim, 'left');
      }
      g.fillStyle = COL.rule;
      g.fillRect(0, this.H - Math.round(106 * U), this.W, px);
      for (const c of this.cells) c.last = null;
      if (this.heart) { this.heart.on = null; this.bar.level = -1; }
      for (const row of this.rows) row.lane.full = true;
    }

    // ---------------------------------------------------------------- drawing

    _render() {
      for (let i = 0; i < this.cells.length; i++) {
        const c = this.cells[i], sig = c.sig.call(this);
        if (sig === c.last) continue;
        c.last = sig;
        this.g.fillStyle = COL.bg;
        const line = c.y >= this.H - Math.round(106 * this.U) ? Math.max(1, Math.round(this.U)) : 0;
        this.g.fillRect(c.x, c.y + line, c.w, c.h - line);
        c.draw.call(this, c.x, c.y, c.w, c.h);
        if (c.draw === this._drawHr) this.heart.on = null;
        if (c.draw === this._drawSpo2) this.bar.level = -1;
      }
      for (let i = 0; i < this.rows.length; i++) this._renderLane(this.rows[i]);
      this._renderHeart();
      this._renderBar();
    }

    /** Repaint just the part of the lane the sweep has passed since the last frame. */
    _renderLane(row) {
      const L = row.lane;
      if (!L.full && L.fresh === 0) return;
      if (L.full || L.fresh + L.gap * 2 >= L.n) this._paintSpan(row, 0, L.n);
      else {
        const from = L.drawn, to = from + L.fresh + L.gap + 1;
        if (to <= L.n) this._paintSpan(row, from, to);
        else { this._paintSpan(row, from, L.n); this._paintSpan(row, 0, to - L.n); }
      }
      L.drawn = L.head;
      L.fresh = 0;
      L.full = false;
    }

    /** Clear and redraw samples a..b of a lane. Clipped to whole pixels, so repeated calls leave no seams. */
    _paintSpan(row, a, b) {
      const g = this.g, L = row.lane, U = this.U, sx = row.w / L.n;
      const x0 = Math.max(row.x, Math.floor(row.x + a * sx) - 2);
      const x1 = Math.min(row.x + row.w, Math.ceil(row.x + b * sx) + 1);
      g.save();
      g.beginPath();
      g.rect(x0, row.y, x1 - x0, row.h);
      g.clip();
      g.fillStyle = COL.bg;
      g.fillRect(x0, row.y, x1 - x0, row.h);

      // Vertical mapping: screen y = zero - value * gain
      let zero, gain;
      switch (row.key) {
        case 'ecg': gain = Math.min(row.h * 0.52, 54 * U); zero = row.y + row.h * 0.5 + gain * 0.32; break;
        case 'pleth': gain = Math.min(row.h * 0.78, 78 * U); zero = row.y + row.h * 0.56; break;
        case 'resp': gain = Math.min(row.h * 0.6, 50 * U); zero = row.y + row.h * 0.5 + gain * 0.5; break;
        case 'co2': { const top = this._co2Scale(); gain = row.h * 0.88 / top; zero = row.y + row.h * 0.95; this._grid(row, zero, gain, top / 2, top, x0, x1); break; }
        case 'paw': { const top = this._pawScale(); gain = row.h * 0.86 / top; zero = row.y + row.h * 0.94; this._grid(row, zero, gain, top / 2, top, x0, x1); break; }
        default: { const top = this._flowScale(); gain = row.h * 0.44 / top; zero = row.y + row.h * 0.5; this._grid(row, zero, gain, top, -top, x0, x1); }
      }

      const off = row.key === 'ecg' ? !this.con.ecg : row.key === 'pleth' ? !this.con.spo2 : row.key === 'resp' ? !this.con.resp : false;
      if (off) {
        g.strokeStyle = row.colour;
        g.globalAlpha = 0.35;
        g.lineWidth = 1.2 * U;
        g.setLineDash([5 * U, 6 * U]);
        g.beginPath();
        g.moveTo(row.x, row.y + row.h * 0.62);
        g.lineTo(row.x + row.w, row.y + row.h * 0.62);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
        const msg = row.key === 'pleth' ? 'SENSOR OFF' : 'LEADS OFF';
        this._text(msg, row.x + row.w / 2, row.y + row.h * 0.62 - 9 * U, 15, row.colour, 'center', true);
        g.restore();
        return;
      }

      const back = Math.ceil(4 * U / sx);
      const i0 = Math.max(0, a - back), i1 = Math.min(L.n - 1, b + back), buf = L.buf;
      g.strokeStyle = row.colour;
      g.lineWidth = (row.key === 'ecg' ? 1.55 : 1.7) * U;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      let pen = false;
      for (let i = i0; i <= i1; i++) {
        const v = buf[i];
        if (v !== v) { pen = false; continue; }          // NaN = nothing here
        const x = row.x + i * sx, y = zero - v * gain;
        if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
      }
      g.stroke();
      g.restore();
    }

    _co2Scale() { return (this.v.etco2 || 0) > 48 ? 80 : 50; }
    _pawScale() { return this.vent.pip > 38 ? 60 : this.vent.pip > 28 ? 40 : 30; }
    _flowScale() {
      const ti = this._inspFraction() * 60 / Math.max(5, this._breathRate() || 20);
      const peak = this.vent.tv * 0.06 / (0.32 * (1 - Math.exp(-ti / 0.32)));
      return peak > 75 ? 120 : peak > 38 ? 80 : peak > 18 ? 40 : 20;
    }

    /** Faint scale lines at 0 and two levels, with their values at the left. */
    _grid(row, zero, gain, v1, v2, x0, x1) {
      const g = this.g, U = this.U, px = Math.max(1, Math.round(U * 0.8));
      const line = (v) => {
        const y = Math.round(zero - v * gain);
        g.fillStyle = '#2b3238';
        const pitch = Math.round(6 * U), dot = Math.round(2 * U);
        for (let x = row.x + Math.floor((x0 - row.x) / pitch) * pitch; x < x1; x += pitch) g.fillRect(x, y, dot, px);
        if (x0 < row.x + 26 * U && v !== 0) this._text(String(v), row.x + 2 * U, v > 0 ? y + 9 * U : y - 2 * U, 9, COL.dim, 'left');
      };
      line(0); line(v1); line(v2);
    }

    _renderHeart() {
      const h = this.heart, on = this.con.ecg && this._hasBeatNow();
      if (h.on === on) return;
      h.on = on;
      const g = this.g, s = h.s, x = h.x, y = h.y;
      g.fillStyle = COL.bg;
      g.fillRect(x - 1, y - 1, s + 2, s + 2);
      if (!on) return;
      g.fillStyle = COL.ecg;
      g.beginPath();
      g.moveTo(x + s / 2, y + s);
      g.bezierCurveTo(x - s * 0.35, y + s * 0.42, x + s * 0.12, y - s * 0.22, x + s / 2, y + s * 0.26);
      g.bezierCurveTo(x + s * 0.88, y - s * 0.22, x + s * 1.35, y + s * 0.42, x + s / 2, y + s);
      g.fill();
    }

    _hasBeatNow() { const x = this.t - this.lastR; return this.lastR > 0 && this.rrCount > 0 && x >= 0 && x < 0.13; }

    /** Pulse bar beside the SpO2 number: moves with the pleth. */
    _renderBar() {
      const b = this.bar, g = this.g, segs = 12;
      const level = this.con.spo2 && (this.satLost < 3 || this._hasPulse()) ? clamp(Math.round((this.pleth + 0.42) * segs / 1.1), 0, segs) : 0;
      if (level === b.level) return;
      b.level = level;
      const pitch = b.h / segs, gap = Math.max(1, Math.round(1.4 * this.U));
      for (let i = 0; i < segs; i++) {
        const y0 = Math.round(b.y + b.h - (i + 1) * pitch), y1 = Math.round(b.y + b.h - i * pitch);
        g.fillStyle = i < level ? COL.spo2 : '#0c2a33';
        g.fillRect(b.x, y0, b.w, y1 - y0 - gap);
      }
    }

    _font(size, bold) {
      const key = (bold ? 1000 : 0) + size;
      const cache = this._fonts && this._fontU === this.U ? this._fonts : (this._fontU = this.U, this._fonts = {});
      return cache[key] || (cache[key] = (bold ? 'bold ' : '') + (size * this.U).toFixed(2) + 'px ' + FONT);
    }

    /** Text at a baseline position in device px; size in reference px. */
    _text(str, x, y, size, colour, align, bold) {
      const g = this.g;
      g.font = this._font(size, bold);
      g.textAlign = align;
      g.textBaseline = 'alphabetic';
      g.fillStyle = colour;
      g.fillText(str, x, y);
    }

    // --- flashing ---

    /** 0 = normal, 1 = red, 2 = yellow; alternates while the alarm is active. */
    _flash(param) {
      const a = this._alarmFor(param);
      if (!a) return 0;
      if (a.level === 'red') return this.t % 0.6 < 0.36 ? 1 : 0;
      return this.t % 1.6 < 1.0 ? 2 : 0;
    }

    /**
     * A large number, right-aligned at xr, on a coloured block when flashing.
     * boxX0/boxW give the block; the text is centred vertically in y..y+h.
     */
    _big(str, x, y, w, h, size, colour, flash) {
      const g = this.g, U = this.U;
      if (flash) {
        g.fillStyle = flash === 1 ? COL.red : COL.yellow;
        g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
        colour = flash === 1 ? '#ffffff' : '#000000';
      }
      this._text(str, x + w - 5 * U, y + h / 2 + size * 0.36 * U, size, colour, 'right', true);
    }

    _limitsText(lim, x, y, step) {
      this._text(String(lim[1]), x, y, 10.5, COL.dim, 'left');
      this._text(String(lim[0]), x, y + step * this.U, 10.5, COL.dim, 'left');
    }

    // --- cells: each has a signature and a draw function ---

    _sigHeader() { return this.bed + '|' + this.patient + '|' + mmss(this._caseTime()); }
    _drawHeader(x, y, w, h) {
      const U = this.U, g = this.g, base = y + 16 * U;
      g.fillStyle = COL.header;
      g.fillRect(x, y, w, h);
      this._text(this.bed, x + 8 * U, base, 13, '#ffffff', 'left', true);
      const bedW = g.measureText(this.bed).width;
      this._text(this.patient, x + bedW + 24 * U, base, 12, COL.text, 'left');
      const time = mmss(this._caseTime());
      this._text(time, x + w - 8 * U, base, 14, '#ffffff', 'right', true);
      this._text('CASE TIME', x + w - 14 * U - g.measureText(time).width, base - 0.5 * U, 10, COL.dim, 'right');
    }

    /** Messages for the top bar: alarms (reds first), then technical messages. */
    _messages() {
      const list = [];
      for (const a of this.active) list.push(a);
      if (this.con.spo2) {
        const m = this._satMessage();
        if (m === 'NO PULSE') list.push({ level: 'inop', text: 'SpO2 NO PULSATION' });
        if (m === 'LOW PERF') list.push({ level: 'inop', text: 'SpO2 LOW PERF' });
      }
      if (this.con.nibp && this.nibp.failed) list.push({ level: 'inop', text: 'NIBP MEASURE FAILED' });
      return list;
    }

    /**
     * Two message fields. The left one belongs to the top priority level and the right one to
     * everything else; whichever holds several messages steps through them every 2 s.
     */
    _fields() {
      const list = this._messages(), k = Math.floor(this.t / 2);
      if (list.length <= 2) return list;
      if (this._isArrest(list[0])) return [list[0], list[1 + k % (list.length - 1)]];   // never rotated away
      let same = 0;
      while (same < list.length && list[same].level === list[0].level) same++;
      if (same === list.length) same = Math.ceil(list.length / 2);
      return [list[k % same], list[same + k % (list.length - same)]];
    }
    _sigAlarmBar() {
      let s = this._muted ? 'M' : '-';
      if (this.silenceUntil >= 0) s += Math.ceil(this.silenceUntil - this.t);
      for (const f of this._fields()) s += '|' + f.text + (f.silenced ? '~' : '');
      return s;
    }
    _drawAlarmBar(x, y, w, h) {
      const U = this.U, g = this.g, fields = this._fields();
      const silent = this.silenceUntil >= 0;
      const right = 74 * U, fw = (w - right - 12 * U) / 2;
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i], fx = Math.round(x + 4 * U + i * (fw + 4 * U)), fy = Math.round(y + 3 * U), fh = Math.round(21 * U);
        g.fillStyle = f.level === 'red' ? COL.red : f.level === 'yellow' ? COL.yellow : '#0f3440';
        g.fillRect(fx, fy, Math.round(fw), fh);
        const colour = f.level === 'red' ? '#ffffff' : f.level === 'yellow' ? '#000000' : COL.inop;
        g.font = this._font(13.5, true);
        // Shrink a long message rather than let it run out of its field.
        const size = 13.5 * Math.min(1, (fw - 12 * U) / g.measureText(f.text).width);
        this._text(f.text, fx + 6 * U, fy + 15.5 * U, Math.round(size * 2) / 2, colour, 'left', true);
      }
      this._bell(x + w - 17 * U, y + 13 * U, 8 * U, silent || this._muted);
      if (this._muted) this._text('AUDIO OFF', x + w - 30 * U, y + 17 * U, 9, COL.dim, 'right', true);
      else if (silent) this._text(mmss(Math.ceil(this.silenceUntil - this.t)), x + w - 30 * U, y + 17.5 * U, 12, COL.text, 'right', true);
    }
    _bell(cx, cy, s, crossed) {
      const g = this.g;
      g.fillStyle = crossed ? COL.text : COL.dim;
      g.beginPath();
      g.moveTo(cx - s, cy + s * 0.6);
      g.quadraticCurveTo(cx - s * 0.6, cy + s * 0.3, cx - s * 0.6, cy - s * 0.2);
      g.quadraticCurveTo(cx - s * 0.55, cy - s, cx, cy - s);
      g.quadraticCurveTo(cx + s * 0.55, cy - s, cx + s * 0.6, cy - s * 0.2);
      g.quadraticCurveTo(cx + s * 0.6, cy + s * 0.3, cx + s, cy + s * 0.6);
      g.closePath();
      g.fill();
      g.beginPath();
      g.arc(cx, cy + s * 0.75, s * 0.28, 0, Math.PI);
      g.fill();
      if (!crossed) return;
      g.strokeStyle = '#ff4650';
      g.lineWidth = 2 * this.U;
      g.beginPath();
      g.moveTo(cx - s, cy - s);
      g.lineTo(cx + s, cy + s);
      g.moveTo(cx + s, cy - s);
      g.lineTo(cx - s, cy + s);
      g.stroke();
    }

    _sigHr() { return this.d.hr + '|' + this._flash('hr') + '|' + this.limits.hr; }
    _drawHr(x, y, w, h) {
      const U = this.U, size = Math.min(72, (h / U - 16) * 0.92);
      this._text('HR', x + 6 * U, y + 12.5 * U, 12, COL.ecg, 'left', true);
      this._text('bpm', x + w - 6 * U, y + 12 * U, 9.5, COL.dim, 'right');
      this._limitsText(this.limits.hr, x + 6 * U, y + 32 * U, 13);
      this._big(this.d.hr === null ? '--' : String(this.d.hr), x + 38 * U, y + 16 * U, w - 42 * U, h - 20 * U, size, COL.ecg, this._flash('hr'));
    }

    _sigSpo2() { return this.d.spo2 + '|' + this.d.pulse + '|' + this._flash('spo2') + '|' + this._satMessage() + '|' + this._pi() + '|' + this.limits.spo2; }
    /** Perfusion index as oximeters show it; perfusion 1.0 is displayed as 4.0. */
    _pi() { return this.con.spo2 && this.satOk && this.satLost < 3 ? (this.perf * 4).toFixed(1) : null; }
    _drawSpo2(x, y, w, h) {
      const U = this.U, foot = 15, size = Math.min(62, (h / U - 16 - foot) * 0.96);
      this._text('SpO2', x + 6 * U, y + 12.5 * U, 12, COL.spo2, 'left', true);
      this._text('%', x + w - 6 * U, y + 12 * U, 10.5, COL.dim, 'right');
      this._limitsText(this.limits.spo2, x + 16 * U, y + 29 * U, 12);
      this._big(this.d.spo2 === null ? '--' : String(this.d.spo2), x + 38 * U, y + 16 * U, w - 42 * U, h - (18 + foot) * U, size, COL.spo2, this._flash('spo2'));
      const msg = this._satMessage(), base = y + h - 5 * U;
      if (msg) this._text(msg, x + w - 6 * U, base, 11, msg === 'SENSOR OFF' ? COL.dim : COL.inop, 'right', true);
      else {
        this._text('PR ' + (this.d.pulse === null ? '--' : this.d.pulse), x + w - 6 * U, base, 11.5, COL.spo2, 'right', true);
        this._text('PI ' + (this._pi() || '--'), x + 40 * U, base, 11.5, COL.spo2, 'left');
      }
    }

    _sigRr() { return this.d.rr + '|' + this._flash('rr') + '|' + this.limits.rr; }
    _drawRr(x, y, w, h) {
      const U = this.U, size = Math.min(56, (h / U - 16) * 0.88);
      this._text('RR', x + 6 * U, y + 12.5 * U, 12, COL.resp, 'left', true);
      this._text('/min', x + w - 6 * U, y + 12 * U, 9.5, COL.dim, 'right');
      this._limitsText(this.limits.rr, x + 6 * U, y + 30 * U, 13);
      this._big(this.d.rr === null ? '--' : String(this.d.rr), x + 60 * U, y + 16 * U, w - 64 * U, h - 20 * U, size, COL.resp, this._flash('rr'));
    }

    /** etCO2 beside its waveform; on the ventilator the airway respiratory rate shares the cell. */
    _sigCo2() { return this.d.etco2 + '|' + this.d.rr + '|' + this._flash('etco2') + this._flash('rr') + '|' + this.limits.etco2 + '|' + this.limits.rr; }
    _drawCo2(x, y, w, h) {
      const U = this.U, half = this.con.vent, split = half ? 104 * U : w;
      const size = Math.min(52, (h / U - 16) * 0.88);
      this._text('etCO2', x + 6 * U, y + 12.5 * U, 12, COL.co2, 'left', true);
      this._limitsText(this.limits.etco2, x + 6 * U, y + 28 * U, 12);
      const bx = half ? 26 * U : 60 * U;
      this._big(this.d.etco2 === null ? '--' : String(this.d.etco2), x + bx, y + 16 * U, split - bx - 4 * U, h - 20 * U, size, COL.co2, this._flash('etco2'));
      if (!half) { this._text('mmHg', x + w - 6 * U, y + 12 * U, 9.5, COL.dim, 'right'); return; }
      this._text('RR', x + split + 2 * U, y + 12.5 * U, 12, COL.resp, 'left', true);
      this._text(this.limits.rr[0] + '-' + this.limits.rr[1], x + w - 6 * U, y + 12 * U, 9.5, COL.dim, 'right');
      this._big(this.d.rr === null ? '--' : String(this.d.rr), x + split, y + 16 * U, w - split - 4 * U, h - 20 * U, Math.min(size, 42), COL.resp, this._flash('rr'));
    }

    _sigVent() {
      const v = this.vent;
      return this.con.etco2 + '|' + v.on + v.mode + '|' + v.rate + '|' + v.tv + '|' + v.peep + '|' + v.fio2 + '|' + v.pip + '|' + v.ie + '|' + this.d.rr + '|' + this._flash('rr');
    }
    _drawVent(x, y, w, h) {
      const U = this.U, g = this.g, v = this.vent, on = v.on;
      g.fillStyle = '#0b1117';
      g.fillRect(Math.round(x + 2 * U), Math.round(y + 2 * U), Math.round(w - 5 * U), Math.round(h - 5 * U));
      this._text('VENT', x + 8 * U, y + 15 * U, 11, COL.dim, 'left', true);
      this._text(on ? String(v.mode) : 'STANDBY', x + w - 9 * U, y + 15.5 * U, 13, on ? '#ffffff' : COL.yellow, 'right', true);
      const fio2 = v.fio2 <= 1 ? v.fio2 * 100 : v.fio2;
      const items = [
        ['PIP', v.pip, 'cmH2O', COL.paw], ['PEEP', v.peep, 'cmH2O', COL.paw],
        ['TV', v.tv, 'mL', COL.flow], ['MV', (v.tv * this._breathRate() / 1000).toFixed(1), 'L/min', COL.flow],
        // With no capnograph this panel is the only place a respiratory rate can go.
        this.con.etco2 ? ['Rate set', v.rate, '/min', COL.text] : ['RR', this.d.rr === null ? '--' : this.d.rr, '/min', COL.resp],
        ['FiO2', Math.round(fio2), '%', COL.text]
      ];
      const colW = (w - 10 * U) / 2, top = y + 20 * U, rowH = (h - 38 * U) / 3;
      const size = clamp(rowH / U * 0.62, 12, 27);
      for (let i = 0; i < items.length; i++) {
        const cx = x + 8 * U + (i % 2) * colW, cy = top + Math.floor(i / 2) * rowH, it = items[i];
        this._text(it[0], cx, cy + 9.5 * U, 9.5, it[3], 'left', true);
        this._text(it[2], cx, cy + 19 * U, 8, COL.dim, 'left');
        if (it[0] === 'RR') this._big(String(it[1]), cx + 26 * U, cy, colW - 30 * U, rowH - 2 * U, size, it[3], this._flash('rr'));
        else this._text(on ? String(it[1]) : '--', cx + colW - 7 * U, cy + rowH * 0.5 + size * 0.36 * U, size, it[3], 'right', true);
      }
      this._text('I:E ' + (on ? v.ie : '--'), x + 8 * U, y + h - 8 * U, 10.5, COL.text, 'left');
      // Mean airway pressure from the settings, or the set rate when RR has taken its place above.
      const f = this._inspFraction(), pmean = Math.round(v.pip * f + v.peep * (1 - f));
      const foot = this.con.etco2 ? 'Pmean ' + (on ? pmean : '--') : 'Set ' + (on ? v.rate + '/min' : '--');
      this._text(foot, x + w - 9 * U, y + h - 8 * U, 10.5, COL.dim, 'right');
    }

    _sigNibp() {
      const nb = this.nibp, r = nb.reading;
      return this.con.nibp + '|' + (r ? r.sbp + '/' + r.dbp + '@' + r.clock + ',' + Math.floor(this._sinceRead(r)) : 'none') + '|' + nb.running + Math.round(nb.cuff) +
        '|' + nb.auto + nb.interval + '|' + Math.ceil((nb.nextAt - this.t) * 2) + '|' + nb.failed + '|' + this._flash('nibp') + '|' + this.limits.sbp;
    }
    _drawNibp(x, y, w, h) {
      const U = this.U, g = this.g, nb = this.nibp, r = nb.reading, on = this.con.nibp;
      this._text('NIBP', x + 8 * U, y + 16 * U, 12, COL.nibp, 'left', true);
      this._text('mmHg', x + 42 * U, y + 16 * U, 9.5, COL.dim, 'left');
      this._text('SYS', x + 8 * U, y + 34 * U, 9, COL.dim, 'left');
      this._limitsText(this.limits.sbp, x + 8 * U, y + 47 * U, 12);

      // sys/dia with MAP in brackets to the right
      const bw = 184 * U, bx = x + 36 * U;
      this._big(r ? r.sbp + '/' + r.dbp : '--/--', bx, y + 21 * U, bw, 51 * U, r && r.sbp >= 100 && r.dbp >= 100 ? 46 : 52, COL.nibp, this._flash('nibp'));
      this._text(r ? '(' + r.map + ')' : '(--)', bx + bw + 8 * U, y + 55 * U, 25, COL.nibp, 'left', true);

      // Right-hand status: when it was taken, and what the cuff is doing now
      const sx = x + w - 8 * U;
      if (!on) { this._text('NOT CONNECTED', sx, y + 16 * U, 10, COL.dim, 'right', true); return; }
      if (r) this._text(mmss(r.clock) + '  (' + this._age(this._sinceRead(r)) + ' ago)', sx, y + 16 * U, 10.5, COL.text, 'right');
      else if (nb.failed) this._text('MEASURE FAILED', sx, y + 16 * U, 10.5, COL.inop, 'right', true);

      const barX = x + 40 * U, barW = w - 48 * U, barY = Math.round(y + 91 * U), barH = Math.max(2, Math.round(5 * U));
      g.fillStyle = '#2a1c20';
      g.fillRect(barX, barY, barW, barH);
      if (nb.running) {
        const inflating = this.t - nb.start < NIBP_INFLATE;
        this._text(inflating ? 'INFLATING' : 'MEASURING', barX, y + 86 * U, 10.5, COL.nibp, 'left', true);
        this._text('Cuff ' + Math.round(nb.cuff) + ' mmHg', sx, y + 86 * U, 11.5, '#ffffff', 'right', true);
        g.fillStyle = COL.nibp;
        g.fillRect(barX, barY, barW * clamp(nb.cuff / Math.max(160, nb.peak), 0, 1), barH);
      } else {
        this._text(nb.auto ? 'AUTO ' + (nb.interval < 60 ? nb.interval + ' s' : +(nb.interval / 60).toFixed(1) + ' min') : 'MANUAL', barX, y + 86 * U, 10.5, COL.dim, 'left', true);
        if (nb.auto) {
          const left = Math.max(0, nb.nextAt - this.t);
          this._text('Next ' + mmss(Math.ceil(left)), sx, y + 86 * U, 10.5, COL.dim, 'right');
          g.fillStyle = COL.nibp;
          g.globalAlpha = 0.55;
          g.fillRect(barX, barY, barW * clamp(1 - left / (nb.interval - NIBP_TOTAL), 0, 1), barH);
          g.globalAlpha = 1;
        }
      }
    }
    // seconds of case time since the reading, so the briefing card does not count
    _sinceRead(r) { return Math.max(0, this._caseTime() - r.clock); }
    _age(s) { return s < 60 ? Math.floor(s) + ' s' : Math.floor(s / 60) + ' min'; }

    _sigCo2Off() { return ''; }
    _drawCo2Off(x, y, w) {
      const U = this.U;
      this._text('etCO2', x + 10 * U, y + 16 * U, 12, COL.co2, 'left', true);
      this._text('--', x + w - 12 * U, y + 60 * U, 34, COL.co2, 'right', true);
      this._text('NOT CONNECTED', x + w - 8 * U, y + 95 * U, 9, COL.dim, 'right');
    }

    _sigTemp() { return this.d.temp + '|' + this.con.temp; }
    _drawTemp(x, y, w) {
      const U = this.U;
      this._text('Temp', x + 10 * U, y + 16 * U, 12, COL.temp, 'left', true);
      this._text('\u00b0C', x + w - 8 * U, y + 16 * U, 10.5, COL.dim, 'right');
      this._text(this.d.temp === null ? '--' : this.d.temp.toFixed(1), x + w - 8 * U, y + 60 * U, 38, COL.temp, 'right', true);
      if (!this.con.temp) this._text('NOT CONNECTED', x + w - 8 * U, y + 95 * U, 9, COL.dim, 'right');
    }
  }

  TraumaMonitor.version = '1.0.0';
  window.TraumaMonitor = TraumaMonitor;
})();
