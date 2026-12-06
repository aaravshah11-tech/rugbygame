# Mixamo animations

Before/after: `before-sheet.png` vs `after-sheet.png` (same frames of every action), `before-match.jpg` vs `after-match.jpg` (in a match), and `shoulder-tackle.png` (tackler and carrier together).

## What each file does (public/models/anims/manifest.json)
| Game action | Mixamo file | Notes |
|---|---|---|
| idle / jog / sprint | Idle, Jogging, Sprint | new walk -> jog -> sprint switching, stride-matched so feet don't skate |
| defensive line stance | Defender (middle section) | defenders near the ball wait in it while the other side attacks |
| passes (both sides) | Throw Object | the ball stays in the throwing hand until release; mirrored for left |
| normal / high catches | Football Catch (chest-height part) / Receiver Catch (hands-high reach) | upper body only, so the legs keep running; the ball eases into the hands |
| punts, clearances, drop goals | Goalkeeper Drop Kick | boot meets the ball on the right frame |
| conversions, penalty goals | Soccer Penalty Kick | |
| grubbers | Kick Soccerball | mirrored to the right foot |
| dive / side / ankle tackles | Soccer Tackle | |
| front-on shoulder tackle | **built**: Sprint blended into Soccer Tackle | lead shoulder driven forward, head to the side, arms wrap; the engine lines the shoulder up on the carrier's hips |
| getting tackled | Soccer Trip (forwards), Falling Down (backwards), Falling To Roll (sideways, mirrored for the other side) | |
| getting up | Getting Up | |
| scrum / ruck crouch and bind | Football Stance | |
| scrum-half at the base | Football Hike | |
| diving to score | Football Catch-2 (the dive) | |
| try celebrations | Victory (cheering) | |
| lineout throw | Throw In | bonus |

Not used: Hip Hop Dancing, Defeat, Crouched To Sprinting. The Soccer Game Pack wasn't in the folder.

## Performance
Mixamo clips are baked at load into the same keyframe format the game already plays, so the per-frame cost doesn't change:
9.0 ms per frame before and 9.4 ms after in the same headless test (16.7 ms is the 60 fps budget).
The cost is download and load time instead: 13 MB of FBX files, loaded once and cached.

## Shannon
Not swapped in yet: her FBX (52 MB) is over the Google Drive connector's 10 MB download limit. The loader already recognises Mixamo bone names, including numbered ones like `mixamorig5Hips`.
