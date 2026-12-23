# Roadmap

## Status

| Task | Priority | Status | Evidence | Blocker | Next |
|---|---|---|---|---|---|
| Audit and baseline | P0 | Done | `AUDIT.md` | | |
| Dataset and checks | P0 | Done | `DATA_SOURCES.md` | | |
| Models and holdout | P0 | Done | `VALIDATION.md` | | |
| Pricing and checks | P0 | Built, tested, **not proven on prices** | Unit and scenario tests | Price history | Forward test |
| Live forecasts | P1 | Goals validated; assists and points untested | `VALIDATION.md` | Assist times | Licensed play feed |
| New interface | P1 | Done | Scenarios, pictures | | |
| Accessibility | P1 | Automated and keyboard done | CI | | Screen-reader session with real users |
| Reviews | P1 | Done | `AUDIT.md` | | |
| Nightly forecasts | P1 | Built, off. Every step but the download proven in a clean clone | `forecast.yml` | MoneyPuck refuses automatic downloads | Ask them; refresh by hand meanwhile |
| Deployment | P1 | Waiting | `RELEASE_READINESS.md` | Owner approval | Merge |

## Next, in order

1. Settle ESPN and Polymarket terms, and ask MoneyPuck to approve a nightly download. Everything public depends on these.
2. Merge, keep forecasts fresh, and watch the ledger for two weeks.
3. Collect 500 settled forward-test props. Then judge the selection rule, with intervals.
4. If approved, buy price history and run the same rule on 2023-24 to 2025-26.
5. Confirmed goalies and lineups. The goalie who starts was worth about .0001 in log loss, so do this for lineup news, not accuracy.
6. Refit in summer with 2026-27 added. Hold out 2027-28.

## Not planned

Parlays (teammates' points are correlated), live picks (scores arrive late), accounts, a server without a licensed feed to protect.
