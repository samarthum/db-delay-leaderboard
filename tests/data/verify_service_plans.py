#!/usr/bin/env python3
"""Reconcile the domestic plan file against raw DB XML independently of its builder."""

import argparse
import json
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.parquet as pq

DATA = Path(__file__).resolve().parents[2] / "data"
CATEGORIES = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX"}
TRAIN_XML = r"""\bc=['"](""" + "|".join(sorted(CATEGORIES)) + r""")['"]"""


def records(folder):
    """Scan only successful plans, parsing station IDs from the API URL."""
    for path in folder.rglob("*.parquet"):
        columns = ["api_name", "status_code", "url", "response_data"]
        for batch in pq.ParquetFile(path).iter_batches(batch_size=512, columns=columns):
            api, code, urls, xml = batch.columns
            valid = pc.and_(pc.equal(api, "timetables/v1/plan"), pc.equal(code.cast("string"), "200"))
            keep = pc.and_(valid, pc.match_substring_regex(xml, TRAIN_XML))
            for url, text in zip(urls.filter(keep).to_pylist(), xml.filter(keep).to_pylist()):
                station = re.search(r"/plan/0*(80\d{5})/\d{6}/\d{2}$", url)
                if not station:
                    continue
                plan = ET.fromstring(text)
                if plan.get("station"):
                    for stop in plan.findall("s"):
                        yield station[1], plan.get("station"), stop


def read_runs(folder, end):
    days = {(end - timedelta(days=i)).strftime("%y%m%d"): end - timedelta(days=i) for i in range(7)}
    labels = defaultdict(set)
    rides = defaultdict(set)
    for eva, label, stop in records(folder):
        tl = stop.find("tl")
        if tl is None or tl.get("t") != "p" or tl.get("c") not in CATEGORIES:
            continue
        key = re.fullmatch(r"(-?\d+)-(\d{6})(\d{4})-(\d+)", stop.get("id", ""))
        if not key or key[2] not in days or not re.fullmatch(r"\d{1,5}", tl.get("n", "")):
            continue
        labels[eva].add(label)
        name = f"{tl.get('c')} {tl.get('n')}"
        events = [stop.find(k) for k in ("ar", "dp")]
        clocks = [event.get("pt") if event is not None else None for event in events]
        hidden = tuple(event is not None and event.get("hi") == "1" for event in events)
        rides[days[key[2]], key[1], key[3]].add((int(key[4]), name, eva, *clocks, hidden))
    return rides, labels


def eligible(rides, labels):
    """Test stop continuity by sequence number, then verify every timestamp."""
    foreign = set(json.loads((DATA / "foreign-stops.json").read_text())["trains"])
    for filename in ("abroad-trips.json", "foreign-origins.json"):
        foreign.update(json.loads((DATA / filename).read_text()))
    services = defaultdict(dict)
    for (day, _, hhmm), rows in rides.items():
        if len(rows) < 2 or len({name for _, name, *_ in rows}) != 1:
            continue
        calls = []
        midnight = datetime.combine(day, datetime.min.time())
        last = midnight
        for i, (seq, name, eva, ar, dp, hidden) in enumerate(sorted(rows, key=lambda row: row[0]), 1):
            if name in foreign or len(labels[eva]) != 1 or seq != i:
                break
            if (ar is None) != (i == 1) or (dp is None) != (i == len(rows)):
                break
            if (i == 1 and hidden[1]) or (i == len(rows) and hidden[0]):
                break
            times = [datetime.strptime(t, "%y%m%d%H%M") if t else None for t in (ar, dp)]
            arrival, departure = times
            if not last <= (arrival or departure) <= (departure or arrival):
                break
            last = departure or arrival
            # A hidden event still proves chronology but is unavailable for a passenger.
            if not all(hidden):
                offsets = [
                    (t - midnight) // timedelta(minutes=1) if t and not restricted else None
                    for t, restricted in zip(times, hidden)
                ]
                calls.append([eva, *offsets])
        else:
            dep = calls[0][2]
            if dep != int(hhmm[:2]) * 60 + int(hhmm[2:]) or not 0 < calls[-1][1] - dep < 1440:
                continue
            if calls[0][0] != calls[-1][0]:
                # More than one run of a given train number on the day is ambiguous.
                services[name][day] = calls if day not in services[name] else None
    return services


def reconcile(folder, doc):
    rides, labels = read_runs(folder, date.fromisoformat(doc["asOf"]))
    expected, used = {}, set()
    for name, days in eligible(rides, labels).items():
        corridors = defaultdict(list)
        for day, calls in days.items():
            if calls:
                corridors[calls[0][0], calls[-1][0]].append(day)
        best = max(corridors.values(), key=lambda dates: (len(dates), max(dates)), default=[])
        if len(best) < 3:
            continue
        primary = max(best)
        used.update(c[0] for c in days[primary])
        masks = defaultdict(int)
        candidates = [day for dates in corridors.values() if len(dates) >= 2 for day in dates]
        for day in sorted(candidates, key=lambda d: (d == primary, d), reverse=True):
            first, final = days[day][0], days[day][-1]
            used.update([first[0], final[0]])
            masks[first[0], first[2], final[0], final[1]] += 2 ** day.weekday()
        expected[name] = {
            "date": primary.isoformat(),
            "calls": days[primary],
            "variants": [[*k, v] for k, v in masks.items()],
        }
    if not expected:
        raise SystemExit("No qualifying train plans found in the raw archive")
    stations = {eva: next(iter(labels[eva])) for eva in used}
    for field, want in (("stations", stations), ("trains", expected)):
        actual = doc[field]
        errors = sorted((want.keys() ^ actual.keys()) | {k for k in want if actual.get(k) != want[k]})
        if errors:
            raise SystemExit(f"{field} differ from archive for {len(errors)} keys, including {errors[:10]}")
    stops = sum(len(plan["calls"]) for plan in expected.values())
    variants = sum(len(plan["variants"]) for plan in expected.values())
    print(f"Verified {len(expected)} trains, {stops} calls, {variants} variants and {len(used)} stations")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, required=True)
    parser.add_argument("--json", type=Path, required=True)
    args = parser.parse_args()
    reconcile(args.raw, json.loads(args.json.read_text()))
