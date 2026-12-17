#!/usr/bin/env python3
"""Independent check of data/last7.json against the raw files (regex XML + Python dicts)."""

import argparse, html, json, re, sys, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import pyarrow.parquet as pq

TYPES = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "FLX", "TGV", "WB"}
S_BLOCK, ATTR, REF, STATION = (
    re.compile(r"<s\b([^>]*?)(?:/>|>(.*?)</s>)", re.S),
    re.compile(r'([\w-]+)="([^"]*)"'),
    re.compile(r"<ref\b.*?</ref>", re.S),
    re.compile(r'<timetable\b[^>]*\bstation="([^"]*)"'),
)

attrs = lambda s: {k: html.unescape(v) for k, v in ATTR.findall(s or "")}
child = lambda body, tag: attrs(m.group(1)) if (m := re.search(rf"<{tag}\b([^>]*?)/?>", body)) else None
ride_of = lambda sid: m.group(1) if (m := re.fullmatch(r"(.*-\d{10})-\d+", sid)) else None
snapshot_berlin = lambda t: (
    (datetime.fromisoformat(t) if isinstance(t, str) else t)
    .replace(tzinfo=timezone.utc)
    .astimezone(ZoneInfo("Europe/Berlin"))
    .replace(tzinfo=None)
)


def ts(v):
    try:
        return datetime.strptime(v, "%y%m%d%H%M") if v else None
    except ValueError:
        return None


def rows_of(path, api):
    for batch in pq.ParquetFile(path).iter_batches(
        batch_size=200, columns=["timestamp", "url", "api_name", "response_data", "status_code"]
    ):
        for r in batch.to_pylist():
            if r["api_name"] == api and r["status_code"] == "200" and r["response_data"]:
                t = r["timestamp"]
                yield (
                    r["url"].rstrip("/").split(f"{api}/")[1].split("/")[0],
                    datetime.fromisoformat(t) if isinstance(t, str) else t,
                    r["response_data"],
                )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--json", required=True)
    ap.add_argument("--names")
    ap.add_argument("--sample", type=int, default=80)
    ap.add_argument("--all", action="store_true")
    a = ap.parse_args()
    doc = json.loads(Path(a.json).read_text(encoding="utf-8"))
    if a.names:
        names = json.loads(Path(a.names).read_text(encoding="utf-8"))
    else:
        try:
            names = json.load(
                urllib.request.urlopen(
                    "https://raw.githubusercontent.com/piebro/deutsche-bahn-data/main/config/eva_to_station_name.json",
                    timeout=60,
                )
            )
        except Exception:
            names = {}

    keys = sorted(doc["trains"])
    if a.all:
        sample = set(keys)
    else:
        pages = {
            json.loads(p.read_text())["name"]
            for p in (Path(__file__).resolve().parents[2] / "data" / "trains").glob("*.json")
        }
        odd = {
            k
            for k in keys
            if any(c in ("x", "?") or (isinstance(c, list) and "x" in c) for c in doc["trains"][k][2])
        }
        sample = (
            (pages & set(keys)) | set(sorted(odd)[: a.sample]) | set(keys[:: max(1, len(keys) // a.sample)])
        )
    nums = {}
    for k in sample:
        tt, num = k.split(" ", 1)
        nums.setdefault(num, set()).add(tt)
    files = sorted(
        Path(a.raw).rglob("*.parquet"),
        key=lambda p: (tuple(int(x) for x in re.findall(r"(?:year|month|day)=(\d+)", str(p))), p.name),
    )

    plan, evas = {}, set()
    for f in files:
        for eva, snap, xml in rows_of(f, "timetables/v1/plan"):
            xml_name = (STATION.search(xml) or [None, None])[1]
            for head, body in S_BLOCK.findall(xml):
                body = body or ""
                tl = child(REF.sub("", body), "tl")
                if not tl or tl.get("n") not in nums or tl.get("c") not in nums[tl.get("n")]:
                    continue
                sid = attrs(head)["id"]
                if sid in plan and plan[sid]["snap"] >= snap:
                    continue
                ar, dp = child(body, "ar"), child(body, "dp")
                evas.add(eva)
                plan[sid] = {
                    "snap": snap,
                    "eva": eva,
                    "name": names.get(eva) or html.unescape(xml_name or ""),
                    "tt": tl.get("c"),
                    "num": tl.get("n"),
                    "pa": ts(ar and ar.get("pt")),
                    "pd": ts(dp and dp.get("pt")),
                }
    rides = {ride_of(s) for s in plan}
    named = re.compile(r'\bn="(?:' + "|".join(re.escape(n) for n in sorted(nums)) + r')"')

    chg, snaps, g = {}, set(), lambda e, k: e.get(k) if e else None
    for f in files:
        for eva, snap, xml in rows_of(f, "timetables/v1/fchg"):
            snaps.add(snapshot_berlin(snap))
            if eva not in evas and not named.search(xml):
                continue
            xml_name = (STATION.search(xml) or [None, None])[1]
            for head, body in S_BLOCK.findall(xml):
                body = body or ""
                sid = attrs(head).get("id", "")
                bare = REF.sub("", body)
                tl = child(bare, "tl")
                ref = (
                    attrs(m.group(1)) if (m := re.search(r"<ref\b.*?<tl\b([^>]*?)/?>", body, re.S)) else None
                )
                if ride_of(sid) not in rides and not (tl and tl.get("n") in nums and tl.get("c") in TYPES):
                    continue
                ar, dp = child(bare, "ar") or None, child(bare, "dp") or None
                if not ar and not dp and ref is None and not (tl and tl.get("t") == "e"):
                    continue
                keep = (
                    any(ts(g(e, k)) for e in (ar, dp) for k in ("ct", "clt"))
                    or any(g(e, "cs") is not None for e in (ar, dp))
                    or "a" in (g(ar, "ps"), g(dp, "ps"))
                    or (tl and tl.get("t") == "e")
                    or (ref is not None and any(ref.get(k) is not None for k in "cntof"))
                )
                if not keep or (sid in chg and chg[sid]["snap"] >= snap):
                    continue
                chg[sid] = {
                    "snap": snap,
                    "eva": eva,
                    "name": names.get(eva) or html.unescape(xml_name or ""),
                    "tt": g(tl, "c"),
                    "num": g(tl, "n"),
                    "tl_t": g(tl, "t"),
                    "ref": ref,
                    "pa": ts(g(ar, "pt")),
                    "pd": ts(g(dp, "pt")),
                    "ca": ts(g(ar, "ct")),
                    "cd": ts(g(dp, "ct")),
                    "clta": ts(g(ar, "clt")),
                    "cltd": ts(g(dp, "clt")),
                    "csa": g(ar, "cs"),
                    "csd": g(dp, "cs"),
                    "psa": g(ar, "ps"),
                    "psd": g(dp, "ps"),
                }

    last = (max(snaps) - timedelta(days=1, hours=10)).date()
    days = [last - timedelta(days=i) for i in range(6, -1, -1)]
    problems = []
    if [d.isoformat() for d in days] != doc["days"]:
        problems.append(f"days: {doc['days']} vs {days}")
    covered = {
        datetime.fromisoformat(m.group(1)) + timedelta(hours=int(h))
        for f in files
        if (m := re.search(r"date_(\d{4}-\d{2}-\d{2})_hour_([\d_]+)\.parquet$", f.name))
        for h in m.group(2).split("_")
    }
    start, end = (
        datetime.fromisoformat(days[0].isoformat()) - timedelta(hours=2),
        datetime.fromisoformat(days[-1].isoformat()) + timedelta(days=1, hours=10),
    )
    missing = {
        start + timedelta(hours=i)
        for i in range(int((end - start).total_seconds() // 3600))
        if start + timedelta(hours=i) not in covered
    }
    gaps = {}
    for h in sorted(missing):
        if days[0] <= h.date() <= days[-1]:
            gaps.setdefault(h.date().isoformat(), []).append(h.hour)
    if gaps != doc["gaps"]:
        problems.append(f"gaps: {doc['gaps']} vs {gaps}")

    by_ride, holes_by_ride = {}, {}
    is_repl = lambda c: bool(
        c
        and (
            c["tl_t"] == "e"
            or (c["ref"] is not None and (c["ref"].get("c") is not None or c["ref"].get("n") is not None))
        )
    )
    for sid in set(plan) | set(chg):
        p, c = plan.get(sid), chg.get(sid)
        tt, num = (p or {}).get("tt") or (c or {}).get("tt"), (p or {}).get("num") or (c or {}).get("num")
        if tt not in TYPES or num not in nums or tt not in nums[num]:
            continue
        pa, pd = (p or {}).get("pa") or (c or {}).get("pa"), (p or {}).get("pd") or (c or {}).get("pd")
        canc = lambda cs, clt: False if c is None else (cs == "c" if cs is not None else clt is not None)
        by_ride.setdefault(ride_of(sid), []).append(
            {
                "seq": int(sid.rsplit("-", 1)[1]),
                "eva": (p or c)["eva"],
                "name": (p or c)["name"],
                "pa": pa,
                "pd": pd,
                "ca": (c or {}).get("ca") or pa,
                "cd": (c or {}).get("cd") or pd,
                "xa": canc(c and c["csa"], c and c["clta"]),
                "xd": canc(c and c["csd"], c and c["cltd"]),
                "plan": p is not None,
                "schedule": (bool(p and p["pa"]), bool(p and p["pd"])),
                "extra": bool(c and "a" in (c["psa"], c["psd"])),
                "repl": is_repl(c),
                "unit": f"{tt} {num}",
            }
        )
    for sid, c in chg.items():
        if sid not in plan and "a" not in (c["psa"], c["psd"]) and not is_repl(c):
            holes_by_ride.setdefault(ride_of(sid), []).append(int(sid.rsplit("-", 1)[1]))

    mine = {}
    for ride, ss in by_ride.items():
        ss = [s for s in ss if not s["repl"]]
        lowest = {}
        for x in ss:
            k = (x["name"], x["pa"], x["pd"])
            lowest[k] = min(lowest.get(k, x["seq"]), x["seq"])
        timed = [
            s
            for s in ss
            if lowest[(s["name"], s["pa"], s["pd"])] == s["seq"] and (s["cd"] or s["ca"]) is not None
        ]
        if not timed:
            continue
        t0, t1 = min(s["pd"] or s["pa"] for s in timed), max(s["pa"] or s["pd"] for s in timed)
        if not days[0] <= t0.date() <= days[-1]:
            continue
        deps, arrs = (
            sorted((s for s in timed if s["pd"]), key=lambda s: (s["pa"] or s["pd"], s["seq"])),
            sorted((s for s in timed if s["pa"]), key=lambda s: (s["pa"], s["seq"])),
        )
        holes = holes_by_ride.get(ride, [])
        ordered = sorted(timed, key=lambda x: (x["pa"] or x["pd"], x["seq"]))
        n = len(ordered)
        # Verify the plan itself, independently of any times on change rows.
        entire = (
            n >= 2 and n == len(lowest)
            and all(s["seq"] == i and s["schedule"] == (i != 1, i != n)
                    for i, s in enumerate(ordered, 1))
        )
        outside = (
            bool(holes)
            and (not deps or not arrs or min(holes) < deps[0]["seq"] or max(holes) > arrs[-1]["seq"])
        )
        flagged = outside or (not entire and any(
            (t0 - timedelta(hours=2) < h + timedelta(hours=1) and h < t0)
            or (t1 < h + timedelta(hours=1) and h <= t1 + timedelta(hours=2))
            for h in missing
        ))

        def end_v(s, kind):
            if s is None:
                return None
            if s["x" + kind]:
                return "x"
            if not s["p" + kind]:
                return None
            m = int(((s["cd"] - s["pd"]) if kind == "d" else (s["ca"] - s["pa"])).total_seconds() // 60)
            return m if -10 <= m <= 600 else None

        if flagged:
            cell = "?"
        elif all(s["xa"] or s["xd"] for s in timed):
            cell = "x"
        else:
            o, d = (deps[0] if deps else None), (arrs[-1] if arrs else None)
            cell = [end_v(o, "d"), end_v(d, "a"), (o or {}).get("name"), (d or {}).get("name")]
        key = (timed[0]["unit"], t0.date())
        if key not in mine or mine[key][0] > (t0, ride):
            calls = "?" if flagged else [
                [s["name"], end_v(s, "d"), end_v(s, "a")]
                for s in sorted(timed, key=lambda x: (x["pa"] or x["pd"], x["seq"]))
                if s["name"]
            ]
            mine[key] = ((t0, ride), cell, calls)

    st, checked, cells, stops = doc["stations"], 0, 0, 0
    for unit in sorted(sample):
        o, d, row = doc["trains"][unit]
        for i, day in enumerate(days):
            got, want = row[i], mine.get((unit, day), (None, None))[1]
            actual = doc["calls"][unit][i]
            if isinstance(actual, list):
                actual = [[st[s], dep, arr] for s, dep, arr in actual]
                stops += len(actual)
            expected = mine.get((unit, day), (None, None, None))[2]
            if actual != expected:
                problems.append(f"{unit} {day}: stops {actual} vs {expected}")
            if isinstance(want, list):
                if isinstance(got, list):
                    station = lambda k, usual: (
                        (st[usual] if usual is not None else None)
                        if (v := got[k] if len(got) > k else None) is None
                        else (None if v == -1 else st[v])
                    )
                    go, gd = station(2, o), station(3, d)
                    if got[:2] != want[:2] or go != want[2] or gd != want[3]:
                        problems.append(
                            f"{unit} {day}: file {got[:2]} {go} -> {gd}, recompute {want[:2]} {want[2]} -> {want[3]}"
                        )
                else:
                    problems.append(f"{unit} {day}: file {got}, recompute {want[:2]}")
            elif got != want:
                problems.append(f"{unit} {day}: file {got}, recompute {want}")
            cells += 1
        checked += 1
    for (unit, _), _ in mine.items():
        if unit not in doc["trains"]:
            problems.append(f"{unit} missing from the file")
    print(f"verify_last7: {checked} trains, {cells} day cells, {stops} stops compared, {len(problems)} differences")
    for p in problems[:40]:
        print("DIFF", p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
