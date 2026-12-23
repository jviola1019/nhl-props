# Decisions

| # | Decision | Why | Given up |
|---|---|---|---|
| 1 | Stay static on GitHub Pages | No server cost or secrets; nothing needs an account | No shared price history, no push updates |
| 2 | Publish forecasts nightly, compute chances in the browser | One 222 KB file covers any matchup, instantly | Forecasts change once a day |
| 3 | Poisson regression over boosting or a blend | Within .0003 of the best, readable, exact in two languages | That .0003 |
| 4 | Train on MoneyPuck only | The one source whose terms allow it; has ice time and shot quality | Assist times, lineups. Non-commercial only |
| 5 | Price must pay at the low end of the range | Replaces the five-point rule; larger margin where the forecast is less sure | Some good prices missed |
| 6 | Huge disagreement is treated as missing news | The market usually knows first | Real outliers |
| 7 | Prices only from 5¢ to 95¢ | Rare outcomes run slightly under forecast; a tenth of a cent decides them. **Judgement, not measured on prices** | Longshots |
| 8 | Live prices never qualify | Scores were a median 53 s late | Live signals |
| 9 | Remove Bovada, do not add Kalshi | Terms | Price comparison |
| 10 | Keep ESPN, flagged as a launch blocker | Already in use; no free licensed feed found | Terms risk, owner's call |
| 11 | No framework, no build step, no runtime packages | 57 KB of script, nothing to patch | More hand-written code |
| 12 | "Ice sheet" design | See `DESIGN_SYSTEM.md` | |
| 13 | One feed for all pages; old `game.html` links redirect | Two code paths had drifted apart | |
| 14 | Move v1 to `archive/v1` | Keeps the benchmark runnable without shipping it | |
| 15 | Nightly publishing is off until the owner turns it on | It commits to the live branch, and MoneyPuck's server refuses the download until they approve it. Not worked around | Forecasts age unless refreshed by hand |
| 16 | American odds by default, decimal and cents as options | Requested | |
