"""Relearn domestic long-distance schedules from the daily DB Timetables archive.

The stops are from one real plan, never an average of different routes. An observation
is a lookup hint, not proof the train runs today. Times are Berlin wall minutes since
midnight on the service date, including minutes past 1440 for overnight trains.
"""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import json
from pathlib import Path
import re

import duckdb
from lxml import etree

ROOT = Path(__file__).resolve().parents[1]
TYPES = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX"}
ID = re.compile(r"(-?\d+-(\d{10}))-(\d+)$")
TRAIN = re.compile(r"""\bc=['"](?:""" + "|".join(sorted(TYPES)) + r""")['"]""")
read = lambda file: json.loads((ROOT / "data" / file).read_text())


def archive(files):
    con = duckdb.connect(config={"threads": 2, "memory_limit": "1200MB"})
    rows = con.execute("""
        select ltrim(split_part(url, '/', -3),'0'), response_data
        from read_parquet(?, hive_partitioning=false, union_by_name=true)
        where api_name='timetables/v1/plan' and status_code='200'
          and regexp_matches(response_data, ?)
    """, [[str(p) for p in files], TRAIN.pattern])
    while batch := rows.fetchmany(512):
        for eva, xml in batch:
            if not re.fullmatch(r"80\d{5}", eva):
                continue
            root = etree.fromstring(xml.encode(), parser=etree.XMLParser(resolve_entities=False))
            station = root.get("station")
            if not station:
                continue
            for stop in root.findall('s'):
                tl = stop.find('tl')
                if tl is None or tl.get('c') not in TYPES or tl.get('t') != 'p':
                    continue
                m = ID.fullmatch(stop.get('id', ''))
                if not m or not re.fullmatch(r"\d{1,5}", tl.get('n', '')):
                    continue
                ar, dp = stop.find('ar'), stop.find('dp')
                yield (m[1], int(m[3]), f"{tl.get('c')} {tl.get('n')}", eva, station,
                       ar.get('pt') if ar is not None else None, dp.get('pt') if dp is not None else None,
                       ar is not None and ar.get('hi') == '1', dp is not None and dp.get('hi') == '1')


def minutes(s, day):
    if s is None:
        return None
    t = datetime.strptime(s, "%y%m%d%H%M")
    return (t.date() - day).days * 1440 + t.hour * 60 + t.minute


def complete(stops, day):
    ordered = sorted(stops, key=lambda s: (s[4] or s[5] or "", s[0]))
    calls = []
    last = -1
    for i, (seq, _, eva, _, arrival, departure, hide_ar, hide_dp) in enumerate(ordered, 1):
        if seq != i or bool(arrival) != (i > 1) or bool(departure) != (i < len(ordered)):
            return
        a, b = minutes(arrival, day), minutes(departure, day)
        for t in (a, b):
            if t is not None:
                if t < last or t < 0:
                    return
                last = t
        # A technical stop or a pick-up/set-down restriction still belongs
        # to the sequence, but it is not a usable passenger event.
        if (i == 1 and hide_dp) or (i == len(ordered) and hide_ar):
            return
        if not (hide_ar and hide_dp):
            calls.append((eva, None if hide_ar else a, None if hide_dp else b))
    if len(calls) < 2 or calls[0][0] == calls[-1][0]:
        return
    if calls[0][2] >= 1440 or not 0 < last - calls[0][2] < 1440:
        return
    return tuple(calls)


def build(rows, as_of, excluded):
    start = as_of - timedelta(days=6)
    trips = defaultdict(set)
    labels = defaultdict(set)
    for ride, *stop in rows:
        day = datetime.strptime(ride[-10:], "%y%m%d%H%M").date()
        if start <= day <= as_of:
            trips[day, ride].add(tuple(stop))
            labels[stop[2]].add(stop[3])
    plans = defaultdict(lambda: defaultdict(list))
    for (day, ride), stops in sorted(trips.items()):
        names = {s[1] for s in stops}
        if len(names) != 1 or names & excluded or any(len(labels[s[2]]) != 1 for s in stops):
            continue
        calls = complete(stops, day)
        if calls and calls[0][2] == minutes(ride[-10:], day):
            plans[names.pop()][day].append(calls)
    out = {}
    ev = set()
    for name, by_day in sorted(plans.items()):
        unique = [(d, v[0]) for d, v in by_day.items() if len(v) == 1]
        # At least three distinct starts on the same corridor before changing a page.
        corridor = lambda c: (c[0][0], c[-1][0])
        counts = Counter(corridor(c) for _, c in unique)
        if not counts or max(counts.values()) < 3:
            continue
        chosen = max(unique, key=lambda x: (counts[corridor(x[1])], x[0]))
        day, calls = chosen
        variants = defaultdict(int)
        for d, v in [chosen, *reversed(unique)]:
            if counts[corridor(v)] < 2:
                continue
            key = (v[0][0], v[0][2], v[-1][0], v[-1][1])
            variants[key] |= 1 << d.weekday()
            ev.update((key[0], key[2]))
        ev.update(s[0] for s in calls)
        out[name] = {"date": day.isoformat(), "calls": calls,
                     "variants": [(*k, mask) for k, mask in variants.items()]}
    return {"asOf": as_of.isoformat(), "stations": {s: next(iter(labels[s])) for s in sorted(ev)}, "trains": out}


def check(result, previous):
    if result["asOf"] < previous["asOf"]:
        raise ValueError("Service date went backwards")
    new, old = result["trains"], previous["trains"]
    retained = set(old) & set(new)
    if len(new) < 400 or len(retained) < .70 * len(old) or len(new) > 1.5 * len(old):
        raise ValueError("Large coverage change. Check the DB schema, missing hours and timetable first.")
    # An unexpected new platform ID at a hub warrants a review of the boards.
    hubs = read("live-stations.json")
    ids = {x["eva"] for x in hubs.values()} | {"8011160", "8098160"}
    for eva, label in result["stations"].items():
        if eva not in ids and label in {x["name"] for x in hubs.values()}:
            print(f"::warning::Review additional station ID {eva} for {label}")
    changes = [n for n in retained if tuple(new[n]["variants"][0][:4]) != tuple(old[n]["variants"][0][:4])]
    print(f"{len(changes)} primary timetable changes, {len(new)-len(retained)} gained, {len(old)-len(retained)} lost")
    if len(changes) > .25 * len(retained):
        print("::warning::Major timetable shift. Inspect the new routes and departure windows.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--week", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--previous", type=Path)
    args = parser.parse_args()
    week = json.loads(args.week.read_text())
    excluded = set(read("foreign-stops.json")["trains"]) | set(read("foreign-origins.json")) | set(read("abroad-trips.json"))
    result = build(archive(sorted(args.raw.rglob("*.parquet"))), date.fromisoformat(week["asOf"]), excluded)
    if args.previous:
        check(result, json.loads(args.previous.read_text()))
    print(result["asOf"], len(result["trains"]), "domestic trains", len(result["stations"]), "stations")
    args.out.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
