"""Which train usually comes in to form a train at its first stop (data/inbound.json).

No open source says which train set runs which service, so this reads it from delays: when train X ends at station S
and train Y starts there `gap` minutes later with the same set, Y cannot leave before X has arrived and turned. On
the days X arrived at least 5 min after Y's planned departure, Y then left about (X's delay - gap + turnaround) late.
A pair counts when that held on at least 70% of at least 3 such days and no other train ending at S fits Y half as
well. Germany from the monthly Parquet (window in data/stats.json), the Netherlands (Amsterdam) from Rijden de
Treinen. Output: {"ICE 127": [["Amsterdam Centraal", "ICE 128", gap, turn, tests, hits], ...]} (one entry per first
stop the train starts from); `turn` is the median
minutes Y needed after X's real arrival on those days. Verified by tests/data/verify_inbound.py.
"""

import argparse, glob, json, os, sys
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from abroad_history import RDT, fetch  # noqa: E402

LONG = ("ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX", "NJ", "EN")
NO_LONG = ("Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf")
# A day "tests" a pair when X arrived at least SQUEEZE min after Y was due to leave; it "fits" when Y then left between
# (X's delay - gap + FIT_LO) and (X's delay - gap + FIT_HI) late.
SQUEEZE, FIT_LO, FIT_HI = 5, 2, 30
MIN_PAIRED, MIN_TESTS, MIN_HITS, MIN_SHARE, RIVAL_SHARE = 15, 3, 3, 0.7, 0.5
MIN_GAP, MAX_GAP = 5, 180
NL_STATIONS = {"ASD": "Amsterdam Centraal"}
SHORT = (
    "regexp_replace(regexp_replace(regexp_replace(replace(replace(station_name, 'Hauptbahnhof', 'Hbf'), "
    "'Frankfurt am Main Flughafen Fernbahnhof', 'Frankfurt Flughafen'), '^Frankfurt \\(Main\\) ', 'Frankfurt '), "
    "' \\((Westf|Breisgau|Saale|Oder)\\)', '', 'g'), '^Frankfurt Flughafen Fernbahnhof$', 'Frankfurt Flughafen')"
)
ORDER = "epoch(coalesce(arrival_planned_time, departure_planned_time))::bigint * 100000 + train_line_station_num"


def german_runs(con, files, live):
    """One row per run: first stop (only if it has no planned arrival) and last stop (only if no planned departure)."""
    src, types = ", ".join(f"'{f}'" for f in files), ", ".join(f"'{t}'" for t in LONG)
    con.execute(rf"""
    create table de as
    with s as (
      select train_type || ' ' || train_number tn, regexp_extract(id, '^(.*-\d{{10}})-\d+$', 1) run, {SHORT} st,
        arrival_planned_time pa, arrival_change_time ca, arrival_is_canceled ac,
        departure_planned_time pd, departure_change_time cd, departure_is_canceled dc, {ORDER} o
      from read_parquet([{src}]) where train_type in ({types}) and not is_replacement_train)
    select run, any_value(tn) tn,
      arg_min_null(st, o) s0, arg_min_null(pa, o) s0pa, arg_min_null(pd, o) pd, arg_min_null(cd, o) cd, arg_min_null(dc, o) dc,
      arg_max_null(st, o) s1, arg_max_null(pd, o) s1pd, arg_max_null(pa, o) pa, arg_max_null(ca, o) ca, arg_max_null(ac, o) ac
    from s group by run""")
    con.execute("create table live(st varchar)")
    con.executemany("insert into live values (?)", [(k,) for k in live if k not in NO_LONG])
    # Y: starts at a station we can read live; X: ends there.
    con.execute("""
    create table runs as
    select 'de' src, tn, s0, pd, datediff('minute', pd, cd) d, coalesce(dc, false) dc, s1, pa,
      datediff('minute', pa, ca) a, coalesce(ac, false) ac, s0pa is null starts, s1pd is null ends
    from de where s0 in (select st from live) or s1 in (select st from live)""")


def nl_runs(con, cache, months, names):
    files = [fetch(f"{RDT}/services/services-{m}.csv.gz", cache / f"rdt-services-{m}.csv.gz", missing_ok=True) for m in months]
    files = [str(f) for f in files if f]
    if not files:
        return
    src = ", ".join(f"'{f}'" for f in files)
    con.execute(f"""
    create table nl as
    with s as (
      select "Service:RDT-ID" sid, "Service:Type" ty, "Service:Train number" num, "Stop:Station code" code,
        "Stop:Arrival time"::timestamptz at time zone 'Europe/Berlin' pa, try_cast("Stop:Arrival delay" as int) ad,
        "Stop:Arrival cancelled" = 'true' ac, "Stop:Departure time"::timestamptz at time zone 'Europe/Berlin' pd,
        try_cast("Stop:Departure delay" as int) dd, "Stop:Departure cancelled" = 'true' dc
      from read_csv([{src}], header = true, all_varchar = true, compression = 'gzip')
      where "Service:Type" in ('ICE', 'Intercity', 'EuroCity', 'Nightjet', 'European Sleeper')
        and try_cast("Service:Train number" as int) < 1000)
    -- The first stop is the row with only a departure, the last the row with only an arrival: a diverted run lists
    -- its extra stops out of order and with odd times, so the list order cannot be trusted.
    select sid, any_value(ty) ty, any_value(num) num,
      any_value(code) filter (where pa is null and pd is not null) s0, null::timestamp s0pa,
      any_value(pd) filter (where pa is null and pd is not null) pd, any_value(dd) filter (where pa is null and pd is not null) d,
      any_value(dc) filter (where pa is null and pd is not null) dc,
      any_value(code) filter (where pd is null and pa is not null) s1, null::timestamp s1pd,
      any_value(pa) filter (where pd is null and pa is not null) pa, any_value(ad) filter (where pd is null and pa is not null) a,
      any_value(ac) filter (where pd is null and pa is not null) ac
    from s group by sid""")
    # NS calls the Berlin trains "Intercity"; take the name our pages use for that number.
    con.execute("create table nlname(num varchar, tn varchar)")
    con.executemany(
        "insert into nlname values (?, ?)",
        [(n.split(" ")[1], n) for n in names if n.split(" ")[0] in ("ICE", "IC", "EC", "NJ", "EN")],
    )
    con.execute("create table nlst(code varchar, st varchar)")
    con.executemany("insert into nlst values (?, ?)", list(NL_STATIONS.items()))
    con.execute("""
    insert into runs
    select 'nl', n.tn, b.st, nl.pd, nl.d, coalesce(nl.dc, false), e.st, nl.pa, nl.a, coalesce(nl.ac, false),
      nl.s0 is not null, nl.s1 is not null
    from nl join (select num, min(tn) tn from nlname group by num) n using (num)
    left join nlst b on b.code = nl.s0 left join nlst e on e.code = nl.s1
    where b.st is not null or e.st is not null""")


def pairs(con):
    con.execute(f"""
    create table p as
    select y.src, x.tn xt, y.tn yt, y.s0 st, y.pd yd, datediff('minute', x.pa, y.pd) gap, x.a a, y.d d
    from runs y join runs x on x.src = y.src and x.s1 = y.s0 and x.ends and y.starts and x.tn <> y.tn
      and y.pd between x.pa + interval {MIN_GAP} minute and x.pa + interval {MAX_GAP} minute
    where x.a is not null and y.d is not null and not x.ac and not y.dc
      and (y.src = 'nl' or y.s0 in (select st from live))""")
    con.execute(f"""
    create table sc as
    select src, xt, yt, st, count(*) n, median(gap)::int gap,
      count(*) filter (where a - gap >= {SQUEEZE}) tests,
      count(*) filter (where a - gap >= {SQUEEZE} and d between a - gap + {FIT_LO} and a - gap + {FIT_HI}) hits,
      median(gap + d - a) filter (where a - gap >= {SQUEEZE} and d between a - gap + {FIT_LO} and a - gap + {FIT_HI}) turn
    from p group by all having n >= {MIN_PAIRED}""")
    return con.execute(f"""
    select s.yt, s.st, s.xt, s.gap, round(s.turn)::int, s.tests, s.hits from sc s
    where s.tests >= {MIN_TESTS} and s.hits >= {MIN_HITS} and s.hits >= {MIN_SHARE} * s.tests
      and not exists (select 1 from sc r where r.src = s.src and r.yt = s.yt and r.st = s.st and r.xt <> s.xt
        and r.tests >= {MIN_TESTS} and r.hits >= {RIVAL_SHARE} * r.tests)
    order by s.yt""").fetchall()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--cache", required=True, help="folder for the Rijden de Treinen monthly files")
    ap.add_argument("--out", default=str(ROOT / "data/inbound.json"))
    a = ap.parse_args()
    months = json.load(open(ROOT / "data/stats.json"))["window"]["months"]
    files = [f for m in months if os.path.exists(f := os.path.join(a.data_dir, f"data-{m}.parquet"))]
    if len(files) != len(months):
        sys.exit(f"missing Parquet months in {a.data_dir}")
    cache = Path(a.cache)
    cache.mkdir(parents=True, exist_ok=True)
    live = json.load(open(ROOT / "data/live-stations.json"))
    names = set(json.load(open(ROOT / "data/live-trains.json"))) | set(json.load(open(ROOT / "data/foreign-stops.json"))["trains"])
    con = duckdb.connect()
    con.execute("set memory_limit='3GB'; set preserve_insertion_order=false")
    german_runs(con, files, live)
    nl_runs(con, cache, months, names)
    out = {}
    for yt, st, xt, gap, turn, tests, hits in pairs(con):
        out.setdefault(yt, []).append([st, xt, gap, turn, tests, hits])
    for v in out.values():
        v.sort(key=lambda e: (-e[4], e[0]))
    with open(a.out, "w") as fh:
        json.dump(dict(sorted(out.items())), fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    print(f"inbound: {len(out)} trains -> {a.out} ({os.path.getsize(a.out) / 1e3:.1f} kB)", file=sys.stderr)


if __name__ == "__main__":
    main()
