import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st
from scipy.stats import poisson

from icewire.champion import Champion, tails
from icewire.evaluate import calibration, crps_poisson, ece, holm, log_loss
from icewire.features import replay
from icewire.models import poisson_ridge
from icewire.publish import export, forecast, ledger
from icewire.refine import level
from icewire.simulate import team_game

PARAMETERS = json.loads((Path(__file__).parents[1] / "icewire/parameters.json").read_text())


@pytest.fixture(scope="module")
def published(small):
    skaters, goalies = small
    world, x = replay(skaters, goalies)
    train, now = (skaters.season < 2023).to_numpy(), (skaters.season == 2023).to_numpy()
    model = Champion().fit(skaters[train], x[train])
    extra = {**PARAMETERS, "lineup": np.array(PARAMETERS["lineup"])}
    made = datetime(2023, 12, 1, 9, tzinfo=timezone.utc)
    return model, world, export(model, world, skaters, 2023, model.mean(x[now], skaters.position[now]), extra, made)


@pytest.mark.parametrize("home", [True, False])
@pytest.mark.parametrize("gap", [1, 4, 20])
def test_published_file_reproduces_the_model(small, published, home, gap):
    """The compact export and the full feature path must agree for any matchup, rest and venue."""
    skaters, _ = small
    model, world, out = published
    day = skaters.date.max() + pd.Timedelta(days=gap)
    team, rival = "TOR", "EDM"
    rows = skaters[(skaters.playerTeam == team) & (skaters.season == 2023)].drop_duplicates("playerId")
    frame = pd.DataFrame({"playerId": rows.playerId, "playerTeam": team, "opposingTeam": rival, "home": home, "date": day}).reset_index(drop=True)
    x = world.describe(frame, 2023)
    direct = model.mean(x, rows.position.reset_index(drop=True))
    for i, player in enumerate(frame.playerId):
        entry = next(p for p in out["players"] if p["id"] == player)
        got = forecast(out, entry, rival, home, str(day.date()), bool(x.t_b2b[i]), bool(x.o_b2b[i]))
        for k, t in enumerate(("g", "a")):
            assert got[t] == pytest.approx(direct[t][i] * out["coef"]["level"][k], rel=5e-4)       # file rounding only: at most 8e-5 on the 2026-27 data, 3e-4 on this tiny league


def test_ridge_recovers_known_coefficients():
    rng = np.random.default_rng(0)
    z = np.column_stack([np.ones(60000), rng.normal(size=(60000, 2))])
    y = rng.poisson(np.exp(z @ np.array([-1.5, 0.4, -0.2])))
    assert poisson_ridge(z, y.astype(float), 1.0) == pytest.approx([-1.5, 0.4, -0.2], abs=0.03)


@settings(max_examples=100, deadline=None)
@given(st.floats(0.001, 3), st.floats(0.001, 4))
def test_tails_are_ordered_and_consistent(g, a):
    p = {k: float(v) for k, v in tails({"g": np.float64(g), "a": np.float64(a)}).items()}
    assert p["g1"] >= p["g2"] and p["a1"] >= p["a2"] and p["p1"] >= p["p2"] >= p["p3"]
    assert p["p1"] >= max(p["g1"], p["a1"]) and p["p2"] >= max(p["g2"], p["a2"])
    assert 1 - p["p1"] == pytest.approx((1 - p["g1"]) * (1 - p["a1"]))


def test_level_uses_earlier_days_only():
    dates = np.repeat(pd.date_range("2024-01-01", periods=3).to_numpy(), 2)
    actual, expected = np.array([2.0, 2, 9, 9, 1, 1]), np.ones(6)
    out = level(dates, actual, expected, 10.0)
    assert out[0] == 1 and out[2] == pytest.approx(14 / 12) and out[4] == pytest.approx(32 / 14)


def test_simulated_games_obey_scoring_rules():
    rng = np.random.default_rng(2)
    mu_g, mu_a = rng.gamma(2, 0.08, 18), rng.gamma(2, 0.13, 18)
    g, a = team_game(mu_g, mu_a, 20000, rng)
    assert (a.sum(1) <= 2 * g.sum(1)).all()
    assert (a.max(1) <= g.sum(1)).all()                                   # one player cannot assist more goals than were scored
    assert ((g + a) <= g.sum(1)[:, None]).all()                            # nor earn two points on one goal
    error = 4 * np.sqrt(0.25 / 20000)
    assert np.abs((g >= 1).mean(0) - poisson.sf(0, mu_g)).max() < error


def test_scores_match_hand_calculations():
    y, p = np.array([1.0, 0.0]), np.array([0.8, 0.4])
    assert log_loss(y, p) == pytest.approx([0.223144, 0.510826], abs=1e-5)
    assert ece(np.array([1.0, 0, 1, 0]), np.full(4, 0.5), 1) == 0
    assert crps_poisson(np.array([0]), np.array([1e-9]))[0] == pytest.approx(0, abs=1e-6)
    assert holm({"a": 0.01, "b": 0.04, "c": 0.03}) == pytest.approx({"a": 0.03, "c": 0.06, "b": 0.06})


def test_calibration_detects_overconfidence():
    rng = np.random.default_rng(4)
    q = rng.uniform(0.1, 0.9, 50000)
    y = (rng.uniform(size=50000) < q).astype(float)
    stretched = 1 / (1 + np.exp(-2 * np.log(q / (1 - q))))
    assert calibration(y, q)[1] == pytest.approx(1, abs=0.05) and calibration(y, stretched)[1] == pytest.approx(0.5, abs=0.03)


def test_ledger_never_scores_games_from_before_publication(small, published):
    skaters, _ = small
    out = dict(published[2])
    cut = sorted(skaters[skaters.season == 2023].date.unique())[10]
    out["made"] = f"{pd.Timestamp(cut).date()}T18:00:00+00:00"      # 1 pm Eastern: that day's games no longer count
    entries = ledger(out, [], skaters)
    assert entries and min(e["date"] for e in entries) > str(pd.Timestamp(cut).date())
    assert ledger(out, list(entries), skaters) == entries             # running twice adds nothing
    assert ledger(None, [], skaters) == []


def test_published_file_is_valid_and_credited(published):
    out = published[2]
    text = json.dumps(out, allow_nan=False)
    assert "MoneyPuck.com" in out["credit"] and len(text) > 1000
    assert len({p["id"] for p in out["players"]}) == len(out["players"]) == 108
    assert all(0 <= p["dress"] <= 1 and len(p["g"]) == len(out["groups"]) for p in out["players"])
