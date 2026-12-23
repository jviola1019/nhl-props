"""Starting from the stored state must give exactly what a full rebuild gives."""
import json
from datetime import datetime, timezone

import numpy as np

from icewire import base
from icewire.features import replay

from conftest import league


def test_stored_state_equals_full_rebuild(tmp_path):
    skaters, goalies = league((2022, 2023, 2024))
    full, everything = replay(skaters, goalies)
    world, model = base.build(skaters, goalies, 2024)
    base.save(tmp_path / "base.npz", world, model)
    stored, again = base.load(tmp_path / "base.npz")
    now = (skaters.season == 2024).to_numpy()
    s, g = skaters[now].reset_index(drop=True), goalies[goalies.season == 2024].reset_index(drop=True)
    end, x = replay(s, g, stored)
    np.testing.assert_array_equal(x.to_numpy(), everything[now].to_numpy())
    np.testing.assert_allclose(end.sums, full.sums, rtol=0, atol=0)
    a, b = model.mean(x, s.position), again.mean(x, s.position)
    np.testing.assert_array_equal(a["g"], b["g"]); np.testing.assert_array_equal(a["a"], b["a"])


def test_stored_state_holds_no_executable_content():
    with np.load(base.PATH, allow_pickle=False) as f:
        assert json.loads(str(f["text"]))["season"] >= 2025
        assert all(f[k].dtype != object for k in f.files)
