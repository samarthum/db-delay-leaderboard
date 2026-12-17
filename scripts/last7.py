#!/usr/bin/env python3
"""Last 7 days per long-distance train, from piebro/deutsche-bahn-data raw XML files."""

import argparse, json, os, re, shutil, sys, tempfile, time, urllib.parse, urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import duckdb, pyarrow as pa, pyarrow.parquet as pq
from lxml import etree

HF_TREE = "https://huggingface.co/api/datasets/piebro/deutsche-bahn-data/tree/main/"
HF_FILE = "https://huggingface.co/datasets/piebro/deutsche-bahn-data/resolve/main/"
EVA_NAMES = "https://raw.githubusercontent.com/piebro/deutsche-bahn-data/main/config/eva_to_station_name.json"
USER_AGENT = "zugmonitor (https://zugmonitor.de)"
BERLIN = ZoneInfo("Europe/Berlin")
LONG_DISTANCE = ["ICE", "IC", "EC", "ECE", "RJ", "RJX", "FLX", "TGV", "WB"]
CLAMP_MIN, CLAMP_MAX, DAYS, NO_STOP = -10, 600, 7, -1
COMPLETE_AFTER, END_REACH = timedelta(days=1, hours=10), timedelta(hours=2)

DATED_FILE_RE = re.compile(r"(?:^|/)date_(\d{4}-\d{2}-\d{2})_hour_((?:\d{2})(?:_\d{2})*)\.parquet$")
LEGACY_FILE_RE = re.compile(
    r"(?:^|/)year=(\d{4})/month=(\d{1,2})/day=(\d{1,2})/hour_((?:\d{2})(?:_\d{2})*)\.parquet$"
)
FOLDER_RE = re.compile(r"year=(\d{4})/month=(\d{1,2})/day=(\d{1,2})")
LD_TEXT = re.compile(r'\bc="(?:' + "|".join(LONG_DISTANCE) + r')"')
RIDE_RE = re.compile(r"^(.*-\d{10})-\d+$")

log = lambda msg: print(msg, file=sys.stderr, flush=True)
encode = lambda doc: json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"
as_naive = lambda ts: datetime.fromisoformat(ts) if isinstance(ts, str) else ts
to_berlin = lambda ts, tz: (
    None if ts is None else as_naive(ts).replace(tzinfo=tz).astimezone(BERLIN).replace(tzinfo=None)
)
last_of_path = lambda v: v.split("|")[-1] if v else None
local_files = lambda d: sorted(p for p in Path(d).rglob("*.parquet") if folder_day(p) is not None)


def folder_day(path):
    m = FOLDER_RE.search(str(path).replace(os.sep, "/"))
    return date(int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else None


def plan_hours_of(path):
    p = str(path).replace(os.sep, "/")
    if m := DATED_FILE_RE.search(p):
        d, hours = datetime.strptime(m.group(1), "%Y-%m-%d"), m.group(2)
    elif m := LEGACY_FILE_RE.search(p):
        d, hours = datetime(int(m.group(1)), int(m.group(2)), int(m.group(3))), m.group(4)
    else:
        return set()
    return {d.replace(hour=int(h)) for h in hours.split("_")}


def get_json(url, timeout=60):
    with urllib.request.urlopen(
        urllib.request.Request(url, headers={"User-Agent": USER_AGENT}), timeout=timeout
    ) as resp:
        return json.load(resp), resp.headers


def list_remote(days):
    out = []
    for d in days:
        url = HF_TREE + urllib.parse.quote(f"raw_data/year={d.year}/month={d.month}/day={d.day}", safe="/=")
        while url:
            try:
                entries, headers = get_json(url)
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    break
                raise
            out += [
                (e["path"], int(e.get("size") or 0))
                for e in entries
                if e.get("type") == "file" and e["path"].endswith(".parquet")
            ]
            m = re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link") or "")
            url = m.group(1) if m else None
    return sorted(out)


def download(rel, size, cache):
    path = cache / rel
    if path.exists() and (not size or path.stat().st_size == size):
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp, t0 = path.with_name(path.name + ".part"), time.time()
    for attempt in range(4):
        try:
            with (
                urllib.request.urlopen(
                    urllib.request.Request(
                        HF_FILE + urllib.parse.quote(rel, safe="/="), headers={"User-Agent": USER_AGENT}
                    ),
                    timeout=300,
                ) as resp,
                open(tmp, "wb") as f,
            ):
                shutil.copyfileobj(resp, f, 1 << 20)
            break
        except (urllib.error.URLError, OSError) as e:
            if attempt == 3:
                raise
            log(f"download {rel} failed ({e}), retrying")
            time.sleep(2 ** (attempt + 1))
    os.replace(tmp, path)
    log(f"downloaded {rel} ({path.stat().st_size / 1e6:.0f} MB) in {time.time() - t0:.0f}s")
    return path


def load_names(path):
    if path:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    try:
        return get_json(EVA_NAMES)[0]
    except Exception as e:
        log(f"station names: {e}; using the names in the XML")
        return {}


def stamp(v):
    if not v:
        return None
    try:
        return datetime.strptime(v, "%y%m%d%H%M")
    except ValueError:
        return None


def responses(path, api):
    for batch in pq.ParquetFile(path).iter_batches(
        batch_size=256, columns=["timestamp", "url", "api_name", "response_data", "status_code"]
    ):
        b = batch.to_pydict()
        for ts, url, name, data, status in zip(
            b["timestamp"], b["url"], b["api_name"], b["response_data"], b["status_code"]
        ):
            if name == api and str(status) == "200" and data:
                yield (url.split(f"/{api}/", 1)[1].split("/")[0] if f"/{api}/" in url else ""), ts, data


PLAN_COLS = ["id", "eva", "station_name", "snap", "train_type", "train_number", "arr_pt", "dep_pt"]
FCHG_COLS = [
    "id",
    "eva",
    "station_name",
    "snap",
    "train_type",
    "train_number",
    "tl_t",
    "arr_pt",
    "arr_ct",
    "arr_clt",
    "arr_ps",
    "arr_cs",
    "dep_pt",
    "dep_ct",
    "dep_clt",
    "dep_ps",
    "dep_cs",
    "ref_type",
    "ref_number",
    "ref_label_type",
    "ref_owner",
    "ref_flags",
]
TS = pa.timestamp("us")
PLAN_TYPES = {"snap": TS, "arr_pt": TS, "dep_pt": TS}
FCHG_TYPES = {"snap": TS, **{c: TS for c in ("arr_pt", "arr_ct", "arr_clt", "dep_pt", "dep_ct", "dep_clt")}}


def extract(files, names, snapshot_tz):
    plan, rides, ld_evas, t0 = [], set(), set(), time.time()
    for path in files:
        for eva, ts, xml in responses(path, "timetables/v1/plan"):
            if not LD_TEXT.search(xml):
                continue
            root = etree.fromstring(xml.encode())
            xml_name, snap = root.get("station"), as_naive(ts)
            for s in root.findall("s"):
                tl = s.find("tl")
                if tl is None or tl.get("c") not in LONG_DISTANCE:
                    continue
                sid, ar, dp = s.get("id"), s.find("ar"), s.find("dp")
                plan.append(
                    (
                        sid,
                        eva,
                        names.get(eva) or xml_name,
                        snap,
                        tl.get("c"),
                        tl.get("n"),
                        stamp(ar.get("pt")) if ar is not None else None,
                        stamp(dp.get("pt")) if dp is not None else None,
                    )
                )
                if m := RIDE_RE.match(sid or ""):
                    rides.add(m.group(1))
                ld_evas.add(eva)
    log(
        f"plan: {len(plan)} long-distance stop snapshots, {len(rides)} rides, {len(ld_evas)} stations in {time.time() - t0:.0f}s"
    )
    fchg, snaps, t0, g = [], set(), time.time(), lambda el, k: el.get(k) if el is not None else None
    for path in files:
        for eva, ts, xml in responses(path, "timetables/v1/fchg"):
            snap = as_naive(ts)
            snaps.add(to_berlin(ts, snapshot_tz))
            if eva not in ld_evas and not LD_TEXT.search(xml):
                continue
            root = etree.fromstring(xml.encode())
            xml_name = root.get("station")
            for s in root.findall("s"):
                tl, ar, dp, ref = s.find("tl"), s.find("ar"), s.find("dp"), s.find("ref/tl")
                if (
                    not (ar is not None and ar.attrib)
                    and not (dp is not None and dp.attrib)
                    and ref is None
                    and (tl is None or tl.get("t") != "e")
                ):
                    continue
                sid = s.get("id") or ""
                m = RIDE_RE.match(sid)
                if not ((m and m.group(1) in rides) or (tl is not None and tl.get("c") in LONG_DISTANCE)):
                    continue
                fchg.append(
                    (
                        sid,
                        eva,
                        names.get(eva) or xml_name,
                        snap,
                        g(tl, "c"),
                        g(tl, "n"),
                        g(tl, "t"),
                        stamp(g(ar, "pt")),
                        stamp(g(ar, "ct")),
                        stamp(g(ar, "clt")),
                        g(ar, "ps"),
                        g(ar, "cs"),
                        stamp(g(dp, "pt")),
                        stamp(g(dp, "ct")),
                        stamp(g(dp, "clt")),
                        g(dp, "ps"),
                        g(dp, "cs"),
                        g(ref, "c"),
                        g(ref, "n"),
                        g(ref, "t"),
                        g(ref, "o"),
                        g(ref, "f"),
                    )
                )
    log(
        f"fchg: {len(fchg)} long-distance change snapshots from {len(snaps)} station answers in {time.time() - t0:.0f}s"
    )
    return plan, fchg, snaps


table = lambda rows, cols, types: pa.table(
    {c: pa.array([r[i] for r in rows], type=types.get(c, pa.string())) for i, c in enumerate(cols)}
)


def fetch_runs(snaps):
    runs = []
    for s in sorted(snaps):
        if not runs or s - runs[-1][1] > timedelta(minutes=90):
            runs.append([s, s])
        else:
            runs[-1][1] = s
    return [r[0] for r in runs]


def missing_hours(files, first_day, last_day):
    start, end = (
        datetime.combine(first_day, datetime.min.time()) - END_REACH,
        datetime.combine(last_day, datetime.min.time()) + COMPLETE_AFTER,
    )
    covered = set().union(*[plan_hours_of(f) for f in files]) if files else set()
    missing, h = set(), start
    while h < end:
        if h not in covered:
            missing.add(h)
        h += timedelta(hours=1)
    return missing


def complete_days(snaps, n):
    if not snaps:
        return []
    last = (max(snaps) - COMPLETE_AFTER).date()
    return [last - timedelta(days=i) for i in range(n - 1, -1, -1)]


def near_missing(missing, start, end):
    end = end or start
    return any(
        (h < start and h + timedelta(hours=1) > start - END_REACH)
        or (h + timedelta(hours=1) > end and h <= end + END_REACH)
        for h in missing
    )


def measured(ev, cancelled_key="canc"):
    if ev is None:
        return None
    if ev[cancelled_key]:
        return "x"
    d = ev["delay"]
    return d if d is not None and CLAMP_MIN <= d <= CLAMP_MAX else None


def compute_runs(plan, fchg, days, missing):
    con = duckdb.connect()
    con.register("plan_raw", table(plan, PLAN_COLS, PLAN_TYPES))
    con.register("fchg_raw", table(fchg, FCHG_COLS, FCHG_TYPES))
    lo, hi = (
        datetime.combine(days[0], datetime.min.time()),
        datetime.combine(days[-1] + timedelta(days=1), datetime.min.time()),
    )
    con.execute("""
    create table stops as
    with p as (select distinct on (id) * from plan_raw order by id, snap desc),
    f as (select distinct on (id) * from fchg_raw where arr_ct is not null or dep_ct is not null or arr_clt is not null or dep_clt is not null
      or arr_ps = 'a' or dep_ps = 'a' or arr_cs is not null or dep_cs is not null or tl_t = 'e'
      or ref_type is not null or ref_number is not null or ref_label_type is not null or ref_owner is not null or ref_flags is not null order by id, snap desc)
    select coalesce(p.id, f.id) id, coalesce(p.station_name, f.station_name) station, coalesce(p.eva, f.eva) eva,
      coalesce(p.train_type, f.train_type) tt, coalesce(p.train_number, f.train_number) num,
      coalesce(p.arr_pt, f.arr_pt) arr_plan, coalesce(p.dep_pt, f.dep_pt) dep_plan,
      coalesce(f.arr_ct, p.arr_pt, f.arr_pt) arr_change, coalesce(f.dep_ct, p.dep_pt, f.dep_pt) dep_change,
      coalesce(f.arr_cs = 'c', f.arr_clt is not null) arr_canc, coalesce(f.dep_cs = 'c', f.dep_clt is not null) dep_canc,
      coalesce(f.arr_ps = 'a', false) or coalesce(f.dep_ps = 'a', false) additional,
      coalesce(f.tl_t = 'e', false) or f.ref_type is not null or f.ref_number is not null replacement,
      p.id is not null has_plan, p.arr_pt is not null plan_arr, p.dep_pt is not null plan_dep,
      regexp_extract(coalesce(p.id, f.id), '^(.*-\\d{10})-\\d+$', 1) ride,
      try_cast(split_part(coalesce(p.id, f.id), '-', -1) as integer) seq
    from p full outer join f on p.id = f.id""")
    in_scope = f"tt in ({', '.join(repr(t) for t in LONG_DISTANCE)}) and not replacement and ride <> ''"
    con.execute(
        "create table holes as select ride, min(seq) noplan_first, max(seq) noplan_last from stops where not has_plan and not additional and not replacement and ride <> '' group by ride"
    )
    con.execute(
        f"""
    create table runs as
    select ride, any_value(tt) tt, any_value(num) num,
      count(*) >= 2 and list(seq order by ord) = range(1, count(*) + 1)
        and bool_and(plan_arr = (seq > 1))
        and count(*) filter (where plan_dep) = count(*) - 1 and not arg_max(plan_dep, ord)
        as complete_plan,
      min(coalesce(dep_plan, arr_plan)) filter (where has_time) start_plan, max(coalesce(arr_plan, dep_plan)) filter (where has_time) end_plan,
      bool_and(arr_canc or dep_canc) filter (where has_time) all_canc,
      list({{'station': station, 'dp': date_diff('minute', dep_plan, dep_change),
            'ar': date_diff('minute', arr_plan, arr_change), 'xd': dep_canc, 'xa': arr_canc}}
           order by ord) filter (where station <> '' and (dep_plan is not null or arr_plan is not null)) calls,
      arg_min({{'station': station, 'eva': eva, 'delay': date_diff('minute', dep_plan, dep_change), 'canc': dep_canc, 'seq': seq}}, ord) filter (where has_time and dep_plan is not null) dep,
      arg_max({{'station': station, 'eva': eva, 'delay': date_diff('minute', arr_plan, arr_change), 'canc': arr_canc, 'seq': seq}}, ord) filter (where has_time and arr_plan is not null) arr
    from (select *, coalesce(dep_change, arr_change) is not null has_time, epoch(coalesce(arr_plan, dep_plan, timestamp '2999-01-01'))::bigint * 100000 + seq ord
          from stops where {in_scope} qualify row_number() over (partition by ride, station, arr_plan, dep_plan order by seq) = 1)
    group by ride having start_plan >= ? and start_plan < ?""",
        [lo, hi],
    )
    return [
        {
            "ride": ride,
            "unit": f"{tt} {num}",
            "day": start.date(),
            "start": start,
            "end": end,
            "all_canc": bool(all_canc),
            "calls": calls or [],
            # A missing archive hour near the run is only indirect evidence.
            # A continuous plan from departure-only stop 1 to an arrival-only
            # terminus proves both ends. Never ignore a contradictory change.
            "gap": (nf is not None and (dep is None or arr is None or nf < dep["seq"] or nl > arr["seq"]))
            or (not complete_plan and near_missing(missing, start, end)),
            "dep": dep,
            "arr": arr,
        }
        for ride, tt, num, start, end, all_canc, nf, nl, dep, arr, calls, complete_plan in con.execute(
            "select ride, tt, num, start_plan, end_plan, all_canc, noplan_first, noplan_last, dep, arr, calls, complete_plan from runs left join holes using (ride) order by tt, num, start_plan, ride"
        ).fetchall()
    ]


def build(runs, days, missing, as_of_snapshot):
    calls = {}
    by_unit, stations, index, trains, doubles, day_pos = {}, [], {}, {}, 0, {d: i for i, d in enumerate(days)}
    for r in runs:
        by_unit.setdefault(r["unit"], []).append(r)

    def sidx(name):
        if name not in index:
            index[name] = len(stations)
            stations.append(name)
        return index[name]

    for unit in sorted(by_unit, key=lambda u: (u.split(" ")[0], len(u), u)):
        rs = by_unit[unit]
        o_c, d_c = (
            Counter(r["dep"]["station"] for r in rs if r["dep"] and r["dep"]["station"]).most_common(1),
            Counter(r["arr"]["station"] for r in rs if r["arr"] and r["arr"]["station"]).most_common(1),
        )
        o, d, cells = (o_c[0][0] if o_c else None), (d_c[0][0] if d_c else None), [None] * len(days)
        calls[unit] = [None] * len(days)
        for r in rs:
            i = day_pos[r["day"]]
            if cells[i] is not None:
                doubles += 1
                continue
            if r["gap"]:
                cells[i] = "?"
            elif r["all_canc"]:
                cells[i] = "x"
            else:
                cell, ro, rd = (
                    [measured(r["dep"]), measured(r["arr"])],
                    (r["dep"]["station"] if r["dep"] else None),
                    (r["arr"]["station"] if r["arr"] else None),
                )
                eo, ed = (
                    (None if ro == o else sidx(ro) if ro else NO_STOP),
                    (None if rd == d else sidx(rd) if rd else NO_STOP),
                )
                if eo is not None or ed is not None:
                    cell += [eo, ed]
                cells[i] = cell
            calls[unit][i] = "?" if r["gap"] else r["calls"]
        trains[unit] = [sidx(o) if o else None, sidx(d) if d else None, cells]
    # Assign the extra station ids last so the original endpoint records stay stable.
    for row in calls.values():
        for i, stops in enumerate(row):
            if isinstance(stops, list):
                row[i] = [
                    [sidx(s["station"]), measured({"delay": s["dp"], "canc": s["xd"]}),
                     measured({"delay": s["ar"], "canc": s["xa"]})]
                    for s in stops
                ]
    if doubles:
        log(f"{doubles} train numbers ran twice on one day; the earlier run is kept")
    gaps = {}
    for h in sorted(missing):
        if days[0] <= h.date() <= days[-1]:
            gaps.setdefault(h.date().isoformat(), []).append(h.hour)
    return {
        "source": "piebro/deutsche-bahn-data raw_data (Deutsche Bahn Timetables API, CC BY 4.0)",
        "asOf": days[-1].isoformat(),
        "dataTo": as_of_snapshot.strftime("%Y-%m-%dT%H:%M"),
        "days": [d.isoformat() for d in days],
        "gaps": gaps,
        "stations": stations,
        "trains": trains,
        "calls": calls,
    }


def check(path, previous=None, min_trains=600, min_day_runs=300, min_good_days=3, max_bytes=400_000):
    raw = Path(path).read_bytes()
    doc = json.loads(raw)
    problems = []
    days = [date.fromisoformat(d) for d in doc["days"]]
    if len(days) != DAYS or any(b - a != timedelta(days=1) for a, b in zip(days, days[1:])):
        problems.append(f"days are not {DAYS} consecutive dates: {doc['days']}")
    if doc["asOf"] != doc["days"][-1]:
        problems.append("asOf is not the last day")
    if (date.today() - days[-1]).days > 4:
        problems.append(f"asOf {doc['asOf']} is more than 4 days old")
    n = len(doc["trains"])
    if n < min_trains:
        problems.append(f"only {n} trains (need {min_trains})")
    per_day = [sum(1 for t in doc["trains"].values() if t[2][i] not in (None, "?")) for i in range(len(days))]
    if (good_days := sum(1 for c in per_day if c >= min_day_runs)) < min_good_days:
        problems.append(
            f"only {good_days} days with {min_day_runs}+ measured runs (need {min_good_days}): {per_day}"
        )
    calls = doc.pop("calls", {})
    if len(encode(doc).encode()) > max_bytes or len(raw) > 2_000_000:
        problems.append(f"file exceeds {max_bytes} bytes for endpoints or 2 MB overall")
    if calls.keys() != doc["trains"].keys() or any(len(row) != DAYS for row in calls.values()):
        problems.append("missing stop histories")
    for unit, (_, _, cells) in doc["trains"].items():
        if len(cells) != len(days) or not re.match(r"^[A-Z]+ \S+$", unit):
            problems.append(f"bad record {unit}")
            break
    if previous and Path(previous).exists():
        try:
            old = json.loads(Path(previous).read_text(encoding="utf-8"))
            if old.get("asOf") and old["asOf"] > doc["asOf"]:
                problems.append(f"asOf went back from {old['asOf']} to {doc['asOf']}")
        except ValueError:
            pass
    print(f"last7: asOf {doc['asOf']}, {n} trains, measured runs per day {per_day}, {len(raw)} bytes")
    for p in problems:
        print(f"PROBLEM: {p}")
    return 1 if problems else 0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data-dir")
    ap.add_argument("--cache")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "data" / "last7.json"))
    ap.add_argument("--names")
    ap.add_argument("--snapshot-tz", default="UTC")
    ap.add_argument("--today")
    ap.add_argument("--check", metavar="FILE")
    ap.add_argument("--previous")
    args = ap.parse_args()
    if args.check:
        sys.exit(check(args.check, args.previous))
    snapshot_tz = timezone.utc if args.snapshot_tz.upper() == "UTC" else ZoneInfo(args.snapshot_tz)
    names, tmp = load_names(args.names), None
    if args.data_dir:
        files = local_files(args.data_dir)
    else:
        today = date.fromisoformat(args.today) if args.today else datetime.now(timezone.utc).date()
        folders = [today - timedelta(days=i) for i in range(DAYS + 2, -1, -1)]
        listing = list_remote(folders)
        log(
            f"raw files: {len(listing)} in {len(folders)} day folders, {sum(s for _, s in listing) / 1e9:.2f} GB"
        )
        cache = Path(args.cache) if args.cache else Path(tmp := tempfile.mkdtemp(prefix="gp-raw-"))
        files = [download(rel, size, cache) for rel, size in listing]
    files.sort(key=lambda p: (folder_day(p), p.name))
    if not files:
        sys.exit("no raw files")
    try:
        plan, fchg, snaps = extract(files, names, snapshot_tz)
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)
    days = complete_days(snaps, DAYS)
    if not days:
        sys.exit("no change snapshots in the raw files")
    missing = missing_hours(files, days[0], days[-1])
    log(
        f"days {days[0]}..{days[-1]} (newest snapshot {max(snaps):%Y-%m-%d %H:%M} Berlin); {len(missing)} plan hours missing; fetch runs at "
        + ", ".join(f"{r:%d %H:%M}" for r in fetch_runs(snaps))
    )
    runs = compute_runs(plan, fchg, days, missing)
    doc = build(runs, days, missing, max(snaps))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    text = encode(doc)
    out.write_text(text, encoding="utf-8")
    log(f"wrote {out}: {len(doc['trains'])} trains, {len(runs)} runs, {len(text.encode()) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
