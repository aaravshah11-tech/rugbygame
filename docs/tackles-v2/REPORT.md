# Tackles v2: tackle & contact update

Frame-by-frame captures every 50 ms, side-on close camera, staged in a real match (Ireland v France):
`node scripts/tackle-frames.cjs <tag> <dir> front,side,dive,broken,gang,big,ruck`, compared with
`python3 scripts/tackle-compare.py`. The side tackle is a TACKLE press as the defender comes across.
The comparison images are `cmp-*.jpg` in this folder.

| Tackle | Before: gap at contact | After |
| --- | --- | --- |
| Front-on | 0.41 m → bodies merge to 0.14 m | 0.57 m (shoulder on the hips), held as they fall |
| Side | 0.41 m, the bodies overlap | 0.58 m, the carrier twists down sideways |
| Dive | 0.22 m, the bodies inside each other | 0.82 m (arms at the legs) |
| Big hit | 0.59 m, then he flies off 1.15 m | 0.6 m, driven back together, with a grass puff |
| Gang | 0.13 m, the second man snapped into place | both tacklers lunge in, no teleport |
| Broken | tackler launched 6 m with nothing stopping him | grabs, slips off, the carrier stumbles and goes on |
| Ruck | tackled pair 0.1 m apart, popping up | the tackler rolls ~0.7 m clear, then gets up smoothly |

## What changed

1. **Contact alignment**: a defender now *commits* in the last ~0.3 s (CPU, hold or press TACKLE, dive).
   His tackle motion starts, so the clip's contact frame lines up with the hit. He's steered so his shoulder
   (head to one side) lands on the carrier's hips at the predicted contact point. The tackle is decided
   **at contact**, not from 1 m away, so there is no teleport. If the ball goes before contact (a pass or offload), he pulls out.
   If he can't reach, he grasps at air. (`contact.ts startTackle / tickCommit`)
2. **Tackle motion**: both arms wrap the carrier's thighs with two-bone IK (`passRig.ts updateWrap`). The tackler stays
   locked at his shoulder-to-hips offset and both bodies go down together with the same momentum in the direction of the hit.
3. **Carrier reaction**:
   - dominant front-on hits knock him backwards (driven 2.4 m/s, or 4.6 m/s on big hits);
   - side and passive tackles twist him down sideways;
   - from behind he falls forwards;
   - broken tackles: the tackler slips off and the carrier checks his stride and stumbles on.
   - On the ground, the ball goes under his hand only if he's placed it back towards his own team.
4. **Big hits**: the 60 ms hit-stop, camera shake, thud and haptic were already there; a grass puff is added
   (a small puff on every tackle).
5. **Getting up**: players down near the ball log-roll about a metre clear before getting up. The get-up plays
   in about a second, and the player doesn't move until he's upright (no popping into a sprint).
6. **Rucks**:
   - arrivers take distinct slots, bound shoulder to shoulder over the tackled player, with a third binding on behind
     (before, the 2nd and 3rd attackers stood in the same spot);
   - the jackal stands over the tackled player, crouched, with both hands on the ball (IK).
7. **No clipping**:
   - a committed tackler isn't pushed off his man;
   - standing players step round bodies on the ground (a capsule along each lying body);
   - bodies on the ground don't sink into each other;
   - the ball is pushed out of any lying body.
8. **Performance**: game-side CPU 2.2 ms per frame on average, p99 4.1 ms, worst 9.1 ms (before: 1.86 / 3.8 / 7.7 ms; the runs reached
   different match situations), well inside the 16.7 ms frame. The new work is a few vector ops per
   tackle and a lying-body check only while someone is down.

## Balance (8 simulated matches per level, before → after)

| | Your tackle % | CPU tackle % |
| --- | --- | --- |
| Medium | 57% → 52% | 62% → 63% |
| Hard | 43% → 41% | 67% → 68% |

Tackle odds are unchanged (same formula, now applied at contact); the small shifts are within the noise of 8 matches.
