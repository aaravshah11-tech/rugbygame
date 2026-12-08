# Players v2: how players look and how passing looks

Branch `players-v2` (off `challenge`). No new modes or menus.

## 1. Scrum caps
- Old cap: a sphere of `headRadius × 1.12`. `headRadius` includes the hair, and the cap was attached
  in the idle pose while the head was measured in the rest pose (the head moves ~4 cm between them),
  so it sat low over the eyes like a helmet.
- New cap: sized to the **skull** measured from the head's own skin (no hair), attached in the
  head bone's rest-pose frame (`asset.headRest`, `attachAtRest`), so it sits where the head is in
  every pose. Tight padding (7%), flatter dome tilted so the front edge sits above the brows, small
  thin ear guards, thin chin strap. Fabric texture: six panel seams, quilted padding, rim band
  (map + bump, roughness 0.82 — not a shiny dome). Eyebrows use the same rest-pose attach.

## 2. Builds (no more sideways stretch)
- The realistic model is scaled uniformly. The old `bulk` x/z stretch is kept only for the
  legacy stylised model.
- `src/game/view/muscle.ts`: every vertex is pushed out along its seam-smoothed normal by an
  amount blended from its bone weights: chest (Spine/Spine1/Spine2), shoulders/traps, neck, upper
  arms (+ a little forearm), thighs (+ a little calf and glutes). Heads, hands and feet don't move
  (head-weighted vertices and everything above the jaw fade to zero).
- Worked out once at load in rest-pose world space (centimetres are centimetres), mapped back to
  each mesh's own position space with the inverse of the skinning transform, so meshopt-quantised
  positions work. 139 ms once at load (desktop); builds are cached and shared (a match makes ~60
  part geometries, ~1 MB).
- Builds: tight five biggest, back row big, centres a bit bigger than other backs, scrum-half
  smallest; the player's own size scales it in a few steps. Frame width (shoulder spacing) also by
  build.
- Far-away (Lite) parts get the same muscle and keep the caps: no change of shape on zoom.

## 3. Ball
- `BALL_SCALE = 1.1` in `src/game/model.ts` (was 1.45 → 43 cm long; now 33 cm, real ~29 cm).
  Giant Ball power-up uses `BALL_SCALE × 2.7` and resets to `BALL_SCALE` (it used to reset to 1).
- Pass rig hand spread and ball offset tightened to the smaller ball.

## 4. Passing
- Ball held close in at waist height on the far side (was out at the hip), both hands on it.
- Chest and head up through the pass (counters the run's forward lean); the head looks at the target.
- Follow-through: arms extended at the receiver, palms turning down, fingers straightened to the
  bind pose (no claw), relaxing back into the run ~0.16 s after the pass ends (≈0.3 s after release).
- Receiver: hands up as a target from ~0.9 s out, chest turned to the ball, catch in front of the chest.
- Long pass: bigger wind-up (0.52 rad counter-turn, ball further back), more rotation, faster
  spiral (42 rad/s; normal pass 16).

## 5. Variety and shading
- Per player look (seeded): 3 face/hair styles per skin tone (hair, buzz cut, shaved), slight head
  shape variation, stubble or beard on some, white tape on most forwards' thighs and on some wrists,
  socks rolled down on some (mostly backs). All painted in the skin/sock shaders from per-vertex
  masks (`aLook`): no new textures.
- Rim light on every player material (fresnel, stronger on top) so players read against the pitch.

## Performance
- CPU per frame (bot match, 1800 frames): 2.21 ms avg / p99 3.9 ms after vs 2.31 / 4.8 before.
- Draw calls unchanged (same meshes; caps were already there).

## Images
- `cmp-squad.jpg`, `cmp-tight5.jpg`, `cmp-fwd-backs.jpg`, `cmp-cap.jpg`, `cmp-match.jpg`
- `cmp-pass-left.jpg`, `cmp-pass-right.jpg`, `cmp-pass-long.jpg` (close-ups every 50 ms)
- Re-capture: `node scripts/player-shots.cjs <tag> <dir>` and
  `CLOSE=1 node scripts/pass-frames.cjs <tag> <dir> left,right,long`
