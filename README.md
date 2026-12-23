# Icewire

NHL player prop research. It forecasts goals, assists and points for every skater who has played this season, shows how sure it is, and compares that with the price after fees. When nothing is worth paying for, it says so.

Forecasts are estimates, not advice. **No rule here has been shown to make money.**

![Overview on December 23, 2026](docs/screenshots/after/overview-1440.png)

## Does it work?

On 10,363 player games it had never seen, it beat the original Icewire on all seven props.

| 1+ points | Original | Now |
|---|---|---|
| Log loss (lower is better) | .6236 | **.6037** |
| Calibration error | 3.0% | **1.2%** |

Whether it finds good prices is unknown: no price history is held. See [Validation](docs/VALIDATION.md).

## Run it

Plain files, no build. Node 22 is needed for tests only.

```bash
python3 -m http.server 8000        # then open http://localhost:8000
npm ci
npm run check && npm test          # files, contrast, unit tests
npx playwright install chromium && npm run e2e && npm run perf
npm run legacy                     # the original site's tests
```

To rebuild tonight's forecasts, save this season's `skaters` and `goalies` files from [MoneyPuck's data page](https://moneypuck.com/data.htm) as `pipeline/work/zip/skaters-2026.zip` and `goalies-2026.zip`, then:

```bash
cd pipeline && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -m icewire.moneypuck work/zip work 2026
python -m icewire.publish work ../data/forecast
```

## Documents

| | |
|---|---|
| [Release readiness](docs/RELEASE_READINESS.md) | Gates, deploy, roll back, owner decisions |
| [Validation](docs/VALIDATION.md), [Model card](docs/MODEL_CARD.md) | How good the forecasts are and how they work |
| [Data sources](docs/DATA_SOURCES.md) | Terms, freshness, gaps |
| [Audit](docs/AUDIT.md) | What was wrong with the original |
| [Architecture](docs/ARCHITECTURE.md), [Decisions](docs/DECISIONS.md) | Structure and trade-offs |
| [Design system](docs/DESIGN_SYSTEM.md), [Product requirements](docs/PRD.md), [Roadmap](docs/ROADMAP.md) | |

The original site is kept in `archive/v1`.

## Credit

Player data from [MoneyPuck.com](https://moneypuck.com), free for non-commercial use. Prices from Polymarket US, schedule and scores from ESPN; this project is not affiliated with them, the NHL or any club. Code is MIT; data is not ([notice](data/NOTICE.md)).
