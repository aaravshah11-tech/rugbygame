# Gameplay 2.0: final report

Branch: `gameplay-2`. Everything still typechecks (`npm run typecheck`). All modes, menus and saves are unchanged in shape; the only new save field is the Substitutions setting (Auto by default).

## 1. Before vs after: every action, frame by frame (50 ms)

Contact sheets are in `docs/gameplay-2/sheets/`. Each sheet is a grid of frames 50 ms apart (some frames are skipped on long actions so the sheet fits on one page).

| Action | Before | After |
|---|---|---|
| Pass | `before-pass.jpg` | `after-pass.jpg` |
| Tackle | `before-tackle.jpg` | `after-tackle.jpg` |
| Ruck | `before-ruck.jpg` | `after-ruck.jpg` |
| Scrum | `before-scrum.jpg` | `after-scrum.jpg` |
| Lineout | `before-lineout.jpg` | `after-lineout.jpg` |
| Kick | `before-kick.jpg` | `after-kick.jpg` |
| Try | `before-try.jpg` | `after-try.jpg` |

Raw frames are not committed (245 MB). Rebuild them with:
`PORT=5295 node scripts/action-frames.cjs after docs/gameplay-2/after/frames` then
`python3 scripts/action-sheet.py docs/gameplay-2/after/frames after pass docs/gameplay-2/sheets/after-pass.jpg`.

## 2. AI vs AI stats, before vs after

These are full AI vs AI matches at the default match length (5-minute halves). The "after" runs are 50 matches per difficulty. The full data is in `docs/gameplay-2/after/ai-matches.json`.

| Run | Matches | Points per team | Tries per team | Avg score (your side – CPU) | Tackles | Missed tackles | Turnovers | Penalties |
|---|---|---|---|---|---|---|---|---|
| BEFORE, Medium | 20 | 5.2 | 0.5 | 5–6 | 73 | 51 | 5.6 | 5.2 |
| AFTER, Easy | 50 | 41.1 | 5.6 | 69–13 | 63 | 111 | 2.1 | 6.9 |
| AFTER, Medium | 50 | 15.7 | 2.0 | 14–17 | 67 | 98 | 4.0 | 7.7 |
| AFTER, Hard | 50 | 17.6 | 2.1 | 12–23 | 61 | 97 | 4.4 | 9.9 |
| AFTER, Elite | 50 | 14.6 | 1.6 | 5–24 | 53 | 83 | 4.9 | 11.9 |
| AFTER, Legend | 50 | 11.6 | 1.2 | 3–20 | 46 | 58 | 4.7 | 13.1 |

What the numbers mean:

- **Scoring went from almost nothing to real rugby.** Before, a team scored about 5 points and a try every other match. Now a team on Medium scores about 16 points and 2 tries.
- **Difficulty works as a ladder.** Medium is about even (14–17). Hard, Elite and Legend each tilt further to the CPU (12–23, 5–24, 3–20).
- **Penalties rise with difficulty**, because the referee is stricter with your side on harder levels. A real Test has about 20 penalties, so there is room to add more.
- **Easy is one-sided on purpose.** On Easy, your side's AI gets the helpers a learner gets (wide timing windows, a slower CPU line), so it wins big.
- **Tackle numbers are low compared with a real Test.** A real Test has 150–250 tackles over 80 minutes. A 10-minute game has about 11 minutes of live play, so the game makes about 65–70. That is about right for the time on the clock, but the success rate is about 40% (a real Test is about 85%). Missed tackles are how tries get scored in a short game. See section 5.

## 3. Every change, by phase

All tuning numbers live in one commented file: `src/game/gameConfig.ts` (CFG). Per-difficulty values live in `src/game/difficulty.ts`.

### Phase 1: controls and feel
- Passing:
  - Tap = flat pass.
  - Hold = long, spun pass (power builds while held).
  - Double-tap = skip pass.
  - Swipe the pass button = pick the receiver's side.
- Pass accuracy drops under pressure: a defender close by, running flat out, or a tired passer.
- "Pro controls" option in Settings:
  - You aim passes with the stick.
  - No pass assist.
  - Kicks use a timing meter.
- Contextual buttons: Dive shows only near the line, and Step shows only when a sidestep is useful.
- Haptics: a light buzz when a held pass is ready and when a swipe picks a side (on phones that support vibration; iPhone Safari does not).
- Weight and momentum: players take time to speed up and slow down. Wingers accelerate about 1.25× faster and props about 0.8× as fast.

### Phase 2: animation and contact
- Tackle types: front-on, side, from behind, ankle tap, smother, chop and dominant. Each has its own label and reaction.
- A smother (front-on, just after the catch) stops offloads and can turn into a maul.
- Fend: a hand-off shoves the tackler back with "HAND OFF!".
- Sidestep: a visible plant of the foot, then a burst of pace.
- Try finishes: corner dive, forced over under pressure, dive and slide, or a simple place. The carrier keeps his momentum and never clips through the dead-ball line.

### Phase 3: AI
- National styles for every team (`src/game/teamStyle.ts`):
  - New Zealand offloads and plays wide.
  - South Africa kicks, mauls and rushes up.
  - France offloads and plays with flair.
  - England uses pods and kicks.
  - Ireland plays phases and jackals.
- Attack: forward pods, width, chips over a rushing line, box kicks and kicks to touch by style and difficulty.
- Defence: line speed, rush defence, double tackles and inside cover by difficulty. The CPU adapts to your habits.
- Difficulty changes decisions and reactions, not player ratings. Only Legend gets a small boost.

### Phase 4: rules and referee
- Calls with stick-figure arm signals in a bubble:
  - knock-on
  - forward pass
  - offside at the ruck
  - not releasing
  - sealing off
  - collapsing
  - high tackle
  - advantage / "use it"
- Yellow cards (10 minutes, scaled to match length) and red cards. Card countdown tabs show on the score clock.
- TMO reviews for foul play and tries, with a replay before the verdict.
- 50:22, goal-line drop-outs and penalty tries were already in the game and still work. The mark is new (see Phase 5).

### Phase 5: kicking
- All kick types with an aim arc and landing marker. Wind moves the ball, and the oval ball bounces unpredictably.
- Kick chase and aerial contests ("WON IT BACK!" / "CONTESTED, TAKEN!").
- A clean catch inside your own 22 is a mark: the ref calls "Mark!" and the chasers back off.

### Phase 6: fatigue, subs and tactics
- Contact drains stamina. Tired players are slower, tackle worse and knock on more.
- Automatic subs from the 45th minute for tired players. Impact subs (props and scrum-half) after 55 minutes.
- Settings → Substitutions: Auto or Manual.
- Short, non-graphic injuries: a player goes off and is replaced.

### Phase 7: crowd, sound and atmosphere
- The crowd builds as the home team nears the line. It roars for tries, groans at mistakes and boos penalties against the home side.
- The crowd goes silent for place kicks.
- Player shouts in speech bubbles ("Left! Left!", "Hold!", "Ruck!").
- Rain makes the ball slippery and the pitch slower. Wind affects kicks.

### Phase 8: balance
- One balance block in `gameConfig.ts` (`CFG.balance`, `CFG.contact`), with a comment on every number.
- Changes:
  - Big hits are rarer: before, almost every tackle was one, which drove every carrier backwards.
  - Reach-out tries when tackled right by the line.
  - Ruck and scrum penalties are given evenly to both sides.
  - Driving mauls in the opposition 22.
  - A double tackle counts for both tacklers.
- The sim script measures more: time per phase, entries into the 22, line breaks, metres, kicks, possession and territory.

### Phase 9: broadcast look (original art, no TV-channel logos)
- New score clock:
  - competition badge
  - home team + colour strip, score, away team + colour strip
  - match clock with 1H/2H, HT, FT, 40+ and 80+
  - LIVE bug
- Flips under the clock for:
  - TRY + scorer
  - CONVERSION ✓ / missed
  - PENALTY GOAL
  - DROP GOAL + kicker
  - yellow card with countdown / red card
  - TMO REVIEW
  - TRY BONUS POINT
  - PENALTY TRY
- ADVANTAGE tab.
- Stat flashes at set pieces: possession, territory, tackles, metres, line breaks, penalties. These never show in the first part of a match and are spaced out.
- Replay: a logo wipe going in, plus viewfinder corner brackets while it plays.
- Screenshots at iPhone (844×390) and iPad (1180×820) sizes for every graphic: `docs/gameplay-2/phase9/`. Graphics sit in the top strip and the bottom centre, clear of the ball carrier's name tag and the corner touch controls.

## 4. How to measure

`SIM_URL=http://127.0.0.1:5295 SIM_MODE=ai SIM_PAR=3 node scripts/sim.cjs 50 medium out.json`

You can override any CFG value for a run with `SIM_CFG='{"balance":{"tackleBase":0.45}}'`.

## 5. Still not right

- **Tackle numbers and tackle success.** At 5-minute halves there are about 65–70 tackles a match with roughly 40% success. A real Test has 150–250 tackles at about 85%. Raising tackle success also dried up the tries, so I kept scoring realistic instead. Making both realistic needs longer matches or a different way to make line breaks.
- **Scores are under the 20–35 target on Medium and above** (12–18 points a team). Easy is far over it (69–13 on average).
- **Not checked on a real iPhone.** The 60fps target on iPhone 12+ is not verified. The Low graphics setting is still the fallback.
- **Line-up graphic, pre-match time/venue/weather card and a 3D Player of the Match** were not built. The existing POTM in the stats table and the player name strap are unchanged.
- **AFTER frames come from the Phase 7 build.** Balance (Phase 8) and the broadcast graphics (Phase 9) do not change how these actions look.
- **Some capture fallbacks.** Lineouts, kicks, tries and scrums are rare in a short AI match, so the frame-capture script forces one after 20 seconds if it has not happened yet.
