/* The tune behind the title and menu screens: an original piece for the four voices of an old game console
 * (two pulse waves, a triangle bass and noise for the drums), played live by code. Two ambulance sirens, also made by code, open it and fade into the tune. No audio file is used.
 *   Music.play() / Music.stop()   called by front.js when its screens open and close
 *   Music.on() / Music.set(bool)  the player's choice, remembered on this computer
 *   Music.render(seconds)         the tune as an AudioBuffer, for listening to it outside the game
 * Browsers allow no sound before the first click or key press, so until then the tune waits. */
(function () {
  'use strict';
  var BPM = 132, STEP = 60 / BPM / 4, BAR = 16, VOLUME = 0.36, DOWN = -3, KEY = 'traumaMusic';

  /* ------------------------------------------------------------ the score. Notes are name:length, in sixteenths; r is a rest */
  var A = [
    'r:2 b4:2 d5:2 f#5:4 e5:2 d5:2 c#5:2', 'd5:6 b4:4 f#4:6', 'r:2 g4:2 b4:2 d5:4 g5:2 f#5:2 d5:2', 'e5:6 c5:4 g4:6',
    'r:2 e5:2 g5:2 b5:4 a5:2 g5:2 f#5:2', 'g5:6 d5:4 b4:6', 'c#5:3 b4:3 c#5:2 f#5:8', 'a#4:3 c#5:3 f#5:2 e5:4 c#5:4'];
  var B = [
    'g5:3 b5:3 e6:6 b5:4', 'd6:3 c#6:3 b5:6 f#5:4', 'e5:3 g5:3 c6:6 g5:4', 'f#5:3 d5:3 b4:6 d5:4',
    'e5:3 g5:3 b5:4 e6:6', 'c6:3 b5:3 g5:4 e5:6', 'f#5:3 b5:3 c#6:4 b5:6', 'a#5:6 c#6:6 f#5:4'];
  var CHORD = { Bm: 'b2 b3 d4 f#4', G: 'g2 b3 d4 g4', C: 'c3 c4 e4 g4', Em: 'e2 b3 e4 g4', Fs: 'f#2 a#3 c#4 f#4', F4: 'f#2 b3 c#4 f#4' };
  var A_CHORDS = 'Bm Bm G C Em G F4 Fs', B_CHORDS = 'Em Bm C Bm Em C F4 Fs', REST = 'Bm C Bm Fs';
  // each part: melody (or none), chords, and how busy the drums are (0: only a heartbeat, -1: nothing but the sirens)
  var PARTS = [[null, 'Bm Bm Bm', -1], [null, REST, 0], [A, A_CHORDS, 1], [A, A_CHORDS, 2], [B, B_CHORDS, 2], [null, REST, 0]];
  var TUNE_FROM = 3, LOOP_FROM = 7, SIREN_BARS = 6.5;      // bars: the sirens alone, then the heartbeat under them, then the tune, which repeats from bar 7

  var NAMES = { c: 0, 'c#': 1, d: 2, 'd#': 3, e: 4, f: 5, 'f#': 6, g: 7, 'g#': 8, a: 9, 'a#': 10, b: 11 };
  function hz(n) { return 440 * Math.pow(2, (NAMES[n.slice(0, -1)] + 12 * (+n.slice(-1) + 1) - 69 + DOWN) / 12); }
  var steps = [];                                          // steps[i]: what starts on that sixteenth
  PARTS.forEach(function (p, part) {
    p[1].split(' ').forEach(function (name, bar) {
      var c = CHORD[name].split(' ').map(hz), first = steps.length, i;
      for (i = 0; i < BAR; i++) {
        if (p[2] < 0) { steps.push({ siren: !steps.length, drums: [] }); continue; }
        var s = { arp: c[1 + [0, 1, 2, 1][i % 4]] * (i % 8 > 3 ? 2 : 1), drums: [] };
        if (p[2]) {
          if (i % 2 === 0) s.bass = c[0] * (i % 8 === 6 ? 2 : 1);
          if (i === 0 || i === 6 || i === 8 || (p[2] > 1 && i === 14)) s.drums.push('kick');
          if (i % 8 === 4 || (p[2] > 1 && bar % 4 === 3 && i > 12)) s.drums.push('snare');
          if (i % (p[2] > 1 ? 2 : 4) === 0) s.drums.push('hat');
        } else {
          if (i === 0) s.pedal = c[0];
          if (i === 0 || i === 3 || i === 8 || i === 11) s.drums.push('kick');      // lub-dub
          if (i % 8 === 0) s.blip = true;                                          // and the bedside monitor
          if (bar === 3 && i > 7) s.drums.push('snare');
        }
        steps.push(s);
      }
      if (!p[0]) return;
      var at = first;
      p[0][bar].split(' ').forEach(function (t) { var n = t.split(':'); if (n[0] !== 'r') { steps[at].lead = hz(n[0]); steps[at].len = +n[1]; steps[at].thick = part > 2; } at += +n[1]; });
      if (at !== first + BAR) throw new Error('music: bar ' + first / BAR + ' is not full');
    });
  });

  /* ------------------------------------------------------------ the console: one of these per audio context */
  function Chip(ctx) {
    var master = ctx.createGain(), soft = ctx.createBiquadFilter(), waves = {}, noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate), d = noise.getChannelData(0), reg = 1, v = 1, i;
    for (i = 0; i < d.length; i++) { if (i % 3 === 0) { reg = (reg >> 1) | (((reg ^ (reg >> 1)) & 1) << 14); v = reg & 1 ? 1 : -1; } d[i] = v; }
    master.gain.value = VOLUME; master.connect(soft); soft.type = 'lowpass'; soft.frequency.value = 4200; soft.Q.value = 0.5; soft.connect(ctx.destination);   // takes the bright edge off
    function pulse(duty) {
      if (waves[duty]) return waves[duty];
      var n = 40, re = new Float32Array(n), im = new Float32Array(n);
      for (var k = 1; k < n; k++) { re[k] = Math.sin(2 * Math.PI * k * duty) / (k * Math.PI); im[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (k * Math.PI); }
      return (waves[duty] = ctx.createPeriodicWave(re, im));
    }
    function shape(node, t, len, vol, end) {
      var g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.linearRampToValueAtTime(vol * end, t + len - 0.012); g.gain.linearRampToValueAtTime(0, t + len);
      node.connect(g); g.connect(master); node.start(t); node.stop(t + len + 0.01); node.onended = function () { g.disconnect(); };
    }
    function tone(f, t, len, vol, end, duty, bend) {
      var o = ctx.createOscillator(); if (duty) o.setPeriodicWave(pulse(duty)); else o.type = 'triangle';
      o.frequency.setValueAtTime(f, t); if (bend) o.frequency.exponentialRampToValueAtTime(bend, t + len);
      if (duty === 0.25 && len > 0.4) for (var k = 0; t + 0.22 + k * 0.045 < t + len; k++) o.frequency.setValueAtTime(f * (k % 2 ? 1.006 : 0.994), t + 0.22 + k * 0.045);   // vibrato on long notes
      shape(o, t, len, vol, end);
    }
    function hiss(t, len, vol, rate) { var s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = rate; shape(s, t, len, vol, 0.05); }
    /* One siren: slides between two pitches, comes closer (louder, clearer, a little sharp), passes, and fades. */
    function siren(t, len, low, high, up, down, peak, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), k, u; o.setPeriodicWave(pulse(0.5));
      for (k = 0; k < len; k += 0.03) {                                      // in small steps, as an old sound chip would
        u = k % (up + down); u = u < up ? u / up : 1 - (u - up) / down; u = u * u * (3 - 2 * u);
        o.frequency.setValueAtTime(low * Math.pow(high / low, u) * (1 - 0.04 * Math.tanh((k - peak) / 0.8)), t + k);
      }
      f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(2600, t + peak); f.frequency.linearRampToValueAtTime(500, t + len);
      g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol * 0.2, t + 0.15); g.gain.exponentialRampToValueAtTime(vol, t + peak); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + len); o.onended = function () { g.disconnect(); };
    }
    this.master = master;
    this.step = function (n, t) {
      var s = steps[n];
      if (s.siren) { var all = SIREN_BARS * BAR * STEP; siren(t, all, 420, 980, 1.3, 1.9, 3.6, 0.5); siren(t + 1.8, all - 1.8, 520, 1040, 0.16, 0.2, 3.4, 0.14); }   // a long wail, and a quick yelp behind it
      if (!s.arp) return;
      tone(s.arp, t, STEP * 0.9, s.lead || s.bass ? 0.13 : 0.17, 0.4, 0.125);
      if (s.bass) tone(s.bass, t, STEP * 1.7, 0.62, 0.8);
      if (s.pedal) tone(s.pedal, t, STEP * 15, 0.5, 0.5);
      if (s.blip) tone(1174.66, t, 0.09, 0.1, 0.9, 0.5);
      if (s.lead) {
        tone(s.lead, t, s.len * STEP * 0.94, 0.3, 0.55, 0.25);
        tone(s.lead, t + STEP * 3, s.len * STEP * 0.8, 0.07, 0.4, 0.25);                             // the echo
        if (s.thick) tone(s.lead / 2, t, s.len * STEP * 0.9, 0.2, 0.5, 0.5);
      }
      s.drums.forEach(function (d) {
        if (d === 'kick') tone(150, t, 0.13, 0.8, 0.1, 0, 42); else if (d === 'snare') hiss(t, 0.12, 0.26, 0.8); else hiss(t, 0.035, 0.1, 2.4);
      });
    };
  }
  function after(n) { return n + 1 < steps.length ? n + 1 : LOOP_FROM * BAR; }

  /* ------------------------------------------------------------ playing it */
  var AC = window.AudioContext || window.webkitAudioContext, ctx = null, chip = null, timer = null, wanted = false, heard = false, next = 0, due = 0, choice = true;
  try { choice = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* storage blocked: on, for this visit */ }
  function pump() {
    if (ctx.state !== 'running') return;
    if (due < ctx.currentTime) due = ctx.currentTime + 0.06;                 // first note, or the page was held up
    while (due < ctx.currentTime + 0.2) { chip.step(next, due); heard = true; next = after(next); due += STEP; }
  }
  function start() {
    if (!AC || !wanted || !choice || document.hidden) return;
    try {
      if (!ctx) ctx = new AC();
      if (ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
      if (timer) return;
      chip = new Chip(ctx); due = 0; timer = setInterval(pump, 40); pump();
    } catch (e) { /* no sound device: the game goes on without music */ }
  }
  function halt(fade) {
    if (!timer) return;
    clearInterval(timer); timer = null;
    var g = chip.master, t = ctx.currentTime; g.gain.setValueAtTime(VOLUME, t); g.gain.linearRampToValueAtTime(0, t + fade); setTimeout(function () { g.disconnect(); }, fade * 1000 + 300);
  }
  ['pointerdown', 'pointerup', 'keydown'].forEach(function (e) { document.addEventListener(e, function () { if (wanted && ctx && ctx.state !== 'running') start(); }, true); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) halt(0.05); else start(); });

  window.Music = {
    // the sirens open the first visit; coming back from a case starts at the heartbeat
    play: function () { if (wanted) return; wanted = true; next = heard ? TUNE_FROM * BAR : 0; start(); },
    stop: function () { wanted = false; halt(0.35); },
    on: function () { return choice; },
    set: function (v) { choice = !!v; try { localStorage.setItem(KEY, choice ? 'on' : 'off'); } catch (e) { /* not remembered */ } if (choice) { next = 0; start(); } else halt(0.05); },
    supported: !!AC,
    waiting: function () { return !!ctx && ctx.state !== 'running'; },        // for the first click only
    playing: function () { return !!timer && ctx.state === 'running'; },
    render: function (seconds) {
      var off = new OfflineAudioContext(1, Math.ceil(seconds * 44100), 44100), c = new Chip(off);
      for (var n = 0, t = 0.05; t < seconds; t += STEP, n = after(n)) c.step(n, t);
      return off.startRendering();
    }
  };
})();
