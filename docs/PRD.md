# Product requirements

**Problem.** Prop prices are easy to find and hard to judge. The original site offered a chance that ignored opponent, role and its own error, then suggested what to buy.

**Product.** A free research board that forecasts every skater, shows how sure it is, compares that with the price after fees, and says plainly when there is nothing worth paying for.

## People

These are working assumptions. Nobody has been interviewed.

| | Wants | Leaves if |
|---|---|---|
| Careful bettor | To know if one price is fair, quickly, on a phone | Prices are stale or claims are inflated |
| Fantasy player | Tonight's likely scorers | Needs an account or jargon |
| Analyst | Method, calibration, raw tables | Numbers cannot be checked |

## Jobs and journeys

1. *Is this price fair?* Overview or Props, find the player, see range against price, open the row, read which checks fail.
2. *Who should I watch tonight?* Games, pick one, read likely scorers and injuries.
3. *Can I trust this?* Model lab, read results against the original and the list of unknowns.
4. *Was it right?* Save a prop, return after the game, see the result beside the forecast.

## Requirements

| # | Must | Accepted when |
|---|---|---|
| R1 | Cover every skater who has played this season, not leaders | Counts for scheduled, forecast, priced and qualifying are on the page |
| R2 | Show chance, range, fair odds, offered odds, cost with fee, value, target price, age and source separately | All appear in an open prop row |
| R3 | American odds by default, e.g. (-110) | Default setting; other formats optional |
| R4 | Never show a pick that fails a check | Scenario tests for stale, thin, injured, live and implausible prices |
| R5 | Say so when nothing qualifies | The exact sentence appears with a reason |
| R6 | Work when a provider fails | Each provider can fail alone; the rest still works |
| R7 | Label every number's age | Eight quote states, one tag |
| R8 | Usable by keyboard and at 320 px | Layout, keyboard and automated accessibility suites pass |
| R9 | Publish evidence, including bad news | Model lab shows unknowns and rejected models |
| R10 | Load fast on a slow phone | Budgets in `RELEASE_READINESS.md` |

**Out of scope.** Placing bets, accounts, payments, parlays, goalies, other sports.

## Responsible design

No countdowns, streaks, "hot picks", notifications or profit figures from simulated bets. The number of picks is not a success measure. Reasons not to act get the same space as reasons to act. **Missing:** age and help-line notices. They differ by region and need the owner's choice before promotion. No legal review has been done.

## Measures

| Measure | Target | Today |
|---|---|---|
| Calibration error, 1+ points | Under 2% | 1.2% on the holdout |
| Forward test, settled props | 500 before any claim about the rule | 0 |
| Forecast file age in season | Under 36 hours | Nightly job is off, waiting on MoneyPuck |
| First view on a slow phone | Under 2.5 s | See `RELEASE_READINESS.md` |

There is no visitor tracking, so usage is unknown.

## Tests to run with real visitors

None has been run.

1. **Range or number first.** Does leading with the range make people describe a forecast as less certain? Judge by a one-question survey, not by clicks.
2. **Reason for "nothing qualifies".** One sentence or the full check table. Judge by whether people can say why.
3. **Phone layout.** Cards or a compact table. Judge by time to find a named player.

Stop any test that raises betting activity without improving understanding.

## Risks

| Risk | Weight | Answer |
|---|---|---|
| ESPN and Polymarket terms | High | Licence or consent before promotion |
| People treat research as advice | High | Checks, plain limits, no profit claims |
| Selection rule does not pay | High | Forward test before any claim |
| Source changes format | Medium | Validation stops publishing; page shows the date |
| One maintainer | Medium | Tests, no packages to update |
