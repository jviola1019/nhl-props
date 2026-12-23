"""The published model: a 19-input penalised Poisson regression with a league-level drift correction.

    python -m icewire.champion develop DATA     out-of-fold predictions and uncertainty from 2023-24 to 2025-26
    python -m icewire.champion holdout DATA     one evaluation on the locked 2026-27 season

Design frozen on development seasons; see docs/VALIDATION.md for the evidence behind each choice.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import brentq
from scipy.stats import nbinom, norm, poisson

from .evaluate import date_weights, holm, log_loss, paired, reliability, summary
from .experiments import EVENTS, simple, usable
from .models import Design, poisson_deviance, poisson_ridge, predict
from .refine import CORE, level

ALPHA, LEVEL_WEIGHT = 30.0, 1000.0
EXPERIENCE = (0, 40, 160)          # appearances in the data; error is measured separately in each band
RIVALS = ("icewire_v1", "league", "season", "beta_binomial")


class Champion:
    def fit(self, skaters: pd.DataFrame, x: pd.DataFrame) -> "Champion":
        self.design = Design().fit(x, skaters)
        self.keep = np.array([True] + [n in CORE for n in self.design.names])
        z = self.design.matrix(x, skaters.position)[:, self.keep]
        self.beta = {t: poisson_ridge(z, skaters[t].to_numpy(float), ALPHA) for t in ("g", "a")}
        self.names = ["intercept"] + [n for n in self.design.names if n in CORE]
        return self

    def mean(self, x: pd.DataFrame, position: pd.Series) -> dict:
        z = self.design.matrix(x, position)[:, self.keep]
        return {t: predict(z, b) for t, b in self.beta.items()}


def corrected(mu: dict, rows: pd.DataFrame) -> dict:
    """Multiply by season-to-date actual over expected scoring, using earlier days only."""
    dates = rows.date.to_numpy()
    return {t: m * level(dates, rows[t].to_numpy(float), m, LEVEL_WEIGHT) for t, m in mu.items()}


def tails(mu: dict) -> dict:
    return {e: poisson.sf(k - 1, mu["g"] + mu["a"] if s == "pts" else mu[s]) for e, (s, k) in EVENTS.items()}


def forecast_season(s, x, season: int) -> tuple[Champion, pd.DataFrame]:
    train, test = usable(s) & (s.season < season).to_numpy(), (s.season == season).to_numpy()
    model = Champion().fit(s[train], x[train])
    mu = corrected(model.mean(x[test], s.position[test]), s[test])
    out = s[test][["playerId", "name", "gameId", "date", "season", "position", "playerTeam", "opposingTeam", "home", "g", "a", "pts", "toi"]].copy()
    out["mu_g"], out["mu_a"], out["toi_hat"], out["career"] = mu["g"], mu["a"], model.design.ice_time(x[test], s.position[test]), x.career[test]
    for event, p in tails(mu).items():
        out[event] = p
    return model, out


def persistent_error(frame: pd.DataFrame, draws: int = 0) -> dict:
    """How far a player's true rate typically sits from the forecast, as a coefficient of variation.

    For a player-season, Var(actual - expected) = expected + (cv * expected)^2, so cv is solved from the squared gaps.
    With `draws`, returns the 95% bootstrap upper bound over players. Bands with little history then get wider error,
    because a zero estimate from a short record means "cannot tell", not "no error". Newer players are also never
    allowed a smaller error than more established ones.
    """
    out, rng = {}, np.random.default_rng(5)
    band = pd.cut(frame.groupby(["playerId", "season"]).career.transform("min"), [-1, *EXPERIENCE[1:], 1e9], labels=False)

    def solve(y, m) -> float:
        gap = lambda cv: ((y - m) ** 2 / (m + (cv * m) ** 2) - 1).mean()
        return float(brentq(gap, 0, 5, xtol=1e-4)) if gap(0) > 0 and gap(5) < 0 else 0.0

    for stat, mean in (("g", frame.mu_g), ("a", frame.mu_a), ("pts", frame.mu_g + frame.mu_a)):
        table = pd.DataFrame({"b": band, "p": frame.playerId, "s": frame.season, "y": frame[stat], "m": mean}).groupby(["b", "p", "s"]).sum().reset_index()
        out[stat] = []
        for b in range(len(EXPERIENCE)):
            y, m = table[table.b == b].y.to_numpy(float), table[table.b == b].m.to_numpy(float)
            values = [solve(y, m)] if not draws else [solve(y[i], m[i]) for i in rng.integers(0, len(y), (draws, len(y)))]
            out[stat].append(round(values[0] if not draws else float(np.quantile(values, 0.95)), 4))
        if draws:
            out[stat] = np.maximum.accumulate(out[stat][::-1])[::-1].tolist()
    return out


def coverage(frame: pd.DataFrame, cv: dict, share: float = 0.8) -> dict:
    """Share of player-season totals inside a central interval that includes persistent error (negative binomial)."""
    band = pd.cut(frame.groupby(["playerId", "season"]).career.transform("min"), [-1, *EXPERIENCE[1:], 1e9], labels=False)
    out = {}
    for stat, mean in (("g", frame.mu_g), ("a", frame.mu_a), ("pts", frame.mu_g + frame.mu_a)):
        table = pd.DataFrame({"b": band, "p": frame.playerId, "s": frame.season, "y": frame[stat], "m": mean}).groupby(["b", "p", "s"]).sum().reset_index()
        size = 1 / np.maximum(np.array(cv[stat])[table.b.astype(int)], 0.01) ** 2
        cdf = lambda k: nbinom.cdf(k, size, size / (size + table.m))
        rng = np.random.default_rng(3)
        u = cdf(table.y - 1) + rng.uniform(size=len(table)) * (cdf(table.y) - cdf(table.y - 1))   # randomised PIT: exact for counts
        inside = (u > (1 - share) / 2) & (u < (1 + share) / 2)
        out[stat] = {"n": len(table), "target": share, "covered": round(float(inside.mean()), 4), "without_player_error": round(float(np.mean([(lambda v: (1 - share) / 2 < v < (1 + share) / 2)(
            poisson.cdf(y - 1, m) + r * (poisson.cdf(y, m) - poisson.cdf(y - 1, m))) for y, m, r in zip(table.y, table.m, rng.uniform(size=len(table)))])), 4)}
    return out


def scorecard(frame: pd.DataFrame, rivals: dict, draws: int = 1000) -> dict:
    codes, weights = date_weights(frame.date, draws)
    out, family = {"rows": len(frame), "players": int(frame.playerId.nunique()), "dates": int(frame.date.nunique()), "events": {}}, {}
    for event, (stat, need) in EVENTS.items():
        y, p = (frame[stat] >= need).to_numpy(float), frame[event].to_numpy(float)
        entry = {"champion": summary(y, p), "reliability": reliability(y, p, 10), "rivals": {}}
        for name in RIVALS:
            q = rivals[name, event]
            if np.isnan(q).any():
                continue
            gap = paired(log_loss(y, p), log_loss(y, q), codes, weights)
            brier = paired((p - y) ** 2, (q - y) ** 2, codes, weights)
            entry["rivals"][name] = {**summary(y, q), "gap": gap, "brier_gap": brier}
            if name == "icewire_v1":
                entry["rivals"][name]["reliability"] = reliability(y, q, 10)
            family[event, name] = gap["p"]
        out["events"][event] = entry
    for (event, name), p in holm(family).items():
        out["events"][event]["rivals"][name]["gap"]["p_holm"] = p
    out["counts"] = {s: {"deviance": poisson_deviance(frame[s].to_numpy(float), m), "mae": float(np.abs(frame[s] - m).mean()), "rmse": float(np.sqrt(((frame[s] - m) ** 2).mean())),
                         "expected": float(m.sum()), "actual": int(frame[s].sum())} for s, m in (("g", frame.mu_g.to_numpy()), ("a", frame.mu_a.to_numpy()), ("pts", (frame.mu_g + frame.mu_a).to_numpy()))}
    return out


def evaluate(s, x, f, out, seasons) -> dict:
    train, test = usable(s) & (s.season < min(seasons)).to_numpy(), s.season.isin(seasons).to_numpy()
    rivals = simple(s[train], f[train], s[test], f[test], x[test])
    ready = (f.n20[test] >= 15).to_numpy()
    return {"all": scorecard(out, rivals), "eligible": scorecard(out[ready], {k: v[ready] for k, v in rivals.items()})}


if __name__ == "__main__":
    task, data = sys.argv[1], Path(sys.argv[2])
    s, x, f = (pd.read_parquet(data / n) for n in ("skaters.parquet", "x.parquet", "form.parquet"))
    if task == "develop":
        from concurrent.futures import ProcessPoolExecutor
        early = (s.season < 2026).to_numpy()
        s, x, f = s[early], x[early], f[early]
        with ProcessPoolExecutor(3) as pool:
            frames = [r[1] for r in pool.map(forecast_season, [s] * 3, [x] * 3, (2023, 2024, 2025))]
        frame = pd.concat(frames)
        frame.to_parquet(data / "champion-oof.parquet")
        cv, point = persistent_error(frame, 400), persistent_error(frame)
        checks = {"uncertainty_fitted_on_2023_2024_covering_2025": coverage(frame[frame.season == 2025], persistent_error(frame[frame.season < 2025], 400))}
        result = {"cv": cv, "cv_point": point, "coverage": checks, **{str(y): evaluate(s, x, f, fr, [y]) for y, fr in zip((2023, 2024, 2025), frames)}}
        (data / "champion-dev.json").write_text(json.dumps(result, indent=1))
        print(json.dumps({"cv": cv, "point": point, "coverage": checks}))
    if task == "holdout":
        target = data / "champion-holdout.json"
        if target.exists():
            raise SystemExit("The 2026-27 holdout has already been scored. Delete the result only to audit reproduction.")
        _, frame = forecast_season(s, x, 2026)
        cv = json.loads((data / "champion-dev.json").read_text())["cv"]
        frame.to_parquet(data / "champion-holdout.parquet")
        target.write_text(json.dumps({"coverage": coverage(frame, cv), **evaluate(s, x, f, frame, [2026])}, indent=1))
