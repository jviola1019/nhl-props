import numpy as np
import pandas as pd

from icewire.features import World, recent_form, replay


def test_future_games_cannot_change_a_feature(small):
    skaters, goalies = small
    cut = skaters.date.unique()[40]
    _, full = replay(skaters, goalies)
    scrambled = skaters.copy()
    later = scrambled.date >= cut
    scrambled.loc[later, ["g", "a1", "a2", "a", "pts", "sog", "ixg", "onxg", "toi"]] = scrambled.loc[later, ["g", "a1", "a2", "a", "pts", "sog", "ixg", "onxg", "toi"]] * 7 + 3
    _, changed = replay(scrambled, goalies)
    same_day_or_before = (skaters.date <= cut).to_numpy()     # rows dated on the cut day use earlier days only
    pd.testing.assert_frame_equal(full[same_day_or_before], changed[same_day_or_before])
    assert not np.allclose(full[~same_day_or_before], changed[~same_day_or_before])


def test_describing_a_day_does_not_change_the_world(small):
    skaters, goalies = small
    world, _ = replay(skaters, goalies)
    last = skaters[skaters.date == skaters.date.max()].assign(date=skaters.date.max() + pd.Timedelta(days=2))
    first = world.describe(last, 2023)
    pd.testing.assert_frame_equal(first, world.describe(last, 2023))


def test_row_order_does_not_matter(small):
    skaters, goalies = small
    _, plain = replay(skaters, goalies)
    _, shuffled = replay(skaters.sample(frac=1, random_state=3), goalies)
    pd.testing.assert_frame_equal(plain, shuffled.reindex(plain.index), check_exact=False, atol=1e-4)


def test_form_counts_only_earlier_games_this_season(small):
    skaters, _ = small
    form = recent_form(skaters)
    player = skaters[skaters.playerId == skaters.playerId.iloc[0]].sort_values("date")
    for season, rows in player.groupby("season"):
        hits = (rows.g >= 1).astype(int).tolist()
        for k, index in enumerate(rows.index):
            window = hits[max(0, k - 20):k]
            assert form.n20[index] == len(window) and form.hit_g1[index] == sum(window)


def test_back_to_back_and_trade_flags():
    from conftest import league
    skaters, goalies = league(seasons=(2023,), rounds=6)
    world, _ = replay(skaters, goalies)
    tomorrow = skaters[skaters.gameId == skaters.gameId.iloc[-1]].copy()
    tomorrow["date"] = skaters.date.max() + pd.Timedelta(days=1)
    x = world.describe(tomorrow, 2023)
    assert (x.t_b2b == 1).all() and (x.moved == 0).all()
    tomorrow["playerTeam"] = "VAN" if tomorrow.playerTeam.iloc[0] != "VAN" else "EDM"
    assert world.describe(tomorrow, 2023).moved.any()
    assert isinstance(world, World)
