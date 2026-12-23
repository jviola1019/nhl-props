"""Point-in-time feature state.

`World` holds only what was known before a calendar day. `describe` reads it and
`update` advances it. Training rows and production forecasts go through the same
`describe`, so a feature cannot be computed one way offline and another way live.

Forecast cutoff: appearances dated D are described from games dated before D.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .geo import kilometres, zones

PLAYER_HALF = np.array([4.0, 10.0, 25.0, 60.0, 140.0])   # games
TEAM_HALF = np.array([6.0, 20.0, 50.0])
P = ["n", "toi", "g", "a1", "a2", "sog", "att", "ixg", "pptoi", "ppixg", "pppts", "onxg", "ong", "oz", "dz", "shifts"]
T = ["n", "gf", "ga", "xgf", "xga", "sf", "sa", "ppt", "pkt", "ppg", "pkg"]
PLAYER_DECAY, TEAM_DECAY = 0.5 ** (1 / PLAYER_HALF), 0.5 ** (1 / TEAM_HALF)
PLAYER_SUMMER, TEAM_SUMMER = 0.5 ** (15 / PLAYER_HALF), 0.5 ** (20 / TEAM_HALF)
CLUB = {"ARI": "UTA"}      # roster and history moved in 2024
GOALIE_DECAY, GOALIE_PRIOR = 0.98, 900.0
STARTER_MEMORY, REPEAT_PENALTY = 0.88, 0.18


def club(code: str) -> str:
    return CLUB.get(code, code)


class World:
    def __init__(self):
        self.ids: dict[int, int] = {}
        self.sums = np.zeros((0, len(P), len(PLAYER_HALF)))
        self.career = np.zeros(0)
        self.played = np.zeros(0)                       # appearances this season
        self.last = np.zeros(0, dtype="datetime64[D]")
        self.home_club: dict[int, str] = {}
        self.teams: dict[str, dict] = {}
        self.goalies: dict[int, np.ndarray] = {}        # decayed shots, goals against, expected goals against
        self.season: int | None = None
        self.through: pd.Timestamp | None = None

    def _slots(self, players) -> np.ndarray:
        fresh = [p for p in players if p not in self.ids]
        if fresh:
            for p in fresh:
                self.ids[p] = len(self.ids)
            k = len(fresh)
            self.sums = np.concatenate([self.sums, np.zeros((k, *self.sums.shape[1:]))])
            self.career = np.concatenate([self.career, np.zeros(k)])
            self.played = np.concatenate([self.played, np.zeros(k)])
            self.last = np.concatenate([self.last, np.full(k, np.datetime64("1900-01-01"))])
        return np.array([self.ids[p] for p in players])

    def _team(self, code: str) -> dict:
        return self.teams.setdefault(club(code), {"sums": np.zeros((len(T), len(TEAM_HALF))), "days": [], "arena": None, "starts": []})

    def roll_season(self, season: int) -> None:
        if self.season is not None and season != self.season:
            self.sums *= PLAYER_SUMMER
            self.played[:] = 0
            self.last[:] = np.datetime64("1900-01-01")
            for team in self.teams.values():
                team["sums"] = team["sums"] * TEAM_SUMMER
                team["days"], team["arena"] = [], None
        self.season = season

    # ---- reading ---------------------------------------------------------
    def goalie_outlook(self, code: str, back_to_back: bool) -> tuple[float, float]:
        """Goals prevented per shot by the likely starter, and the leading candidate's start probability."""
        starts = self._team(code)["starts"]
        if not starts:
            return 0.0, 0.5
        weight: dict[int, float] = {}
        for age, goalie in enumerate(reversed(starts)):
            weight[goalie] = weight.get(goalie, 0.0) + STARTER_MEMORY ** age
        if back_to_back and len(weight) > 1:
            weight[starts[-1]] *= REPEAT_PENALTY
        total = sum(weight.values())
        value = sum(share / total * self.goalie_value(g) for g, share in weight.items())
        return value, max(weight.values()) / total

    def goalie_value(self, goalie: int) -> float:
        shots, against, expected = self.goalies.get(goalie, np.zeros(3))
        return float((expected - against) / (shots + GOALIE_PRIOR))

    def situation(self, code: str, day: np.datetime64, arena: str) -> dict:
        team = self._team(code)
        rest = min(10, int((day - team["days"][-1]).astype(int))) if team["days"] else 10
        near = team["arena"] is not None and rest < 6
        return {"rest": rest, "b2b": float(rest == 1), "dense": float(sum(int((day - d).astype(int)) <= 3 for d in team["days"][-3:]) >= 2),
                "km": kilometres(team["arena"], arena) / 1000 if near else 0.0, "tz": float(zones(team["arena"], arena)) if near else 0.0}

    def describe(self, day_frame: pd.DataFrame, season: int) -> pd.DataFrame:
        """One feature row per (playerId, playerTeam, opposingTeam, home). Reads only; safe to call for any future day."""
        if season != self.season:
            self.roll_season(season)
        day = np.datetime64(day_frame.date.iloc[0], "D")
        slot = self._slots(day_frame.playerId.tolist())
        block = self.sums[slot]
        columns = {f"p_{s}_{int(h)}": block[:, i, j] for i, s in enumerate(P) for j, h in enumerate(PLAYER_HALF)}
        columns["career"] = self.career[slot]
        columns["season_n"] = self.played[slot]
        columns["idle"] = np.minimum(60, (day - self.last[slot]).astype(int))
        columns["moved"] = np.array([float(self.home_club.get(p, club(t)) != club(t)) for p, t in zip(day_frame.playerId, day_frame.playerTeam)])
        own = day_frame.playerTeam.to_numpy()
        other = day_frame.opposingTeam.to_numpy()
        home = day_frame.home.to_numpy(bool)
        pairs = {(t, o, h) for t, o, h in zip(own, other, home)}
        context = {}
        for t, o, h in pairs:
            arena = t if h else o
            mine, theirs = self.situation(t, day, arena), self.situation(o, day, arena)
            goalie, certainty = self.goalie_outlook(o, theirs["b2b"] == 1)
            context[t, o, h] = ([*self._team(t)["sums"].ravel(), *self._team(o)["sums"].ravel(), *mine.values(), *theirs.values(), goalie, certainty])
        names = [f"{who}_{s}_{int(h)}" for who in ("t", "o") for s in T for h in TEAM_HALF]
        names += [f"{who}_{k}" for who in ("t", "o") for k in ("rest", "b2b", "dense", "km", "tz")] + ["goalie", "goalie_sure"]
        table = np.array([context[key] for key in zip(own, other, home)], float)
        columns.update({name: table[:, i] for i, name in enumerate(names)})
        columns["home"] = home.astype(float)
        return pd.DataFrame(columns, index=day_frame.index)

    # ---- writing ---------------------------------------------------------
    def update(self, skaters: pd.DataFrame, goalies: pd.DataFrame, season: int) -> None:
        if season != self.season:
            self.roll_season(season)
        day = np.datetime64(skaters.date.iloc[0], "D")
        slot = self._slots(skaters.playerId.tolist())
        values = np.column_stack([np.ones(len(skaters)) if s == "n" else skaters[s].to_numpy(float) / (60 if s in ("toi", "pptoi") else 1) for s in P])
        self.sums[slot] = self.sums[slot] * PLAYER_DECAY + values[:, :, None]
        self.career[slot] += 1
        self.played[slot] += 1
        self.last[slot] = day
        self.home_club.update(zip(skaters.playerId, map(club, skaters.playerTeam)))
        sums = skaters.groupby(["gameId", "playerTeam", "opposingTeam", "home"])[["g", "ixg", "sog", "pptoi", "ppong"]].sum()
        sums["ppong"] /= 5
        sums["pptoi"] /= 300
        lookup = {(game, team): row for (game, team, _, _), row in zip(sums.index, sums.to_numpy())}
        for game, team, opponent, home in sums.index:
            f, a = lookup[game, team], lookup[game, opponent]
            row = np.array([1, f[0], a[0], f[1], a[1], f[2], a[2], f[3], a[3], f[4], a[4]])
            state = self._team(team)
            state["sums"] = state["sums"] * TEAM_DECAY + row[:, None]
            state["days"] = (state["days"] + [day])[-6:]
            state["arena"] = team if home else opponent
        for (_, team), rows in goalies[goalies.icetime > 0].groupby(["gameId", "playerTeam"]):
            starter = int(rows.playerId.iloc[rows.icetime.to_numpy().argmax()])
            state = self._team(team)
            state["starts"] = (state["starts"] + [starter])[-15:]
            for goalie, shots, against, expected in rows[["playerId", "ongoal", "goals", "xGoals"]].itertuples(index=False):
                self.goalies[goalie] = self.goalies.get(goalie, np.zeros(3)) * GOALIE_DECAY + np.array([shots, against, expected])
        self.through = skaters.date.iloc[0]


def replay(skaters: pd.DataFrame, goalies: pd.DataFrame, world: World | None = None) -> tuple[World, pd.DataFrame]:
    """Describe every appearance on a day, then learn from that day's games."""
    world, parts = world or World(), []
    nets = dict(tuple(goalies.groupby("date")))
    for day, frame in skaters.groupby("date", sort=True):
        season = int(frame.season.iloc[0])
        parts.append(world.describe(frame, season))
        world.update(frame, nets.get(day, goalies.iloc[:0]), season)
    return world, pd.concat(parts).astype("float32").reindex(skaters.index)


def recent_form(skaters: pd.DataFrame, window: int = 20) -> pd.DataFrame:
    """Prior in-season appearances only: hit counts for the original Icewire rule and season-to-date rates."""
    ordered = skaters.sort_values(["playerId", "season", "date"])
    group = [ordered.playerId, ordered.season]
    out = {}
    for stat, need in (("g", 1), ("g", 2), ("a", 1), ("a", 2), ("pts", 1), ("pts", 2), ("pts", 3)):
        hit = (ordered[stat] >= need).astype(float)
        prior = hit.groupby(group).shift(1)
        keyed = prior.groupby(group)
        out[f"hit_{stat}{need}"] = keyed.rolling(window, min_periods=1).sum().reset_index(level=[0, 1], drop=True)
        out[f"all_{stat}{need}"] = keyed.cumsum()
    frame = pd.DataFrame(out, index=ordered.index).fillna(0.0)
    seen = ordered.groupby(["playerId", "season"]).cumcount()
    frame["seen"] = seen
    frame["n20"] = np.minimum(seen, window)
    return frame.reindex(skaters.index)


if __name__ == "__main__":      # python -m icewire.features DATA: the tables every experiment reads
    import sys
    from pathlib import Path
    data = Path(sys.argv[1])
    s, g = pd.read_parquet(data / "skaters.parquet"), pd.read_parquet(data / "goalies.parquet")
    replay(s, g)[1].to_parquet(data / "x.parquet")
    recent_form(s).to_parquet(data / "form.parquet")
