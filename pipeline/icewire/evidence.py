"""Collect measured results into validation.json for Model lab. Nothing is computed or rounded into a better number here.

    python -m icewire.evidence DATA OUT
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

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


def collect(data: Path) -> dict:
    load = lambda name: json.loads((data / name).read_text())
    dev, hold, live, line = load("champion-dev.json"), load("champion-holdout.json"), load("live.json"), load("lineup.json")
    registry, refine = load("dev-registry.json"), load("dev-refine.json")
    keep = ("log_loss", "brier", "auc", "ece10", "cal_slope")
    models = {m: {e: {k: registry["all"]["events"][e][m][k] for k in keep} for e in LABEL} for m in registry["all"]["events"]["g1"]}
    return trim({
        "schema": SCHEMA, "labels": LABEL, "integrity": load("integrity.json"),
        "holdout": {"season": 2026, "through": "2026-12-21", "all": card(hold["all"]), "eligible": card(hold["eligible"]), "coverage": hold["coverage"]},
        "development": {y: {g: card(dev[y][g]) for g in ("all", "eligible")} for y in ("2023", "2024", "2025")},
        "registry": {"rows": registry["all"]["rows"], "models": models, "gap_to_glm": {k: v for k, v in registry["all"]["paired"].items()}},
        "ablation": load("dev-ablation.json"), "shape": load("dev-shape.json"), "slices": load("dev-slices.json"), "selection": load("dev-selection.json"),
        "refine": {k: v for k, v in refine.items() if k in ("core_vs_full", "confirmed_goalie_vs_core", "level_1000_vs_core")}, "error": {"cv": dev["cv"], "point": dev["cv_point"], "coverage": dev["coverage"]},
        "live": {k: live[k] for k in ("source", "development_2025", "holdout_2026")}, "lineup": line, "simulation": load("simulate.json"),
        "folds": [{k: load(f"fold-{y}.json")[k] for k in ("season", "train_rows", "test_rows", "stack", "negative_binomial_size")} for y in (2023, 2024, 2025)]})


if __name__ == "__main__":
    print(write(Path(sys.argv[2]) / "validation.json", collect(Path(sys.argv[1]))))
