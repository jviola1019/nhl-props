# Data sources

Checked 2026-12-23. Quotes are from the providers' own pages. This is a reading of the terms, not legal advice.

| Source | Used for | Access | Terms, in their words | Verdict |
|---|---|---|---|---|
| [MoneyPuck](https://moneypuck.com/data.htm) | All history and the forecast | Public CSV downloads, updated nightly | "free to use for non-commercial purposes"; "clearly credit MoneyPuck.com in all cases" | Fine while the site is non-commercial and credits them. Charging money needs their consent. Automatic downloads need it too: see below |
| [Polymarket US](https://docs.polymarket.us/) | Prices | Documented public API, no key, about 20 requests a second | Docs allow building "something that displays market information". [Terms](https://polymarket.us/tos) say data is for "personal, non-commercial use" and redistribution needs a licence | Read by each visitor's browser, never stored or republished here. A public launch should have written consent (data-licensing@polymarket.com) |
| ESPN `site.web.api.espn.com` | Schedule, scores, box scores, injuries | Undocumented | [Disney terms](https://disneytermsofuse.com/english/) forbid access by "robot, spider, script, or other automated means" | **Not permitted as written.** The original site already depended on it. Needs a licensed feed before launch |

**Automatic download refused.** During this work the season files linked on MoneyPuck's data page were fetched with a command-line tool. On 2026-12-23 their server answered the pipeline's own request with 403. Their page says non-approved scraping is blocked, so the pipeline now stops and says so. Ask them to approve one small download a day, or fetch the files by hand.

Not used, and why: **Bovada** (terms forbid reuse; removed). **Kalshi** (developer agreement limits the API to a member's own trading; also refuses browser calls). **NHL API** (terms forbid automated harvesting; no cross-origin access). **Hockey-Reference** (forbids tools built on its data). **Natural Stat Trick** (needs an approved key).

During research, bulk samples were pulled from NHL, ESPN and Polymarket before their terms had been read closely. Collection was stopped and every file deleted. No model or result here uses them.

## Historical prices

None are held, so past profit cannot be measured. The best lawful option found is [The Odds API](https://the-odds-api.com/historical-odds-data/): NHL player props from 2023-05-03, from $30 a month. Not purchased; it needs the owner's approval. Sportsbook prices would still not be exchange prices.

## Dataset

257,254 player games, 2021-22 to 2026-27 (through 2026-12-21). Five-on-five, power play and total rows are joined per player and game.

- Points equal goals plus assists in every row; teams dress 18 skaters in 99.1% to 99.9% of club games.
- One game (2025020964) had a single club in the source and is excluded.
- A run stops on duplicate rows, missing values, unknown clubs, impossible numbers, malformed names, or season scoring more than 25% from forecast.
- Missing values stay missing. Nothing is filled with zero.
- Arizona's history continues as Utah. Accents lost in the source are restored from `pipeline/icewire/names.json`.

Known gaps: no confirmed lineups or goalies ahead of time, no assist times, no line combinations. The box score feed replaces lineup guesses once a game starts.

## Fees and settlement

Polymarket US takers pay `rate × contracts × p × (1 − p)`, rounded half to even to the cent ([fees](https://docs.polymarket.us/fees.md)). The rate is read from each market (0.11 on every NHL market seen) and 0.11 is assumed if absent. If a player has no ice time, contracts settle at the last fair price, not at zero. Overtime counts, shootout goals do not. Forecasts are therefore conditional on the player taking the ice.

## Freshness

| Data | Refresh | Shown as |
|---|---|---|
| Schedule and scores | 20 s live, 1 min within 30 min of a start, otherwise 5 min | Time read |
| Box score | 20 s during a game | Time read, and stated as late |
| Listings | 2 min | Unverified until the order book is read |
| Order books | 30 s for close candidates, saved props and prices on screen | Fresh up to 60 s, delayed to 3 min, then stale |
| Injuries | 10 min | Time read |
| Forecast | Nightly file | "Through" date |

Polymarket allows caches to hold a book for 30 s, so a price labelled fresh was read under 60 s ago but may be up to 30 s older than that. ESPN's play feed ran a median 53 s behind the ice in one game (22 plays, 29 s to 570 s). That is one game, not a service level.
