"""Scoring with uncertainty. Resamples whole game dates, because players, games and nights are not independent."""
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.stats import norm, poisson

EPS = 1e-6


def log_loss(y, p):
    p = np.clip(p, EPS, 1 - EPS)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def calibration(y, p, steps: int = 30) -> tuple[float, float]:
    """Intercept and slope of y ~ logit(p). Perfect calibration is (0, 1)."""
    p = np.clip(p, EPS, 1 - EPS)
    z = np.column_stack([np.ones(len(p)), np.log(p / (1 - p))])
    beta = np.array([0.0, 1.0])
    for _ in range(steps):
        q = 1 / (1 + np.exp(-np.clip(z @ beta, -30, 30)))
        step = np.linalg.solve((z * (q * (1 - q))[:, None]).T @ z + 1e-9 * np.eye(2), z.T @ (y - q))
        beta += step
        if np.abs(step).max() < 1e-9:
            break
    return float(beta[0]), float(beta[1])


def ece(y, p, bins: int) -> float:
    """Expected calibration error with equal-count bins."""
    order = np.argsort(p, kind="stable")
    return float(sum(len(c) * abs(y[c].mean() - p[c].mean()) for c in np.array_split(order, bins)) / len(p))


def auc(y, p) -> float:
    rank = pd.Series(p).rank().to_numpy()
    pos = y.sum()
    return float((rank[y == 1].sum() - pos * (pos + 1) / 2) / (pos * (len(y) - pos))) if 0 < pos < len(y) else float("nan")


def crps_poisson(y, mu, top: int = 12) -> np.ndarray:
    k = np.arange(top + 1)
    cdf = poisson.cdf(k[None, :], np.asarray(mu)[:, None])
    return ((cdf - (np.asarray(y)[:, None] <= k)) ** 2).sum(1)


def reliability(y, p, bins: int = 10) -> list[dict]:
    order = np.argsort(p, kind="stable")
    out = []
    for c in np.array_split(order, bins):
        n, hit, mean = len(c), y[c].mean(), p[c].mean()
        z = 1.96
        centre, half = (hit + z * z / (2 * n)) / (1 + z * z / n), z * np.sqrt(hit * (1 - hit) / n + z * z / (4 * n * n)) / (1 + z * z / n)
        out.append({"n": n, "predicted": round(float(mean), 4), "observed": round(float(hit), 4), "low": round(float(centre - half), 4), "high": round(float(centre + half), 4)})
    return out


def date_weights(dates, draws: int = 1000, seed: int = 11):
    """Shared bootstrap weights: every comparison sees the same resampled nights."""
    codes, unique = pd.factorize(dates)
    rng = np.random.default_rng(seed)
    return codes, rng.multinomial(len(unique), np.full(len(unique), 1 / len(unique)), size=draws).astype(float)


def paired(loss_a, loss_b, codes, weights) -> dict:
    """Mean loss difference a - b (negative favours a) with a cluster-bootstrap interval and a normal-tail p value."""
    k = weights.shape[1]
    diff = np.bincount(codes, loss_a - loss_b, k)
    count = np.bincount(codes, minlength=k).astype(float)
    boot = (weights @ diff) / (weights @ count)
    mean = float(diff.sum() / count.sum())
    se = float(boot.std(ddof=1))
    return {"diff": mean, "low": float(np.quantile(boot, 0.025)), "high": float(np.quantile(boot, 0.975)), "p": float(2 * norm.sf(abs(mean) / se)) if se else 1.0}


def holm(pvalues: dict) -> dict:
    """Holm step-down adjustment for a family of comparisons."""
    order = sorted(pvalues, key=pvalues.get)
    out, running = {}, 0.0
    for i, key in enumerate(order):
        running = max(running, min(1.0, (len(order) - i) * pvalues[key]))
        out[key] = running
    return out


def summary(y, p) -> dict:
    a, b = calibration(y, p)
    return {"n": len(y), "base": float(y.mean()), "log_loss": float(log_loss(y, p).mean()), "brier": float(((p - y) ** 2).mean()),
            "auc": auc(y, p), "cal_intercept": a, "cal_slope": b, "ece10": ece(y, p, 10), "ece20": ece(y, p, 20), "sharpness": float(np.std(p))}
