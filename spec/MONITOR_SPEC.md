# Patient monitor module spec: pediatric trauma game

## What this is for
A browser game (plain HTML/JS, no build step, no frameworks, 1920x1080 stage on a lecture-room projector) that
teaches pediatric residents the trauma primary and secondary survey. The game needs a bedside patient monitor
that looks and sounds like a real one (think Philips IntelliVue / GE Carescape): the commissioning physician
asked for "incredibly realistic" vital signs with pulse oximetry, telemetry, NIBP cycled every 30 seconds,
and EtCO2 and ventilator waveforms when appropriate. Residents look at real monitors all day, so wrong
morphology, wrong colours or toy-like numerics will be noticed. The game engine (written separately) owns the
physiology and pushes target vitals into the monitor; the monitor renders them faithfully.

## Deliverables (in /home/user/trauma-game/monitor/)
- `monitor.js` - one plain script, no dependencies, no modules/bundling, exposes `window.TraumaMonitor`.
- `demo.html` - a harness that loads monitor.js, shows the monitor at 580x520 and at 1160x1040, and has
  buttons to push each scenario below.
- `README.md` - the API as built.
- Screenshots you took while testing, in `monitor/shots/`.

## API (implement exactly; add extras only if documented in the README)
```js
const mon = new TraumaMonitor(containerElement, { width: 580, height: 520 });  // draws on a <canvas> it creates;
                                                   // must render crisply at any size / devicePixelRatio
mon.setConnected({ ecg: true, spo2: true, nibp: true, resp: true, etco2: false, vent: false, temp: false });
     // a parameter that is not connected shows its label with "--" / "LEADS OFF"-style message and a flat or no trace
mon.setVitals({ hr, rhythm, spo2, perfusion, sbp, dbp, rr, etco2, temp });
     // hr bpm; rhythm: 'sinus' | 'pea' | 'vfib' | 'asystole' ('pea' = organised complexes but NO pleth pulse);
     // spo2 %; perfusion 0..1 scales pleth amplitude (low perfusion = small, noisy pleth, eventually
     // "LOW PERF"/"--"); sbp/dbp mmHg are the TRUE pressures (not shown until an NIBP cycle completes);
     // rr /min; etco2 mmHg; temp deg C. Partial objects allowed; missing keys keep their old value.
     // The monitor eases displayed numerics toward new targets realistically (HR numeric averages over a few
     // beats; SpO2 lags several seconds) and beat-to-beat timing follows the current HR immediately.
mon.setNIBP({ auto: true, intervalSec: 30 });   // auto cycling. A cycle takes ~12 s (cuff inflating/deflating
     // indicator with the cuff pressure counting), then the NIBP numeric updates to the true sbp/dbp (MAP in
     // brackets) with the time of measurement and a countdown/progress bar to the next cycle.
mon.startNIBP();                                // manual cycle now
mon.setVent({ on: true, mode: 'PRVC', rate: 20, tv: 180, peep: 5, fio2: 1.0, pip: 22, ie: '1:2' });
     // when vent is connected: airway pressure and flow waveforms + vent numerics panel
mon.setAlarmLimits({ hr: [60, 160], spo2: [92, 100], sbp: [80, 130], rr: [10, 40], etco2: [30, 50] });
mon.setClock(seconds);          // game/case clock in seconds, shown as mm:ss "case time" on the monitor header
mon.setPaused(bool);            // freezes sweep, numerics, NIBP timers and audio (game pauses for questions)
mon.setMuted(bool);             // audio off/on. Alarms still flash.
mon.silenceAlarms(seconds);     // like the real "silence" key
mon.enableAudio();              // must be called from a user gesture; creates/resumes the AudioContext
mon.advance(seconds);           // step simulation without real time (for tests and screenshots)
mon.resize(width, height);
mon.destroy();
mon.onAlarm = (alarm) => {};    // { param, level: 'red'|'yellow', text } when an alarm starts
mon.getDisplayed();             // { hr, spo2, nibp: {sbp, dbp, map, ageSec} | null, rr, etco2, temp } as shown
```
The monitor runs its own requestAnimationFrame loop (real time, respecting setPaused). All timing must derive
from one internal simulated clock so `advance()` and pause behave correctly.

## What it must show
- Layout like a real monitor: black screen, thin header (bed label "TRAUMA 1", patient label, case time),
  waveform lanes on the left ~70%, large numerics on the right, alarm message area at the top, NIBP box.
  Conventional colours: ECG green, SpO2/pleth cyan, NIBP red/pink-white, RESP yellow, CO2 white or yellow
  (pick the Philips-like convention and keep it consistent), temp white/orange.
- ECG lead II with real morphology (P, QRS, T; baseline; correct intervals that shorten sensibly with rate;
  slight beat-to-beat variation and respiratory baseline wander; small noise). Sweep at 25 mm/s feel with an
  erase bar, like real monitors. Sinus tachycardia at 150-190 in a child must still look right (P merging
  toward the previous T). 'vfib' and 'asystole' traces. 'pea' = QRS complexes continue, pleth goes flat.
- Pleth waveform with dicrotic notch, amplitude tied to perfusion, in sync with (slightly delayed after) QRS.
- Resp waveform (impedance) at rr. Capnogram (square-ish waveform with plateau) when etco2 connected.
  Ventilator pressure and flow waveforms when vent connected, replacing or joining the resp lane.
- Numerics: HR, SpO2 (with pulse bar/perfusion indicator), NIBP sys/dia (MAP) + time since reading, RR,
  EtCO2, Temp. Alarm limits shown small next to each numeric like real monitors.
- Alarms: numeric flashes with red (crisis) or yellow (advisory) background and a message banner
  ("** HR HIGH 172 > 160", "*** DESAT", "*** ASYSTOLE", "NIBP SYS LOW" ...). Sensible priorities.
- Audio (WebAudio, synthesised, no files): QRS beep on each beat whose PITCH FALLS AS SpO2 FALLS (this is
  a real and important cue); high-priority and medium-priority alarm tone patterns that resemble the
  IEC 60601-1-8 style bursts; NIBP pump hum optional. Master volume moderate. No audio before enableAudio().

## Scenarios the demo must exercise (and you must screenshot and LOOK at)
1. Arrival, case 1: hr 148 sinus, spo2 97, perfusion 0.5, sbp/dbp 92/58, rr 28, temp 36.4, etco2/vent off.
2. Deterioration: hr 172, spo2 93, perfusion 0.2, 70/40, rr 36 -> alarms.
3. Pre-arrest: hr 45 sinus, perfusion 0.05, 50/30 -> then 'pea' -> then 'asystole'.
4. Recovery after treatment: hr 118, spo2 99, perfusion 0.8, 104/64, rr 22.
5. Intubated (later cases): etco2 38 connected, vent on with pressure/flow waveforms, rr 20.
6. Nothing connected (all "--").

## Technical environment and how to test
- Node 22, `google-chrome` at /usr/bin/google-chrome and Playwright 1.63 (`npx playwright`, or
  `require('playwright')` with `executablePath:'/usr/bin/google-chrome'`, headless) are available. Use
  `mon.advance()` to reach steady states, take screenshots, and LOOK at them with the Read tool. Iterate until
  it would pass for a photo of a real monitor screen at a glance. Check for JS errors in the console.
- Target browsers: current Chrome/Edge on a Windows lecture PC. It will run inside a sandboxed iframe with a
  strict CSP: no external requests of any kind (no fonts, no CDN). Use system font stacks; draw seven-segment
  or condensed numerals yourself if you want that look.
- Performance: must hold 60 fps on a modest laptop while other DOM animation runs. Avoid per-frame allocation.
- Code style: readable, commented, not minified; someone else will maintain it.

## Final reply
State what was built, anything in the API that differs from this spec, known gaps, and where the screenshots are.
