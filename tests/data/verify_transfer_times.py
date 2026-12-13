"""Recount the comparison from raw monthly files, independent of connections.py.

Run from the root with the Parquet directory as the sole argument. Join exact
scheduled timestamps instead of neighboring buckets. Count directly from each
pair of stops, excluding all-cancelled services with a window over observations.
"""
import json
import sys
from pathlib import Path

import duckdb

stats = json.loads(Path("data/stats.json").read_text())
data = json.loads(Path("data/connections.json").read_text())
months = stats["window"]["months"]
assert data["window"]["firstMonth"] == months[0] and data["window"]["lastMonth"] == months[-1]
gaps = [5, 8, 10, 15, 20]
cols = [1, 2] + [3 + data["params"]["walk"].index(w) for w in (2, 6)]
expected = {
    (st["name"], r[0]): tuple(r[i] for i in cols)
    for st in data["stations"] for r in st["gaps"] if r[0] in gaps and r[1] >= 500
}
db = duckdb.connect(config={"threads": 6, "memory_limit": "4GB"})
files = [str(Path(sys.argv[1]) / f"data-{m}.parquet") for m in months]
db.execute(r"""
create temporary table stops as
with raw as (
    select hash(regexp_replace(id, '-[0-9]+$', '')) run_id, train_type, train_number,
           station_name station, train_line_station_num idx,
           arrival_planned_time ap, departure_planned_time dp,
           arrival_change_time aa, departure_change_time da,
           arrival_is_canceled ac, departure_is_canceled dc
    from read_parquet(?) where not is_replacement_train and train_type in (select unnest(?))
), unique_stops as (
    select distinct on (run_id,station,ap,dp) * from raw order by run_id,station,ap,dp,idx
), ordered as (
    select *, lag(station) over trip prev_stop, lead(station) over trip next_stop,
           min(coalesce(dp,ap)) over (partition by run_id) first_stop
    from unique_stops window trip as (partition by run_id order by coalesce(ap,dp),idx)
)
select * from ordered where strftime(first_stop, '%Y-%m') in (select unnest(?))

""", [files, stats["params"]["longDistanceTypes"], months])
print("Read stops", flush=True)
db.execute("""
create temporary table services as select * from stops semi join (
    select station from stops group by station having count(distinct run_id) >= 2000
) using(station)
""")
db.execute("drop table stops")
rows = db.execute("""
with arrivals as materialized (
    select station, run_id, train_type, train_number, prev_stop, next_stop, aa,
           g, ap + g * interval '1 minute' target
    from services cross join unnest(?) as gaps(g)
    where not ac and aa is not null and ap is not null
), candidates as (
    select a.station, g, b.dc cancelled, b.da - a.aa remaining
    from arrivals a join services b on a.station=b.station and a.target=b.dp
    where a.run_id != b.run_id and b.da is not null
      and (a.train_type != b.train_type or a.train_number != b.train_number)
      and b.next_stop is distinct from a.prev_stop and b.next_stop is distinct from a.next_stop
      and (b.next_stop is not null or not b.dc)
    window service as (partition by a.station,g,a.train_type,a.train_number,b.train_type,b.train_number)
    qualify count(*) over service < 20 or countif(b.dc) over service < count(*) over service
)
select station,g,count(*),countif(cancelled),
       countif(not cancelled and remaining >= interval '2 minutes'),
       countif(not cancelled and remaining >= interval '6 minutes')
from candidates group by station,g having count(*) >= 500
""", [gaps]).fetchall()
actual = {(s, g): tuple(counts) for s, g, *counts in rows}
diff = [(key, expected.get(key), actual.get(key)) for key in expected.keys() | actual.keys()
        if expected.get(key) != actual.get(key)]
if diff or not actual:
    sys.exit(f"{len(diff)} mismatches: {diff[:5]}")
print(f"Verified {len(rows)} station/time rows including cancellations and both walks.")
