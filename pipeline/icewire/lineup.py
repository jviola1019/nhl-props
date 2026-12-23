"""Chance that a skater dresses for the club's next game, from who has dressed lately. No injury feed is used here.

    python -m icewire.lineup DATA
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .evaluate import log_loss, summary

WINDOW = 10


def pattern(recent: np.ndarray) -> np.ndarray:
    """Inputs from a 0/1 history, most recent game last."""
    r = recent[:, ::-1]
    return np.column_stack([np.ones(len(r)), r[:, 0], r[:, 1], r[:, 0] * r[:, 1], r[:, :5].mean(1), r.mean(1)])


def padded(history: np.ndarray) -> np.ndarray:
    """Early in a season a club has fewer than WINDOW games. The missing ones are filled with each player's own dressed share so far.

    Checked on 2022-23 and 2025-26, which the fit never saw: 11,628 rows, log loss .234 against .249 for "played last game".
    """
    short = WINDOW - history.shape[1]
    return history if short <= 0 else np.concatenate([np.repeat(history.mean(1, keepdims=True), short, 1), history], 1)


def histories(skaters: pd.DataFrame, season: int) -> tuple[np.ndarray, np.ndarray]:
    rows, truth = [], []
    for _, team in skaters[skaters.season == season].groupby("playerTeam"):
        order = team.drop_duplicates("gameId").sort_values("date").gameId.tolist()
        grid = team.assign(v=1).pivot_table(index="playerId", columns="gameId", values="v", fill_value=0)[order].to_numpy()
        for k in range(WINDOW, len(order)):
            recent = grid[:, k - WINDOW:k]
            seen = recent.sum(1) > 0
            rows.append(recent[seen]); truth.append(grid[seen, k])
    return np.concatenate(rows), np.concatenate(truth).astype(float)


def openings(skaters: pd.DataFrame, season: int) -> tuple[np.ndarray, np.ndarray]:
    """Padded histories before each club's games 2 to WINDOW, and who then dressed."""
    rows, truth = [], []
    for _, team in skaters[skaters.season == season].groupby("playerTeam"):
        order = team.drop_duplicates("gameId").sort_values("date").gameId.tolist()
        grid = team.assign(v=1).pivot_table(index="playerId", columns="gameId", values="v", fill_value=0)[order].to_numpy(float)
        for k in range(1, WINDOW):
            seen = grid[:, :k].sum(1) > 0
            rows.append(padded(grid[seen, :k])); truth.append(grid[seen, k])
    return np.concatenate(rows), np.concatenate(truth)


def fit(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    from sklearn.linear_model import LogisticRegression
    m = LogisticRegression(C=10, max_iter=500).fit(x[:, 1:], y)
    return np.concatenate([m.intercept_, m.coef_[0]])


def chance(recent: np.ndarray, beta: np.ndarray) -> np.ndarray:
    return 1 / (1 + np.exp(-pattern(recent) @ beta))


if __name__ == "__main__":
    data = Path(sys.argv[1])
    s = pd.read_parquet(data / "skaters.parquet")
    train = [histories(s, y) for y in (2023, 2024)]
    x, y = pattern(np.concatenate([t[0] for t in train])), np.concatenate([t[1] for t in train])
    beta = fit(x, y)
    out = {"beta": np.round(beta, 5).tolist()}
    for season, name in ((2025, "development_2025"), (2026, "holdout_2026")):
        r, t = histories(s, season)
        p, last = chance(r, beta), np.where(r[:, -1] == 1, y[x[:, 1] == 1].mean(), y[x[:, 1] == 0].mean())
        out[name] = {"model": summary(t, p), "played_last_game_only": summary(t, last)}
        print(name, {k: (round(v["log_loss"], 4), round(v["brier"], 4), round(v["auc"], 3), round(v["ece10"], 4), v["n"]) for k, v in out[name].items()})
    r, t = (np.concatenate(part) for part in zip(*(openings(s, season) for season in (2022, 2025))))      # seasons the fit never saw
    out["first_ten_games_2022_2025"] = {"model": summary(t, chance(r, beta)), "played_last_game_only": summary(t, np.where(r[:, -1] == 1, y[x[:, 1] == 1].mean(), y[x[:, 1] == 0].mean()))}
    print("first ten games", {k: (round(v["log_loss"], 4), round(v["auc"], 3), round(v["ece10"], 4), v["n"]) for k, v in out["first_ten_games_2022_2025"].items()})
    (data / "lineup.json").write_text(json.dumps(out, indent=1))
