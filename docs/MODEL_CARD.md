# Model card: Icewire 2.0.1

**What it gives.** For an NHL skater in a given game: expected goals and assists, the chance of 1+ and 2+ goals or assists and 1+, 2+ and 3+ points, and a 90% range on each. All are conditional on the player taking the ice.

**Use it for** research and for checking whether a posted price looks reasonable. **Do not use it for** goalies, parlays, period props, preseason, or as evidence that betting pays.

## How it works

1. **Expected ice time** from the player's last games at four memory lengths, power-play time, position, rest, home ice and a recent change of club. Fitted, not entered by hand.
2. **Two penalised Poisson regressions**, goals and assists, on 19 inputs:

| Group | Inputs |
|---|---|
| Ice time | Projected minutes |
| Finishing and shooting | Goals, expected goals, shots, shot attempts per hour |
| Playmaking | First and second assists per hour |
| Line | Expected and actual goals while on the ice |
| Opponent | Goals, expected goals and shots allowed, penalty killing |
| Schedule | Home ice, own and opponent back-to-back |
| Status | Defence, under 40 games in the data |

   Each rate uses the memory length that forecast best in training, from half-lives of 4 to 140 games, and is pulled toward the average for the position when there is little history. A hot week moves a forecast a little; a new role moves it more.
3. **League drift.** Forecasts are scaled by this season's actual over expected scoring (now 1.04 for both), held near 1 early in a season.
4. **Chances** are Poisson tails. Points use the sum of the two means.
5. **Range.** How far players' true rates typically sit from forecast, measured from past misses. It does not include luck in a single game. Wider for players with under 40 and under 160 games.
6. **During games**, the pregame expectation is multiplied by the share usually still to come, given the clock and the lead.
7. **Lineup chance** is a separate model on who has dressed lately. An injury listing overrides it.

The browser computes forecasts from a 222 KB file and matches the Python model (tests cover both, rounding under .03%).

## Results

Unseen 2026-27 season, log loss for 1+ points: **.6037**, original .6236, smoothed player rate .6177. Calibration error 1.2% against 3.0%. Full tables in `VALIDATION.md`.

## When a price is shown as clearing

Every check must pass: game open, player matched, not started, not on the injury report, 85% likely to dress, line tested, price read in the last minute from the order book, 20 contracts on offer, Yes and No within 10¢ of a dollar, price 5¢ to 95¢, disagreement under three times the range's half width, and profit after fees **at the low end of the range**. Otherwise the page says "No qualifying opportunities at current prices."

## Known limits

- The checks have never been tested on real past prices. The forward test starts empty.
- It does not know about line changes, confirmed goalies, or illness before the injury report does.
- Players returning from long injuries are forecast from old ice time.
- Rookies have wide ranges and little evidence.
- Live scores arrive about a minute late, so live prices never qualify.
- The coefficients were fitted through 2025-26. Rebuild them each summer (see `RELEASE_READINESS.md`).

**Original model.** Kept in `assets/js/engine/original.js`, shown beside the new one and scored by the same code.
