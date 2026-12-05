#!/usr/bin/env python3
"""Per-stop delay of long-distance trains, for route search."""

import argparse, json, re, sys, tempfile, time, unicodedata
from pathlib import Path
import duckdb
from compute import ONE_ROW_PER_STOP, STOP_ORDER  # noqa: E402

RUN_KEY = r"hash(regexp_extract(id, '^(.*-\d{10})-\d+$', 1))"
FILE_RE = re.compile(r"(?:^|/)data-(\d{4}-\d{2})\.parquet$")
MIN_UNIT_RUNS, MIN_STOP_RUNS, STABLE_MINUTES, MIN_STABLE, MIN_DEST_SHARE, MIN_STOP_SHARE = (
    3,
    20,
    30,
    0.8,
    0.6,
    0.3,
)
NOT_ABROAD = {"Dagebüll Mole", "Nürnberg Hbf (Nelson-Mandela-Platz/Südausgang)"}
PRETTY = {
    "Koebenhavn H": "København H",
    "Koebenhavns Lufthavn st": "Københavns Lufthavn",
    "Fredericia st": "Fredericia",
    "Padborg st": "Padborg",
}

log = lambda msg: print(msg, file=sys.stderr, flush=True)
sql_str = lambda s: "'" + str(s).replace("'", "''") + "'"
sql_list = lambda items: "[" + ", ".join(sql_str(i) for i in items) + "]"
first_word = lambda s: re.split(r"[\s(]", s.strip())[0].lower()


def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))
    s = (
        re.sub(r"\s*gl\.\s*[\d\-]+\s*$", "", s)
        .replace("hauptbahnhof", "hbf")
        .replace("(main)", "")
        .replace("(m)", "")
    )
    return re.sub(r"[^a-z0-9]", "", s)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-dir")
    ap.add_argument("--cache-dir", default=str(Path(tempfile.gettempdir()) / "db-delay-parquet"))
    ap.add_argument("--stats", default="data/stats.json")
    ap.add_argument("--out", default="data/stops.json")
    ap.add_argument("--memory-limit", default="2GB")
    args = ap.parse_args()

    stats = json.loads(Path(args.stats).read_text())
    window, p = stats["window"], stats["params"]
    folder, sources = Path(args.data_dir or args.cache_dir), []
    for month in window["months"]:
        if not (f := folder / f"data-{month}.parquet").exists():
            sys.exit(f"missing {f}")
        sources.append(str(f))

    tmp = Path(tempfile.gettempdir()) / "db-delay-duckdb"
    tmp.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute(
        f"set memory_limit = {sql_str(args.memory_limit)}; set temp_directory = {sql_str(str(tmp))}; set preserve_insertion_order = false"
    )
    ld, lo, hi, late, t0 = (
        ", ".join(sql_str(t) for t in p["longDistanceTypes"]),
        p["clampMinMinutes"],
        p["clampMaxMinutes"],
        p["lateMinutes"],
        time.time(),
    )

    con.execute(f"""
    create table s as select * from (
      select {RUN_KEY} run, train_type tt, train_number num, {STOP_ORDER} ord, try_cast(eva as integer) eva, station_name name,
        arrival_is_canceled or departure_is_canceled canc, final_destination_station dest,
        arrival_planned_time arr_plan, departure_planned_time dep_plan, date_diff('minute', arrival_planned_time, arrival_change_time) d,
        min(coalesce(departure_planned_time, arrival_planned_time)) over (partition by {RUN_KEY}) start
      from read_parquet({sql_list(sources)}) where not is_replacement_train and train_type in ({ld}) {ONE_ROW_PER_STOP})
    where eva is not null and strftime(start, '%Y-%m') in (select unnest({sql_list(window["months"])}))""")
    log(f"stops: {con.execute('select count(*) from s').fetchone()[0]} rows in {time.time() - t0:.1f}s")

    con.execute(f"""create table units as select tt, num from (
      select run, any_value(tt) tt, any_value(num) num, arg_max(d, ord) filter (where not canc and arr_plan is not null and d is not null) fin from s group by run)
      group by tt, num having count(*) filter (where fin between {lo} and {hi}) >= {MIN_UNIT_RUNS}""")
    log(f"units: {con.execute('select count(*) from units').fetchone()[0]}")

    meas = f"not canc and arr_plan is not null and d between {lo} and {hi}"
    per = con.execute(f"""
    with j as (select s.tt, s.num, s.name, s.run, s.canc, s.arr_plan, s.dep_plan, s.d, date_diff('minute', date_trunc('day', s.start), coalesce(s.arr_plan, s.dep_plan)) off from s join units using (tt, num))
    select tt, num, name, count(*) runs, count(*) filter (where {meas}) measured,
      100.0 * count(*) filter (where {meas} and d >= {late}) / nullif(count(*) filter (where {meas}), 0) late,
      avg(d) filter (where {meas}) avg, 100.0 * avg(canc::int) canc,
      mode(hour(arr_plan) * 60 + minute(arr_plan)) arr_t, mode(hour(dep_plan) * 60 + minute(dep_plan)) dep_t,
      median(off) off, count(arr_plan) has_arr, avg((abs(off - moff) <= {STABLE_MINUTES})::int) stable
    from (select j.*, median(off) over (partition by tt, num, name) moff from j) group by tt, num, name order by tt, num, off, name""").fetchall()
    log(f"unit-stop rows: {len(per)} in {time.time() - t0:.1f}s")

    busiest = {}
    for r in per:
        busiest[(r[0], r[1])] = max(busiest.get((r[0], r[1]), 0), r[3])
    before = len(per)
    per = [r for r in per if r[3] >= MIN_STOP_SHARE * busiest[(r[0], r[1])] and r[12] >= MIN_STABLE]
    log(f"stable stops: {len(per)} of {before}")
    used = sorted({r[2] for r in per})
    index = {n: i for i, n in enumerate(used)}

    german = {norm(r[0]) for r in con.execute("select distinct name from s").fetchall()}
    labels = {}
    for tt, num, dest, last, n in con.execute(
        "select tt, num, dest, mode(last) last, count(*) n from (select run, any_value(tt) tt, any_value(num) num, any_value(dest) dest, arg_max(name, ord) last from s group by run) where dest is not null group by tt, num, dest"
    ).fetchall():
        labels.setdefault((tt, num), []).append((n, dest, last))
    foreign_of = {}
    for key, rows in labels.items():
        n, dest, last = max(rows)
        if (
            n >= MIN_DEST_SHARE * sum(x for x, _, _ in rows)
            and norm(dest) not in german
            and first_word(dest) != first_word(last)
            and "(Gr)" not in dest
            and dest not in NOT_ABROAD
        ):
            foreign_of[key] = PRETTY.get(dest, dest)
    foreign_names = sorted(set(foreign_of.values()))
    log(f"trains heading abroad: {len(foreign_of)} to {len(foreign_names)} labels")

    trains, cur, key = [], None, None
    for tt, num, eva, runs, measured, late_pct, avg, canc, arr_t, dep_t, off, has_arr, _ in per:
        if (tt, num) != key:
            key, cur = (tt, num), []
            trains.append([tt, num, cur, foreign_names.index(foreign_of[key]) if key in foreign_of else None])
        ok = measured >= MIN_STOP_RUNS
        cur.append(
            [
                index[eva],
                dep_t,
                arr_t if has_arr * 2 >= runs else None,
                runs,
                measured,
                round(late_pct, 1) if ok and late_pct is not None else None,
                round(avg, 1) if ok and avg is not None else None,
                round(canc, 1),
                int(off),
            ]
        )
    trains = sorted((t for t in trains if len(t[2]) >= 2), key=lambda t: (t[0], t[1].zfill(8)))
    for t in trains:
        if t[3] is None:
            del t[3]

    doc = {
        "generatedAt": stats.get("generatedAt"),
        "window": {k: window[k] for k in ("firstMonth", "lastMonth", "monthCount")},
        "params": {"minStopRuns": MIN_STOP_RUNS, "lateMinutes": late},
        "stations": used,
        "foreign": foreign_names,
        "trains": trains,
    }
    out, payload = Path(args.out), json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"
    if not out.exists() or out.read_text() != payload:
        out.write_text(payload)
        log(f"wrote {out}: {len(trains)} trains, {len(used)} stations, {len(payload) / 1e6:.2f} MB")
    else:
        log(f"{out} unchanged")


if __name__ == "__main__":
    main()
