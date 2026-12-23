"""A small synthetic league. Names and numbers are invented and never leave the tests."""
import numpy as np
import pandas as pd
import pytest

CLUBS = ["TOR", "MTL", "BOS", "NYR", "EDM", "VAN"]


def league(seasons=(2021, 2022, 2023), rounds=24, seed=1):
    rng = np.random.default_rng(seed)
    skill = {c: rng.gamma(6, 1 / 6, 18) for c in CLUBS}
    rows, nets, game = [], [], 0
    for season in seasons:
        day = pd.Timestamp(f"{season}-10-10")
        for _ in range(rounds):
            order = rng.permutation(CLUBS)
            for home, away in order.reshape(-1, 2):
                game += 1
                gid = season * 1_000_000 + 20000 + game
                for team, rival, at_home in ((home, away, True), (away, home, False)):
                    n = 18
                    toi = np.clip(rng.normal(16.5, 2.5, n), 6, 26) * 60
                    g, share = rng.poisson(0.16 * skill[team]), skill[team] / skill[team].sum()
                    first = rng.binomial(g.sum(), 0.93)                     # at most two assists on a goal, as in real scoring
                    a1, a2 = rng.multinomial(first, share), rng.multinomial(rng.binomial(first, 0.8), share)
                    sog = g + rng.poisson(1.5, n)
                    base = CLUBS.index(team) * 100
                    rows.append(pd.DataFrame({"playerId": base + np.arange(n) + 8_000_000, "name": [f"Test Player {base + i}" for i in range(n)], "gameId": gid, "season": season, "playerTeam": team, "opposingTeam": rival,
                                              "position": ["D"] * 6 + ["C"] * 4 + ["L"] * 4 + ["R"] * 4, "toi": toi, "shifts": 20, "g": g, "a1": a1, "a2": a2, "a": a1 + a2, "pts": g + a1 + a2, "sog": sog, "att": sog + 1,
                                              "ixg": 0.1 * sog, "oz": 3, "dz": 3, "onxg": 0.7, "ong": 0.7, "pptoi": rng.uniform(0, 180, n), "ppixg": 0.02, "pppts": 0.0, "ppsog": 0.2, "ppong": 0.1, "othertoi": 0.0, "otherg": 0.0,
                                              "date": day, "home": at_home, "playoff": False}))
                    nets.append({"playerId": 9_000_000 + CLUBS.index(team), "name": "Test Goalie", "gameId": gid, "season": season, "playerTeam": team, "opposingTeam": rival, "icetime": 3600.0, "xGoals": 2.8, "goals": 3, "ongoal": 29, "date": day})
            day += pd.Timedelta(days=int(rng.integers(1, 4)))
    return pd.concat(rows, ignore_index=True), pd.DataFrame(nets)


@pytest.fixture(scope="session")
def small():
    return league()
