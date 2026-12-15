"""Recount all supported timetable patterns directly from the raw window.

Usage: python tests/data/verify_arrivals.py DIR [DATA]. Use ordered aggregates,
a self-join by run and elapsed timestamps instead of the pipeline's two window
rankings and date_diff. Compare the entire minute distributions, so any time a
visitor enters can be checked without rounding a deadline to a bin.
"""
import json
import sys
from pathlib import Path
import duckdb

root = Path(sys.argv[2] if len(sys.argv) > 2 else "data")
stats, routes, arrivals = [json.loads((root / (p + ".json")).read_text()) for p in ("stats", "routes", "arrivals")]
months, p = stats["window"]["months"], stats["params"]
assert arrivals["window"] == routes["window"] == {k: stats["window"][k] for k in ("firstMonth", "lastMonth", "monthCount")}
db = duckdb.connect(config={"threads": 4, "memory_limit": "2700MB"})
db.execute("""
    create temporary table legs as
    with raw as (
        select hash(regexp_replace(id, '-[0-9]+$', '')) trip, train_type || ' ' || train_number name,
            station_name station, train_line_station_num idx, departure_planned_time dp,
            arrival_planned_time ap, arrival_change_time actual, departure_is_canceled dc, arrival_is_canceled ac
        from read_parquet(?) where not is_replacement_train and train_type in (select unnest(?))
    ), stops as (
        select distinct on (trip,station,ap,dp) * from raw order by trip,station,ap,dp,idx
    ), valid as (
        select trip, min(coalesce(dp,ap)) started from stops group by trip
        having strftime(started, '%Y-%m') in (select unnest(?))
    )
    select trip, name, station, min(dp) dep, first(dc order by dp,idx) depart_cancel,
        first(struct_pack(t:=ap,actual:=actual,cancelled:=ac) order by coalesce(ap,dp) desc, idx desc) dest,
        max(started) started
    from stops join valid using(trip) group by trip,name,station
""", [[str(Path(sys.argv[1]) / f"data-{m}.parquet") for m in months], p["longDistanceTypes"], months])

# Only published direct services qualify. Station abbreviations are display labels.
def label(s):
    if s == "Frankfurt am Main Flughafen Fernbahnhof":
        return "Frankfurt Flughafen"
    s = s.replace("Hauptbahnhof", "Hbf").replace("Frankfurt (Main) ", "Frankfurt ")
    for tag in (" (Westf)", " (Breisgau)", " (Saale)", " (Oder)"):
        s = s.replace(tag, "")
    return s

stations = {label(s): s for s, in db.execute(
    "select station from legs group by station having count(distinct trip) >= ?",
    [routes["params"]["majorRuns"]]).fetchall()}
db.execute("create temp table allowed(slug varchar, orig varchar, dest varchar, name varchar)")
db.executemany("insert into allowed values (?,?,?,?)", [
    (r["slug"], stations[r["from"]], stations[r["to"]], " ".join(map(str, t[:2])))
    for r in routes["routes"] for t in r["list"]
])
raw = db.execute("""
    with pairs as (
        select k.slug, a.name, a.dep, b.dest.t scheduled, a.started,
            a.depart_cancel or b.dest.cancelled cancelled,
            (epoch(b.dest.actual) - epoch(b.dest.t)) / 60 delay
        from legs a join legs b using(trip)
        join allowed k on k.orig=a.station and k.dest=b.station and k.name=a.name
        where b.dest.t > a.dep and b.dest.t - a.dep <= interval '720 minutes'
    ), grouped as (
        select slug,name,(epoch(dep)::bigint // 60) % 1440 d,
            (epoch(scheduled)::bigint // 60) % 1440 a,
            dayofweek(scheduled) in (0,6) weekend,
            strftime(started,'%Y-%m') >= ? recent, cancelled, delay
        from pairs where cancelled or (not cancelled and delay between ? and ?)
    )
    select slug,name,d,a,weekend,count(*),countif(cancelled),countif(recent and not cancelled),
           histogram(greatest(0,delay::int)) filter (where not cancelled)
    from grouped group by all
""", [months[-3], p["clampMinMinutes"], p["clampMaxMinutes"]]).fetchall()
expected = {}
for slug, name, dep, arr, weekend, n, cancelled, recent, hist in raw:
    counts = [v for item in sorted((hist or {}).items()) for v in item]
    expected.setdefault((slug, name, dep, arr), [[0, 0, 0], [0, 0, 0]])[int(weekend)] = [n, cancelled, recent, *counts]
expected = {k: v for k, v in expected.items() if sum(g[0]-g[1] for g in v) >= 20 and sum(g[2] for g in v) >= 3}
actual = {(slug, *r[:3]): r[3:] for slug, rows in arrivals["routes"].items() for r in rows}
assert len(actual) == sum(map(len, arrivals["routes"].values())) and actual
diff = [k for k in expected.keys() | actual.keys() if expected.get(k) != actual.get(k)]
if diff:
    sys.exit(f"{len(diff)} timetable mismatches, including {diff[:5]}")
print(f"Verified {len(expected)} timetables across {len(arrivals['routes'])} routes, both day groups and every minute.")
