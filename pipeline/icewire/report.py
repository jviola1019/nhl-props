"""Champion/challenger tables from out-of-fold predictions."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .evaluate import crps_poisson, date_weights, holm, log_loss, paired, reliability, summary
from .models import poisson_deviance

EVENTS = {"g1": ("g", 1), "g2": ("g", 2), "a1": ("a", 1), "a2": ("a", 2), "p1": ("pts", 1), "p2": ("pts", 2), "p3": ("pts", 3)}
MODELS = ("icewire_v1", "league", "season", "beta_binomial", "ewma10", "ewma60", "logistic", "hier", "forest", "gbm", "glm", "stack")
COUNT = ("hier", "forest", "gbm", "glm", "stack")


def compare(frame: pd.DataFrame, champion: str, draws: int = 600) -> dict:
    codes, weights = date_weights(frame.date, draws)
    out = {"events": {}, "paired": {}, "counts": {}}
    pvalues = {}
    for event, (stat, need) in EVENTS.items():
        y = (frame[stat] >= need).to_numpy(float)
        out["events"][event] = {m: summary(y, frame[f"{event}|{m}"].to_numpy(float)) for m in MODELS if frame[f"{event}|{m}"].notna().all()}
        best = log_loss(y, frame[f"{event}|{champion}"].to_numpy(float))
        for m in out["events"][event]:
            if m != champion:
                result = paired(best, log_loss(y, frame[f"{event}|{m}"].to_numpy(float)), codes, weights)
                out["paired"][f"{event}|{m}"] = result
                pvalues[f"{event}|{m}"] = result["p"]
    for key, p in holm(pvalues).items():
        out["paired"][key]["p_holm"] = p
    for m in COUNT:
        g, a = frame[f"mu_g|{m}"].to_numpy(float), frame[f"mu_a|{m}"].to_numpy(float)
        out["counts"][m] = {}
        for stat, mu in (("g", g), ("a", a), ("pts", g + a)):
            y = frame[stat].to_numpy(float)
            out["counts"][m][stat] = {"deviance": poisson_deviance(y, mu), "mae": float(np.abs(y - mu).mean()), "rmse": float(np.sqrt(((y - mu) ** 2).mean())),
                                      "crps": float(crps_poisson(y, mu).mean()), "bias": float(mu.mean() - y.mean()), "pearson": float((((y - mu) ** 2) / mu).mean())}
    return out


def table(result: dict, metric: str = "log_loss", digits: int = 4) -> str:
    frame = pd.DataFrame({e: {m: v[metric] for m, v in rows.items()} for e, rows in result["events"].items()})
    return frame.round(digits).to_string()


if __name__ == "__main__":
    data, seasons = Path(sys.argv[1]), [int(v) for v in sys.argv[2:]]
    frame = pd.concat([pd.read_parquet(data / f"oof-{y}.parquet") for y in seasons], ignore_index=True)
    eligible = frame[frame.n20 >= 15].reset_index(drop=True)
    everyone = compare(frame, "glm")
    veteran = compare(eligible, "glm")
    print("ALL APPEARANCES", len(frame)); print(table(everyone)); print("\nBASELINE-ELIGIBLE (15+ prior games this season)", len(eligible)); print(table(veteran))
    print("\ncal slope"); print(table(veteran, "cal_slope", 3)); print("\nECE10"); print(table(veteran, "ece10"))
    print("\npaired glm - other, eligible"); print(pd.DataFrame(veteran["paired"]).T.round(5).to_string())
    print("\ncounts"); print(pd.DataFrame({(m, s): v for m, r in everyone["counts"].items() for s, v in r.items()}).T.round(4).to_string())
