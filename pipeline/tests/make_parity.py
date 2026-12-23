"""Regenerate tests/fixtures/parity.json: one synthetic published file and Python's answers for the browser to match.

    python tests/make_parity.py        (run inside pipeline/)
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from scipy.stats import poisson

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1])]
from conftest import CLUBS, league  # noqa: E402

from icewire.champion import Champion  # noqa: E402
from icewire.features import replay  # noqa: E402
from icewire.live import share  # noqa: E402
from icewire.publish import export, forecast  # noqa: E402

PARAMETERS = json.loads((Path(__file__).parents[1] / "icewire/parameters.json").read_text())


def build() -> dict:
    skaters, goalies = league()
    world, x = replay(skaters, goalies)
    train, now = (skaters.season < 2023).to_numpy(), (skaters.season == 2023).to_numpy()
    model = Champion().fit(skaters[train], x[train])
    out = export(model, world, skaters, 2023, model.mean(x[now], skaters.position[now]), {**PARAMETERS, "lineup": np.array(PARAMETERS["lineup"])}, datetime(2023, 12, 1, 9, tzinfo=timezone.utc))
    out["players"] = out["players"][::3]
    rng, cases = np.random.default_rng(8), []
    for player in out["players"]:
        rival = str(rng.choice([c for c in CLUBS if c != player["team"]]))
        home, own, opp = (bool(v) for v in rng.integers(0, 2, 3))
        day = f"2023-12-{rng.integers(5, 29):02d}"
        mu = forecast(out, player, rival, home, day, own, opp)
        cases.append({"player": player["id"], "opponent": rival, "home": home, "day": day, "tired": own, "opponentTired": opp, **mu, "p2": float(poisson.sf(1, mu["g"] + mu["a"]))})
    table = np.array(PARAMETERS["live"]["share"])
    live = [{"elapsed": int(t), "lead": int(k), "share": float(share(table, t, k))} for t in (0, 130, 1200, 2399, 3000, 3333, 3599) for k in (-4, -1, 0, 1, 3)]
    return {"note": "Synthetic league from pipeline/tests/conftest.py", "model": out, "cases": cases, "live": live}


if __name__ == "__main__":
    target = Path(__file__).parents[2] / "tests/fixtures/parity.json"
    target.write_text(json.dumps(build(), separators=(",", ":")) + "\n")
    print(target.stat().st_size)
