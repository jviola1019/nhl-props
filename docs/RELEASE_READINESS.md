# Release readiness

Branch `claude/funny-mayer-dbntph`. Nothing has been merged or deployed.

**Verdict: the software is ready to deploy as a personal, non-commercial research page. It is not ready for public promotion** until the provider terms are settled.

## Gates

| Gate | Result | Evidence |
|---|---|---|
| G01 Baseline captured | PASS | `docs/screenshots/before`, `AUDIT.md` |
| G02 Build | PASS | No build step; `npm run check` |
| G03 Existing features kept | PASS | 16 original tests; old links, saves and odds formats have scenarios. Bovada prices removed on purpose |
| G04 Schedule | PASS | Late game, clock change, postponed, delayed, no games |
| G05 Player identity | PASS | Accents, namesakes and trades tested; ambiguous names refused |
| G06 Roster coverage | PASS | 832 skaters; counts shown on the page |
| G07 Injuries | PASS | Listed players excluded; no report means no picks |
| G08 Market identity | PASS | Clubs, start time, player, stat and line must match |
| G09 Quote freshness | PASS | Eight states; 60 s limit |
| G10 Fees and pricing | PASS | Published fee examples, odds round trips |
| G11 Dataset integrity | PASS | `DATA_SOURCES.md` |
| G12 No leakage | PASS | Changing later games leaves earlier features unchanged (Python test) |
| G13 Original reproduced | PASS | Same estimate, limit and fee as the archived code for every possible record |
| G14 Out-of-sample test | PASS | Better on 7 of 7 props |
| G15 Calibration | PASS | Error 0.2% to 1.2% |
| G16 Distribution checks | PASS | Rare outcomes slightly under; simulator off by about a point on assists, not used for numbers |
| G17 Uncertainty | PASS | 90% range held 90% to 92% |
| G18 Selection rule validated | **UNSUPPORTED** | No real past prices. Simulation only |
| G19 Economic backtest | **BLOCKED** | Needs a paid price history and approval |
| G20 Forward testing | PASS | Built and tested. No results yet. The nightly half waits on MoneyPuck's agreement |
| G21 Live reconciliation | PASS | Pregame to live to final without reload |
| G22 Provider failure | PASS | Timeout, 503, bad reply, offline |
| G23 Responsive | PASS | 9 widths × 15 pages, no sideways scroll |
| G24 Navigation | PASS | Eight sections; back, reload and damaged links |
| G25 Interactions | PASS | 39 scenarios |
| G26 Visual regression | PASS | 8 approved pictures, 1% limit |
| G27 Keyboard | PASS | 6 scripted tests |
| G28 Automated accessibility | PASS | axe-core, WCAG 2.2 AA rules, light and dark, no violations |
| G29 Phone use | PASS | Emulated only; no real device was used |
| G30 Speed | PASS | Table below |
| G31 Security review | PASS | No critical or high findings; two owner decisions open |
| G32 Dependencies | PASS | Site has none; `npm audit` finds none in the two test packages; Python hash-locked |
| G33 CI | PASS | Three jobs on every push |
| G34 Documents | PASS | This folder |
| G35 Deployment | **BLOCKED** | Owner's merge and terms decisions; MoneyPuck's server refuses the automatic download |
| G36 Independent review | PASS | Two reviewers, 17 findings; fixed except the archived listings |

Not tested: Firefox, Safari, real phones, screen readers with real users. An automated accessibility pass is not a claim of legal compliance.

## Speed

Phone is 4× slower processor, 1.6 Mbps, 150 ms delay. Budgets fail CI.

| | Budget | Phone | Desktop |
|---|---|---|---|
| Largest paint | 2.5 s | 1.45 s | 0.09 s |
| Response to a tap | 200 ms | 168 ms | 40 ms |
| Layout shift | .10 | .007 | .019 |
| Script | 60 KB | 57 KB | 57 KB |
| Own files | 230 KB | 154 KB | 154 KB |

These use pretend providers. With real ones on 2026-12-23 the first view took 440 KB and 73 requests, layout shift .013. Lab figures only; there are no visitor measurements.

## Decisions for the owner

1. **ESPN terms** forbid automated reading. The original site already did this. License a feed, get consent, or accept the risk.
2. **Polymarket terms** limit data to personal, non-commercial use. Ask data-licensing@polymarket.com before promoting the site.
3. **MoneyPuck** is free for non-commercial use with credit. Ads or fees need their consent. **Their server refused this project's automatic download (403) on 2026-12-23**, so ask them to approve a small nightly download before turning the job on. It was not worked around.
4. **`archive/v1/data/listings-2026-12-12.json`** holds 1,774 selections from Bovada, already public on `main`. Recommended: delete. It was left because it is existing work.
5. Buy price history for a backtest, about $30 a month.
6. Age and help-line notices for the regions served.

## Deploy

1. Merge the branch to `main`. Pages serves the repository root, assuming its settings are unchanged; they could not be read from here.
2. Open the site. Check that games appear, the forecast date is recent, and Settings shows each source as working.
3. Refresh forecasts by hand: download `skaters` and `goalies` for the season from [MoneyPuck's data page](https://moneypuck.com/data.htm) into `pipeline/work/zip` as `skaters-2026.zip` and `goalies-2026.zip`, run the two commands in the README, and commit `data/forecast`.
4. Once MoneyPuck approves automatic downloads, set the repository variable `PUBLISH_FORECASTS` to `true` and run "Publish forecasts" once. It then commits to `main` each morning. If `main` is protected, allow the workflow to push. Until then the job would stop with a message and change nothing.

The current file runs through 2026-12-21, and the page shows that date.

## Roll back

`git revert -m 1 <merge commit>` and push. The old site returns unchanged. It will not show props saved in the new version, or older saves the new version has already matched to a player and renamed. To stop only the nightly job, set the variable to `false`.

## Each September

1. Put every season's files in `pipeline/work/zip`, including the one just finished and the new season's first games. Then `python -m icewire.moneypuck work/zip work 2021 … 2027` and `python -m icewire.base work`.
2. Set `SEASON` in `.github/workflows/forecast.yml`.
3. Review calibration for the past season before refitting. A new design needs a new untouched season.

The job stops with a clear message if step 1 is missed.
