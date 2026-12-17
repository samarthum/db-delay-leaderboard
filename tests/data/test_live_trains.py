#!/usr/bin/env python3
"""scripts/live_trains.py on a synthetic timetable change: --since drops the old timetable, --min-runs keeps short patterns.

Run from the repo root: python3 tests/data/test_live_trains.py (needs duckdb only; ~5 s).
"""

import json, os, subprocess, sys, tempfile
from datetime import date, datetime, timedelta
import duckdb

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHANGE = date(2026, 12, 13)


def runs():
    """(type, number, day, departure) for every run; Köln Hbf -> München Hbf, 4h44 trip."""
    out = []
    d = date(2026, 11, 1)
    while d <= date(2026, 12, 31):
        # ICE 1: daily 08:00 before the change, 08:30 after it.
        out.append(("ICE", "1", d, "08:30" if d >= CHANGE else "08:00"))
        # ICE 2: daily, only before the change (dropped by the new timetable).
        if d < CHANGE:
            out.append(("ICE", "2", d, "10:00"))
        # ICE 3: new with the change, Saturdays only (19 and 26 Dec: two runs).
        if d >= CHANGE and d.isoweekday() == 6:
            out.append(("ICE", "3", d, "12:00"))
        d += timedelta(days=1)
    return out


def write(dir_):
    rows = []
    for tt, num, day, dep in runs():
        t0 = datetime.combine(day, datetime.strptime(dep, "%H:%M").time())
        rid = f"-1-{day:%y%m%d}{num.zfill(4)}"
        stops = [("Köln Hbf", None, t0), ("Frankfurt (Main) Hbf", t0 + timedelta(minutes=70), t0 + timedelta(minutes=75)),
                 ("München Hbf", t0 + timedelta(minutes=284), None)]
        for i, (name, ar, dp) in enumerate(stops, 1):
            rows.append((f"{rid}-{i}", tt, num, name, ar, dp, i, False))
    con = duckdb.connect()
    con.execute("create table t(id varchar, train_type varchar, train_number varchar, station_name varchar,"
                " arrival_planned_time timestamp, departure_planned_time timestamp, train_line_station_num int,"
                " is_replacement_train boolean)")
    con.executemany("insert into t values (?, ?, ?, ?, ?, ?, ?, ?)", rows)
    for month in ("11", "12"):
        con.execute(f"copy (select * from t where month(coalesce(departure_planned_time, arrival_planned_time)) = {int(month)})"
                    f" to '{dir_}/data-2026-{month}.parquet' (format parquet)")


def build(dir_, *extra):
    out = os.path.join(dir_, f"out{len(extra)}.json")
    subprocess.run([sys.executable, "scripts/live_trains.py", "--data-dir", dir_, "--out", out, *extra],
                   cwd=ROOT, check=True, capture_output=True)
    return json.load(open(out))


def main():
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("ok   " if cond else "FAIL ") + msg)
        ok &= bool(cond)

    with tempfile.TemporaryDirectory() as d:
        write(d)
        old = build(d)
        check(old["ICE 1"][2] == "08:00", "default: old 08:00 still the main pattern (more runs)")
        check(len(old["ICE 1"]) > 8 and old["ICE 1"][8][0][2] == "08:30", "default: new 08:30 only an extra variant")
        check("ICE 2" in old, "default: train dropped by the change still listed")
        check("ICE 3" not in old, "default: Saturday-only new train missing (2 runs < 3)")
        check(old["ICE 1"][1] == "Köln Hbf" and old["ICE 1"][4] == "München Hbf", "station names joined on short name")

        new = build(d, "--since", "2026-12-13")
        check(new["ICE 1"][2] == "08:30" and len(new["ICE 1"]) == 8, "--since: only the new 08:30 pattern")
        check(new["ICE 1"][6] == 127, "--since: runs every weekday")
        check("ICE 2" not in new, "--since: dropped train gone")
        check("ICE 3" not in new, "--since: Saturday-only train still needs --min-runs")

        short = build(d, "--since", "2026-12-13", "--min-runs", "2")
        check("ICE 3" in short and short["ICE 3"][6] == 1 << 5, "--since --min-runs 2: Saturday-only train kept, Saturday bit")
        check(short["ICE 3"][7] == 284, "median minutes")
    print("all ok" if ok else "FAILURES")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
