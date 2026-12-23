"""Collect measured results into validation.json for Model lab. Nothing is computed or rounded into a better number here.

    python -m icewire.evidence DATA OUT
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

from .champion import coverage, persistent_error
from .publish import SCHEMA, write

LABEL = {"g1": "1+ goals", "g2": "2+ goals", "a1": "1+ assists", "a2": "2+ assists", "p1": "1+ points", "p2": "2+ points", "p3": "3+ points"}


def trim(value, digits=5):
    if isinstance(value, dict):
        return {k: trim(v, digits) for k, v in value.items()}
    if isinstance(value, list):
        return [trim(v, digits) for v in value]
    return round(value, digits) if isinstance(value, float) else value


def card(part: dict) -> dict:
    pick = ("n", "base", "log_loss", "brier", "auc", "cal_intercept", "cal_slope", "ece10", "ece20", "sharpness")
    return {"rows": part["rows"], "players": part["players"], "dates": part["dates"], "counts": part["counts"], "events": {
        e: {"champion": {k: v["champion"][k] for k in pick}, "reliability": v["reliability"],
            "original_reliability": v["rivals"].get("icewire_v1", {}).get("reliability"),
            "rivals": {n: {**{k: w[k] for k in pick}, "gap": w["gap"], "brier_gap": w["brier_gap"]} for n, w in v["rivals"].items()}} for e, v in part["events"].items()}}


def shown_range(data: Path, cv: dict) -> dict:
    """How often the 90% range shown on the site holds a player's season total. Describes stored forecasts; nothing is fitted to it."""
    dev, hold = pd.read_parquet(data / "champion-oof.parquet"), pd.read_parquet(data / "champion-holdout.parquet")
    return {"development_2025": coverage(dev[dev.season == 2025], persistent_error(dev[dev.season < 2025], 400), 0.9), "holdout_2026": coverage(hold, cv, 0.9)}


def extremes(data: Path) -> list:
    """Calibration of very small probabilities, pooled over markets in the development seasons. Bets against long shots depend on these."""
    f, out = pd.read_parquet(data / "champion-oof.parquet"), []
    need = {"g1": ("mu_g", 1, "g"), "g2": ("mu_g", 2, "g"), "a1": ("mu_a", 1, "a"), "a2": ("mu_a", 2, "a"), "p2": (None, 2, "pts"), "p3": (None, 3, "pts")}
    p = np.concatenate([poisson.sf(n - 1, f[m] if m else f.mu_g + f.mu_a) for m, n, _ in need.values()])
    y = np.concatenate([(f[s] >= n).to_numpy(float) for _, n, s in need.values()])
    for low, high in ((0, .0025), (.0025, .005), (.005, .01), (.01, .02), (.02, .05)):
        inside = (p >= low) & (p < high)
        out.append({"low": low, "high": high, "n": int(inside.sum()), "predicted": float(p[inside].mean()), "observed": float(y[inside].mean())})
    return out


def collect(data: Path) -> dict:
    load = lambda name: json.loads((data / name).read_text())
    dev, hold, live, line = load("champion-dev.json"), load("champion-holdout.json"), load("live.json"), load("lineup.json")
    registry, refine = load("dev-registry.json"), load("dev-refine.json")
    keep = ("log_loss", "brier", "auc", "ece10", "cal_slope")
    models = {m: {e: {k: registry["all"]["events"][e][m][k] for k in keep} for e in LABEL} for m in registry["all"]["events"]["g1"]}
    return trim({
        "schema": SCHEMA, "labels": LABEL, "integrity": load("integrity.json"), "player_games": len(pd.read_parquet(data / "skaters.parquet", columns=["g"])), "extremes": extremes(data),
        "holdout": {"season": 2026, "through": "2026-12-21", "all": card(hold["all"]), "eligible": card(hold["eligible"]), "coverage": hold["coverage"]},
        "development": {y: {g: card(dev[y][g]) for g in ("all", "eligible")} for y in ("2023", "2024", "2025")},
        "registry": {"rows": registry["all"]["rows"], "models": models, "gap_to_glm": {k: v for k, v in registry["all"]["paired"].items()}},
        "ablation": load("dev-ablation.json"), "shape": load("dev-shape.json"), "slices": load("dev-slices.json"), "selection": load("dev-selection.json"),
        "refine": {k: v for k, v in refine.items() if k in ("core_vs_full", "confirmed_goalie_vs_core", "level_1000_vs_core")}, "range": shown_range(data, dev["cv"]), "error": {"cv": dev["cv"], "point": dev["cv_point"], "coverage": dev["coverage"]},
        "live": {k: live[k] for k in ("source", "development_2025", "holdout_2026")}, "lineup": line, "simulation": load("simulate.json"),
        "folds": [{k: load(f"fold-{y}.json")[k] for k in ("season", "train_rows", "test_rows", "stack", "negative_binomial_size")} for y in (2023, 2024, 2025)]})


if __name__ == "__main__":
    print(write(Path(sys.argv[2]) / "validation.json", collect(Path(sys.argv[1]))))
