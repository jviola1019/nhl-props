# Validation

All numbers come from `data/forecast/validation.json`, written by the pipeline and shown in Model lab. Log loss is lower-is-better throughout.

## Protocol

1. Features for a game use only games dated before it. The same code builds training rows and live forecasts.
2. Development used 2023-24, 2024-25 and 2025-26 (141,639 player games). Each season was forecast by models trained and tuned on earlier seasons only. 2021-22 warms up the player histories.
3. The design was frozen in commit `8c2759a`. The 2026-27 season (through 2026-12-21) was then scored once.
4. Intervals resample whole game days. Holm's correction covers the seven props and, separately, the ablations.

Two changes came after the holdout was opened:

- The error range for players with little history was widened, because a short record had produced an error of zero. It changes ranges, not chances, and the coverage below is with the change. Coverage at 90% was worked out later from the stored forecasts; at the 80% level first used it was 82.9%, 83.1% and 81.6%.
- Lineup chances now exist before a club's tenth game. Checked on two seasons the fit had not seen: log loss .234 against .249 for "played last game", 11,628 rows.

## Final holdout, against the original

Rows where the original could give a number: 10,363 player games, 635 players, 50 dates. "Smoothed player rate" is a fair simple rival.

| Prop | Happened | Icewire 2 | Original | League average | Smoothed player rate | Gain over original (95% interval) |
|---|---|---|---|---|---|---|
| 1+ goals | 16.5% | **.4128** | .4381 | .4343 | .4220 | 0.0253 (0.0204 to 0.0301) |
| 2+ goals | 2.0% | **.0880** | .1515 | .0956 | .0928 | 0.0635 (0.0595 to 0.0671) |
| 1+ assists | 26.2% | **.5351** | .5580 | .5761 | .5491 | 0.0230 (0.0183 to 0.0270) |
| 2+ assists | 4.5% | **.1644** | .2123 | .1829 | .1722 | 0.0479 (0.0432 to 0.0525) |
| 1+ points | 37.5% | **.6037** | .6236 | .6568 | .6177 | 0.0199 (0.0145 to 0.0249) |
| 2+ points | 10.1% | **.2867** | .3237 | .3234 | .3003 | 0.0370 (0.0311 to 0.0422) |
| 3+ points | 2.3% | **.0922** | .1567 | .1079 | .1003 | 0.0644 (0.0594 to 0.0692) |

Every interval excludes zero; Holm-adjusted p is below .001 for all seven.

| Prop | Brier (original) | AUC (original) | Slope | Calibration error (original) |
|---|---|---|---|---|
| 1+ goals | .1282 (.1361) | 0.700 (0.657) | 1.00 | 0.7% (5.9%) |
| 2+ goals | .0192 (.0272) | 0.781 (0.636) | 0.92 | 0.3% (8.5%) |
| 1+ assists | .1775 (.1865) | 0.676 (0.637) | 1.04 | 1.0% (4.9%) |
| 2+ assists | .0406 (.0487) | 0.746 (0.684) | 0.96 | 0.6% (8.1%) |
| 1+ points | .2080 (.2167) | 0.695 (0.664) | 1.05 | 1.2% (3.0%) |
| 2+ points | .0820 (.0908) | 0.754 (0.701) | 0.98 | 0.7% (7.2%) |
| 3+ points | .0212 (.0292) | 0.819 (0.687) | 0.95 | 0.3% (8.4%) |

## Final holdout, every player

21,203 player games, 832 players, 82 dates. Expected against actual: goals 3,624 and 3,690, assists 6,201 and 6,231, points 9,824 and 9,921.

| Prop | Happened | Log loss | Slope | Calibration error |
|---|---|---|---|---|
| 1+ goals | 15.3% | .3948 | 0.99 | 0.6% |
| 2+ goals | 1.9% | .0819 | 0.98 | 0.2% |
| 1+ assists | 24.5% | .5176 | 1.03 | 1.2% |
| 2+ assists | 4.1% | .1510 | 1.03 | 0.4% |
| 1+ points | 35.1% | .5913 | 1.05 | 0.9% |
| 2+ points | 9.1% | .2653 | 1.00 | 0.4% |
| 3+ points | 2.0% | .0833 | 0.96 | 0.2% |

The 90% range shown on the site, with luck added, held 92.1% of players' season goals, 92.4% of assists and 90.4% of points (90.3%, 91.9% and 90.2% in 2025-26 using earlier seasons only). It is slightly wide.

## Champion and challengers (development seasons)

| Model | 1+ goals | 1+ assists | 1+ points | 2+ points |
|---|---|---|---|---|
| League average | .4097 | .5496 | .6390 | .2947 |
| Season rate, unsmoothed | .4669 | .6106 | .6962 | .3165 |
| Season rate, smoothed | .3976 | .5259 | .6041 | .2727 |
| Recent form, 10-game half-life | .4180 | .5420 | .6162 | .2714 |
| Recent form, 60-game half-life | .4001 | .5271 | .6049 | .2649 |
| Separate logistic models | .3885 | .5132 | .5894 | .2614 |
| Ice time times rate | .3907 | .5167 | .5939 | .2632 |
| Random forest | .3999 | .5249 | .6077 | .2699 |
| Gradient boosting | .3889 | .5135 | .5896 | .2614 |
| Penalised Poisson, all inputs | .3885 | .5131 | .5892 | .2615 |
| Blend | .3884 | .5128 | .5889 | .2612 |

The blend beats the single Poisson model by .0001 to .0003, too little to justify four models and a harder audit. Gradient boosting was no better. The published model keeps 19 of the inputs and adds a correction for league-wide scoring drift, which improved 1+ points by .0002.

## What each input group is worth

Increase in Poisson deviance, in ten-thousandths, when the group is removed. `*` survives Holm's correction.

| Inputs removed | Goals | Assists |
|---|---|---|
| Ice time | 23.8* | 42.7* |
| Finishing | 3.6* | 0.6 |
| Shooting | 2.4* | -0.4 |
| Playmaking | -0.0 | 13.3* |
| Line quality | -0.3 | 2.5* |
| Power play | 0.3 | -0.0 |
| Own team | 0.4 | 0.9 |
| Opponent | 4.6* | 7.5* |
| Goaltending | 0.1 | 0.2 |
| Schedule | 1.5 | 2.8 |
| Status | 0.6 | 0.5 |
| Home only | 0.7 | 1.1 |
| Travel | -0.1 | -0.2 |
| Recent form | 0.2 | 0.3 |

Ice time matters most by far. Travel, goaltending, own-team strength and short-term form did not earn a place. Rest and home ice are kept as small, well-understood effects, not as proven gains.

## Slices (development seasons)

Forecast / actual, before the league drift correction.

| Slice | Rows | 1+ goals | 1+ assists | 1+ points |
|---|---|---|---|---|
| Season: 2023 | 47,221 | 15.4% / 15.1% | 23.9% / 24.0% | 34.7% / 34.5% |
| Season: 2024 | 47,224 | 14.5% / 14.9% | 22.7% / 23.6% | 33.1% / 34.2% |
| Season: 2025 | 47,194 | 14.5% / 15.2% | 23.0% / 24.1% | 33.4% / 34.7% |
| Position: Defence | 47,663 | 6.9% / 7.0% | 21.8% / 22.6% | 26.8% / 27.6% |
| Position: Forward | 93,976 | 18.8% / 19.2% | 23.9% / 24.5% | 37.2% / 38.0% |
| Venue: Away | 70,822 | 14.4% / 14.6% | 22.6% / 23.1% | 32.9% / 33.5% |
| Venue: Home | 70,817 | 15.2% / 15.5% | 23.9% / 24.7% | 34.6% / 35.5% |
| Experience: 40 to 160 | 36,294 | 12.2% / 12.5% | 19.1% / 19.6% | 28.4% / 29.0% |
| Experience: Over 160 | 93,612 | 16.4% / 16.8% | 25.8% / 26.6% | 37.0% / 38.0% |
| Experience: Under 40 games in data | 11,733 | 10.2% / 9.5% | 15.5% / 15.6% | 23.9% / 23.4% |
| Season stage: First 10 games | 24,929 | 13.0% / 13.4% | 20.7% / 21.4% | 30.3% / 31.1% |
| Season stage: Game 31 on | 74,043 | 15.7% / 16.1% | 24.6% / 25.4% | 35.6% / 36.6% |
| Season stage: Games 11 to 30 | 42,667 | 14.2% / 14.3% | 22.3% / 22.7% | 32.5% / 32.9% |
| Projected ice: 13 to 17 min | 49,000 | 14.1% / 14.5% | 19.7% / 20.5% | 30.7% / 31.5% |
| Projected ice: Over 17 min | 64,297 | 17.5% / 17.9% | 30.9% / 31.7% | 42.0% / 43.0% |
| Projected ice: Under 13 min | 28,342 | 9.8% / 9.7% | 11.8% / 12.0% | 20.3% / 20.3% |

## Distribution checks

- Counts are close to Poisson: dispersion 1.02 for goals, 1.04 for assists and points. A negative binomial fit collapsed to Poisson.
- A player's goals and assists are almost independent after the forecast (correlation .001). Teammates' points are not (.10), so parlays must not multiply these chances. None are offered.
- Rare outcomes run slightly under. Longshot prices below 5¢ are therefore never eligible.

| Forecast | Rows | Average forecast | Happened |
|---|---|---|---|
| 0% to 0.25% | 77,623 | 0.13% | 0.15% |
| 0.25% to 0.5% | 48,648 | 0.37% | 0.40% |
| 0.5% to 1% | 70,923 | 0.74% | 0.82% |
| 1% to 2% | 94,738 | 1.46% | 1.57% |
| 2% to 5% | 151,267 | 3.32% | 3.50% |

- A goal-by-goal simulator (150 games, 4,000 runs) produced no impossible score lines. It agrees with the formulas on goals. Its assist and point chances differ by about one percentage point per player, more than simulation noise, so it is a check and not a source of published numbers.

## Forecasts during games (holdout)

Chance of at least one more goal by a player.

| Minutes played | Rows | Icewire 2 | Clock only | Original |
|---|---|---|---|---|
| 20 | 14,632 | .3654 | .3656 | .3856 |
| 40 | 14,632 | .2431 | .2435 | .2549 |
| 50 | 14,632 | .1712 | .1730 | .1796 |
| 55 | 14,632 | .1293 | .1346 | .1381 |

The clear gain over a clock alone is late in games. Assists have no event times in the source, so **live assists and points are untested** and marked so.

## Lineups (holdout)

Chance of dressing, 19,292 rows: log loss .2485 against .2667 for "played last game", AUC .922, calibration error 1.4%. The simple rule has the lower calibration error (0.6%).

## Is the edge real?

**Past profit is unsupported.** No licensed history of executable prices is held, so there is no backtest and no profit claim.

What was tested is the original selection rule against simulated prices, with the new model's fair odds standing in for an informed market. It flagged 40,622 of 172,648 contracts, claimed +10.5¢ on each and got −2.0¢ (−2.5 to −1.4) after fees. This shows the rule picks its own errors when the market is informed. It says nothing about real prices.

The new checks (ranges, spread, size, plausibility) are judgement, not proven on prices. Forward testing is in place: the browser records each saved or qualifying price before the game and settles it from the box score, and the nightly job scores each published file on the games that followed it. Both start empty.

## Reproduce

First put the `skaters` and `goalies` files for each season, from [MoneyPuck's data page](https://moneypuck.com/data.htm), in `pipeline/work/zip` as `skaters-2021.zip` and so on.

```bash
cd pipeline && python3 -m venv .venv && .venv/bin/pip install -r requirements-research.txt && . .venv/bin/activate
python -m icewire.moneypuck work/zip work 2021 2022 2023 2024 2025 2026
python -m icewire.features work
for s in 2023 2024 2025; do python -m icewire.experiments work $s; done
for t in registry ablation shape slices selection; do python -m icewire.research work $t; done
python -m icewire.refine work
python -m icewire.champion develop work && python -m icewire.champion holdout work
python -m icewire.live work && python -m icewire.lineup work && python -m icewire.simulate work
python -m icewire.evidence work ../data/forecast
python -m icewire.base work && python -m icewire.publish work ../data/forecast
```

`icewire.live` also needs the shot files from MoneyPuck's data page, saved in `work` as `shots-2021-2025.zip` and `shots-2026.zip`.

MoneyPuck revises past data and adds games nightly, so a later download will not match to the last digit.
