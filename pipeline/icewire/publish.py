"""Write the files the site reads.

    python -m icewire.publish DATA OUT [--previous DIR]        starts from base.npz, reads this season only
    python -m icewire.publish DATA OUT --full                  rebuilds from every season in DATA

model.json       player strengths, club strengths, coefficients and live shares. A browser can forecast any matchup from it.
logs/TEAM.json   this season's games for each player, with the forecast made from earlier games
validation.json  the evidence shown in Model lab
ledger.json      forward test: each published model scored on games played after it was published
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
from scipy.stats import poisson

from . import __version__, base
from .champion import EXPERIENCE, LEVEL_WEIGHT, Champion, corrected, tails
from .evaluate import log_loss
from .experiments import EVENTS
from .features import club, recent_form, replay
from .lineup import WINDOW, chance, padded
from .models import OUTCOME  # noqa: F401  (documents which outcome each rate predicts)
from .moneypuck import CREDIT

EASTERN = ZoneInfo("America/New_York")
SCHEMA = 1
PLAYER = {"finishing": ("g", "ixg"), "shooting": ("sog", "att"), "playmaking": ("a1", "a2"), "line": ("onxg", "ong"), "status": ("defence", "rookie")}
OPPONENT = ("opp_ga", "opp_xga", "opp_sa", "opp_pkt", "opp_pk")
SWITCH = ("home", "own_b2b", "opp_b2b")
TOI_NAMES = ("home", "own_b2b", "opp_b2b", "idle")          # columns 6 to 9 of the ice-time design


NAMES = json.loads(Path(__file__).with_name("names.json").read_text(encoding="utf-8"))      # the source drops accented letters: "Sttzle"

def r(value, digits=5):
    return round(float(value), digits)


def scaled(model: Champion, x: pd.DataFrame, position: pd.Series) -> pd.DataFrame:
    z = model.design.matrix(x, position)[:, model.keep]
    return pd.DataFrame(z, columns=model.names)


def export(model: Champion, world, skaters: pd.DataFrame, season: int, mu: dict, extra: dict, made: datetime) -> dict:
    now = skaters[skaters.season == season]
    latest = now.sort_values("date").groupby("playerId").tail(1).reset_index(drop=True)
    clubs = sorted(now.playerTeam.unique())
    through = now.date.max()
    frame = pd.DataFrame({"playerId": latest.playerId, "playerTeam": latest.playerTeam, "opposingTeam": np.where(latest.playerTeam == clubs[0], clubs[1], clubs[0]), "home": False,
                          "date": through + pd.Timedelta(days=30)})
    x = world.describe(frame, season)
    x[["t_b2b", "o_b2b", "home", "moved"]] = 0.0
    x["idle"] = 1.0
    ice = model.design._toi_inputs(x, latest.position) @ model.design.toi_beta
    z = scaled(model, x, latest.position)
    design, index = model.design, {n: i for i, n in enumerate(model.names)}
    centre, scale = dict(zip(design.names, design.centre)), dict(zip(design.names, design.scale))

    rival = pd.DataFrame({"playerId": latest.playerId.iloc[0], "playerTeam": [clubs[1] if c == clubs[0] else clubs[0] for c in clubs], "opposingTeam": clubs, "home": False, "date": through + pd.Timedelta(days=30)})
    zo = scaled(model, world.describe(rival, season), pd.Series(["C"] * len(clubs)))
    part = lambda table, row, names, t: r(sum(model.beta[t][index[n]] * table[n].iloc[row] for n in names))

    order = {c: now[now.playerTeam == c].drop_duplicates("gameId").sort_values("date") for c in clubs}
    form = recent_form(now)
    form_after = {}          # original rule: up to twenty latest appearances, including the last one played
    for player, rows in now.sort_values("date").groupby("playerId"):
        tail = rows.tail(20)
        form_after[player] = [len(tail)] + [int((tail[s] >= k).sum()) for s, k in EVENTS.values()]
    totals = now.groupby("playerId").agg(gp=("gameId", "size"), g=("g", "sum"), a=("a", "sum"), sog=("sog", "sum"), toi=("toi", "mean"))
    dressed = now.groupby("playerId").gameId.agg(set)
    career = world.career[[world.ids[p] for p in latest.playerId]]
    players = []
    for i, row in enumerate(latest.itertuples()):
        recent = order[row.playerTeam].gameId.tolist()[-WINDOW:]
        history = np.array([[float(g in dressed[row.playerId]) for g in recent]])
        likely = float(chance(padded(history), extra["lineup"])[0]) if history.any() else 0.0
        t = totals.loc[row.playerId]
        players.append({"id": int(row.playerId), "name": NAMES.get(str(int(row.playerId)), row.name), "team": club(row.playerTeam), "pos": row.position, "ice": r(ice[i], 3), "last": str(row.date.date()), "dress": r(likely, 3),
                        "band": int(np.searchsorted(EXPERIENCE, career[i], side="right") - 1), "g": [part(z, i, names, "g") for names in PLAYER.values()], "a": [part(z, i, names, "a") for names in PLAYER.values()],
                        "season": [int(t.gp), int(t.g), int(t.a), int(t.sog), r(t.toi / 60, 1)], "v1": form_after[row.playerId]})
    del form
    clubs_out = {club(c): {"last": str(order[c].date.max().date()), "games": len(order[c]), "g": part(zo, i, OPPONENT, "g"), "a": part(zo, i, OPPONENT, "a")} for i, c in enumerate(clubs)}
    switch = {n: {"off": [r(model.beta[t][index[n]] * (0 - centre[n]) / scale[n], 6) for t in ("g", "a")], "on": [r(model.beta[t][index[n]] * (1 - centre[n]) / scale[n], 6) for t in ("g", "a")]} for n in SWITCH}
    actual = {t: float(now[t].sum()) for t in ("g", "a")}
    lift = {t: (actual[t] + LEVEL_WEIGHT) / (float(mu[t].sum()) + LEVEL_WEIGHT) for t in ("g", "a")}
    return {
        "schema": SCHEMA, "version": __version__, "made": made.isoformat(timespec="seconds"), "through": str(through.date()), "season": season, "trained_through": season - 1, "credit": CREDIT,
        "coef": {"base": [r(model.beta[t][0], 6) for t in ("g", "a")], "ice": {"beta": [r(model.beta[t][index["log_toi"]], 6) for t in ("g", "a")], "centre": r(centre["log_toi"], 6), "scale": r(scale["log_toi"], 6)},
                 "switch": switch, "minutes": dict(zip(TOI_NAMES, (r(b, 5) for b in model.design.toi_beta[6:10]))), "level": [r(lift["g"], 5), r(lift["a"], 5)]},
        "groups": list(PLAYER), "error": extra["cv"], "live": extra["live"], "players": players, "clubs": clubs_out}


def forecast(model: dict, player: dict, opponent: str, home: bool, day: str, own_b2b=False, opp_b2b=False) -> dict:
    """Read a published file and forecast one matchup. assets/js/engine/model.js does the same arithmetic."""
    coef, minutes = model["coef"], model["coef"]["minutes"]
    idle = (datetime.fromisoformat(day) - datetime.fromisoformat(player["last"])).days > 9
    ice = float(np.clip(player["ice"] + minutes["home"] * home + minutes["own_b2b"] * own_b2b + minutes["opp_b2b"] * opp_b2b + minutes["idle"] * idle, 4, 30))
    z = float(np.clip((np.log(ice) - coef["ice"]["centre"]) / coef["ice"]["scale"], -6, 6))
    out = {"ice": ice}
    for i, t in enumerate(("g", "a")):
        eta = coef["base"][i] + coef["ice"]["beta"][i] * z + sum(player[t]) + model["clubs"][opponent][t]
        eta += sum(coef["switch"][n]["on" if flag else "off"][i] for n, flag in zip(SWITCH, (home, own_b2b, opp_b2b)))
        out[t] = float(np.exp(np.clip(eta, -12, 4)) * coef["level"][i])
    return out


def ledger(previous: dict | None, entries: list, skaters: pd.DataFrame) -> list:
    """Score the previously published file on games that started after it was written. Never backfilled."""
    if not previous:
        return entries
    made = datetime.fromisoformat(previous["made"]).astimezone(EASTERN)
    first = made.date() if made.hour < 12 else made.date() + timedelta(days=1)
    done = {e["date"] for e in entries}
    known = {p["id"]: p for p in previous["players"]}
    fresh = skaters[(skaters.season == previous["season"]) & (skaters.date >= pd.Timestamp(first))]
    played = {c: set(skaters[skaters.playerTeam == c].date) for c in previous["clubs"]}
    for day, rows in fresh.groupby("date"):
        label = str(day.date())
        if label in done:
            continue
        y, p, unknown = {e: [] for e in EVENTS}, {e: [] for e in EVENTS}, 0
        for row in rows.itertuples():
            player = known.get(row.playerId)
            if player is None or player["team"] != club(row.playerTeam):
                unknown += 1
                continue
            before = day - pd.Timedelta(days=1)
            mu = forecast(previous, player, club(row.opposingTeam), bool(row.home), label, before in played[club(row.playerTeam)], before in played[club(row.opposingTeam)])
            for e, (stat, need) in EVENTS.items():
                p[e].append(poisson.sf(need - 1, mu["g"] + mu["a"] if stat == "pts" else mu[stat]))
                y[e].append(getattr(row, stat) >= need)
        if y["g1"]:
            entries.append({"date": label, "published": previous["made"], "through": previous["through"], "version": previous["version"], "n": len(y["g1"]), "unmatched": unknown,
                            "events": {e: {"expected": r(np.sum(p[e]), 2), "actual": int(np.sum(y[e])), "log_loss": r(log_loss(np.array(y[e], float), np.array(p[e])).mean()),
                                           "brier": r(np.mean((np.array(p[e]) - np.array(y[e])) ** 2))} for e in EVENTS}})
    return sorted(entries, key=lambda e: e["date"])


def logs(skaters: pd.DataFrame, season: int, mu: dict) -> dict:
    now = skaters[skaters.season == season].assign(mg=mu["g"], ma=mu["a"]).sort_values("date")
    home_club = now.groupby("playerId").playerTeam.last()
    out: dict = {}
    for player, rows in now.groupby("playerId"):
        out.setdefault(club(home_club[player]), {})[str(player)] = [
            [str(g.date.date()), club(g.opposingTeam), int(g.home), r(g.toi / 60, 1), int(g.g), int(g.a), int(g.sog), r(g.mg, 3), r(g.ma, 3)] for g in rows.itertuples()]
    return out


def write(path: Path, value) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_suffix(".part")
    partial.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    partial.replace(path)
    return path.stat().st_size


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path); parser.add_argument("out", type=Path); parser.add_argument("--previous", type=Path)
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--parameters", type=Path, default=Path(__file__).with_name("parameters.json"))
    args = parser.parse_args()
    skaters, goalies = pd.read_parquet(args.data / "skaters.parquet"), pd.read_parquet(args.data / "goalies.parquet")
    season = int(skaters.season.max())
    start, model = base.build(skaters, goalies, season) if args.full else base.load()
    if start.season != season - 1:
        raise SystemExit(f"base.npz ends with {start.season}. Run `python -m icewire.base DATA` with every season up to {season - 1}.")
    skaters, goalies = (f[f.season == season].reset_index(drop=True) for f in (skaters, goalies))
    world, x = replay(skaters, goalies, start)
    mu = model.mean(x, skaters.position)
    extra = json.loads(args.parameters.read_text())
    extra["lineup"] = np.array(extra["lineup"])
    result = export(model, world, skaters, season, mu, extra, datetime.now(timezone.utc))
    if not all(0.8 <= v <= 1.25 for v in result["coef"]["level"]):
        raise SystemExit(f"Refusing to publish: scoring is running at {result['coef']['level']} times the forecast, which points to bad data.")
    old = args.previous or args.out
    before = json.loads((old / "model.json").read_text()) if (old / "model.json").exists() else None
    entries = json.loads((old / "ledger.json").read_text())["entries"] if (old / "ledger.json").exists() else []
    if before and before["through"] > result["through"]:
        raise SystemExit("Refusing to publish: the new file has less data than the one already published.")
    sizes = {"ledger": write(args.out / "ledger.json", {"schema": SCHEMA, "entries": ledger(before, entries, skaters)})}
    if not before or before["through"] != result["through"] or before["version"] != result["version"]:
        sizes["model"] = write(args.out / "model.json", result)
        point_in_time = corrected(mu, skaters)
        sizes["logs"] = sum(write(args.out / "logs" / f"{team}.json", rows) for team, rows in logs(skaters, season, point_in_time).items())
    print(json.dumps({"through": result["through"], "players": len(result["players"]), "level": result["coef"]["level"], "bytes": sizes}))


if __name__ == "__main__":
    main()
