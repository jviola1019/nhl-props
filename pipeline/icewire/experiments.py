"""Rolling-origin experiments. One process per outer test season; every tuning choice uses earlier seasons only.

    python -m icewire.experiments DATA TEST_SEASON

Outer fold S: train on seasons before S, test on S. Inner fold: tune on the last training season.
The 2021-22 season only warms up the feature state until January; earlier rows are never fitted.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import poisson

from .models import Design, fit_size, poisson_deviance, poisson_ridge, predict

EVENTS = {"g1": ("g", 1), "g2": ("g", 2), "a1": ("a", 1), "a2": ("a", 2), "p1": ("pts", 1), "p2": ("pts", 2), "p3": ("pts", 3)}
ALPHAS = (3.0, 30.0, 300.0, 1500.0)
TREES = ({"num_leaves": 7, "min_data_in_leaf": 600}, {"num_leaves": 15, "min_data_in_leaf": 1500})


def usable(s: pd.DataFrame) -> np.ndarray:
    return ((s.season > 2021) | (s.date >= "2022-01-01")).to_numpy()


def tree_inputs(design: Design, x, position):
    keep = [c for c in x.columns if c.endswith(("_10", "_25", "_60", "_20")) or not c.startswith(("p_", "t_", "o_"))]
    return np.column_stack([design.raw(x, position).to_numpy(), x[keep].to_numpy()])


def fit_trees(z, y, zv, yv, params, rounds=1500, forest=False):
    import lightgbm as lgb
    base = {"objective": "poisson", "learning_rate": 0.03, "feature_fraction": 0.35, "bagging_fraction": 0.7, "bagging_freq": 1,
            "lambda_l2": 20.0, "num_threads": 1, "verbose": -1, "seed": 7, "deterministic": True, **params}
    if forest:
        base.update(boosting="rf", num_leaves=127, min_data_in_leaf=200, bagging_fraction=0.5)
        return lgb.train(base, lgb.Dataset(z, y), 150)
    if zv is None:
        return lgb.train(base, lgb.Dataset(z, y), rounds)
    data = lgb.Dataset(z, y)
    return lgb.train(base, data, rounds, valid_sets=[lgb.Dataset(zv, yv, reference=data)], callbacks=[lgb.early_stopping(40, verbose=False)])


def hierarchical(design: Design, x, position) -> dict:
    """Gamma-Poisson partial pooling only: posterior mean rate times projected minutes. No context."""
    d = (position == "D").to_numpy()
    toi = design.ice_time(x, position)
    return {"g": design.shrink.rate(x, "g", d) * toi, "a": (design.shrink.rate(x, "a1", d) + design.shrink.rate(x, "a2", d)) * toi}


def means(train_s, train_x, tune_s, tune_x, chosen=None):
    """Fit all count models on `train`; choose penalties on `tune` when no choice is supplied."""
    design = Design().fit(train_x, train_s)
    z = design.matrix(train_x, train_s.position)
    zt = design.matrix(tune_x, tune_s.position)
    out, picked = {"hier": hierarchical(design, tune_x, tune_s.position)}, chosen or {}
    models = {"design": design, "glm": {}, "gbm": {}}
    tz = tree_inputs(design, train_x, train_s.position)
    tzt = tree_inputs(design, tune_x, tune_s.position)
    for target in ("g", "a"):
        y, yt = train_s[target].to_numpy(float), tune_s[target].to_numpy(float)
        if chosen is None:
            scores = {a: poisson_deviance(yt, predict(zt, poisson_ridge(z, y, a))) for a in ALPHAS}
            picked[f"alpha_{target}"] = min(scores, key=scores.get)
            trials = [(fit_trees(tz, y, tzt, yt, p), p) for p in TREES]
            best = min(trials, key=lambda t: poisson_deviance(yt, t[0].predict(tzt)))
            picked[f"trees_{target}"] = {"params": best[1], "rounds": int(best[0].best_iteration)}
            out.setdefault("gbm", {})[target] = best[0].predict(tzt)
        else:
            c = picked[f"trees_{target}"]
            model = fit_trees(tz, y, None, None, c["params"], c["rounds"])
            out.setdefault("gbm", {})[target] = model.predict(tzt)
            out.setdefault("forest", {})[target] = np.maximum(fit_trees(tz, y, None, None, {}, forest=True).predict(tzt), 1e-4)
        beta = poisson_ridge(z, y, picked[f"alpha_{target}"])
        models["glm"][target] = beta
        out.setdefault("glm", {})[target] = predict(zt, beta)
    return models, out, picked, (z, zt)


def stack_weights(parts: dict, y: np.ndarray, names) -> list[float]:
    """Convex weights on a 0.1 grid, chosen on out-of-fold means."""
    grid = [(a, b, 10 - a - b) for a in range(11) for b in range(11 - a)]
    loss = [poisson_deviance(y, sum(w / 10 * parts[n] for w, n in zip(ws, names))) for ws in grid]
    return [w / 10 for w in grid[int(np.argmin(loss))]]


def simple(train_s, train_f, s, f, x) -> dict:
    """Benchmarks that use nothing but prior hit counts."""
    out = {}
    defence = (s.position == "D").to_numpy()
    for event, (stat, need) in EVENTS.items():
        truth = (train_s[stat] >= need).to_numpy(float)
        td = (train_s.position == "D").to_numpy()
        league = np.where(defence, truth[td].mean(), truth[~td].mean())
        hits, seen = f[f"all_{stat}{need}"].to_numpy(float), f.seen.to_numpy(float)
        recent, n = f[f"hit_{stat}{need}"].to_numpy(float), f.n20.to_numpy(float)
        th, tn = train_f[f"all_{stat}{need}"].to_numpy(float), train_f.seen.to_numpy(float)
        tl = np.where(td, truth[td].mean(), truth[~td].mean())
        weights = (5, 10, 20, 40, 80)
        loss = [np.mean(((th + w * tl) / (tn + w) - truth) ** 2) for w in weights]
        w = weights[int(np.argmin(loss))]
        out["icewire_v1", event] = np.where(n >= 15, (recent + 2) / (n + 4), np.nan)
        out["league", event] = league
        out["season", event] = np.where(seen >= 1, np.clip(hits / np.maximum(seen, 1), 0.001, 0.999), league)
        out["beta_binomial", event] = (hits + w * league) / (seen + w)
    d = defence
    for h, name in ((10, "ewma10"), (60, "ewma60")):
        ice = np.maximum(x[f"p_n_{h}"].to_numpy(float), 1e-6)
        g, a = x[f"p_g_{h}"].to_numpy(float) / ice, (x[f"p_a1_{h}"] + x[f"p_a2_{h}"]).to_numpy(float) / ice
        for event, (stat, need) in EVENTS.items():
            mu = {"g": g, "a": a, "pts": g + a}[stat]
            out[name, event] = np.clip(poisson.sf(need - 1, np.maximum(mu, 1e-3)), 0.001, 0.999)
    return out


def logistic(z, train_s, zt, inner) -> dict:
    from sklearn.linear_model import LogisticRegression
    out = {}
    zi, si, zv, sv = inner
    for event, (stat, need) in EVENTS.items():
        y = (train_s[stat] >= need).to_numpy()
        yi, yv = (si[stat] >= need).to_numpy(), (sv[stat] >= need).to_numpy(float)
        best = min((0.0003, 0.003, 0.03), key=lambda c: np.mean((LogisticRegression(C=c, max_iter=300).fit(zi[:, 1:], yi).predict_proba(zv[:, 1:])[:, 1] - yv) ** 2))
        out["logistic", event] = LogisticRegression(C=best, max_iter=300).fit(z[:, 1:], y).predict_proba(zt[:, 1:])[:, 1]
    return out


def run(data: Path, season: int) -> dict:
    start = time.time()
    s, x, f = (pd.read_parquet(data / n) for n in ("skaters.parquet", "x.parquet", "form.parquet"))
    ok = usable(s)
    outer, inner, tune, test = ok & (s.season < season), ok & (s.season < season - 1), ok & (s.season == season - 1), (s.season == season).to_numpy()
    outer = np.asarray(outer); inner = np.asarray(inner); tune = np.asarray(tune)
    models_i, oof, picked, (zi, zv) = means(s[inner], x[inner], s[tune], x[tune])
    names = ("glm", "gbm", "hier")
    weights = {t: stack_weights({n: oof[n][t] for n in names}, s[t][tune].to_numpy(float), names) for t in ("g", "a")}
    sizes = {t: fit_size(s[t][tune].to_numpy(float), oof["glm"][t]) for t in ("g", "a")}
    sizes["pts"] = fit_size(s.pts[tune].to_numpy(float), oof["glm"]["g"] + oof["glm"]["a"])
    models, mu, _, (z, zt) = means(s[outer], x[outer], s[test], x[test], picked)
    mu["stack"] = {t: sum(w * mu[n][t] for w, n in zip(weights[t], names)) for t in ("g", "a")}
    table = s[test][["playerId", "name", "gameId", "date", "season", "position", "playerTeam", "opposingTeam", "home", "g", "a", "pts", "sog", "toi"]].copy()
    table["career"], table["seen"], table["n20"] = x.career[test], f.seen[test], f.n20[test]
    table["toi_hat"] = models["design"].ice_time(x[test], s.position[test])
    for name, parts in mu.items():
        for t in ("g", "a"):
            table[f"mu_{t}|{name}"] = parts[t]
        for event, (stat, need) in EVENTS.items():
            m = parts["g"] + parts["a"] if stat == "pts" else parts[stat]
            table[f"{event}|{name}"] = poisson.sf(need - 1, m)
    for (name, event), p in {**simple(s[outer], f[outer], s[test], f[test], x[test]), **logistic(z, s[outer], zt, (zi, s[inner], zv, s[tune]))}.items():
        table[f"{event}|{name}"] = p
    table.to_parquet(data / f"oof-{season}.parquet")
    note = {"season": season, "train_rows": int(outer.sum()), "test_rows": int(test.sum()), "picked": picked, "stack": {"order": names, **weights},
            "negative_binomial_size": sizes, "shrinkage": models["design"].shrink.choice, "seconds": round(time.time() - start, 1)}
    (data / f"fold-{season}.json").write_text(json.dumps(note, indent=1))
    return note


if __name__ == "__main__":
    print(json.dumps(run(Path(sys.argv[1]), int(sys.argv[2]))))
