#!/usr/bin/env python3
"""Connection odds between long-distance trains, by station, planned change time, and train pair."""

import argparse, json, sys, tempfile, time
from pathlib import Path
import duckdb
from compute import ONE_ROW_PER_STOP, STOP_ORDER  # noqa: E402

WALK_FAST, WALK_SLOW = 2, 6
RUN_KEY = r"hash(regexp_extract(id, '^(.*-\d{10})-\d+$', 1))"
MAJOR_RUNS, MIN_GAP, MAX_GAP, MIN_N, WALK = 2000, 2, 60, 40, [0, 2, 4, 6, 8]
PAIR_MIN_N, PAIR_MAX_GAP, PAIR_MAX_B, LATE_BINS = 30, 40, 16, [5, 10, 15, 20, 30, 60]

log = lambda msg: print(msg, file=sys.stderr, flush=True)
sql_str = lambda s: "'" + str(s).replace("'", "''") + "'"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-dir")
    ap.add_argument("--cache-dir", default=str(Path(tempfile.gettempdir()) / "db-delay-parquet"))
    ap.add_argument("--stats", default="data/stats.json")
    ap.add_argument("--out", default="data/connections.json")
    ap.add_argument("--memory-limit", default="1500MB")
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
        f"set memory_limit = {sql_str(args.memory_limit)}; set temp_directory = {sql_str(str(tmp))}; set preserve_insertion_order = false; set max_temp_directory_size = '3GB'"
    )
    ld, months, srcs, t0 = (
        ", ".join(sql_str(t) for t in p["longDistanceTypes"]),
        "[" + ", ".join(sql_str(m) for m in window["months"]) + "]",
        "[" + ", ".join(sql_str(s) for s in sources) + "]",
        time.time(),
    )

    con.execute(f"""
    create table s0 as select * from (
      select {RUN_KEY} run, train_type tt, train_number num, {STOP_ORDER} seq, station_name name,
        arrival_planned_time ap, arrival_change_time aa, arrival_is_canceled ac,
        departure_planned_time dp, departure_change_time da, departure_is_canceled dc, final_destination_station dest,
        min(coalesce(departure_planned_time, arrival_planned_time)) over (partition by {RUN_KEY}) start
      from read_parquet({srcs}) where not is_replacement_train and train_type in ({ld}) {ONE_ROW_PER_STOP})
    where strftime(start, '%Y-%m') in (select unnest({months}))""")
    con.execute(
        "create table s as select *, lag(name) over (partition by run order by seq) prv, lead(name) over (partition by run order by seq) nxt, row_number() over (partition by run order by seq) pos from s0"
    )
    con.execute("drop table s0")
    con.execute(
        f"create table major as select name from s group by name having count(distinct run) >= {MAJOR_RUNS}"
    )
    log(
        f"stop rows {con.execute('select count(*) from s').fetchone()[0]}, stations {con.execute('select count(*) from major').fetchone()[0]} in {time.time() - t0:.0f}s"
    )

    con.execute(
        "create table a as select name, run, tt, num, pos, ap, aa, prv, nxt, cast(epoch(ap) / 3840 as bigint) bk from s where ap is not null and aa is not null and not ac and name in (select name from major)"
    )
    con.execute(
        "create table b as select name, run, tt, num, dp, da, dc, nxt, dest, cast(epoch(dp) / 3840 as bigint) bk from s where dp is not null and da is not null and name in (select name from major)"
    )
    log(
        f"arrivals {con.execute('select count(*) from a').fetchone()[0]}, departures {con.execute('select count(*) from b').fetchone()[0]}"
    )
    gh = con.execute("select count(*), count(*) filter (where dc) from b where nxt is null").fetchone()
    log(
        f"departures with no next stop: {gh[0]}, of which cancelled: {gh[1]} (the cancelled ones are dropped)"
    )

    ok = ", ".join(f"count(*) filter (where not dc and change >= {m}) ok{m}" for m in WALK)
    lbin = (
        "case "
        + " ".join(f"when date_diff('minute', a.ap, a.aa) <= {u} then {i}" for i, u in enumerate(LATE_BINS))
        + f" else {len(LATE_BINS)} end"
    )
    pair_join = f"""from a join b on a.name = b.name and (b.bk = a.bk or b.bk = a.bk + 1) and a.run <> b.run
      where b.dp >= a.ap + interval {MIN_GAP} minute and b.dp <= a.ap + interval {MAX_GAP} minute
        and b.nxt is distinct from a.prv and b.nxt is distinct from a.nxt and not (a.tt = b.tt and a.num = b.num) and not (b.nxt is null and b.dc)"""
    con.execute(f"""create table gl as select name, atr, btr, gap, arrt, lb, count(*) n,
      count(*) filter (where not dc and change >= {WALK_FAST}) okf, count(*) filter (where not dc and change >= {WALK_SLOW}) oks
      from (select a.name, a.tt || ' ' || a.num atr, b.tt || ' ' || b.num btr, date_diff('minute', a.ap, b.dp) gap,
              hour(a.ap) * 60 + minute(a.ap) arrt, {lbin} lb, date_diff('minute', a.aa, b.da) change, b.dc {pair_join})
      group by name, atr, btr, gap, arrt, lb""")
    log(f"late-bin groups {con.execute('select count(*) from gl').fetchone()[0]} in {time.time() - t0:.0f}s")
    con.execute(f"""create table g as select name, atr, btr, gap, arrt, count(*) n, count(*) filter (where dc) cancelled, {ok}, mode(dep) dep, mode(dest) dest
      from (select a.name, a.tt || ' ' || a.num atr, b.tt || ' ' || b.num btr, date_diff('minute', a.ap, b.dp) gap,
              hour(a.ap) * 60 + minute(a.ap) arrt, date_diff('minute', a.aa, b.da) change, b.dc, hour(b.dp) * 60 + minute(b.dp) dep, b.dest {pair_join})
      group by name, atr, btr, gap, arrt""")
    con.execute(
        "create table ghosts as select name, atr, btr, gap from g group by 1, 2, 3, 4 having sum(cancelled) = sum(n) and sum(n) >= 20"
    )
    gh = con.execute(
        "select count(*), coalesce((select sum(n) from g join ghosts using (name, atr, btr, gap)), 0) from ghosts"
    ).fetchone()
    con.execute("delete from g where (name, atr, btr, gap) in (select name, atr, btr, gap from ghosts)")
    log(f"ghost pairs dropped: {gh[0]} ({gh[1]} pair-days)")
    log(
        f"(station, A, B, gap) groups {con.execute('select count(*) from g').fetchone()[0]} in {time.time() - t0:.0f}s"
    )

    sums = ", ".join(f"sum(ok{m})" for m in WALK)
    con.execute(
        f"create table lad as select name, gap, sum(n) n, sum(cancelled) cancelled, {sums} from g group by name, gap"
    )
    runs = dict(
        con.execute(
            "select name, count(distinct run) from s where name in (select name from major) group by 1"
        ).fetchall()
    )
    out = [
        {"name": name, "runs": runs[name], "gaps": [[int(x) for x in r[1:]] for r in rows]}
        for name in sorted(runs)
        if (
            rows := con.execute(
                f"select * from lad where name = ? and n >= {MIN_N} order by gap", [name]
            ).fetchall()
        )
    ]
    payload = (
        json.dumps(
            {
                "generatedAt": stats.get("generatedAt"),
                "window": {k: window[k] for k in ("firstMonth", "lastMonth", "monthCount")},
                "params": {
                    "minGap": MIN_GAP,
                    "maxGap": MAX_GAP,
                    "minN": MIN_N,
                    "walk": WALK,
                    "majorRuns": MAJOR_RUNS,
                },
                "stations": out,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    Path(args.out).write_text(payload)
    log(
        f"connections: {len(out)} stations, {len(payload) / 1e6:.2f} MB -> {args.out} in {time.time() - t0:.0f}s"
    )

    part = "case when dep >= 300 and dep < 600 then 'morning' when dep >= 600 and dep < 960 then 'midday' when dep >= 960 and dep < 1260 then 'evening' else 'night' end"
    dpart = {}
    for r in con.execute(
        f"select name, {part} p, gap, sum(n), sum(cancelled), {sums} from g group by 1, 2, 3 having sum(n) >= {MIN_N} order by 1, 2, 3"
    ).fetchall():
        dpart.setdefault(r[0], {}).setdefault(r[1], {})[int(r[2])] = [int(x) for x in r[3:]]
    Path(args.out).with_name("connections-daypart.json").write_text(
        json.dumps(dpart, ensure_ascii=False, separators=(",", ":")) + "\n"
    )

    asum = {
        (atr, name): [
            int(n),
            int(seq or 0),
            round(q50),
            round(q90),
            round(100 * l6 / n),
            round(100 * l15 / n),
        ]
        for name, atr, n, seq, q50, q90, l6, l15 in con.execute(
            "select name, tt || ' ' || num, count(*), mode(pos), quantile_cont(date_diff('minute', ap, aa), 0.5), quantile_cont(date_diff('minute', ap, aa), 0.9), count(*) filter (where date_diff('minute', ap, aa) >= 6), count(*) filter (where date_diff('minute', ap, aa) >= 15) from a group by 1, 2"
        ).fetchall()
    }
    ends = {
        atr: (o or "", d or "")
        for atr, o, d in con.execute(
            "select atr, mode(o), mode(d) from (select tt || ' ' || num atr, run, arg_min(name, seq) o, arg_max(name, seq) d from s group by 1, 2) group by 1"
        ).fetchall()
    }
    bsum = {
        (btr, name): [int(n), round(q50), round(100 * l6 / n)]
        for name, btr, n, q50, l6 in con.execute(
            "select name, tt || ' ' || num, count(*), quantile_cont(date_diff('minute', dp, da), 0.5), count(*) filter (where date_diff('minute', dp, da) >= 6) from b where not dc group by 1, 2"
        ).fetchall()
    }
    log(
        f"arriving-train summaries {len(asum)}, departing-train summaries {len(bsum)}, train ends {len(ends)} in {time.time() - t0:.0f}s"
    )

    con.execute(
        "create table anchor as select atr, name, arrt from (select atr, name, arrt, row_number() over (partition by atr, name order by sum(n) desc, arrt) r from g group by 1, 2, 3) where r = 1"
    )
    rows = con.execute(f"""select atr, name, btr, gap, n, cancelled, ok0, ok2, ok4, ok6, ok8, dep, dest, arrt from (
      select g.atr, g.name, btr, gap, n, cancelled, ok0, ok2, ok4, ok6, ok8, dep, dest, g.arrt, row_number() over (partition by g.atr, g.name, btr order by n desc) r
      from g join anchor on g.atr = anchor.atr and g.name = anchor.name and g.arrt = anchor.arrt) where r = 1 and n >= {PAIR_MIN_N} and gap <= {PAIR_MAX_GAP} order by atr, name, gap, btr""").fetchall()
    bins = {}
    for atr, name, btr, gap, arrt, lb, n, okf, oks in con.execute(
        "select atr, name, btr, gap, arrt, lb, n, okf, oks from gl"
    ).fetchall():
        bins.setdefault((atr, name, btr, gap, arrt), [0] * (3 * (len(LATE_BINS) + 1)))[
            3 * lb : 3 * lb + 3
        ] = [int(n), int(okf), int(oks)]
    pairs = {}
    for atr, name, btr, gap, n, canc, ok0, ok2, ok4, ok6, ok8, dep, dest, arrt in rows:
        o, d = ends.get(atr, ("", ""))
        a_ = asum[(atr, name)]
        st = pairs.setdefault(atr, {"o": o, "d": d, "s": {}})["s"].setdefault(
            name, {"i": a_[1], "a": [a_[0]] + a_[2:], "t": int(arrt), "b": []}
        )
        if len(st["b"]) < PAIR_MAX_B:
            st["b"].append(
                [
                    btr,
                    int(gap),
                    int(n),
                    int(canc),
                    int(dep),
                    dest or "",
                    int(ok0),
                    int(ok2),
                    int(ok4),
                    int(ok6),
                    int(ok8),
                    bsum.get((btr, name), [0, 0, 0]),
                    bins.get((atr, name, btr, gap, arrt), []),
                ]
            )
    ppath, ppayload = (
        Path(args.out).with_name("connection-pairs.json"),
        json.dumps(pairs, ensure_ascii=False, separators=(",", ":")) + "\n",
    )
    ppath.write_text(ppayload)
    log(
        f"pairs: {len(pairs)} arriving trains, {sum(len(v['s']) for v in pairs.values())} (train, station) lists, {len(ppayload) / 1e6:.2f} MB -> {ppath} in {time.time() - t0:.0f}s"
    )


if __name__ == "__main__":
    main()
