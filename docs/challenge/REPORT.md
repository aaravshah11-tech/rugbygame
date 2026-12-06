# Difficulty & challenge overhaul: results

All the tuning lives in one commented file: `src/game/difficulty.ts`.
How it was measured: `scripts/sim.cjs` plays full matches in a headless browser. Ireland v France,
New Zealand v South Africa, England v Scotland and Australia v Argentina, both ways round, 20 matches per level.
In "bot player" mode a scripted bot plays your side (it sprints, tackles, pushes scrums and picks lineout jumpers).
It stands in for a decent human. Win % counts a draw as half a win.

## Bot player vs CPU (same bot, old code vs new code)

| Level | Target | Before: win % | Before: avg margin | After: win % | After: avg margin | After: avg points difference |
|---|---|---|---|---|---|---|
| Easy | ~85% | 100% | +124 | 100% | +58 | 58 |
| Medium | ~60% | 100% | +38 | 85% | +14 | 15 |
| Hard | ~40% | 98% | +21 | 45% | -1 | 6 |
| Elite | ~25% | 38% | -4 | 25% | -7 | 8 |
| Legend (new) | ~10% | – | – | 8% | -8 | 8 |

Every level from Hard up is close: the average points difference is under 10. Raw tables are in `after-player*.txt` / `before-player-v2.txt`.
CPU tries per match went from about 0 to between 0.5 and 1. You now miss 20+ tackles at Hard and above, and the CPU turns you over 3 to 7 times a match.

## AI v AI (CPU-controlled "you" side, no bot sprint)
Before: Easy 100%, Medium 95%, Hard 38%, Elite 0%. After: Easy 100%, Medium 38%, Hard 18%, Elite 3%, Legend 8%.
This run used the tuning just before the final nudge (Easy, Medium and Elite were tightened slightly after it).

## What still doesn't hit the target (honest flags)
- **Easy and Medium are still easier than the targets** for the bot (100% and 85%). The bot is a strong, tireless player. A newer human should land nearer the targets, and Adaptive mode pulls the level towards you anyway.
- **Easy hands the CPU a -2 stat penalty** and your tacklers no longer get a bonus. That is the only "cheat" below Legend.
- **Legend gives the CPU +4 to every stat** (the only stat boost, as asked).
- **Scrum penalties** can feel harsh at Elite and Legend if you don't push. Collapses are rarer when you push in time.
- **Yellow cards** for repeated high tackles or ruck offences: 10 game minutes. Players saw about 1 to 2 per match at Legend in testing.

## Summary of changes
- CPU brain (`engine/brain.ts`): reads your last ~10 phases (going wide, stepping inside, kicking) and sets up for it. It finds gaps and mismatches, offloads in contact, draws and passes, and picks kicks: touch under pressure, box kicks, cross-field kicks, grubbers, or running the clock when ahead. At penalties it chooses posts or corner.
- Defence: holds its shape with no bunching and inside cover, rushes on Hard and above, drifts when you go wide, wingers and full-back cover kicks, a sweeper covers grubbers, double tackles on dangerous runners, smother tackles near the line, and it jackals isolated carriers.
- Your skill: tackle timing window tightens with level. Fatigue matters. Long or risky passes can be knocked on or intercepted. Spamming sidesteps or hand-offs stops working. You have to get under high balls. Isolated carriers get turned over.
- Set pieces: tighter scrum windows, stronger packs push harder, collapses and penalties. On Hard and above the lineout reads repeated throws. Mauls can be collapsed (penalty try risk). The CPU counter-rucks.
- Levels: Easy, Medium, Hard, Elite and the new **Legend**, with descriptions in the picker and a Rewards multiplier (x0.8 to x2.2). The optional **Adaptive** setting nudges the level after every match.
- Challenge goals: two bonus goals per match on the kick-off card, ticked off on the full-time card, with extra coins.
- Achievements: a new **Legend** set covers beating Legend with each nation, plus "Legendary" for the number of nations.
- Extras: Shah is rated 90. SE Davis takes every kick. Sam Griffiths runs the tee on (skippable). Fewer replays.
