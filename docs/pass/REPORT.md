# Rugby pass rebuild

Throw Object (a one-handed, forward, full-body throw) is gone. Passes now use a procedural
upper-body rig (`src/game/view/passRig.ts`) layered over the running animation.

- **Legs keep running.** The rig only drives the hips (light twist), spine, chest, head and arms.
  The passer holds full speed through the pass and for ~0.9 s after (`passRunT`).
  Before: 6.1 → 1.3 m/s on a right pass. After: 6.75 m/s throughout.
- **Two hands on the ball** the whole time (two-bone IK on both arms, palms on the ball).
- **Motion:** ball at the opposite hip → hips and shoulders turn to the receiver → both arms
  swing across → release when the arms point at the receiver → wrists flick, fingers follow.
- **Mirrored** automatically for left and right.
- **Timing** (`src/game/passMotion.ts`), starting the instant PASS is pressed:

  | kind | release | total | flight arc | spin |
  |---|---|---|---|---|
  | pop (< 5.2 m) | 0.08 s | 0.22 s | low | slow |
  | pass | 0.14 s | 0.30 s | medium | spiral |
  | long (spin) | 0.20 s | 0.40 s | higher | fast spiral, bigger wind-up and turn |

- **Flight** leaves from the hands at release, leads the receiver (lead includes the hold time)
  and arrives at chest height (1.3 m). The receiver turns their torso and both hands to the
  ball and catches in stride.

Sheets (every 50 ms): `before-*.jpg`, `after-*.jpg`; close-ups: `closeup-*.jpg`.
Re-capture with `node scripts/pass-frames.cjs <tag> <dir> left,right,long` (`CLOSE=1` for close-ups).
