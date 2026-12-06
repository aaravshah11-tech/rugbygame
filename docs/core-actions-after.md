# Core actions overhaul: what changed (after)

Before vs after contact sheets for every action are in `docs/core-actions/` (one image per action, BEFORE on top, AFTER below, one frame every 100 ms at 844x390).
The original problem list is `docs/core-actions-before.md`; the numbers below refer to it.

## How the animation works now
- **Pose library** (`src/game/view/poses.ts`): 48 new procedural clips built from keyframed poses. They cover carries (one arm L/R, two hands), passes L/R, long passes L/R, catches (chest/high/low), calling for the ball, punt, grubber, chip, place kick, five tackles (front, side, from behind, ankle tap, smother), the dive, four "being tackled" falls, a stumble, lying poses that place the ball back, front and back get-ups, scrum crouch/bind/push, ruck bind, jackal, clear-out, maul bind and maul carry, scrum-half base and base passes, lineout jump/lift/throw.
- **Layers** (`src/game/view/avatar.ts`):
  - Upper-body actions (passes, catches, calling for the ball) play over the legs, so players keep running while they pass and catch.
  - A carry layer holds the ball tucked under the arm away from the nearest defender, and switches to two hands when running at a defender.
  - Both layers are a true override with eased weights, not a blend that halves the arm swing.
- **State machine** (`src/game/engine/view.ts`):
  - Picks the base clip for every player: lying pose matching the fall, scrum crouch → bind → push, ruck bind or jackal, maul bind or carry, lineout jump or lift, run/walk/idle with stride-matched playback.
  - Picks the right variant of each action: pass direction, pass length, catch height, kick type, tackle type.
- **Crossfades**: impacts cut in fast (0.07s), normal actions 0.15s, get-ups 0.22s, carry 0.18s, base motion 0.22–0.3s. Nothing snaps to a T-pose; every missing clip falls back to idle.
- **Release timing**:
  - Passes and kicks start just before their release frame, and the ball eases from the hands or boot onto its flight over 0.13s, so it no longer leaves before the arms move.
  - Place kicks have a real run-up (0.72s approach, plant, strike on the contact frame, follow-through) before the ball launches.

## Problem list status
| # | Problem | Status |
|---|---|---|
| 1 | Ball floats out at the hip | **Fixed.** Ball sits in the hands (anchor between both hands, or the carrying hand). |
| 2 | Arms swing away from the ball | **Fixed.** Carry layer holds it. One hand tucked when free, two hands near defenders, switches side away from the nearest defender. |
| 3 | Tackler upright, bodies pass through | **Mostly fixed.** Tackle type chosen from contact angle. Tackler is lined up shoulder-to-hips at contact, with a render-only offset that eases out over ~0.25s (no pop). |
| 4 | Only one tackle | **Fixed.** Front-on, side, from behind, ankle tap, dive. Dominant hits drive the carrier back. Gang tackles: a second defender within 2.4m goes in too. Smother clip exists but isn't used yet. |
| 5 | Carrier "shot" death fall | **Fixed.** Directional falls: knocked back, forward, or to either side. |
| 6 | Land apart, ball left in front | **Fixed.** Both go down together. Carrier ends in a ball-placed-back pose. During the ruck the ball is drawn under the tackled player's hand. |
| 7 | Huge green dust | **Fixed.** Small, muted, short-lived puff. |
| 8 | Reversed death get-up | **Fixed.** Proper get-ups from front or back (push-up/knee or sit-up/knee). |
| 9 | Dive is a plank | **Improved.** Full extension then lands flat. Slide on a miss is the existing slide; still a bit stiff. |
| 10 | Ball leaves before arms | **Fixed.** See release timing. |
| 11 | One-axis tumble, no spiral | **Fixed.** Ball's long axis follows the flight. Passes and punts spiral; place kicks, drop kicks, chips and grubbers go end over end. |
| 12 | Comet halo | **Fixed.** Faint glow and a thin short trail (kept so the ball reads on a phone). |
| 13 | Receiver stops dead | **Fixed.** Catches are upper-body only, so they're caught in stride. |
| 14 | Hands late | **Fixed.** Hands reach ~0.24s before the ball arrives. |
| 15 | No catch variants / knock-on drops | **Fixed.** Chest, high and low catches. Knock-ons pop off the hands and bobble forward. |
| 16 | Punt: ball leaves before foot | **Fixed.** Ball in both hands, dropped onto the foot, strike, follow-through. |
| 17 | Grubber rolls like a round ball | **Fixed.** Tumbles end over end; bounce height varies each time. |
| 18 | Conversion has no run-up | **Fixed.** Run-up, plant, strike, follow-through. |
| 19 | Kicks spin like passes | **Fixed.** See 11. |
| 20 | Scrum blob | **Improved.** Real 3-2-2-1 spacing (front-row heads meet, locks between props' hips, flankers outside, No.8 between locks). Flat backs, arms bound round neighbours. Still dense from some angles. |
| 21 | No crouch / bind / set, no ball | **Fixed.** Packs crouch 0.6m apart, then engage on the timing swipe (thud, small camera shake, they surge in). Push animation steps the feet. Ball goes in at the tunnel and is heeled back to the No.8's feet. Low side-on camera that eases in. |
| 22 | Everyone pops up | **Improved.** Get-ups now match how each player went down; a collapsed engage drops the front rows. |
| 23 | Bear-crawl ruck binds | **Fixed.** Flat-backed binds with arms round teammates. |
| 24 | Loose cluster, no clear-out | **Improved.** Bound players square up to the opposition. 55% of rucks get a jackal over the ball, then an attacker clears him out. |
| 25 | Ball loose beside the tackled player | **Fixed.** See 6. |
| 26 | No scrum-half pick-up | **Fixed.** The 9 sweeps the ball off the floor and spins it out (left or right). |
| 27 | Jumper floats, lifters idle | **Fixed.** Two lifters dip, then drive the jumper up under his thighs and hold him while the call is made. Hooker has a throwing action; the throw arc meets the hands at full stretch. |
| 28 | Jumper arms don't reach | **Fixed.** Both arms at full stretch. |
| 29 | Maul is a brief huddle | **Fixed.** Two bind on the carrier's hips, the rest drive in behind, defenders chest-on. It steps along as one unit with the maul's speed. (The early break-up in the "before" sheet was my capture tool: screenshots are slow, so the on-screen mini-game timed out in real time.) |
| 30 | Snapping one-shots | **Fixed.** See crossfades. |
| 31 | Foot skating | **Partly.** Stride-matched playback (already there), plus bodies stay put in packs. True foot-locking IK is **not** done (see below). |

**Also added:**
- Sounds: a leather slap on every pass, catch and knock-on; a variable thud for every bounce; plus the existing thuds for binds, engages and tackles.
- Small camera shake on big hits and scrum engages; haptics as before.
- Hit-stop on big hits (60ms) as before.
- The kick receiver calls for the ball with an arm up, then goes up for it.

## Mixamo animations to download (optional upgrade)
The procedural clips above are what ships now. Real motion capture will look better. The game will pick up Mixamo files automatically.

**How to download** (mixamo.com, free Adobe login):
1. Pick any character (e.g. "Y Bot"), search the animation name, click it.
2. Untick **In Place** only where noted below, keep **Overdrive 50**, **Character Arm-Space 50**.
3. Download: **Format FBX Binary (.fbx)**, **Skin: Without Skin**, **Frames per Second: 30**, **Keyframe Reduction: none**.
4. Rename as below and put them in `public/models/anims/`.
5. Add `public/models/anims/manifest.json` mapping game names to files:

```json
{
  "tackleSide": "tackle_side.fbx",
  "hitBack": "hit_back.fbx"
}
```

Anything not in the manifest keeps its procedural version. If no manifest exists, nothing extra is loaded. The loader (`src/game/view/mixamo.ts`) only downloads when a manifest exists.

| Game name | Mixamo search → exact animation | File name | In Place |
|---|---|---|---|
| `passR` / `passL` | "Pass" → **Football Pass** (tick *Mirror* for L) | pass_r.fbx / pass_l.fbx | yes |
| `longR` / `longL` | "Throw" → **Throw** (mirror for L) | long_r.fbx / long_l.fbx | yes |
| `catchChest` | "Catch" → **Catching** | catch_chest.fbx | yes |
| `catchHigh` | "Jump" → **Jumping** (cut to the reach) or **Goalkeeper Catch** | catch_high.fbx | yes |
| `catchLow` | "Pick" → **Picking Up** | catch_low.fbx | yes |
| `punt` | "Kick" → **Soccer Pass** / **Punting** | punt.fbx | yes |
| `grubber` | "Kick" → **Soccer Penalty Kick** | grubber.fbx | yes |
| `placeKick` | "Kick" → **Field Goal** | place_kick.fbx | yes |
| `tackleSide` | "Tackle" → **Tackle** | tackle_side.fbx | no |
| `tackleFront` | "Tackle" → **Football Tackle** (Center) | tackle_front.fbx | no |
| `dive` | "Dive" → **Goalkeeper Diving Save** | dive.fbx | no |
| `hitBack` | "Hit" → **Falling Back Death** | hit_back.fbx | no |
| `hitFwd` | "Fall" → **Falling Forward Death** | hit_fwd.fbx | no |
| `hitSideL` / `hitSideR` | "Knocked" → **Knocked Down** (mirror for the other side) | hit_side_l.fbx / hit_side_r.fbx | no |
| `stumble` | "Stumble" → **Stumble Backwards** | stumble.fbx | yes |
| `getupFront` | "Get up" → **Getting Up** (from face down) | getup_front.fbx | yes |
| `getupBack` | "Stand up" → **Standing Up** (from back) | getup_back.fbx | yes |
| `scrumPush` | "Push" → **Pushing** (loop) | scrum_push.fbx | yes |
| `ruckBind` | "Push" → **Push Stop** (loop) | ruck_bind.fbx | yes |
| `jackal` | "Crouch" → **Crouch Idle** | jackal.fbx | yes |
| `clearout` | "Shove" → **Shoved Reaction / Shoving** | clearout.fbx | no |
| `maulBind` | "Pushing" → **Pushing** (loop) | maul_bind.fbx | yes |
| `lineoutJump` | "Jump" → **Jump** (hold the top) | lineout_jump.fbx | yes |
| `lift` | "Lift" → **Lifting** | lift.fbx | yes |
| `lineoutThrow` | "Throw" → **Throw In** | lineout_throw.fbx | yes |
| `celebrate` | "Celebrate" → **Victory** / **Cheering** | celebrate.fbx | yes |

Exact titles on Mixamo change occasionally; if one is missing, pick the closest by search. Root motion is ignored (the game moves the players); only the hips' height is kept.

## What still doesn't look right
- **Foot locking**: there is no IK foot planting. Feet can still slide a little when players turn on the spot or change speed sharply. Stride-matched playback hides most of it.
- **Two-bone IK for hands**:
  - Hands don't reach exact targets (the ball, a teammate's shirt). The ball follows the hands instead of the other way round.
  - In binds, hands are close to teammates but can float or clip by a few centimetres.
- **Clipping in dense packs**: scrums and mauls are readable but bodies can still overlap slightly at some angles (different player sizes share one layout).
- **Smother tackle and broken-tackle stumble**:
  - The smother clip exists but isn't selected yet.
  - A broken tackle plays a stumble; there's no hand-off arm unless the player used the fend.
- **Hooker strike and scrum-half feed** have no dedicated animation; the ball is rolled in and travels back on its own.
- **Dive tackle miss slide** still uses the older slide and looks stiff.
- **Replays and the online guest's screen**:
  - The render-only contact alignment isn't replayed, so bodies can be up to half a metre further apart in replays than live.
  - A player calling for a kick may keep their arm up a moment too long (the "stop calling" isn't recorded).
- **Mixamo loader** is written and type-checked but untested with real files (I can't log in to Mixamo from here). If a file looks wrong once added, remove it from the manifest and that action goes back to its procedural version.
