# Writing a case file (cases 3 to 5)

`game/js/case2.js` is the finished model: copy its structure, its tone and its level of detail. `game/js/kit.js` holds what
all cases share (read its header and `K.score` comment); `game/js/game.js` is the engine; `game/js/monitor.js` the monitor.
`game/js/case1.js` is an older case written before the kit: useful for bleeding physiology and wording, not for structure.
The medicine is in `spec/BLUEPRINTS.md`: it was approved by the physician who runs the course. Follow it exactly: vital signs,
timelines, doses, harmful actions, findings, questions. Do not add doses or thresholds that are not in it. If you need one, write
around it, or choose standard ATLS/PALS teaching and list it in your report under "Needs the physician's eye".

## What to deliver
- `game/js/caseN.js` registering `window.CASES.caseN`. Only this file and `test/caseN.js`. Do not edit the kit, engine, other cases,
  CSS or art. If the kit lacks something or has a bug, do it in your case file and say so in the report.
- `test/caseN.js` in the style of `test/case2.js`, using `test/lib.js`, with scenarios `nothing` (untreated), `ideal` (every step
  right: must score 95 to 100), and at least three realistic imperfect plays (e.g. right treatment but late; each main harmful action;
  a mediocre resident who should land around C). Run with
  `cd /home/user/trauma-game && export NODE_PATH=$(npm root -g) && PAGE=dev.html node test/caseN.js ideal`.
  The local server already runs on port 8765. `dev.html` lists cases 3 to 5; if another case file does not exist yet, its script tag
  gives a 404 in the console: ignore that one message, nothing else.
- Pictures: `game/assets/caseN/` now holds stand-ins with the right names (`manifest.json` lists the layers; close-ups are the
  `.jpg` files). The real art is being rendered to `spec/CASE_ART_SPEC.md`; your case section there says what each layer shows, which close-ups
  exist, and the animation channels and variants. Write for that art. Guard animation calls the way case 2 does: `G.anim` is null with stand-ins.

## Rules of play
- 5 minutes. The untreated course must match the blueprint's times within about 5 seconds. Treatment effects build over 20 to 40 s
  (`K.ease`, tau about 11), unless the blueprint says otherwise.
- Vital signs come from one or two state variables through lookup tables, are smooth, and always make physiological sense together
  (also in unusual combinations: wrong order, repeated actions, treatment after decline, dropping a tool twice, actions during arrest or
  during a running task). Nothing may be left in an impossible state, e.g. talking while intubated, a finding that contradicts the
  monitor, a normal chest examination while the chest is still under tension, GCS components that do not add up.
- Every examination text depends on the current state where a real examination would. Findings describe what is seen, heard and felt.
  They do not name the diagnosis, and neither do nurse remarks: the player has to work it out.
- Board line, subtitle and patient line must not give the diagnosis. `C.diagnosis` is shown only on the final summary.
- Every tool and order the kit lists must get a sensible reply in this case: go through all defaults in `kit.js` and override each one
  that would be wrong here (e.g. "no neck pain" for an unconscious child).
- The team (nurse, anesthesia, surgeon...) talks in short, natural sentences. American spelling in all visible text (liters, color, anesthetized).
  No em dashes. Use \u2019 for apostrophes in strings, as case 2 does.
- Reassessment: mark `re_...` ids when the player examines again after treatment, and score them.
- Harm texts, teaching texts, three core points, `C.lesson`, `C.diagnosis`, `C.sources` as in case 2. Points must add up:
  critical 45, adjuncts 10, questions 10. Two questions from the blueprint; the questions should come up at a natural decision point.
- Scoring must be fair: a resident who does the right things in a sensible order but not perfectly fast should get an A or B; one who
  misses the life threat should not pass.

## Checks before you report
Run all scenarios with no console errors, look at screenshots of each phase (`shots/`), and read the whole feedback screen as the
physician would. Report: what each scenario scored, the untreated timeline (time, HR, BP, SpO2, RR, GCS), every decision you took that
the blueprint does not cover, and kit problems.
