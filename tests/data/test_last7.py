#!/usr/bin/env python3
"""Fixture tests for scripts/last7.py and tests/data/verify_last7.py."""

import json, subprocess, sys, tempfile
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "tests" / "data")]
import last7, last7_fixture as fx  # noqa: E402

TMP = Path(tempfile.mkdtemp(prefix="gp-last7-test-"))
fx.build(TMP)
RAW, NAMES, OUT = TMP / "raw_data", TMP / "names.json", TMP / "last7.json"
run = lambda *args: subprocess.run([sys.executable, *args], capture_output=True, text=True, cwd=ROOT)
r = run("scripts/last7.py", "--data-dir", str(RAW), "--names", str(NAMES), "--out", str(OUT))
assert r.returncode == 0, r.stderr
DOC = json.loads(OUT.read_text(encoding="utf-8"))


def _runs(missing):
    files = sorted(last7.local_files(RAW), key=lambda p: (last7.folder_day(p), p.name))
    plan, fchg, _ = last7.extract(files, json.loads(NAMES.read_text()), last7.timezone.utc)
    return last7.compute_runs(plan, fchg, fx.DAYS, missing)


def verify(doc, name):
    (TMP / name).write_text(json.dumps(doc), encoding="utf-8")
    return run(
        "tests/data/verify_last7.py",
        "--raw",
        str(RAW),
        "--json",
        str(TMP / name),
        "--names",
        str(NAMES),
        "--all",
    )


def test_window_is_the_seven_complete_days():
    assert DOC["days"] == [d.isoformat() for d in fx.DAYS] and DOC["asOf"] == "2026-10-30"


def test_every_cell_matches_the_hand_worked_table():
    assert set(DOC["trains"]) == set(fx.EXPECTED), sorted(DOC["trains"])
    for unit, want in fx.EXPECTED.items():
        assert DOC["trains"][unit][2] == want, (unit, DOC["trains"][unit][2], want)


def test_usual_ends_are_named():
    st = DOC["stations"]
    for unit, (o, d) in fx.EXPECTED_ENDS.items():
        assert (st[DOC["trains"][unit][0]], st[DOC["trains"][unit][1]]) == (o, d), unit


def test_intermediate_stop_direction_order_and_independent_check():
    day = DOC["calls"]["ICE 100"][0]
    assert [(DOC["stations"][s], dep, arr) for s, dep, arr in day] == [
        ("Köln Hbf", 2, None),
        ("Frankfurt (Main) Hbf", 6, 5),
        ("München Hbf", None, 8),
    ]
    assert DOC["calls"]["ICE 400"][4] == "?"
    bad = json.loads(OUT.read_text(encoding="utf-8"))
    bad["calls"]["ICE 100"][0][1][2] += 1
    no = verify(bad, "bad-stop.json")
    assert no.returncode == 1 and "ICE 100 2026-10-24: stops" in no.stdout, no.stdout


def test_regional_and_replacement_trains_are_left_out():
    assert "RE 5" not in DOC["trains"] and "ICE 9500" not in DOC["trains"]


def test_only_missing_plan_hours_are_listed():
    assert DOC["gaps"] == {"2026-10-29": [4]}


def test_a_change_list_gap_is_measured_like_the_monthly_history():
    ice100 = [x for x in _runs(set()) if x["unit"] == "ICE 100" and x["day"] == date(2026, 10, 27)][0]
    assert ice100["arr"]["delay"] == 4 and not ice100["gap"]


def test_a_last_stop_without_plan_is_a_hole_even_without_the_hour_rule():
    ice400 = [x for x in _runs(set()) if x["unit"] == "ICE 400" and x["day"] == date(2026, 10, 28)][0]
    assert ice400["gap"] and ice400["arr"]["station"] == "Frankfurt (Main) Hbf"


def test_a_missing_plan_hour_next_to_a_run_end_is_a_hole():
    t = last7.datetime(2026, 10, 28, 10, 0)
    assert last7.near_missing({last7.datetime(2026, 10, 28, 8)}, t, t + last7.timedelta(hours=3))
    assert last7.near_missing({last7.datetime(2026, 10, 28, 14)}, t, t + last7.timedelta(hours=3, minutes=30))
    assert not last7.near_missing({last7.datetime(2026, 10, 28, 11)}, t, t + last7.timedelta(hours=3))
    assert not last7.near_missing({last7.datetime(2026, 10, 28, 7)}, t, t + last7.timedelta(hours=3))


def test_complete_plan_proves_both_ends_despite_nearby_missing_hour():
    t = last7.datetime(2026, 10, 28, 10)
    ride = "1234-2610281000-"
    def stop(n, arr, dep):
        return (ride + str(n), str(n), "Station " + str(n), t, "ICE", "10",
                None if arr is None else t + timedelta(minutes=arr),
                None if dep is None else t + timedelta(minutes=dep))

    def gap(stops, changes=()):
        return last7.compute_runs(stops, list(changes), fx.DAYS, {t - timedelta(hours=1)})[0]["gap"]

    start, middle, end = stop(1, None, 0), stop(2, 20, 21), stop(3, 60, None)
    assert not gap([start, middle, end])
    assert gap([start, end])  # Missing intermediate plan
    assert gap([middle, end])
    assert gap([start, middle])
    assert gap([stop(1, -1, 0), middle, end])
    assert gap([start, middle, stop(3, 60, 61)])
    assert gap([start, stop(2, 80, 81), end])
    # A change-only stop beyond the apparent terminus overrides the plan.
    change = dict(id=ride + "4", snap=t, arr_ct=t + timedelta(minutes=90))
    assert gap([start, middle, end], [tuple(change.get(k) for k in last7.FCHG_COLS)])


def test_verifier_agrees_and_catches_a_one_minute_change():
    ok = run(
        "tests/data/verify_last7.py", "--raw", str(RAW), "--json", str(OUT), "--names", str(NAMES), "--all"
    )
    assert ok.returncode == 0, ok.stdout + ok.stderr
    bad = json.loads(OUT.read_text(encoding="utf-8"))
    bad["trains"]["ICE 600"][2][5] = [2, 13]
    no = verify(bad, "bad.json")
    assert no.returncode == 1 and "ICE 600 2026-10-29" in no.stdout, no.stdout


def test_a_day_without_a_first_stop_is_not_the_usual_first_stop():
    assert DOC["trains"]["EC 1216"][2][1] == [None, None, last7.NO_STOP, None]
    old = json.loads(OUT.read_text(encoding="utf-8"))
    old["trains"]["EC 1216"][2][1] = [None, None]
    no = verify(old, "old.json")
    assert no.returncode == 1 and "EC 1216 2026-10-25" in no.stdout, no.stdout
    wrong = json.loads(OUT.read_text(encoding="utf-8"))
    wrong["trains"]["EC 1216"][2][2] = [0, 0, last7.NO_STOP, None]
    no = verify(wrong, "wrong.json")
    assert no.returncode == 1 and "EC 1216 2026-10-26" in no.stdout, no.stdout


def test_sanity_check_gate():
    assert last7.check(OUT) == 1
    fresh, today = json.loads(OUT.read_text(encoding="utf-8")), date.today()
    fresh["days"] = [(today - timedelta(days=7 - i)).isoformat() for i in range(7)]
    fresh["asOf"] = fresh["days"][-1]
    (TMP / "fresh.json").write_text(json.dumps(fresh), encoding="utf-8")
    assert last7.check(TMP / "fresh.json", min_trains=5, min_day_runs=3) == 0
    gapped = json.loads(json.dumps(fresh))
    for v in gapped["trains"].values():
        for i in (3, 4, 5, 6):
            v[2][i] = "?"
    (TMP / "gapped3.json").write_text(json.dumps(gapped), encoding="utf-8")
    assert last7.check(TMP / "gapped3.json", min_trains=5, min_day_runs=3) == 0
    for v in gapped["trains"].values():
        v[2][2] = "?"
    (TMP / "gapped2.json").write_text(json.dumps(gapped), encoding="utf-8")
    assert last7.check(TMP / "gapped2.json", min_trains=5, min_day_runs=3) == 1
    (TMP / "newer.json").write_text(
        json.dumps(dict(fresh, asOf=(today + timedelta(days=1)).isoformat())), encoding="utf-8"
    )
    assert last7.check(TMP / "fresh.json", previous=TMP / "newer.json", min_trains=5, min_day_runs=3) == 1


def test_output_is_deterministic():
    again = TMP / "again.json"
    assert (
        run("scripts/last7.py", "--data-dir", str(RAW), "--names", str(NAMES), "--out", str(again)).returncode
        == 0
        and again.read_bytes() == OUT.read_bytes()
    )


if __name__ == "__main__":
    tests, failed = [(k, v) for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)], 0
    for name, fn in tests:
        try:
            fn()
            print(f"ok   {name}")
        except AssertionError as e:
            failed += 1
            print(f"FAIL {name}: {e}")
    print(f"{len(tests) - failed} of {len(tests)} passed")
    sys.exit(1 if failed else 0)
