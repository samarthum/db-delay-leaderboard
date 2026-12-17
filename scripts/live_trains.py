"""Timetable for live lookups of single trains (data/live-trains.json)."""

import argparse, glob, json, os
from collections import Counter
from datetime import date
import duckdb

LONG = ("ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX")
MIN_RUNS, MERGE_MIN = 3, 10
minutes = lambda hhmm: (h := hhmm.split(":")) and int(h[0]) * 60 + int(h[1])


def build(rows, min_runs=MIN_RUNS):
    by, per = {}, {}
    for tt, num, oe, onm, dep, de, dnm, arr, wd, mins in rows:
        by.setdefault((tt, num, oe, de), []).append((dep, onm, dnm, arr, wd, mins))
    for (tt, num, oe, de), runs in by.items():
        anchors = []
        for dep, _ in Counter(r[0] for r in runs).most_common():
            if all(abs(minutes(dep) - minutes(x)) > MERGE_MIN for x in anchors):
                anchors.append(dep)
        for anchor in anchors:
            grp = [
                r
                for r in runs
                if abs(minutes(r[0]) - minutes(anchor)) <= MERGE_MIN
                and min(anchors, key=lambda x: abs(minutes(r[0]) - minutes(x))) == anchor
            ]
            if len(grp) < min_runs:
                continue
            bits = 0
            for r in grp:
                bits |= 1 << (r[4] - 1)
            arr = Counter(r[3] for r in grp).most_common(1)[0][0]
            per.setdefault(f"{tt} {num}", []).append(
                (
                    len(grp),
                    [
                        oe,
                        grp[0][1],
                        anchor,
                        de,
                        grp[0][2],
                        arr,
                        bits,
                        int(sorted(r[5] for r in grp)[len(grp) // 2]),
                    ],
                )
            )
    return {
        k: (sv := sorted(vs, key=lambda x: -x[0]))[0][1] + ([[v[1] for v in sv[1:]]] if len(sv) > 1 else [])
        for k, vs in per.items()
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--out", default="data/live-trains.json")
    # A timetable change (DB's runs from 13 Dec 2026) makes older runs wrong: --since keeps only runs that start on or
    # after that day. --min-runs lowers the bar when the window is short (a weekend-only train runs 2-3 times in 3 weeks).
    ap.add_argument("--since", help="only runs starting on or after this Berlin date (YYYY-MM-DD)")
    ap.add_argument("--min-runs", type=int, default=MIN_RUNS)
    a = ap.parse_args()
    since = date.fromisoformat(a.since) if a.since else None
    since_sql = "and odp >= ?" if since else ""
    files = sorted(glob.glob(os.path.join(a.data_dir, "data-*.parquet")))[-2:]
    con = duckdb.connect()
    con.execute("set memory_limit='1200MB'; set preserve_insertion_order=false")
    live = json.load(open("data/live-stations.json"))
    for name in ("Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"):
        live.pop(name, None)
    con.execute("create table ls(eva varchar, site varchar)")
    con.executemany("insert into ls values (?, ?)", [(v["eva"], k) for k, v in live.items()])
    src, types = ", ".join(f"'{f}'" for f in files), ", ".join(f"'{t}'" for t in LONG)
    SHORT = "regexp_replace(regexp_replace(regexp_replace(replace(replace(p.station_name, 'Hauptbahnhof', 'Hbf'), 'Frankfurt am Main Flughafen Fernbahnhof', 'Frankfurt Flughafen'), '^Frankfurt \\(Main\\) ', 'Frankfurt '), ' \\((Westf|Breisgau|Saale|Oder)\\)', '', 'g'), '^Frankfurt Flughafen Fernbahnhof$', 'Frankfurt Flughafen')"
    rows = con.execute(rf"""
    with s as (
      select train_type tt, train_number num, regexp_extract(id, '^(.*-\d{{10}})-\d+$', 1) run,
        epoch(coalesce(arrival_planned_time, departure_planned_time))::bigint * 100000 + train_line_station_num seq,
        ls.eva, ls.site name, departure_planned_time dp, arrival_planned_time ap
      from read_parquet([{src}]) p join ls on ls.site = {SHORT} where train_type in ({types}) and not is_replacement_train),
    r as (
      select tt, num, run, arg_min(eva, seq) filter (where dp is not null) oe, arg_min(name, seq) filter (where dp is not null) onm,
        min(dp) filter (where dp is not null) odp, arg_max(eva, seq) filter (where ap is not null) de, arg_max(name, seq) filter (where ap is not null) dnm, max(ap) dap
      from s group by 1, 2, 3)
    select tt, num, oe, onm, strftime(odp, '%H:%M') dep, de, dnm, strftime(dap, '%H:%M') arr, isodow(odp) wd, date_diff('minute', odp, dap) mins
    from r where dap > odp and oe is not null and de is not null {since_sql}""",
        [since] if since else []).fetchall()
    out = build(rows, a.min_runs)
    old = json.load(open(a.out)) if os.path.exists(a.out) else {}
    for k in json.load(open("data/abroad-trips.json")):
        if k in out and k in old:
            vs = [out[k][:8]] + (out[k][8] if len(out[k]) > 8 else [])
            if i := next((i for i, v in enumerate(vs) if v[0] == old[k][0] and v[2] == old[k][2]), None):
                vs.insert(0, vs.pop(i))
                out[k] = vs[0] + ([vs[1:]] if len(vs) > 1 else [])
    with open(a.out, "w") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    print(
        (f"since {since}, " if since else "")
        + f"live trains: {len(out)} numbers, {sum(len(v[8]) for v in out.values() if len(v) > 8)} extra variants -> {a.out} ({os.path.getsize(a.out) / 1e3:.0f} kB)"
    )


if __name__ == "__main__":
    main()
