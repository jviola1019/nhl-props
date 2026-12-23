"""Everything earlier seasons contribute to today's forecast, in one small file.

    python -m icewire.base DATA            rebuild base.npz once a season, from all past seasons

The nightly publisher starts from this file and replays only the current season, so it downloads one season
(11 MB) instead of six (130 MB) and gives the same numbers. Numbers and plain JSON only: nothing executable is stored.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .champion import Champion
from .experiments import usable
from .features import World, replay
from .models import Design, Shrinkage

PATH = Path(__file__).with_name("base.npz")


def plain(value):
    if isinstance(value, np.ndarray):
        return {"array": value.tolist()}
    if isinstance(value, (np.integer, np.floating, np.bool_)):
        return value.item()
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    return [plain(v) for v in value] if isinstance(value, (list, tuple)) else value


def back(value):
    if isinstance(value, dict):
        return np.array(value["array"]) if set(value) == {"array"} else {k: back(v) for k, v in value.items()}
    return [back(v) for v in value] if isinstance(value, list) else value


def save(path: Path, world: World, model: Champion) -> None:
    teams = {k: {"days": [str(d) for d in t["days"]], "arena": t["arena"], "starts": t["starts"], "sums": plain(t["sums"])} for k, t in world.teams.items()}
    design = {k: v for k, v in vars(model.design).items() if k != "shrink"}
    text = {"season": world.season, "through": str(world.through), "clubs": {str(k): v for k, v in world.home_club.items()}, "teams": teams, "names": model.names,
            "design": plain(design), "shrink": plain(vars(model.design.shrink))}
    keys = sorted(world.goalies)
    np.savez_compressed(path, text=np.array(json.dumps(text)), ids=np.array(list(world.ids), np.int64), sums=world.sums, career=world.career, played=world.played, last=world.last.astype(np.int64),
                        goalies=np.array(keys, np.int64), nets=np.array([world.goalies[k] for k in keys]), keep=model.keep, beta_g=model.beta["g"], beta_a=model.beta["a"])


def load(path: Path = PATH) -> tuple[World, Champion]:
    with np.load(path, allow_pickle=False) as f:
        text, world, model = json.loads(str(f["text"])), World(), Champion()
        world.ids, world.sums, world.career, world.played = {int(p): i for i, p in enumerate(f["ids"])}, f["sums"], f["career"], f["played"]
        world.last, world.goalies = f["last"].astype("datetime64[D]"), {int(k): v for k, v in zip(f["goalies"], f["nets"])}
        model.keep, model.beta, model.names = f["keep"], {"g": f["beta_g"], "a": f["beta_a"]}, text["names"]
    world.season, world.through, world.home_club = text["season"], pd.Timestamp(text["through"]), {int(k): v for k, v in text["clubs"].items()}
    world.teams = {k: {**t, "days": [np.datetime64(d, "D") for d in t["days"]], "sums": back(t["sums"])} for k, t in text["teams"].items()}
    model.design, model.design.shrink = Design(), Shrinkage()
    vars(model.design).update(back(text["design"]), shrink=model.design.shrink)
    vars(model.design.shrink).update(back(text["shrink"]))
    return world, model


def build(skaters: pd.DataFrame, goalies: pd.DataFrame, season: int) -> tuple[World, Champion]:
    """State and coefficients from every season before `season`."""
    past, nets = skaters[skaters.season < season].reset_index(drop=True), goalies[goalies.season < season].reset_index(drop=True)
    world, x = replay(past, nets)
    train = usable(past)
    return world, Champion().fit(past[train], x[train])


if __name__ == "__main__":
    data = Path(sys.argv[1])
    s, g = pd.read_parquet(data / "skaters.parquet"), pd.read_parquet(data / "goalies.parquet")
    save(PATH, *build(s, g, int(s.season.max())))
    print(PATH, PATH.stat().st_size)
