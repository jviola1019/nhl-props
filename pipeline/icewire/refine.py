"""Final design choices on development seasons: feature-set size, league-level drift correction, and the value of a confirmed goalie.

    python -m icewire.refine DATA
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

from .evaluate import date_weights, ece, log_loss, paired
from .experiments import EVENTS, usable
from .features import World
from .models import Design, poisson_ridge, predict

FOLDS = (2023, 2024, 2025)
CORE = ("log_toi", "g", "ixg", "sog", "att", "a1", "a2", "onxg", "ong", "opp_ga", "opp_xga", "opp_sa", "opp_pkt", "opp_pk", "home", "own_b2b", "opp_b2b", "defence", "rookie")


def level(dates: np.ndarray, actual: np.ndarray, expected: np.ndarray, weight: float) -> np.ndarray:
    """Season-to-date league scoring divided by what the model expected, shrunk to one by `weight` expected events. Prior days only."""
    table = pd.DataFrame({"d": dates, "a": actual, "e": expected}).groupby("d").sum()
    prior = table.cumsum().shift(1).fillna(0.0)
    return ((prior.a + weight) / (prior.e + weight)).reindex(dates).to_numpy()


def confirmed_goalie(skaters: pd.DataFrame, goalies: pd.DataFrame) -> np.ndarray:
    """The value of the goalie who really started, rated from earlier games only."""
    world, value = World(), {}
    nets = goalies[goalies.icetime > 0].sort_values(["date", "icetime"])
    for _, day in nets.groupby("date", sort=True):
        for (game, team), rows in day.groupby(["gameId", "playerTeam"]):
            value[game, team] = world.goalie_value(int(rows.playerId.iloc[-1]))
        for goalie, shots, against, expected in day[["playerId", "ongoal", "goals", "xGoals"]].itertuples(index=False):
            world.goalies[goalie] = world.goalies.get(goalie, np.zeros(3)) * 0.98 + np.array([shots, against, expected])
    return np.array([value.get(k, 0.0) for k in zip(skaters.gameId, skaters.opposingTeam)])


def score(table: pd.DataFrame, reference: dict, trial: dict, codes, weights) -> dict:
    out = {}
    for event, (stat, need) in EVENTS.items():
        y = (table[stat] >= need).to_numpy(float)
        tail = lambda m: poisson.sf(need - 1, m["g"] + m["a"] if stat == "pts" else m[stat])
        a, b = tail(trial), tail(reference)
        out[event] = {**paired(log_loss(y, a), log_loss(y, b), codes, weights), "ece10": ece(y, a, 10), "ece10_reference": ece(y, b, 10)}
    return out


def run(data: Path) -> dict:
    s, x, nets = (pd.read_parquet(data / n) for n in ("skaters.parquet", "x.parquet", "goalies.parquet"))
    s, x, nets = s[s.season <= max(FOLDS)], x[(s.season <= max(FOLDS)).to_numpy()], nets[nets.season <= max(FOLDS)]
    known = x.assign(goalie=confirmed_goalie(s, nets), goalie_sure=1.0)
    ok, parts = usable(s), {}
    for season in FOLDS:
        train, test = ok & (s.season < season).to_numpy(), (s.season == season).to_numpy()
        for name, inputs in (("full", x), ("goalie", known)):
            design = Design().fit(inputs[train], s[train])
            z, zt = design.matrix(inputs[train], s.position[train]), design.matrix(inputs[test], s.position[test])
            sets = {"full": np.ones(z.shape[1], bool), "core": np.array([True] + [n in CORE for n in design.names]),
                    "core+goalie": np.array([True] + [n in CORE or n == "goalie" for n in design.names])}
            for label, keep in sets.items():
                if name == "goalie" and label != "core+goalie" or name == "full" and label == "core+goalie":
                    continue
                for t in ("g", "a"):
                    parts.setdefault((label, t), []).append(predict(zt[:, keep], poisson_ridge(z[:, keep], s[t].to_numpy(float)[train], 30.0)))
    table = pd.concat([s[s.season == f] for f in FOLDS])
    codes, weights = date_weights(table.date, 600)
    mean = {label: {t: np.concatenate(parts[label, t]) for t in ("g", "a")} for label in ("full", "core", "core+goalie")}
    out = {"core_vs_full": score(table, mean["full"], mean["core"], codes, weights), "confirmed_goalie_vs_core": score(table, mean["core"], mean["core+goalie"], codes, weights)}
    for weight in (100, 300, 1000, 3000):
        fixed = {}
        for t in ("g", "a"):
            pieces = [mean["core"][t][(table.season == f).to_numpy()] for f in FOLDS]
            fixed[t] = np.concatenate([m * level(table.date[table.season == f].to_numpy(), table[t][table.season == f].to_numpy(float), m, weight) for f, m in zip(FOLDS, pieces)])
        out[f"level_{weight}_vs_core"] = score(table, mean["core"], fixed, codes, weights)
        mean[f"level_{weight}"] = fixed
    out["bias"] = {k: {str(f): {t: float(v[t][(table.season == f).to_numpy()].sum() / table[t][table.season == f].sum()) for t in ("g", "a")} for f in FOLDS} for k, v in mean.items()}
    return out


if __name__ == "__main__":
    data = Path(sys.argv[1])
    result = run(data)
    (data / "dev-refine.json").write_text(json.dumps(result, indent=1))
    for name, rows in result.items():
        if name != "bias":
            print(f"{name:26s}", {e: f"{r['diff']*1e4:+.2f} [{r['low']*1e4:+.1f},{r['high']*1e4:+.1f}] {r['ece10_reference']:.4f}>{r['ece10']:.4f}" for e, r in rows.items() if e in ("g1", "a1", "p1", "p2")})
    print(json.dumps({k: v for k, v in result["bias"].items()}))
