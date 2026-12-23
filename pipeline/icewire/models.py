"""Forecasting models. Everything is fitted on training rows only and applied by plain array maths.

Counts share one gamma multiplier per player-game: goals ~ Poisson(mu_g * T), assists ~ Poisson(mu_a * T),
T ~ Gamma(k, k). Points are then negative binomial with mean mu_g + mu_a and size k, so points always equal
goals plus assists, tails are monotonic, and goals and assists are positively dependent.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
from scipy.special import gammaln
from scipy.stats import nbinom

from .features import PLAYER_HALF

MINUTES = np.array([15, 40, 100, 200, 400, 800, 1600, 3200], float)
RATES = ("g", "a1", "a2", "sog", "ixg", "att", "onxg", "ong", "ppixg", "pppts", "pptoi")
OUTCOME = {"g": "g", "a1": "a1", "a2": "a2", "sog": "sog", "ixg": "g", "att": "sog", "onxg": "a", "ong": "a", "ppixg": "g", "pppts": "a", "pptoi": "pptoi"}


def nb_tail(mu, k, need: int):
    """P(count >= need) for a negative binomial with mean mu and size k."""
    mu = np.asarray(mu, float)
    return nbinom.sf(need - 1, k, k / (k + mu))


def nb_loglik(y, mu, k):
    return gammaln(y + k) - gammaln(k) - gammaln(y + 1) + k * np.log(k / (k + mu)) + y * np.log(mu / (k + mu))


def fit_size(y, mu) -> float:
    """Maximum-likelihood size on a log grid; large values mean Poisson."""
    result = minimize_scalar(lambda z: -nb_loglik(y, mu, np.exp(z)).mean(), bounds=(np.log(0.3), np.log(5000)), method="bounded")
    return float(np.exp(result.x))


def poisson_deviance(y, mu) -> float:
    with np.errstate(divide="ignore", invalid="ignore"):
        term = np.where(y > 0, y * np.log(y / mu), 0.0)
    return float(2 * np.mean(term - (y - mu)))


class Shrinkage:
    """Empirical-Bayes rates per minute with position priors. Half-life and prior weight are chosen on training rows."""

    def fit(self, x: pd.DataFrame, y: pd.DataFrame) -> "Shrinkage":
        self.prior, self.choice, self.table = {}, {}, []
        defence = (y.position == "D").to_numpy()
        minutes = y.toi.to_numpy(float) / 60
        for stat in RATES:
            values = y[stat].to_numpy(float) / (60 if stat == "pptoi" else 1)
            self.prior[stat] = [float(values[~defence].sum() / minutes[~defence].sum()), float(values[defence].sum() / minutes[defence].sum())]
            prior = np.where(defence, self.prior[stat][1], self.prior[stat][0])
            best = None
            for half in PLAYER_HALF.astype(int):
                total, ice = x[f"p_{stat}_{half}"].to_numpy(float), x[f"p_toi_{half}"].to_numpy(float)
                for weight in MINUTES:
                    rate = (total + weight * prior) / (ice + weight)
                    error = float(np.mean((values - rate * minutes) ** 2 / np.maximum(minutes, 1))) if stat == "pptoi" else poisson_deviance(values, np.maximum(rate * minutes, 1e-5))
                    self.table.append({"stat": stat, "half_life": int(half), "prior_minutes": float(weight), "loss": error})
                    if best is None or error < best[0]:
                        best = (error, int(half), float(weight))
            self.choice[stat] = best[1:]
        return self

    def rate(self, x: pd.DataFrame, stat: str, defence: np.ndarray, half: int | None = None) -> np.ndarray:
        chosen, weight = self.choice[stat]
        half = half or chosen
        prior = np.where(defence, self.prior[stat][1], self.prior[stat][0])
        return (x[f"p_{stat}_{half}"].to_numpy(float) + weight * prior) / (x[f"p_toi_{half}"].to_numpy(float) + weight)


def team_rate(x, who, stat, base, half=20, weight=12.0):
    return np.log((x[f"{who}_{stat}_{half}"].to_numpy(float) + weight * base) / (x[f"{who}_n_{half}"].to_numpy(float) + weight) / base)


class Design:
    """Turns raw state into about forty named, mostly log-scale inputs."""

    TEAM_BASE = {"gf": 3.0, "xgf": 3.0, "ga": 3.0, "xga": 3.0, "sa": 28.5, "sf": 28.5, "ppt": 4.9, "pkt": 4.9, "ppg": 0.6, "pkg": 0.6}
    GROUPS = {
        "ice time": ["log_toi", "toi_trend", "pp_minutes"], "finishing": ["g", "ixg", "g_fast"], "shooting": ["sog", "att"],
        "playmaking": ["a1", "a2", "a_fast"], "line quality": ["onxg", "ong"], "power play": ["ppixg", "pppts"],
        "own team": ["own_gf", "own_xgf", "own_ppt"], "opponent": ["opp_ga", "opp_xga", "opp_sa", "opp_pkt", "opp_pk"],
        "goaltending": ["goalie", "goalie_sure"], "schedule": ["home", "own_b2b", "opp_b2b", "own_dense", "km", "tz"],
        "status": ["defence", "centre", "rookie", "idle", "moved", "early"]}

    def fit(self, x, y):
        self.shrink = Shrinkage().fit(x, y)
        self.toi_mean = [float(y.toi[y.position != "D"].mean() / 60), float(y.toi[y.position == "D"].mean() / 60)]
        t = self._toi_inputs(x, y.position)
        target = y.toi.to_numpy(float) / 60
        gram = t.T @ t + np.diag([0.0] + [50.0] * (t.shape[1] - 1))
        self.toi_beta = np.linalg.solve(gram, t.T @ target)
        self.toi_sd = float((target - t @ self.toi_beta).std())
        frame = self.raw(x, y.position)
        self.centre, self.scale = frame.mean().to_numpy(), np.maximum(frame.std().to_numpy(), 1e-6)
        self.names = list(frame.columns)
        return self

    def _toi_inputs(self, x, position):
        d = (position == "D").to_numpy()
        base = np.where(d, self.toi_mean[1], self.toi_mean[0])
        mean = {h: (x[f"p_toi_{h}"].to_numpy(float) + w * base) / (x[f"p_n_{h}"].to_numpy(float) + w) for h, w in ((4, 1.0), (10, 1.5), (25, 2.0), (60, 2.0))}
        idle = (x.idle.to_numpy(float) > 9) & (x.season_n.to_numpy(float) > 0)
        return np.column_stack([np.ones(len(x)), d, *mean.values(), x.home, x.t_b2b, x.o_b2b, idle, x.moved, x.season_n < 5,
                                np.minimum(x.p_pptoi_10 / np.maximum(x.p_n_10, 0.5), 6)]).astype(float)

    def ice_time(self, x, position):
        return np.clip(self._toi_inputs(x, position) @ self.toi_beta, 4, 30)

    def raw(self, x, position) -> pd.DataFrame:
        d = (position == "D").to_numpy()
        toi = self.ice_time(x, position)
        rate = lambda stat, half=None: np.log(self.shrink.rate(x, stat, d, half))
        fast_prior = np.where(d, self.shrink.prior["a1"][1] + self.shrink.prior["a2"][1], self.shrink.prior["a1"][0] + self.shrink.prior["a2"][0])
        columns = {"log_toi": np.log(toi), "toi_trend": np.clip((x.p_toi_4 / np.maximum(x.p_n_4, 1) - x.p_toi_25 / np.maximum(x.p_n_25, 1)).to_numpy(float), -5, 5) * (x.p_n_25 > 3),
                   "pp_minutes": self.shrink.rate(x, "pptoi", d) * toi, **{s: rate(s) for s in ("g", "ixg", "sog", "att", "a1", "a2", "onxg", "ong", "ppixg", "pppts")},
                   "g_fast": rate("g", 10), "a_fast": np.log(((x.p_a1_10 + x.p_a2_10).to_numpy(float) + 200 * fast_prior) / (x.p_toi_10.to_numpy(float) + 200)),
                   "own_gf": team_rate(x, "t", "gf", 3.0), "own_xgf": team_rate(x, "t", "xgf", 3.0), "own_ppt": team_rate(x, "t", "ppt", 4.9),
                   "opp_ga": team_rate(x, "o", "ga", 3.0), "opp_xga": team_rate(x, "o", "xga", 3.0), "opp_sa": team_rate(x, "o", "sa", 28.5),
                   "opp_pkt": team_rate(x, "o", "pkt", 4.9), "opp_pk": team_rate(x, "o", "pkg", 0.6),
                   "goalie": x.goalie * 100, "goalie_sure": x.goalie_sure, "home": x.home, "own_b2b": x.t_b2b, "opp_b2b": x.o_b2b, "own_dense": x.t_dense,
                   "km": x.t_km, "tz": x.t_tz, "defence": d, "centre": (position == "C").to_numpy(), "rookie": x.career < 40,
                   "idle": (x.idle > 9) & (x.season_n > 0), "moved": x.moved, "early": x.season_n < 10}
        return pd.DataFrame({k: np.asarray(v, float) for k, v in columns.items()}, index=x.index)

    def matrix(self, x, position):
        z = (self.raw(x, position)[self.names].to_numpy() - self.centre) / self.scale
        return np.column_stack([np.ones(len(z)), np.clip(z, -6, 6)])


def poisson_ridge(z, y, alpha: float, steps: int = 25) -> np.ndarray:
    """Penalised Poisson regression by Newton's method; the intercept is not penalised."""
    beta = np.zeros(z.shape[1])
    beta[0] = np.log(max(y.mean(), 1e-6))
    penalty = np.full(z.shape[1], alpha)
    penalty[0] = 0
    for _ in range(steps):
        mu = np.exp(np.clip(z @ beta, -12, 4))
        step = np.linalg.solve((z * mu[:, None]).T @ z + np.diag(penalty + 1e-9), z.T @ (y - mu) - penalty * beta)
        beta += step
        if np.abs(step).max() < 1e-8:
            break
    return beta


def predict(z, beta) -> np.ndarray:
    return np.exp(np.clip(z @ beta, -12, 4))
