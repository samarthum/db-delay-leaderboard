#!/usr/bin/env python3
"""Arrival deadlines for direct long-distance trains, by exact timetable and planned arrival day."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import duckdb
from compute import ONE_ROW_PER_STOP
from routes import RUN_KEY, short


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, default=Path("data"))
    args = parser.parse_args()
    stats = json.loads((args.out_dir / "stats.json").read_text())
    routes = json.loads((args.out_dir / "routes.json").read_text())
    months, params = stats["window"]["months"], stats["params"]
    assert routes["window"]["lastMonth"] == months[-1]
    db = duckdb.connect(config={"threads": 4, "memory_limit": "2200MB"})
    db.execute(f"""
        create temp table stops as
        select * from (
            select {RUN_KEY} run, train_type || ' ' || train_number train, station_name station,
                   train_line_station_num seq, departure_planned_time dp, arrival_planned_time ap,
                   departure_is_canceled dc, arrival_is_canceled ac,
                   date_diff('minute', arrival_planned_time, arrival_change_time) delay,
                   min(coalesce(departure_planned_time,arrival_planned_time)) over (partition by {RUN_KEY}) started
            from read_parquet(?) where not is_replacement_train and train_type in (select unnest(?))
            {ONE_ROW_PER_STOP}
        ) where strftime(started, '%Y-%m') in (select unnest(?))
    """, [[str(args.data_dir / f"data-{m}.parquet") for m in months], params["longDistanceTypes"], months])
    # Match the route directory's station labels only after deciding which stops belong to a route.
    names = {short(n): n for n, in db.execute("""
        select station from stops group by station having count(distinct run) >= ?
    """, [routes["params"]["majorRuns"]]).fetchall()}
    db.execute("create temp table listed(slug varchar, a varchar, b varchar, train varchar)")
    listed = [(r["slug"], names[r["from"]], names[r["to"]], f"{t[0]} {t[1]}")
              for r in routes["routes"] for t in r["list"]]
    if listed:
        db.executemany("insert into listed values (?,?,?,?)", listed)
    # First planned departure, last planned destination stop. Compare full timestamps across midnight.
    db.execute("""
        create temporary table outcomes as
        with origins as (
            select run, train, station, dp, dc, started from stops where dp is not null
            qualify row_number() over (partition by run, station order by dp, seq) = 1
        ), destinations as (
            select run, station, ap, ac, delay from stops
            qualify row_number() over (partition by run, station order by coalesce(ap,dp) desc, seq desc) = 1
        )
            select l.slug, o.train, hour(o.dp)*60 + minute(o.dp) dep, hour(d.ap)*60 + minute(d.ap) arr,
                   d.ap::date service_day,
                   (isodow(d.ap) >= 6)::int weekend, o.started >= ?::date recent,
                   case when o.dc or d.ac then -1 else greatest(d.delay, 0) end observed
            from origins o join listed l on o.train=l.train and o.station=l.a
            join destinations d on d.run=o.run and d.station=l.b
            where d.ap > o.dp and d.ap <= o.dp + interval '12 hours'
            and (o.dc or d.ac or (not o.dc and not d.ac and d.delay between ? and ?))
    """, [months[-3] + "-01", params["clampMinMinutes"], params["clampMaxMinutes"]])
    rows = db.execute("""
        select slug, train, dep, arr, weekend, observed, count(*), countif(recent and observed >= 0)
        from outcomes group by all order by all
    """).fetchall()

    # Each day group stores [total, cancelled, recent arrivals, minutes late, count, ...].
    # All available deadlines are on/after scheduled arrival, so early arrivals belong in minute zero.
    samples = defaultdict(lambda: [[0, 0, 0], [0, 0, 0]])
    for slug, train, dep, arr, weekend, delay, n, recent in rows:
        day = samples[slug, train, dep, arr][weekend]
        day[0] += n
        day[2] += recent
        if delay < 0:
            day[1] += n
        else:
            day.extend([delay, n])
    out = defaultdict(list)
    for (slug, train, dep, arr), (wd, we) in samples.items():
        if wd[0] + we[0] - wd[1] - we[1] >= 20 and wd[2] + we[2] >= 3:
            out[slug].append([train, dep, arr, wd, we])
    # Match exact timetables on the same local calendar date. A missing
    # observation never enters either denominator. Skip ambiguous duplicates
    # and overnight services rather than pairing different departure dates.
    # Column ids index the existing ordered route rows, including time variants.
    pairs = db.execute("""
        with eligible as (
            select slug, train, dep, arr,
                row_number() over (partition by slug order by train, dep, arr) - 1 as idx
            from outcomes group by slug, train, dep, arr
            having countif(observed >= 0) >= 20 and countif(recent and observed >= 0) >= 3
        ), unique_runs as (
            select o.*, e.idx
            from outcomes o join eligible e using (slug,train,dep,arr)
            where dep < arr
            qualify count(*) over (partition by slug, idx, service_day) = 1
        ), matches as (
            select a.slug, a.idx i, b.idx j, a.weekend, a.service_day,
                   a.observed x, b.observed y, a.recent and b.recent recent
            from unique_runs a join unique_runs b using (slug,service_day)
            where a.train <> b.train and b.dep - a.dep between 1 and 60
        )
        select slug,i,j,weekend,countif(recent and x>=0 and y>=0),
               flatten(list([x,y] order by service_day))
        from (
            select * from matches
            window w as (partition by slug,i,j)
            qualify countif(x>=0 and y>=0) over w >= 20
                and countif(recent and x>=0 and y>=0) over w >= 3
        )
        group by slug,i,j,weekend order by slug,i,j,weekend
    """).fetchall()
    matched = defaultdict(list)
    for slug, i, j, weekend, recent, delays in pairs:
        rows = matched[slug]
        if not rows or rows[-1][:2] != [i, j]:
            rows.append([i, j, [0], [0]])
        rows[-1][2 + weekend] = [recent, *delays]
    payload = {"window": routes["window"], "routes": out, "matched": matched}
    (args.out_dir / "arrivals.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"arrivals: {len(out)} routes, {sum(map(len, out.values()))} timetables")


if __name__ == "__main__":
    main()
