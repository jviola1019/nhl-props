# Audit of the original site

Scope: commit `3f38269` as deployed, preserved in `archive/v1`. Method: code reading, 16 original tests, Chromium captures at 390 and 1440 px (`docs/screenshots/before`), live provider probes on 2026-12-23. File names below are in `archive/v1/assets`.

Severity: P0 broken for everyone, P1 wrong or misleading numbers, P2 degraded, P3 minor. Effort: S under a day, M days, L a week or more. Every correction is implemented unless the last column says otherwise.

| # | Sev | Finding and where | What a visitor saw | Cause | Correction | Effort | How it is verified |
|---|---|---|---|---|---|---|---|
| A1 | P0 | Schedule never loads. `hockey.js:3`, `pregame.js:152` | "Schedule unverified", empty board | `site.api.espn.com` sent no cross-origin header to Chromium; `site.web.api.espn.com` does. Why ESPN differs was not determined | One provider module, working host, visible failure state | S | Live render; scenario "provider down" |
| A2 | P1 | Chance is `(hits+2)/(n+4)` over the last 20 games, needing 15. `slate-model.js` `estimate`, `research` | Same chance against any opponent, home or away, first line or fourth | Counting instead of modelling; smoothing pulls everything toward 50% | Count model on ice time, shots, shot quality, opponent, rest | L | `VALIDATION.md` holdout |
| A3 | P1 | Fixed five-point rule on the best-looking side. `bestSide`, `ceiling` | Picks that look cheap because the estimate is wrong | Winner's curse; no uncertainty | Price must pay at the low end of a 90% range, plus 11 other checks | M | Selection study: claimed +10.5¢, realised −2.0¢ |
| A4 | P1 | Only the club leader per stat is considered. `listGames` | 6 names a game, not 36 or more | Uses the scoreboard's leader list as discovery | Every skater who has played this season (832) | M | Coverage counts on the page |
| A5 | P1 | Live picks scale a 20-game goal rate by the clock. `exchange.js` `candidate` | Live "opportunity" on delayed scores | No score effect; feed median 53 s behind, once 570 s | Remaining-share table by clock and lead; live prices never qualify | M | Holdout live table; scenario "live game" |
| A6 | P1 | Quote time taken from `transactTime`. `parseDepth` | Fresh prices hidden, or age misread | Field looks like last book change, not read time | Age from our own read time | S | Unit "quote state" |
| A7 | P1 | Bovada feed read without permission. `hockey.js:5` | Often blocked (403) | Undocumented endpoint; terms forbid reuse | Removed | S | No reference left in the app |
| A8 | P2 | Fee rounded up per contract. `fee` | Cost overstated: 46% at 25¢ for 100 contracts | Per-contract ceiling | Published formula at order size, half-even rounding, rate read from the market | S | Unit fee table |
| A9 | P2 | Seed dates hardcoded to 2026-12-12 and 13. `pregame.js:3` | Fallback useless after those days | One-off data | Removed; calendar from the schedule | S | Scenario "no games today" |
| A10 | P2 | "Tomorrow" is the default. `pregame.js` | Empty page on Dec 23 to 25 | No look-ahead | Next game day is the default | S | Same scenario |
| A11 | P2 | Game log parsing by column name, current season only. `form.js` | No numbers early in the season or for returning players | One endpoint, one season | Six seasons of game data, checked on load | M | Integrity report |
| A12 | P2 | Injury match on club and exact name; a failed report hides every pick without saying why. `flaggedPlayers`, `injuries` | Unmatched players passed as healthy; silent blanks | No count of misses | Name, club and position; ambiguous names refused; matched and missed counts shown. Any listed player still fails the health check | S | Unit and scenario tests |
| A13 | P2 | Polymarket match by guessed slug and exact name. `slugsFor`, `refsFrom` | Missing prices with no reason | Club codes vary | Both clubs, start time and slug checked; unmatched counted | S | Contract tests |
| A14 | P2 | Silent failures. Empty `catch` in `pregame.js:115`, `exchange.js:62`, `form.js` | Blank areas | Errors dropped | Health record per provider, shown in Settings | S | Failure scenarios |
| A15 | P2 | No retry, jitter or backoff after failures; several separate timers. `app.js:390-393`, `pregame.js:214` | Repeated failing requests | Independent timers | One scheduler, shared requests, jitter, pause after three failures | M | Unit scheduler tests |
| A16 | P2 | Pregame and live pages disagree: two estimates, two styles, two time rules | Different chance for one prop | Two code paths | One engine for every page | L | Scenario "same forecast on every page" |
| A17 | P3 | League day computed in Central, slugs in Eastern. `slate-model.js:2,36` | Risk near midnight only | Mixed zones | League day is Eastern; display zone is a setting | S | Clock-change unit tests |
| A18 | P3 | Odds conversion was correct but duplicated in 3 files | None | Copying | One tested module | S | Unit round trips |
| A19 | P3 | Tests cover parsing, not probability or pages; docs described one weekend | Defects shipped | No browser or numeric tests | See `RELEASE_READINESS.md` | M | CI |
| A20 | P2 | Static hosting: no stored prices, no server, everything recomputed per visitor | No track record | GitHub Pages | Nightly file build; browser-side forward test. A server is a later choice | M | `ledger.json` starts empty |

What was already good and kept: strict page policy, no injected HTML, polling paused in hidden tabs, American odds in parentheses, saved props in the browser, expiring quotes.

## Baseline measurements

Local server, live providers, 22 s after load, original site.

| Page | Width | Requests | Transfer | Layout shift | Largest paint |
|---|---|---|---|---|---|
| Pregame | 390 | 16 | 62 KB | .079 | 624 ms |
| Pregame | 1440 | – | 28 KB | .001 | 256 ms |
| Live | 390 | 19 | 209 KB | .092 | 904 ms |
| Live | 1440 | 17 | 136 KB | .051 | 288 ms |

These are fast partly because the schedule failed and little was drawn.

## Independent reviews of the new code

Two separate reviewers with no part in writing it, reading only. Neither found a P0 or critical issue.

**Correctness: 6 P1, 5 P2, all fixed.** Candidate books could be crowded out by implausible rows. The chosen day was lost between pages. Player pages ignored rest and neutral sites. Old box scores could move a traded player. A saved prop changed identity when its price appeared. An unstated fee was read as zero. A newer suspension was ignored. The funnel counted sides as contracts. One claim in Model lab was unsupported. Lineup chance was zero before a club's tenth game. A partial price outage was described as no prices.

**Security: 2 medium, 4 low.** Fixed: a design working page wrote names as HTML (deleted, and any unlisted page now fails the check); the publisher accepted implausible source data; a damaged address stopped the app; hostile feed numbers could freeze a page; a formula could slip through the CSV export. Open, needs the owner: the archived Bovada listings (see `RELEASE_READINESS.md`).

## Found in the final checks

| Severity | Finding | Impact | Correction |
|---|---|---|---|
| P1 | Order books were read before the first draw, so visible prices missed the first sweep | Up to 30 s of "Not confirmed" on most first loads | The page draws first; scenario added |
| P1 | Nothing re-read the books when a slow injury report arrived | A qualifying price hidden for up to 30 s | Sweep on first report; scenario added |
| P2 | Traded players joined the board only on the second build | Right only by luck of ordering | Price lists are matched before players are grouped |
| P1 | MoneyPuck refused the pipeline's download | The nightly job would have failed on day one | Stops with a clear message; needs their approval |

The first came to light as a picture test that failed now and then in CI. Its approved picture showed the fault, and has been replaced.
