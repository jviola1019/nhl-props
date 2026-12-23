import zipfile

import pandas as pd
import pytest

from icewire import moneypuck


def test_schema_change_stops_the_run(tmp_path):
    path = tmp_path / "skaters-2030.zip"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("skaters-2030.csv", "playerId,name\n1,Test Player\n")
    with pytest.raises(ValueError, match="schema changed"):
        moneypuck.skaters(path)


def test_duplicates_and_gaps_stop_the_run(small):
    skaters, _ = small
    assert moneypuck.check(skaters)["null_cells"] == 0
    with pytest.raises(ValueError, match="duplicate"):
        moneypuck.check(pd.concat([skaters, skaters.head(1)]))
    holed = skaters.copy()
    holed.loc[holed.index[0], "ixg"] = None                # a missing value is an error and never becomes zero
    with pytest.raises(ValueError, match="integrity"):
        moneypuck.check(holed)


@pytest.mark.parametrize("column,value", [("name", "<img src=x onerror=alert(1)>"), ("name", "=cmd()"), ("playerTeam", "../ledger"), ("position", "G"), ("g", 40), ("toi", -5.0)])
def test_unbelievable_values_stop_the_run(small, column, value):
    frame = small[0][small[0].season == 2023].copy()
    frame[column] = frame[column].astype(object)
    frame.loc[frame.index[3], column] = value
    if column in ("g", "toi"):
        frame[column] = frame[column].astype(float)
    with pytest.raises(ValueError, match="unbelievable"):
        moneypuck.check(frame)


def test_one_club_games_are_quarantined(small):
    skaters, _ = small
    game = skaters.gameId.iloc[0]
    broken = skaters[~((skaters.gameId == game) & (skaters.playerTeam == skaters.playerTeam.iloc[0]))]
    assert moneypuck.check(broken)["quarantined_games"] == [game]


def test_download_retries_then_keeps_the_old_file(tmp_path, monkeypatch):
    calls = []
    def broken(*args, **kwargs):
        calls.append(1)
        raise OSError("offline")
    monkeypatch.setattr(moneypuck.urllib.request, "urlopen", broken)
    monkeypatch.setattr(moneypuck.time, "sleep", lambda seconds: None)
    target = tmp_path / "skaters-2030.zip"
    target.write_bytes(b"old")
    with pytest.raises(OSError):
        moneypuck.fetch("skaters-2030.zip", target, attempts=3)
    assert len(calls) == 3 and target.read_bytes() == b"old"


def test_a_refusal_stops_the_run_without_retrying(tmp_path, monkeypatch):
    calls = []

    def refuse(request, timeout):
        calls.append(1)
        raise moneypuck.urllib.error.HTTPError(request.full_url, 403, "Forbidden", {}, None)
    monkeypatch.setattr(moneypuck.urllib.request, "urlopen", refuse)
    with pytest.raises(SystemExit, match="Ask MoneyPuck"):
        moneypuck.fetch("a.zip", tmp_path / "a.zip")
    assert len(calls) == 1
