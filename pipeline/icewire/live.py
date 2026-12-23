"""Live conditioning: what share of a pregame expectation is left, given the clock and the score.

    python -m icewire.live DATA          goal events come from MoneyPuck shot files; assists have no event times there

share(t, lead) = goals still scored by skaters / goals expected of them before the game, over all team-games in that state.
Dividing by the pregame expectation removes the fact that leading teams tend to be better teams.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

from .evaluate import date_weights, log_loss, paired, summary
from .moneypuck import TEAM, read

CLOCK = np.array([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 53, 56, 58, 60]) * 60
LEADS = (-2, -1, 0, 1, 2)
CHECKS = (20 * 60, 40 * 60, 50 * 60, 55 * 60)


def goals(paths) -> pd.DataFrame:
    parts = []
    for path in paths:
        raw = read(path, ["season", "game_id", "time", "goal", "team", "shooterPlayerId", "homeTeamCode", "awayTeamCode"])
        parts.append(raw[raw.goal == 1])
    frame = pd.concat(parts, ignore_index=True)
    frame["gameId"] = frame.season * 1_000_000 + frame.game_id
    frame["home"] = frame.team == "HOME"
    return frame.dropna(subset=["shooterPlayerId"]).astype({"shooterPlayerId": int})[["gameId", "time", "home", "shooterPlayerId"]]


def states(events: pd.DataFrame, games: pd.DataFrame, t: int) -> pd.DataFrame:
    """Score margin for each club after `t` seconds, for games still being played."""
    before = events[events.time <= t]
    score = before.groupby(["gameId", "home"]).size().unstack(fill_value=0).reindex(columns=[False, True], fill_value=0).reindex(games.gameId.unique(), fill_value=0)
    margin = score[True] - score[False]
    return pd.concat([pd.DataFrame({"gameId": margin.index, "home": True, "lead": margin.to_numpy()}), pd.DataFrame({"gameId": margin.index, "home": False, "lead": -margin.to_numpy()})])


def rows_at(players: pd.DataFrame, events: pd.DataFrame, t: int) -> pd.DataFrame:
    after = events[events.time > t].groupby(["gameId", "shooterPlayerId"]).size().rename("more").reset_index().rename(columns={"shooterPlayerId": "playerId"})
    out = players.merge(states(events, players, t), on=["gameId", "home"]).merge(after, on=["gameId", "playerId"], how="left")
    out["more"] = out.more.fillna(0)
    out["bucket"] = out.lead.clip(-2, 2)
    return out[(out.bucket == 0) | (t < 3600)]


def fit(players: pd.DataFrame, events: pd.DataFrame, prior: float = 60.0) -> np.ndarray:
    """Ratio per clock point and margin, shrunk toward the margin-free ratio by `prior` expected goals."""
    table = np.zeros((len(CLOCK), len(LEADS)))
    for i, t in enumerate(CLOCK):
        rows = rows_at(players, events, t)
        overall = rows.more.sum() / rows.mu_g.sum()
        for j, lead in enumerate(LEADS):
            cell = rows[rows.bucket == lead]
            table[i, j] = (cell.more.sum() + prior * overall) / (cell.mu_g.sum() + prior)
    table[-1, [0, 1, 3, 4]] = 0.0        # regulation is over and the game is decided
    table[0] = table[0, 2]
    return table


def share(table: np.ndarray, t, lead) -> np.ndarray:
    j = np.clip(np.asarray(lead), -2, 2).astype(int) + 2
    return np.array([np.interp(np.minimum(t, 3600), CLOCK, table[:, k]) for k in range(5)])[j]


def evaluate(table: np.ndarray, players: pd.DataFrame, events: pd.DataFrame) -> dict:
    """Probability of at least one further goal at fixed clock points: original live rule, plain clock scaling, and this table."""
    out = {}
    for t in CHECKS:
        rows = rows_at(players, events, t)
        rows = rows[(rows.sofar > 0)]
        left = 1 - t / 3600
        y = (rows.more >= 1).to_numpy(float)
        options = {"champion": 1 - np.exp(-rows.mu_g * share(table, t, rows.bucket)), "clock_only": 1 - np.exp(-rows.mu_g * left), "icewire_v1": 1 - np.exp(-rows.sofar / rows.games * left)}
        options = {k: v.to_numpy() for k, v in options.items()}
        codes, weights = date_weights(rows.date, 400)
        out[str(t // 60)] = {k: {**summary(y, p), "gap": paired(log_loss(y, options["champion"]), log_loss(y, p), codes, weights)} for k, p in options.items()}
    return out


def with_form(frame: pd.DataFrame, skaters: pd.DataFrame) -> pd.DataFrame:
    s = skaters.sort_values(["playerId", "season", "date"])
    group = s.groupby(["playerId", "season"])
    form = pd.DataFrame({"playerId": s.playerId, "gameId": s.gameId, "sofar": group.g.cumsum() - s.g, "games": group.cumcount()})
    return frame.merge(form, on=["playerId", "gameId"])


if __name__ == "__main__":
    data = Path(sys.argv[1])
    skaters = pd.read_parquet(data / "skaters.parquet")
    dev, hold = (with_form(pd.read_parquet(data / f"champion-{n}.parquet"), skaters) for n in ("oof", "holdout"))
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(2) as pool:
        old, new = pool.map(lambda n: goals([data / n]), ("shots-2021-2025.zip", "shots-2026.zip"))
    events = pd.concat([old, new])
    official = skaters.groupby("gameId").g.sum()
    timed = events.groupby("gameId").size().reindex(official.index).fillna(0)
    complete = official.index[(official == timed)]
    note = {"games_with_every_goal_timed": float(len(complete) / len(official)), "games": len(official)}
    dev, hold = dev[dev.gameId.isin(complete)], hold[hold.gameId.isin(complete)]
    early = fit(dev[dev.season < 2025], events)
    table = fit(dev, events)
    result = {"clock": CLOCK.tolist(), "leads": LEADS, "share": np.round(table, 4).tolist(), "source": note,
              "development_2025": evaluate(early, dev[dev.season == 2025], events), "holdout_2026": evaluate(table, hold, events)}
    (data / "live.json").write_text(json.dumps(result, indent=1))
    print(note); print(np.round(table, 3))
    for part in ("development_2025", "holdout_2026"):
        for t, rows in result[part].items():
            print(part, t, {k: (round(v["log_loss"], 4), round(v["ece10"], 4), round(v["cal_slope"], 2), [round(v["gap"][q], 4) for q in ("diff", "low", "high")]) for k, v in rows.items()}, "n", rows["champion"]["n"], "base", round(rows["champion"]["base"], 4))
