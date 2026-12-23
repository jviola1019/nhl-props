"""Goal-by-goal simulation, kept as a check on the analytic model.

    python -m icewire.simulate DATA

Team goals are Poisson; each goal picks a scorer by expected goals and zero, one or two helpers by expected assists.
Hockey's accounting then holds in every simulated game. Marginals should match the analytic Poisson probabilities.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

HELPERS = np.array([0.063, 0.187, 0.750])


def team_game(mu_g: np.ndarray, mu_a: np.ndarray, runs: int, rng, helpers=HELPERS) -> tuple[np.ndarray, np.ndarray]:
    n, k = len(mu_g), rng.poisson(mu_g.sum(), runs)
    run = np.repeat(np.arange(runs), k)
    scorer = rng.choice(n, len(run), p=mu_g / mu_g.sum())
    order = np.log(mu_a)[None, :] + rng.gumbel(size=(len(run), n))      # Gumbel top-2 draws helpers without replacement
    order[np.arange(len(run)), scorer] = -np.inf
    first = order.argmax(1)
    order[np.arange(len(run)), first] = -np.inf
    second = order.argmax(1)
    count = rng.choice(3, len(run), p=helpers)
    goals, assists = np.zeros((runs, n), int), np.zeros((runs, n), int)
    np.add.at(goals, (run, scorer), 1)
    np.add.at(assists, (run[count >= 1], first[count >= 1]), 1)
    np.add.at(assists, (run[count == 2], second[count == 2]), 1)
    return goals, assists


def check(frame: pd.DataFrame, games: int = 150, runs: int = 4000, seed: int = 17) -> dict:
    rng = np.random.default_rng(seed)
    per_goal = frame.a.sum() / frame.g.sum()
    keys = list(frame.groupby(["gameId", "playerTeam"]).groups)
    rows, correlation, broken = [], [], 0
    groups = frame.groupby(["gameId", "playerTeam"])
    for key in [keys[i] for i in rng.choice(len(keys), games, replace=False)]:
        team = groups.get_group(key)
        g, a = team_game(team.mu_g.to_numpy(), team.mu_a.to_numpy(), runs, rng)
        broken += int((a.sum(1) > 2 * g.sum(1)).sum())
        p = g + a
        z = (p - p.mean(0)) / np.maximum(p.std(0), 1e-9)
        c = (z.T @ z) / runs
        correlation.append((c.sum() - np.trace(c)) / (len(c) * (len(c) - 1)))
        rows.append(pd.DataFrame({"sim_g1": (g >= 1).mean(0), "sim_a1": (a >= 1).mean(0), "sim_p1": (p >= 1).mean(0), "sim_p2": (p >= 2).mean(0), "g1": team.g1.to_numpy(), "a1": team.a1.to_numpy(),
                                  "p1": team.p1.to_numpy(), "p2": team.p2.to_numpy(), "g": team.g.to_numpy(), "a": team.a.to_numpy()}))
    table = pd.concat(rows)
    out = {"games": games, "runs": runs, "seed": seed, "impossible_games": broken, "assists_per_goal_observed": float(per_goal), "teammate_points_correlation": float(np.mean(correlation))}
    for e in ("g1", "a1", "p1", "p2"):
        error = np.sqrt(table[e] * (1 - table[e]) / runs)
        out[e] = {"mean_analytic": float(table[e].mean()), "mean_simulated": float(table[f"sim_{e}"].mean()), "mean_absolute_gap": float((table[e] - table[f"sim_{e}"]).abs().mean()), "monte_carlo_standard_error": float(error.mean())}
    return out


if __name__ == "__main__":
    data = Path(sys.argv[1])
    result = check(pd.read_parquet(data / "champion-oof.parquet"))
    (data / "simulate.json").write_text(json.dumps(result, indent=1)); print(json.dumps(result))
