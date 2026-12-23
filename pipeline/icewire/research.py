"""Development-season evidence: registry, ablations, distribution checks, slices and selection effects.

    python -m icewire.research DATA registry|ablation|shape|slices|selection

Uses 2023-24 to 2025-26 only. The holdout season is never read here.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

from .evaluate import calibration, date_weights, ece, holm, log_loss, paired
from .experiments import EVENTS, usable
from .models import Design, fit_size, poisson_deviance, poisson_ridge, predict
from .report import compare

FOLDS = (2023, 2024, 2025)
CHAMPION = "glm"


def oof(data: Path) -> pd.DataFrame:
    frame = pd.concat([pd.read_parquet(data / f"oof-{y}.parquet") for y in FOLDS], ignore_index=True).sort_values(["playerId", "season", "date"])
    for stat in ("g", "a", "pts"):
        frame[f"sofar_{stat}"] = frame.groupby(["playerId", "season"])[stat].cumsum() - frame[stat]
    side = frame.groupby(["gameId", "playerTeam"])
    frame["leader"] = np.logical_or.reduce([(side[f"sofar_{s}"].rank(ascending=False, method="first") == 1) & (frame[f"sofar_{s}"] > 0) for s in ("g", "a", "pts")])
    return frame.reset_index(drop=True)


def registry(data: Path) -> dict:
    frame = oof(data)
    groups = {"all": frame, "eligible": frame[frame.n20 >= 15].reset_index(drop=True), "leaders": frame[frame.leader & (frame.n20 >= 15)].reset_index(drop=True)}
    return {k: {"rows": len(v), "players": int(v.playerId.nunique()), "dates": int(v.date.nunique()), **compare(v, CHAMPION)} for k, v in groups.items()}


def ablation(data: Path) -> dict:
    """Drop one feature group at a time and refit; report deviance change per fold and pooled with date-clustered intervals."""
    s, x = pd.read_parquet(data / "skaters.parquet"), pd.read_parquet(data / "x.parquet")
    ok, losses = usable(s), {}
    for season in FOLDS:
        train, test = ok & (s.season < season).to_numpy(), (s.season == season).to_numpy()
        design = Design().fit(x[train], s[train])
        z, zt = design.matrix(x[train], s.position[train]), design.matrix(x[test], s.position[test])
        for name, columns in {"none": [], **Design.GROUPS, "home only": ["home"], "travel": ["km", "tz"], "recent form": ["g_fast", "a_fast", "toi_trend"]}.items():
            keep = np.array([True] + [n not in columns for n in design.names])
            for target in ("g", "a"):
                y = s[target].to_numpy(float)
                mu = predict(zt[:, keep], poisson_ridge(z[:, keep], y[train], 30.0))
                losses.setdefault((name, target), []).append(mu - y[test] * np.log(mu))
    dates = np.concatenate([s.date[s.season == f].to_numpy() for f in FOLDS])
    codes, weights = date_weights(dates, 600)
    out, p = {}, {}
    for (name, target), parts in losses.items():
        if name == "none":
            continue
        result = paired(np.concatenate(parts), np.concatenate(losses["none", target]), codes, weights)
        result["by_season"] = [float((a - b).mean()) for a, b in zip(parts, losses["none", target])]
        out[f"{name}|{target}"] = result
        p[f"{name}|{target}"] = result["p"]
    for key, value in holm(p).items():
        out[key]["p_holm"] = value
    return out


def shape(data: Path) -> dict:
    """Is a Poisson count enough, and are goals and assists tied together beyond their means?"""
    frame, out = oof(data), {}
    g, a = frame[f"mu_g|{CHAMPION}"].to_numpy(), frame[f"mu_a|{CHAMPION}"].to_numpy()
    for stat, mu in (("g", g), ("a", a), ("pts", g + a)):
        y = frame[stat].to_numpy(float)
        out[stat] = {"negative_binomial_size": fit_size(y, mu), "observed": [float((y == k).mean()) for k in range(5)], "poisson": [float(poisson.pmf(k, mu).mean()) for k in range(5)],
                     "pearson_dispersion": float(((y - mu) ** 2 / mu).mean())}
    rg, ra = (frame.g - g) / np.sqrt(g), (frame.a - a) / np.sqrt(a)
    out["goal_assist_residual_correlation"] = float(np.corrcoef(rg, ra)[0, 1])
    both = (frame.g >= 1) & (frame.a >= 1)
    out["goal_and_assist"] = {"observed": float(both.mean()), "independent": float((poisson.sf(0, g) * poisson.sf(0, a)).mean())}
    r = (frame.pts - g - a) / np.sqrt(g + a)
    team = r.groupby([frame.gameId, frame.playerTeam]).agg(["sum", "size"])
    square = (r ** 2).groupby([frame.gameId, frame.playerTeam]).sum()
    out["teammate_points_residual_correlation"] = float(((team["sum"] ** 2 - square) / (team["size"] * (team["size"] - 1))).mean())
    return out


def slices(data: Path) -> dict:
    frame = oof(data)
    parts = {"season": frame.season.astype(str), "position": frame.position.map({"D": "Defence"}).fillna("Forward"), "venue": np.where(frame.home, "Home", "Away"),
             "experience": pd.cut(frame.career, [-1, 40, 160, 1e9], labels=["Under 40 games in data", "40 to 160", "Over 160"]).astype(str),
             "season stage": pd.cut(frame.seen, [-1, 9, 29, 99], labels=["First 10 games", "Games 11 to 30", "Game 31 on"]).astype(str),
             "projected ice": pd.cut(frame.toi_hat, [0, 13, 17, 40], labels=["Under 13 min", "13 to 17 min", "Over 17 min"]).astype(str)}
    out = {}
    for name, label in parts.items():
        for value, rows in frame.groupby(np.asarray(label)):
            entry = {"n": len(rows)}
            for event in ("g1", "a1", "p1", "p2"):
                stat, need = EVENTS[event]
                y, p = (rows[stat] >= need).to_numpy(float), rows[f"{event}|{CHAMPION}"].to_numpy()
                entry[event] = {"predicted": float(p.mean()), "observed": float(y.mean()), "log_loss": float(log_loss(y, p).mean()), "slope": calibration(y, p)[1], "ece10": ece(y, p, 10)}
            out[f"{name}|{value}"] = entry
    return out


def selection(data: Path) -> dict:
    """What the original rule would flag against an informed price. The price is the challenger's fair value, so this is a
    simulation of adverse selection and not a historical market test."""
    frame, out = oof(data), {}
    frame = frame[frame.leader & (frame.n20 >= 15)]
    rows = []
    for event, (stat, need) in EVENTS.items():
        y = (frame[stat] >= need).to_numpy(float)
        for side in ("yes", "no"):
            v1, fair = frame[f"{event}|icewire_v1"].to_numpy(), np.round(frame[f"{event}|{CHAMPION}"].to_numpy(), 2)
            hit = y
            if side == "no":
                v1, fair, hit = 1 - v1, 1 - fair, 1 - y
            fee = np.ceil(11 * fair * (1 - fair) - 1e-9) / 100
            flagged = (v1 - fair - fee >= 0.05) & (fair > 0.02) & (fair < 0.98)
            rows.append(pd.DataFrame({"event": event, "side": side, "date": frame.date[flagged], "claimed": (v1 - fair - fee)[flagged], "realised": (hit - fair - fee)[flagged], "estimate": v1[flagged], "hit": hit[flagged]}))
    table = pd.concat(rows, ignore_index=True)
    codes, weights = date_weights(table.date, 600)
    edge = paired(table.realised.to_numpy(), np.zeros(len(table)), codes, weights)
    out["flagged"], out["contracts_checked"] = len(table), int(len(frame) * 14)
    out["claimed_edge"], out["realised_edge"] = float(table.claimed.mean()), {k: edge[k] for k in ("diff", "low", "high")}
    out["estimate"], out["hit_rate"] = float(table.estimate.mean()), float(table.hit.mean())
    out["by_market"] = {f"{e} {s}": {"n": len(v), "claimed": float(v.claimed.mean()), "realised": float(v.realised.mean())} for (e, s), v in table.groupby(["event", "side"])}
    return out


if __name__ == "__main__":
    data, task = Path(sys.argv[1]), sys.argv[2]
    result = {"registry": registry, "ablation": ablation, "shape": shape, "slices": slices, "selection": selection}[task](data)
    (data / f"dev-{task}.json").write_text(json.dumps(result, indent=1))
