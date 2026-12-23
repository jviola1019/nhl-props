"""MoneyPuck listed downloads: licensed free for non-commercial use, with credit to MoneyPuck.com.

Only files linked from https://moneypuck.com/data.htm are requested. Season files change
at most nightly, so a stored file is revalidated by Last-Modified and never polled.
"""
from __future__ import annotations

import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
import zipfile
from email.utils import parsedate_to_datetime
from pathlib import Path

import numpy as np
import pandas as pd

from .geo import ARENAS

FILES = "https://peter-tanner.com/moneypuck/downloads"
CREDIT = "Data: MoneyPuck.com"
KEY = ["playerId", "name", "gameId", "season", "playerTeam", "opposingTeam", "home_or_away", "gameDate", "position"]
ALL = {"icetime": "toi", "shifts": "shifts", "I_F_goals": "g", "I_F_primaryAssists": "a1", "I_F_secondaryAssists": "a2",
       "I_F_points": "pts", "I_F_shotsOnGoal": "sog", "I_F_shotAttempts": "att", "I_F_xGoals": "ixg",
       "I_F_oZoneShiftStarts": "oz", "I_F_dZoneShiftStarts": "dz", "OnIce_F_xGoals": "onxg", "OnIce_F_goals": "ong"}
POWER = {"icetime": "pptoi", "I_F_xGoals": "ppixg", "I_F_points": "pppts", "I_F_shotsOnGoal": "ppsog", "OnIce_F_goals": "ppong"}
TEAM = {"T.B": "TBL", "S.J": "SJS", "N.J": "NJD", "L.A": "LAK"}


def fetch(name: str, target: Path, attempts: int = 4) -> bool:
    """Download when the provider has a newer file. Returns True when the local copy changed."""
    url = f"{FILES}/{name}"
    for attempt in range(attempts):
        try:
            head = urllib.request.Request(url, method="HEAD")
            with urllib.request.urlopen(head, timeout=30) as response:
                stamp = parsedate_to_datetime(response.headers["Last-Modified"]).timestamp()
            if target.exists() and abs(target.stat().st_mtime - stamp) < 1:
                return False
            with urllib.request.urlopen(url, timeout=180) as response:
                body = response.read()
            zipfile.ZipFile(io.BytesIO(body)).testzip()
            target.parent.mkdir(parents=True, exist_ok=True)
            partial = target.with_suffix(".part")
            partial.write_bytes(body)
            os.utime(partial, (stamp, stamp))
            partial.replace(target)
            return True
        except (OSError, zipfile.BadZipFile) as error:
            if getattr(error, "code", 0) in (401, 403):      # a refusal is an answer: stop, do not retry or disguise the client
                raise SystemExit(f"{FILES.split('/')[2]} refused this automated download ({error.code}). Ask MoneyPuck for approval, or download the file by hand from moneypuck.com/data.htm into {target.parent}.") from None
            if attempt == attempts - 1:
                raise
            time.sleep(np.random.uniform(0, 2 ** (attempt + 1)))
    return False


def read(path: Path, columns) -> pd.DataFrame:
    with zipfile.ZipFile(path) as archive:
        member = next(n for n in archive.namelist() if n.endswith(".csv"))
        with archive.open(member) as file:
            frame = pd.read_csv(file, usecols=lambda c: c in columns)
    missing = set(columns) - set(frame.columns)
    if missing:
        raise ValueError(f"MoneyPuck schema changed in {path.name}: missing {sorted(missing)}")
    return frame


def skaters(path: Path) -> pd.DataFrame:
    raw = read(path, {*KEY, "situation", *ALL, *POWER})
    base = raw[raw.situation == "all"][KEY + list(ALL)].rename(columns=ALL)
    power = raw[raw.situation == "5on4"][["playerId", "gameId", *POWER]].rename(columns=POWER)
    empty = raw[raw.situation == "other"][["playerId", "gameId", "icetime", "I_F_goals"]].rename(columns={"icetime": "othertoi", "I_F_goals": "otherg"})
    frame = base.merge(power, on=["playerId", "gameId"], how="left", validate="1:1").merge(
        empty, on=["playerId", "gameId"], how="left", validate="1:1")
    frame["a"] = frame.a1 + frame.a2
    for column in ("playerTeam", "opposingTeam"):
        frame[column] = frame[column].replace(TEAM)
    frame["date"] = pd.to_datetime(frame.gameDate.astype(str), format="%Y%m%d")
    frame["home"] = frame.home_or_away.eq("HOME")
    frame["playoff"] = frame.gameId.astype(str).str[4:6].eq("03")
    return frame.drop(columns=["gameDate", "home_or_away"])


def goalies(path: Path) -> pd.DataFrame:
    columns = ["playerId", "name", "gameId", "season", "playerTeam", "opposingTeam", "gameDate", "situation", "icetime", "xGoals", "goals", "ongoal"]
    raw = read(path, columns)
    frame = raw[raw.situation == "all"].drop(columns="situation")
    for column in ("playerTeam", "opposingTeam"):
        frame[column] = frame[column].replace(TEAM)
    frame["date"] = pd.to_datetime(frame.gameDate.astype(str), format="%Y%m%d")
    return frame.drop(columns="gameDate")


NAME = r"[^\W\d_][\w .'\-]{1,39}"                                   # letters, spaces and name punctuation
MOST = {"toi": 6000, "g": 10, "a": 12, "sog": 30, "att": 60, "ixg": 12}      # per game, well above any real one


def believable(frame: pd.DataFrame) -> None:
    """Refuse a file that parses but cannot be hockey. Names and club codes reach web pages and file names."""
    odd = {"clubs": sorted(set(frame.playerTeam) - set(ARENAS) | set(frame.opposingTeam) - set(ARENAS)), "positions": sorted(set(frame.position) - set("CLRD")),
           "names": frame.name[~frame.name.astype(str).str.fullmatch(NAME)].unique().tolist()[:5], "numbers": [c for c, top in MOST.items() if not frame[c].dropna().between(0, top).all()]}
    if any(odd.values()):
        raise ValueError(f"unbelievable values: { {k: v for k, v in odd.items() if v} }")


def check(frame: pd.DataFrame) -> dict:
    """Integrity report. Hard failures raise; softer issues are counted and published."""
    believable(frame)
    if frame.duplicated(["playerId", "gameId"]).any():
        raise ValueError("duplicate player-game rows")
    club = frame.groupby(["gameId", "playerTeam"])
    totals = club.agg(g=("g", "sum"), a1=("a1", "sum"), a2=("a2", "sum"), n=("playerId", "size"))
    report = {
        "player_games": len(frame), "games": int(frame.gameId.nunique()), "players": int(frame.playerId.nunique()),
        "first": str(frame.date.min().date()), "last": str(frame.date.max().date()),
        "points_equal_goals_plus_assists": float((frame.pts == frame.g + frame.a).mean()),
        "team_assists_at_most_two_per_goal": float(((totals.a1 <= totals.g) & (totals.a2 <= totals.a1)).mean()),
        "eighteen_skaters": float((totals.n == 18).mean()), "zero_ice_rows": int((frame.toi <= 0).sum()),
        "null_cells": int(frame[["toi", "g", "a", "sog", "ixg"]].isna().sum().sum()),
        "quarantined_games": one_sided(frame)}
    if report["null_cells"] or len(report["quarantined_games"]) > 2 or report["points_equal_goals_plus_assists"] < 0.999 or report["team_assists_at_most_two_per_goal"] < 0.99 or report["eighteen_skaters"] < 0.95:
        raise ValueError(f"integrity failure: {report}")
    return report


def one_sided(frame: pd.DataFrame) -> list[int]:
    """Games where the source published only one club. Their context is unusable, so they are excluded and reported."""
    clubs = frame.groupby("gameId").playerTeam.nunique()
    return [int(g) for g in clubs[clubs != 2].index]


def load(root: Path, seasons) -> tuple[pd.DataFrame, pd.DataFrame, list[dict]]:
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:
        s = list(pool.map(lambda y: skaters(root / f"skaters-{y}.zip"), seasons))
        g = list(pool.map(lambda y: goalies(root / f"goalies-{y}.zip"), seasons))
    reports = [{"season": int(y), **check(f)} for y, f in zip(seasons, s)]
    skip = {game for r in reports for game in r["quarantined_games"]}
    s, g = (pd.concat(parts, ignore_index=True) for parts in (s, g))
    return s[~s.gameId.isin(skip)].reset_index(drop=True), g[~g.gameId.isin(skip)].reset_index(drop=True), reports


if __name__ == "__main__":      # python -m icewire.moneypuck ZIPDIR OUT [--download] 2021 2022 ...
    words = [a for a in sys.argv[1:] if a != "--download"]
    root, out, seasons = Path(words[0]), Path(words[1]), [int(y) for y in words[2:]]
    if "--download" in sys.argv:
        for y in seasons:
            for kind in ("skaters", "goalies"):
                print(kind, y, "updated" if fetch(f"seasonPlayersSummary/{kind}/{y}.zip", root / f"{kind}-{y}.zip") else "unchanged")
    out.mkdir(parents=True, exist_ok=True)
    s, g, reports = load(root, seasons)
    s.to_parquet(out / "skaters.parquet"); g.to_parquet(out / "goalies.parquet")
    (out / "integrity.json").write_text(json.dumps(reports, indent=1))
    print(json.dumps(reports, indent=0))
