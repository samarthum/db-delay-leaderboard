#!/usr/bin/env python3
"""City-pair route pages: which A -> B trips get a page, and the numbers on it."""

import argparse, json, os, re, sys, tempfile, time
from collections import defaultdict
from pathlib import Path
import duckdb
from compute import ONE_ROW_PER_STOP, STOP_ORDER  # noqa: E402

RUN_KEY = r"hash(regexp_extract(id, '^(.*-\d{10})-\d+$', 1))"
MAJOR_RUNS, MIN_MINUTES, MIN_TRIPS, MIN_RATED, MIN_TRAIN_RUNS = 2000, 35, 4000, 2, 20
# Sticky page rule (Jan 2027): a new route needs MIN_TRIPS measured trips, but a route that already had a page (in the
# previous routes.json or in retired.json) keeps it while it has STAY_TRIPS, so busy pairs near the line stop dropping in
# and out at each monthly refresh (docs/notes/data-pipeline.md, "routes.py").
STAY_TRIPS = 3500
LEAGUE_MIN_TRIPS, CURVE_MIN_POINTS, RECENT_MONTHS, MIN_RECENT_RUNS, STABLE_MINUTES, MIN_STABLE, STOP_SHARE = (
    10000,
    3,
    3,
    3,
    30,
    0.8,
    0.3,
)

log = lambda msg: print(msg, file=sys.stderr, flush=True)
sql_str = lambda s: "'" + str(s).replace("'", "''") + "'"


def slugify(s):
    s = s.lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        s = s.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def short(name):
    n = name.replace("Hauptbahnhof", "Hbf")
    if n == "Frankfurt am Main Flughafen Fernbahnhof":
        return "Frankfurt Flughafen"
    n = n.replace("Frankfurt (Main) ", "Frankfurt ")
    for suffix in (" (Westf)", " (Breisgau)", " (Saale)", " (Oder)"):
        n = n.replace(suffix, "")
    return n


def main():
    global MIN_TRIPS, MIN_MINUTES, MIN_RATED, MAJOR_RUNS, STAY_TRIPS
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-dir")
    ap.add_argument("--cache-dir", default=str(Path(tempfile.gettempdir()) / "db-delay-parquet"))
    ap.add_argument("--stats", default="data/stats.json")
    ap.add_argument("--out", default="data/routes.json")
    ap.add_argument("--memory-limit", default="1500MB")
    ap.add_argument("--min-trips", type=int, default=MIN_TRIPS)
    ap.add_argument("--stay-trips", type=int, default=STAY_TRIPS, help="trips an existing page needs to stay")
    ap.add_argument(
        "--pages-from",
        action="append",
        help="files whose route slugs already have a page (default: --out and retired.json beside it)",
    )
    ap.add_argument("--min-minutes", type=int, default=MIN_MINUTES)
    ap.add_argument("--min-rated", type=int, default=MIN_RATED)
    ap.add_argument("--major-runs", type=int, default=MAJOR_RUNS)
    args = ap.parse_args()
    MIN_TRIPS, MIN_MINUTES, MIN_RATED, MAJOR_RUNS = (
        args.min_trips,
        args.min_minutes,
        args.min_rated,
        args.major_runs,
    )
    STAY_TRIPS = min(args.stay_trips, MIN_TRIPS)
    had, before = set(), None
    for f in args.pages_from or [args.out, str(Path(args.out).parent / "retired.json")]:
        try:
            doc = json.loads(Path(f).read_text())
        except (OSError, ValueError):
            continue
        r = doc.get("routes", [])
        had |= {x["slug"] for x in r} if isinstance(r, list) else set(r)
        if f == args.out and isinstance(r, list):
            before = {x["slug"] for x in r}
    log(f"routes that already have a page (stay while >= {STAY_TRIPS} trips): {len(had)}")

    stats = json.loads(Path(args.stats).read_text())
    window, p = stats["window"], stats["params"]
    lo, hi, late = p["clampMinMinutes"], p["clampMaxMinutes"], p["lateMinutes"]
    folder = Path(args.data_dir or args.cache_dir)
    sources = []
    for month in window["months"]:
        if not (f := folder / f"data-{month}.parquet").exists():
            sys.exit(f"missing {f}")
        sources.append(str(f))
    recent = f"{window['months'][-RECENT_MONTHS]}-01"

    tmp = Path(tempfile.gettempdir()) / "db-delay-duckdb"
    tmp.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute(
        f"set memory_limit = {sql_str(args.memory_limit)}; set temp_directory = {sql_str(str(tmp))}; set preserve_insertion_order = false"
    )
    ld, months, srcs, t0 = (
        ", ".join(sql_str(t) for t in p["longDistanceTypes"]),
        "[" + ", ".join(sql_str(m) for m in window["months"]) + "]",
        "[" + ", ".join(sql_str(s) for s in sources) + "]",
        time.time(),
    )

    con.execute(f"""
    create table s as select * from (
      select {RUN_KEY} run, train_type tt, train_number num, train_line_station_num seq, station_name name,
        arrival_is_canceled or departure_is_canceled canc, arrival_planned_time arr_plan, departure_planned_time dep_plan,
        date_diff('minute', arrival_planned_time, arrival_change_time) d,
        min(coalesce(departure_planned_time, arrival_planned_time)) over (partition by {RUN_KEY}) start
      from read_parquet({srcs}) where not is_replacement_train and train_type in ({ld}) {ONE_ROW_PER_STOP})
    where strftime(start, '%Y-%m') in (select unnest({months}))""")
    log(f"stop rows: {con.execute('select count(*) from s').fetchone()[0]} in {time.time() - t0:.1f}s")

    con.execute(
        f"create table major as select name from s group by name having count(distinct run) >= {MAJOR_RUNS}"
    )
    log(f"stations with >= {MAJOR_RUNS} runs: {con.execute('select count(*) from major').fetchone()[0]}")
    con.execute(
        "create table sa as select run, tt, num, name, min(dep_plan) dep_plan, any_value(start) start from s where dep_plan is not null and name in (select name from major) group by run, tt, num, name"
    )
    con.execute(
        "create table sb as select run, name, seq, d, canc, arr_plan, coalesce(arr_plan, dep_plan) t from s where name in (select name from major) qualify row_number() over (partition by run, name order by coalesce(arr_plan, dep_plan) desc nulls last, seq desc) = 1"
    )

    meas = f"not sb.canc and sb.arr_plan is not null and sb.d between {lo} and {hi}"
    pairs = con.execute(f"""
    select sa.name a, sb.name b, count(*) runs, count(*) filter (where {meas}) measured,
      count(*) filter (where {meas} and sb.d >= {late}) nlate, count(*) filter (where {meas} and sb.d >= 6) nlate6,
      coalesce(sum(sb.d) filter (where {meas}), 0) sumd, count(*) filter (where sb.canc) ncanc,
      median(date_diff('minute', sa.dep_plan, sb.arr_plan)) filter (where sa.start >= timestamp {sql_str(recent)} and sb.arr_plan is not null) mins
    from sa join sb on sa.run = sb.run and sb.t > sa.dep_plan and sa.name <> sb.name
    group by 1, 2 having count(*) filter (where {meas}) >= {STAY_TRIPS}""").fetchall()
    slug_of = lambda r: f"{slugify(short(r[0]))}-{slugify(short(r[1]))}"
    pairs = [r for r in pairs if r[3] >= MIN_TRIPS or slug_of(r) in had]
    sel, seen = [], set()
    for r in sorted((r for r in pairs if r[8] is not None and r[8] >= MIN_MINUTES), key=lambda r: -r[3]):
        # A pair kept only by the sticky rule must not clash with a busier pair of the same short names.
        if r[3] >= MIN_TRIPS or slug_of(r) not in seen:
            sel.append(r)
            seen.add(slug_of(r))
    log(
        f"pairs with >= {MIN_TRIPS} measured trips, or >= {STAY_TRIPS} with a page already: {len(pairs)} "
        f"({sum(1 for r in pairs if r[3] < MIN_TRIPS)} kept by the sticky rule); a real trip served lately (>= {MIN_MINUTES} min): {len(sel)} in {time.time() - t0:.1f}s"
    )
    con.execute("create table sel(a varchar, b varchar)")
    con.executemany("insert into sel values (?, ?)", [(r[0], r[1]) for r in sel])
    con.execute(
        "create table pt as select sa.name a, sb.name b, sa.tt, sa.num, sa.run, sa.start, sa.dep_plan, sb.arr_plan, sb.d, sb.canc, sb.t b_t from sa join sb on sa.run = sb.run and sb.t > sa.dep_plan and sa.name <> sb.name join sel on sel.a = sa.name and sel.b = sb.name"
    )
    log(f"pair runs: {con.execute('select count(*) from pt').fetchone()[0]} in {time.time() - t0:.1f}s")

    mt = f"not canc and arr_plan is not null and d between {lo} and {hi}"
    per_train = con.execute(f"""
    with r as (select *, hour(dep_plan) * 60 + minute(dep_plan) dep_t, date_diff('minute', dep_plan, arr_plan) pm from pt),
    m as (select a, b, tt, num, mode(dep_t) filter (where start >= timestamp {sql_str(recent)}) dep_mode from r group by 1, 2, 3, 4)
    select r.a, r.b, r.tt, r.num, count(*) runs, count(*) filter (where {mt}) measured,
      count(*) filter (where {mt} and d >= {late}) nlate, count(*) filter (where {mt} and d >= 6) nlate6,
      coalesce(sum(d) filter (where {mt}), 0) sumd, count(*) filter (where canc) ncanc,
      count(*) filter (where start >= timestamp {sql_str(recent)}) recent_runs, any_value(m.dep_mode) dep_mode,
      avg((abs(r.dep_t - m.dep_mode) <= {STABLE_MINUTES})::int) filter (where start >= timestamp {sql_str(recent)}) stable,
      median(pm) filter (where start >= timestamp {sql_str(recent)} and pm is not null) pmin
    from r join m using (a, b, tt, num) group by 1, 2, 3, 4""").fetchall()
    by_pair = defaultdict(list)
    for a, b, tt, num, runs, measured, nlate, nlate6, sumd, ncanc, rr, dep_mode, stable, pmin in per_train:
        by_pair[(a, b)].append(
            dict(
                tt=tt,
                num=num,
                runs=runs,
                measured=measured,
                nlate=nlate,
                nlate6=nlate6,
                sumd=sumd,
                ncanc=ncanc,
                listed=bool(
                    rr >= MIN_RECENT_RUNS
                    and dep_mode is not None
                    and stable is not None
                    and stable >= MIN_STABLE
                    and pmin is not None
                ),
                dep=dep_mode,
                pmin=pmin,
            )
        )
    log(f"per-train rows: {len(per_train)} in {time.time() - t0:.1f}s")

    busiest = {
        k: max(cands, key=lambda x: x["measured"])
        for k, trs in by_pair.items()
        if (cands := [x for x in trs if x["listed"] and x["measured"] >= MIN_TRAIN_RUNS])
    }
    con.execute("create table bt(a varchar, b varchar, tt varchar, num varchar)")
    con.executemany(
        "insert into bt values (?, ?, ?, ?)", [(a, b, x["tt"], x["num"]) for (a, b), x in busiest.items()]
    )
    curve = defaultdict(list)
    for a, b, name, n, nl, cnt, off in con.execute(f"""
        select p.a, p.b, s.name, count(*) filter (where not s.canc and s.arr_plan is not null and s.d between {lo} and {hi}) n,
          count(*) filter (where not s.canc and s.arr_plan is not null and s.d between {lo} and {hi} and s.d >= {late}) nl,
          count(*) cnt, median(date_diff('minute', p.dep_plan, s.arr_plan)) off
        from pt p join bt using (a, b, tt, num) join s on s.run = p.run and coalesce(s.arr_plan, s.dep_plan) > p.dep_plan and coalesce(s.arr_plan, s.dep_plan) <= p.b_t
        group by p.a, p.b, s.name""").fetchall():
        curve[(a, b)].append((name, n, nl, cnt, off))

    routes, unlisted_total, measured_total = [], 0, 0
    pick = lambda x: [x["tt"], x["num"], round(100 * x["nlate"] / x["measured"], 1), x["measured"]]
    for a, b, runs, measured, nlate, nlate6, sumd, ncanc, mins in sel:
        trs = by_pair[(a, b)]
        listed_trs = [x for x in trs if x["listed"]]
        rated = [x for x in listed_trs if x["measured"] >= MIN_TRAIN_RUNS]
        if len(rated) < MIN_RATED:
            continue
        unlisted = sum(x["measured"] for x in trs if not x["listed"])
        unlisted_total += unlisted
        measured_total += measured
        listed = sorted(
            [
                [
                    x["tt"],
                    x["num"],
                    int(x["dep"]),
                    int(x["dep"] + x["pmin"]) % 1440,
                    round(100 * x["nlate"] / x["measured"], 1) if x["measured"] >= MIN_TRAIN_RUNS else None,
                    x["measured"],
                    round(x["sumd"] / x["measured"], 1) if x["measured"] >= MIN_TRAIN_RUNS else None,
                ]
                for x in listed_trs
            ],
            key=lambda t: (t[2] - 240) % 1440,
        )
        top = busiest[(a, b)]
        stops = sorted(
            (
                c
                for c in curve.get((a, b), [])
                if c[1] >= MIN_TRAIN_RUNS and c[3] >= STOP_SHARE * top["runs"] and c[4] is not None
            ),
            key=lambda c: c[4],
        )
        pts_out = [[short(n), round(100 * nl / m, 1), m] for n, m, nl, _, _ in stops]
        rated_sorted = sorted(
            (x for x in rated if x["measured"] >= 100), key=lambda x: x["nlate"] / x["measured"]
        )
        routes.append(
            {
                "slug": f"{slugify(short(a))}-{slugify(short(b))}",
                "from": short(a),
                "to": short(b),
                "runs": runs,
                "trips": measured,
                "late": round(100 * nlate / measured, 1),
                "late6": round(100 * nlate6 / measured, 1),
                "avg": round(sumd / measured, 1),
                "canc": round(100 * ncanc / runs, 1),
                "minutes": int(mins),
                "trains": len(listed),
                "rated": len(rated),
                "unlisted": unlisted,
                "list": listed,
                "bestTrain": pick(rated_sorted[0]) if rated_sorted else None,
                "worstTrain": pick(rated_sorted[-1]) if rated_sorted else None,
                "curve": {"train": f"{top['tt']} {top['num']}", "points": pts_out}
                if len(pts_out) >= CURVE_MIN_POINTS
                else None,
            }
        )
    log(
        f"runs of reused train numbers counted in the shares but not listed: {unlisted_total} of {measured_total} ({100 * unlisted_total / max(measured_total, 1):.1f}%)"
    )

    slugs = defaultdict(int)
    for r in routes:
        slugs[r["slug"]] += 1
    if clash := [k for k, v in slugs.items() if v > 1]:
        sys.exit(f"slug clash: {clash}")
    league = sorted((r for r in routes if r["trips"] >= LEAGUE_MIN_TRIPS), key=lambda r: -r["late"])
    for i, r in enumerate(league):
        r["rank"] = i + 1
    for r in routes:
        r.setdefault("rank", None)
    routes.sort(key=lambda r: r["slug"])
    now = {r["slug"] for r in routes}
    summary = f"route pages: {len(routes)}, {sum(1 for r in routes if r['trips'] < MIN_TRIPS)} of them kept by the sticky rule (>= {STAY_TRIPS} trips)"
    if before is not None:
        summary += f"; vs the previous file: {len(before & now)} kept, {len(before - now)} gone, {len(now - before)} new ({len((now - before) & had)} back from retired)"
    log(summary)
    if os.environ.get("GITHUB_ACTIONS"):
        print(f"::notice title=routes.py::{summary}", flush=True)

    doc = {
        "generatedAt": stats.get("generatedAt"),
        "window": {k: window[k] for k in ("firstMonth", "lastMonth", "monthCount")},
        "params": {
            "minMinutes": MIN_MINUTES,
            "minTrips": MIN_TRIPS,
            "stayTrips": STAY_TRIPS,
            "minRated": MIN_RATED,
            "minTrainRuns": MIN_TRAIN_RUNS,
            "leagueMinTrips": LEAGUE_MIN_TRIPS,
            "lateMinutes": late,
            "majorRuns": MAJOR_RUNS,
            "recentMonths": RECENT_MONTHS,
        },
        "leagueSize": len(league),
        "routes": routes,
    }
    out, payload = Path(args.out), json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"
    if not out.exists() or out.read_text() != payload:
        out.write_text(payload)
    log(
        f"routes: {len(routes)} pages, league of {len(league)}, {len(payload) / 1e6:.2f} MB -> {out} in {time.time() - t0:.1f}s"
    )


if __name__ == "__main__":
    main()
