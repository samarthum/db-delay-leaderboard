#!/usr/bin/env python3
"""Temporary probe (not part of the site): measured A -> B trips per window month for every pair near the
route-page cutoff, with the same definitions as scripts/routes.py, to choose January's cutoff."""
import json, sys, tempfile
from pathlib import Path
import duckdb
sys.path.insert(0, "scripts")
from compute import ONE_ROW_PER_STOP  # noqa: E402
import routes as R  # noqa: E402

pq, out, floor = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
stats = json.loads(Path("data/stats.json").read_text())
window, p = stats["window"], stats["params"]
lo, hi = p["clampMinMinutes"], p["clampMaxMinutes"]
srcs = "[" + ", ".join(R.sql_str(str(pq / f"data-{m}.parquet")) for m in window["months"]) + "]"
months = "[" + ", ".join(R.sql_str(m) for m in window["months"]) + "]"
ld = ", ".join(R.sql_str(t) for t in p["longDistanceTypes"])
recent = f"{window['months'][-R.RECENT_MONTHS]}-01"
con = duckdb.connect()
tmp = Path(tempfile.gettempdir()) / "probe-duckdb"; tmp.mkdir(exist_ok=True)
con.execute(f"set memory_limit='6GB'; set temp_directory={R.sql_str(str(tmp))}; set preserve_insertion_order=false")
con.execute(f"""
create table s as select * from (
  select {R.RUN_KEY} run, train_type tt, train_number num, train_line_station_num seq, station_name name,
    arrival_is_canceled or departure_is_canceled canc, arrival_planned_time arr_plan, departure_planned_time dep_plan,
    date_diff('minute', arrival_planned_time, arrival_change_time) d,
    min(coalesce(departure_planned_time, arrival_planned_time)) over (partition by {R.RUN_KEY}) start
  from read_parquet({srcs}) where not is_replacement_train and train_type in ({ld}) {ONE_ROW_PER_STOP})
where strftime(start, '%Y-%m') in (select unnest({months}))""")
con.execute(f"create table major as select name from s group by name having count(distinct run) >= {R.MAJOR_RUNS}")
con.execute("create table sa as select run, tt, num, name, min(dep_plan) dep_plan, any_value(start) start from s where dep_plan is not null and name in (select name from major) group by run, tt, num, name")
con.execute("create table sb as select run, name, seq, d, canc, arr_plan, coalesce(arr_plan, dep_plan) t from s where name in (select name from major) qualify row_number() over (partition by run, name order by coalesce(arr_plan, dep_plan) desc nulls last, seq desc) = 1")
meas = f"not sb.canc and sb.arr_plan is not null and sb.d between {lo} and {hi}"
rows = con.execute(f"""
with x as (select sa.name a, sb.name b, strftime(sa.start, '%Y-%m') m, ({meas}) ok,
  date_diff('minute', sa.dep_plan, sb.arr_plan) mins, sa.start >= timestamp {R.sql_str(recent)} rec
  from sa join sb on sa.run = sb.run and sb.t > sa.dep_plan and sa.name <> sb.name),
tot as (select a, b, count(*) filter (where ok) measured,
  median(mins) filter (where rec and mins is not null) mins from x group by 1, 2 having count(*) filter (where ok) >= {floor})
select x.a, x.b, tot.measured, tot.mins, x.m, count(*) filter (where x.ok) n
from x join tot using (a, b) group by all order by 1, 2, 5""").fetchall()
res = {}
for a, b, measured, mins, m, n in rows:
    k = f"{R.slugify(R.short(a))}-{R.slugify(R.short(b))}"
    e = res.setdefault(k, {"from": a, "to": b, "measured": measured, "mins": mins, "months": {}})
    e["months"][m] = n
out.write_text(json.dumps({"window": window["months"], "floor": floor, "pairs": res}, ensure_ascii=False))
print(f"{len(res)} pairs >= {floor}; " + ", ".join(f"{t}: {sum(1 for e in res.values() if e['measured'] >= t)}" for t in (2500, 3000, 3500, 4000)))
