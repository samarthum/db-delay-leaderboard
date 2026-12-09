"""Independent recount of data/inbound.json (scripts/inbound.py), with no shared code.

Different shape: instead of building whole runs and taking their first and last stops, it reads only the rows AT each
published station: a row with a planned arrival and no planned departure is a train ending there, a row with a planned
departure and no planned arrival a train starting there. Pairs, tests, hits, gap, turnaround and the rival rule are
recounted in plain Python for every published train and compared field by field. Exit 1 on any difference.

  python tests/data/verify_inbound.py --data-dir <parquet folder> --cache <Rijden de Treinen folder>
"""

import argparse, csv, gzip, json, sys
from bisect import bisect_left, bisect_right
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parents[2]
TYPES = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX", "NJ", "EN"}


def median(xs):
    xs = sorted(xs)
    n = len(xs)
    return None if not n else xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2


def short(name):
    s = name.replace("Hauptbahnhof", "Hbf").replace("Frankfurt am Main Flughafen Fernbahnhof", "Frankfurt Flughafen")
    if s.startswith("Frankfurt (Main) "):
        s = "Frankfurt " + s[len("Frankfurt (Main) ") :]
    for w in ("Westf", "Breisgau", "Saale", "Oder"):
        s = s.replace(f" ({w})", "")
    return "Frankfurt Flughafen" if s == "Frankfurt Flughafen Fernbahnhof" else s


def mins(a, b):
    return round((b - a).total_seconds() / 60)


def german_rows(data_dir, months, stations):
    files = [str(Path(data_dir) / f"data-{m}.parquet") for m in months]
    con = duckdb.connect()
    rows = con.execute(
        """select train_type, train_number, station_name, regexp_extract(id, '^(.*-\\d{10})-\\d+$', 1),
             arrival_planned_time, arrival_change_time, arrival_is_canceled,
             departure_planned_time, departure_change_time, departure_is_canceled, is_replacement_train
           from read_parquet($files)
           where (arrival_planned_time is null) <> (departure_planned_time is null)""",
        {"files": files},
    ).fetchall()
    ends, starts = defaultdict(list), defaultdict(list)
    seen = set()
    for tt, num, st, run, pa, ca, ac, pd, cd, dc, repl in rows:
        if tt not in TYPES or repl or short(st) not in stations:
            continue
        key = (run, short(st), pa, pd)
        if key in seen:  # a stop listed twice in one run
            continue
        seen.add(key)
        name = f"{tt} {num}"
        if pa is not None and pd is None and not ac and ca is not None:
            ends[short(st)].append((name, pa, mins(pa, ca)))
        if pd is not None and pa is None and not dc and cd is not None:
            starts[short(st)].append((name, pd, mins(pd, cd)))
    for v in ends.values():
        v.sort(key=lambda x: x[1])
    return ends, starts


def nl_rows(cache, months, names):
    code_to = {"ASD": "Amsterdam Centraal"}
    by_num = {}
    for n in sorted(names):
        by_num.setdefault(n.split(" ")[1], n)
    ends, starts = defaultdict(list), defaultdict(list)
    for m in months:
        f = Path(cache) / f"rdt-services-{m}.csv.gz"
        if not f.exists():
            continue
        with gzip.open(f, "rt", newline="") as fh:
            for r in csv.DictReader(fh):
                st = code_to.get(r["Stop:Station code"])
                if not st or r["Service:Type"] not in ("ICE", "Intercity", "EuroCity", "Nightjet", "European Sleeper"):
                    continue
                num = r["Service:Train number"]
                if not num.isdigit() or int(num) >= 1000 or num not in by_num:
                    continue
                at, dt = r["Stop:Arrival time"], r["Stop:Departure time"]
                if at and not dt and r["Stop:Arrival cancelled"] != "true" and r["Stop:Arrival delay"]:
                    pa = datetime.fromisoformat(at).astimezone().replace(tzinfo=None)
                    ends[st].append((by_num[num], pa, int(r["Stop:Arrival delay"])))
                if dt and not at and r["Stop:Departure cancelled"] != "true" and r["Stop:Departure delay"]:
                    pd = datetime.fromisoformat(dt).astimezone().replace(tzinfo=None)
                    starts[st].append((by_num[num], pd, int(r["Stop:Departure delay"])))
    for v in ends.values():
        v.sort(key=lambda x: x[1])
    return ends, starts


def score(ends_at, y_runs):
    """Per incoming train: [paired, gaps, tests, hits, turns]."""
    out = defaultdict(lambda: [0, [], 0, 0, []])
    times = [x[1] for x in ends_at]
    for _, yd, d in y_runs:
        lo, hi = bisect_left(times, yd - timedelta(minutes=180)), bisect_right(times, yd - timedelta(minutes=5))
        for xt, xa, a in ends_at[lo:hi]:
            gap = mins(xa, yd)
            if 5 <= gap <= 180:
                s = out[xt]
                s[0] += 1
                s[1].append(gap)
                if a - gap >= 5:
                    s[2] += 1
                    if a - gap + 2 <= d <= a - gap + 30:
                        s[3] += 1
                        s[4].append(gap + d - a)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--cache", required=True)
    a = ap.parse_args()
    months = json.load(open(ROOT / "data/stats.json"))["window"]["months"]
    pub = json.load(open(ROOT / "data/inbound.json"))
    names = set(json.load(open(ROOT / "data/live-trains.json"))) | set(json.load(open(ROOT / "data/foreign-stops.json"))["trains"])
    nl_st = {"Amsterdam Centraal"}
    de_st = {e[0] for v in pub.values() for e in v} - nl_st
    de_ends, de_starts = german_rows(a.data_dir, months, de_st)
    nl_ends, nl_starts = nl_rows(a.cache, months, names)
    bad, checked = [], 0
    for yt, entries in pub.items():
        for st, xt, gap, turn, tests, hits in entries:
            ends, starts = (nl_ends, nl_starts) if st in nl_st else (de_ends, de_starts)
            # drop self-pairs: a train cannot form itself
            sc = {k: v for k, v in score(ends[st], [r for r in starts[st] if r[0] == yt]).items() if k != yt and v[0] >= 15}
            got = sc.get(xt)
            checked += 1
            if not got:
                bad.append((yt, st, xt, "pair not found"))
                continue
            want = [tests, hits, gap, turn]
            half_up = lambda x: int(x + 0.5)
            have = [got[2], got[3], half_up(median(got[1])), half_up(median(got[4]))]
            if want != have:
                bad.append((yt, st, xt, "published", want, "recount", have))
            if not (got[2] >= 3 and got[3] >= 3 and got[3] >= 0.7 * got[2]):
                bad.append((yt, st, xt, "below threshold", got[2], got[3]))
            rivals = [k for k, v in sc.items() if k != xt and v[2] >= 3 and v[3] >= 0.5 * v[2]]
            if rivals:
                bad.append((yt, st, xt, "rival", rivals))
    for b in bad[:40]:
        print("DIFF", *b)
    print(f"verify_inbound: {checked} pairs checked, {len(bad)} differences")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
