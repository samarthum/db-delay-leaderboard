#!/usr/bin/env python3
"""Monthly history refresh: decide, run the pipeline, gate the result."""

import argparse, json, os, subprocess, sys, time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / "scripts"
OUTPUTS = [
    "stats.json",
    "monthly.json",
    "stations.json",
    "stops.json",
    "routes.json",
    "arrivals.json",
    "connections.json",
    "connection-pairs.json",
    "connections-daypart.json",
    "compensation.json",
    "types.json",
]
OUTPUT_DIRS = ["trains", "lines", "search"]
MAPS = {
    "arrivals.json": [("routes",), ("matched",)],
    "connection-pairs.json": [(), ("*", "s")],
    "connections-daypart.json": [(), ("*",), ("*", "*")],
    "compensation.json": [("routes",), ("types",), ("trains",)],
    "types.json": [("types",), ("groups",)],
    "search/index.json": [("shards",), ("types",)],
}
RECOMPUTE_MAX_AVG_MOVE, RECOMPUTE_MAX_MEASURED_MOVE = 2.0, 0.05
EDGE_MAX_SHARE_MOVE, EDGE_MAX_AVG_MOVE = 0.01, 0.5
SIZE_FACTOR = (0.7, 1.5)
SIZE_CAP = {
    "routes.json": 3e6,
    "arrivals.json": 30e6,
    "stops.json": 2e6,
    "connection-pairs.json": 7e6,
    "connections-daypart.json": 1e6,
    "connections.json": 5e5,
    "stations.json": 1e6,
    "compensation.json": 2e5,
    "types.json": 1e5,
    "search": 9e6,
}

log = lambda msg: print(msg, file=sys.stderr, flush=True)
load = lambda folder, name: (
    json.loads(p.read_text(encoding="utf-8")) if (p := Path(folder) / name).exists() else None
)


def month_add(month, n):
    y, m = map(int, month.split("-"))
    m += n
    return f"{y + (m - 1) // 12:04d}-{(m - 1) % 12 + 1:02d}"


def output(**kv):
    text = "\n".join(f"{k}={v}" for k, v in kv.items())
    print(text)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(text + "\n")


def summary(text):
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write(text + "\n")


def plan(args):
    today = date.fromisoformat(args.today) if args.today else datetime.now(timezone.utc).date()
    finished = (today.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    covered = json.loads(Path(args.stats).read_text())["window"]["lastMonth"]
    if args.listing:
        published = list(json.loads(Path(args.listing).read_text()))
    else:
        sys.path.insert(0, str(SCRIPTS))
        import compute  # noqa: E402

        published = [m for m, _, _ in compute.list_remote()]
    newest = published[-1] if published else None
    if args.recompute:
        log(f"recompute of the committed window (ends {covered}); newest published: {newest}")
        output(
            act="true", month=covered, covered=covered, expect="recompute", until=covered, recompute="true"
        )
        return
    if covered >= finished:
        act, why = False, f"data/stats.json already covers {finished} (window ends {covered})"
    elif finished not in published:
        act, why = False, f"{finished} is not published yet (newest published: {newest})"
    elif month_add(covered, 1) != finished:
        act, why = True, f"window ends {covered}, {finished} is published: MORE than one month to add"
    else:
        act, why = True, f"{finished} is published and data/stats.json ends {covered}"
    log(why)
    output(
        act=str(act).lower(),
        month=finished,
        covered=covered,
        expect="advance" if act else "recompute",
        until=finished if act else covered,
        recompute="false",
    )


def run(args):
    out, stats = Path(args.out_dir), str(Path(args.out_dir) / "stats.json")
    src = ["--cache-dir" if args.download else "--data-dir", args.data_dir]
    steps = [
        ["compute.py", *src, "--out-dir", str(out)]
        + (["--stations-csv", args.stations_csv] if args.stations_csv else [])
        + (["--until", args.until] if args.until else []),
        ["stops.py", "--data-dir", args.data_dir, "--stats", stats, "--out", str(out / "stops.json")],
        ["routes.py", "--data-dir", args.data_dir, "--stats", stats, "--out", str(out / "routes.json")]
        + (["--min-trips", str(args.min_trips)] if args.min_trips else []),
        ["arrivals.py", "--data-dir", args.data_dir, "--out-dir", str(out)],
        [
            "connections.py",
            "--data-dir",
            args.data_dir,
            "--stats",
            stats,
            "--out",
            str(out / "connections.json"),
        ],
        [
            "compensation.py",
            "--data-dir",
            args.data_dir,
            "--stats",
            stats,
            "--routes",
            str(out / "routes.json"),
            "--search",
            str(out / "search"),
            "--out",
            str(out / "compensation.json"),
        ],
    ]
    for step in steps:
        t0 = time.time()
        log(f"== {' '.join(step)}")
        if rc := subprocess.run([sys.executable, str(SCRIPTS / step[0]), *step[1:]], cwd=ROOT).returncode:
            sys.exit(f"{step[0]} failed ({rc})")
        log(f"== {step[0]} done in {time.time() - t0:.0f}s")


def shape(obj, path=(), maps=()):
    out = set()
    if isinstance(obj, dict):
        is_map = any(len(m) == len(path) and all(a == "*" or a == b for a, b in zip(m, path)) for m in maps)
        for k, v in obj.items():
            key = "*" if is_map else k
            out.add(path + (key,))
            out |= shape(v, path + (key,), maps)
    elif isinstance(obj, list):
        for v in obj:
            out |= shape(v, path + ("[]",), maps)
            if isinstance(v, list) and any(x is None or isinstance(x, (str, int, float, bool)) for x in v):
                out |= {path + ("[]", f"#{j}") for j in range(len(v))}
    return out


def gate(args):
    old, new, problems, notes = Path(args.old), Path(args.new), [], []
    check = lambda cond, msg: (notes if cond else problems).append(("ok   " if cond else "FAIL ") + msg)

    so, sn = load(old, "stats.json"), load(new, "stats.json")
    wo, wn = so["window"], sn["window"]
    months = wn["months"]
    check(
        all(month_add(a, 1) == b for a, b in zip(months, months[1:])),
        f"window months contiguous: {months[0]}..{months[-1]} ({len(months)})",
    )
    if args.expect == "advance":
        check(
            wn["lastMonth"] == month_add(wo["lastMonth"], 1),
            f"window end moved forward exactly one month: {wo['lastMonth']} -> {wn['lastMonth']}",
        )
        check(
            wn["firstMonth"] in (wo["firstMonth"], month_add(wo["firstMonth"], 1)),
            f"window start kept or moved one month: {wo['firstMonth']} -> {wn['firstMonth']}",
        )
        check(
            wn["monthCount"] in (wo["monthCount"], wo["monthCount"] + 1) and wn["monthCount"] <= 12,
            f"month count {wo['monthCount']} -> {wn['monthCount']}",
        )
    else:
        check(wn["months"] == wo["months"], f"window unchanged: {wo['firstMonth']}..{wo['lastMonth']}")

    w3 = {k: wn[k] for k in ("firstMonth", "lastMonth", "monthCount")}
    for name in ["monthly.json", "stops.json", "routes.json", "arrivals.json", "connections.json", "compensation.json", "types.json"]:
        doc = load(new, name)
        check(
            ({k: doc["window"][k] for k in w3} if doc and "window" in doc else None) == w3,
            f"{name} window = stats window",
        )
    idx = load(new, "search/index.json")
    check(idx and idx["window"] == w3, "search/index.json window = stats window")

    mo, mn = load(old, "monthly.json"), load(new, "monthly.json")
    bytes_o, bytes_n = (
        {p["month"]: p["bytes"] for p in wo.get("published", [])},
        {p["month"]: p["bytes"] for p in wn.get("published", [])},
    )
    for cat in mn["series"]:
        old_by = {m["month"]: m for m in mo["series"].get(cat, [])}
        same = [
            m
            for m in mn["series"][cat]
            if m["month"] in old_by and bytes_o.get(m["month"]) == bytes_n.get(m["month"])
        ]
        if args.expect == "recompute":
            runs_diff = [m["month"] for m in same if m["runs"] != old_by[m["month"]]["runs"]]
            check(
                not runs_diff and len(same) == len(mn["series"][cat]),
                f"{cat}: runs per month unchanged in all {len(same)} months"
                + (f" (differ: {runs_diff})" if runs_diff else ""),
            )
            big, big_m = max(
                (
                    (abs((m["avgDelayMin"] or 0) - (old_by[m["month"]]["avgDelayMin"] or 0)), m["month"])
                    for m in same
                ),
                default=(0, None),
            )
            mb, mb_m = max(
                (
                    (
                        abs(m["measured"] - old_by[m["month"]]["measured"])
                        / max(old_by[m["month"]]["measured"], 1),
                        m["month"],
                    )
                    for m in same
                ),
                default=(0, None),
            )
            check(
                big <= RECOMPUTE_MAX_AVG_MOVE,
                f"{cat}: monthly average moved at most {big:.1f} min ({big_m}); limit {RECOMPUTE_MAX_AVG_MOVE}",
            )
            check(
                mb <= RECOMPUTE_MAX_MEASURED_MOVE,
                f"{cat}: measured runs per month moved at most {100 * mb:.2f}% ({mb_m}); limit {100 * RECOMPUTE_MAX_MEASURED_MOVE:.0f}%",
            )
        else:
            edges = (
                {
                    wo["lastMonth"]: "old window's last month",
                    **(
                        {wn["firstMonth"]: "new window's first month"}
                        if wn["firstMonth"] != wo["firstMonth"]
                        else {}
                    ),
                }
                if args.expect == "advance"
                else {}
            )
            diff = [m["month"] for m in same if m != old_by[m["month"]]]
            other = [d for d in diff if d not in edges]
            check(
                not other,
                f"{cat}: {len(same) - len(diff)} months both windows hold are unchanged"
                + (f" (differ: {other})" if other else ""),
            )
            for edge in [d for d in diff if d in edges]:
                o, n = old_by[edge], next(m for m in same if m["month"] == edge)
                rm, mm, am = (
                    abs(n["runs"] - o["runs"]) / max(o["runs"], 1),
                    abs(n["measured"] - o["measured"]) / max(o["measured"], 1),
                    abs((n["avgDelayMin"] or 0) - (o["avgDelayMin"] or 0)),
                )
                check(
                    rm <= EDGE_MAX_SHARE_MOVE and mm <= EDGE_MAX_SHARE_MOVE and am <= EDGE_MAX_AVG_MOVE,
                    f"{cat}: {edge} ({edges[edge]}) shifted by runs crossing midnight: runs {o['runs']:,} -> {n['runs']:,}, measured {o['measured']:,} -> {n['measured']:,}, average {o['avgDelayMin']} -> {n['avgDelayMin']} min (limits {100 * EDGE_MAX_SHARE_MOVE:.0f}% and {EDGE_MAX_AVG_MOVE} min)",
                )
        runs = sorted(m["runs"] for m in mn["series"][cat][:-1]) or [mn["series"][cat][-1]["runs"]]
        med, last = runs[len(runs) // 2], mn["series"][cat][-1]
        check(
            0.75 * med <= last["runs"] <= 1.33 * med,
            f"{cat}: runs in {last['month']} {last['runs']:,} vs median month {med:,}",
        )
        share = last["measured"] / last["runs"] if last["runs"] else 0
        check(share >= 0.8, f"{cat}: {100 * share:.1f}% of {last['month']}'s runs measured")
        check(
            last["avgDelayMin"] is not None and -2 <= last["avgDelayMin"] <= 30,
            f"{cat}: average delay {last['month']} {last['avgDelayMin']} min",
        )

    def keep(label, old_set, new_set, max_lost, min_ratio=0.9):
        lost = old_set - new_set
        frac = len(lost) / max(len(old_set), 1)
        check(
            frac <= max_lost and len(new_set) >= min_ratio * len(old_set),
            f"{label}: {len(old_set):,} -> {len(new_set):,} ({len(lost):,} gone = {100 * frac:.1f}%, {len(new_set - old_set):,} new)"
            + (f" e.g. {sorted(lost)[:5]}" if lost and frac > max_lost else ""),
        )

    ro, rn = load(old, "routes.json"), load(new, "routes.json")
    keep("route pages", {r["slug"] for r in ro["routes"]}, {r["slug"] for r in rn["routes"]}, 0.10)
    back = [(r["slug"], x[0], x[1]) for r in rn["routes"] for x in r["list"] if (x[3] - x[2]) % 1440 > 720]
    check(
        not back,
        f"route lists: {len(back)} rows whose arrival is more than 12 h after departure"
        + (f" e.g. {back[:3]}" if back else ""),
    )
    old_trips = {r["slug"]: r["trips"] for r in ro["routes"]}
    if ratios := sorted(
        r["trips"] / old_trips[r["slug"]]
        for r in rn["routes"]
        if r["slug"] in old_trips and old_trips[r["slug"]]
    ):
        check(0.8 <= (med := ratios[len(ratios) // 2]) <= 1.3, f"route trips, median new/old {med:.3f}")
    for folder in ("trains", "lines"):
        keep(
            f"{folder} pages",
            {p.stem for p in (old / folder).glob("*.json")},
            {p.stem for p in (new / folder).glob("*.json")},
            0.6,
            0.8,
        )

    search_units = lambda folder: {
        (r[2], r[0], r[1], r[13] if len(r) > 13 else None): r
        for p in sorted((Path(folder) / "search").glob("s-*.json"))
        for r in json.loads(p.read_text(encoding="utf-8"))
    }
    uo, un = search_units(old), search_units(new)
    for kind, label in ((0, "search: trains"), (1, "search: lines"), (2, "search: regional train numbers")):
        keep(label, {k for k in uo if k[0] == kind}, {k for k in un if k[0] == kind}, 0.15, 0.85)
    trains = [r for k, r in un.items() if k[0] == 0]
    current = sum(1 for r in trains if len(r) > 17 and r[17] and r[17][-1][0] == wn["lastMonth"])
    check(all(len(r) > 17 for r in un.values()), "search: every record has its latest months (field 17)")
    check(
        current >= 0.5 * len(trains),
        f"search: {current:,} of {len(trains):,} trains have figures for {wn['lastMonth']}",
    )

    keep(
        "stops.json trains",
        {f"{t[0]} {t[1]}" for t in load(old, "stops.json")["trains"]},
        {f"{t[0]} {t[1]}" for t in load(new, "stops.json")["trains"]},
        0.15,
        0.85,
    )
    keep(
        "connections stations",
        {s["name"] for s in load(old, "connections.json")["stations"]},
        {s["name"] for s in load(new, "connections.json")["stations"]},
        0.10,
    )
    keep(
        "connection-pairs arriving trains",
        set(load(old, "connection-pairs.json")),
        set(load(new, "connection-pairs.json")),
        0.20,
        0.8,
    )
    keep(
        "stations.json",
        {s["name"] for s in load(old, "stations.json")["stations"]},
        {s["name"] for s in load(new, "stations.json")["stations"]},
        0.10,
    )
    comp = load(new, "compensation.json")
    check(set(comp["routes"]) == {r["slug"] for r in rn["routes"]}, "compensation.json routes = route pages")
    check(
        comp["monthly"][-1]["month"] == wn["lastMonth"],
        f"compensation.json monthly ends {comp['monthly'][-1]['month']}",
    )

    types = load(new, "types.json")
    ld_all = sn["overall"]["longDistance"]
    sums = (
        (sum(v["runs"] for v in types["types"].values()), sum(v["measured"] for v in types["types"].values()))
        if types
        else None
    )
    check(
        sums == (ld_all["runs"], ld_all["measuredRuns"]),
        f"types.json: types add up to the long-distance runs and measured runs {sums} = {(ld_all['runs'], ld_all['measuredRuns'])}",
    )
    check(
        bool(types) and all(len(v["monthly"]) == len(months) for v in [*types["types"].values(), *types["groups"].values()]),
        "types.json: a month series per type and group over the whole window",
    )
    # The FlixTrain page labels the one pool "ICE and IC": exactly those two types, whatever compute.py's TYPE_GROUPS says.
    groups = {g: sorted(v.get("types", [])) for g, v in (types or {}).get("groups", {}).items()}
    check(groups == {"ICE+IC": ["IC", "ICE"]}, f"types.json: the one pool is ICE+IC = ICE and IC ({groups})")
    # compensation.py counts the same runs with its own code: each type it lists (500+ measured runs) must have the
    # same measured runs and, to the rounding of types.json (one decimal), the same 60+ share.
    tt, ct = (types or {}).get("types", {}), comp.get("types", {})
    both = sorted(set(tt) & set(ct))
    off = [
        t
        for t in both
        if tt[t]["measured"] != ct[t]["measured"]
        or tt[t]["late60Pct"] is None
        or ct[t]["p60"] is None
        or abs(tt[t]["late60Pct"] - ct[t]["p60"]) > 0.0501
    ]
    check(
        bool(both) and not off,
        f"types.json agrees with compensation.json on measured runs and the 60+ share for {', '.join(both) or 'no type'}"
        + (f" (differ: {', '.join(off)})" if off else ""),
    )

    still_listed = {p["month"] for p in wn.get("published", [])}
    slid = all(s["month"] not in still_listed for s in wo.get("skipped", []))
    for name in OUTPUTS + ["search/index.json"]:
        a, b = load(old, name), load(new, name)
        if a is None:
            continue
        lost = shape(a, (), MAPS.get(name, [])) - shape(b, (), MAPS.get(name, []))
        if slid:
            lost = {p for p in lost if p[:3] != ("window", "skipped", "[]")}
        check(not lost, f"{name}: no field vanished" + (f" (gone: {sorted(lost)[:5]})" if lost else ""))
    for folder, label in (("trains", "train pages"), ("lines", "line pages")):
        so_ = set().union(
            *(shape(json.loads(p.read_text(encoding="utf-8"))) for p in (old / folder).glob("*.json"))
        )
        sn_ = set().union(
            *(shape(json.loads(p.read_text(encoding="utf-8"))) for p in (new / folder).glob("*.json"))
        )
        check(
            not (so_ - sn_),
            f"{label}: no field vanished" + (f" (gone: {sorted(so_ - sn_)[:5]})" if so_ - sn_ else ""),
        )
    old_len = max((len(r) for r in uo.values()), default=0)
    check(all(len(r) >= old_len for r in un.values()), f"search records keep all {old_len} positions")

    size = lambda folder, name: (
        sum(f.stat().st_size for f in p.glob("*.json"))
        if (p := Path(folder) / name).is_dir()
        else (p.stat().st_size if p.exists() else 0)
    )
    for name in OUTPUTS + ["search"]:
        a, b = size(old, name), size(new, name)
        lo, hi = SIZE_FACTOR
        check(
            (not a or lo * a <= b <= hi * a) and b <= SIZE_CAP.get(name, 2e7) and b > 0,
            f"size {name}: {a / 1e3:,.0f} kB -> {b / 1e3:,.0f} kB",
        )

    summary(
        f"### Monthly refresh: {wo['firstMonth']}..{wo['lastMonth']} -> {wn['firstMonth']}..{wn['lastMonth']}\n"
    )
    for line in notes + problems:
        summary(f"    {line}")
    diff_summary(old, new, ro, rn, so, sn)
    if problems:
        summary(f"\n{len(problems)} gate check(s) failed: not committing.")
        if os.environ.get("GITHUB_ACTIONS"):  # the failures on the run's page, not only in its log and summary
            for line in problems[:10]:
                print(f"::error title=gate::{line[5:]}".replace("\n", " "), flush=True)
        sys.exit(1)
    summary(f"\nAll {len(notes)} gate checks passed.")


def diff_summary(old, new, ro, rn, so, sn):
    out = ["", "#### What changes"]
    for cat in ("longDistance", "regional"):
        a, b = so["headline"]["categories"].get(cat), sn["headline"]["categories"].get(cat)
        if a and b:
            out.append(
                f"    headline {cat}: avg {a['avgDelayMin']} -> {b['avgDelayMin']} min, cancelled {a['fullCancelPct']} -> {b['fullCancelPct']}% (months {so['headline']['months'][0]}..{so['headline']['months'][-1]} -> {sn['headline']['months'][0]}..{sn['headline']['months'][-1]})"
            )
    ra, rb = {r["slug"]: r for r in ro["routes"]}, {r["slug"]: r for r in rn["routes"]}
    out.append(
        f"    route pages {len(ra)} -> {len(rb)}: gone {sorted(set(ra) - set(rb))[:8]}, new {sorted(set(rb) - set(ra))[:8]}"
    )
    moved = sorted(((rb[s]["avg"] - ra[s]["avg"], s) for s in set(ra) & set(rb)), key=lambda x: -abs(x[0]))[
        :5
    ]
    out.append(
        "    biggest route average moves: "
        + ", ".join(f"{s} {ra[s]['avg']} -> {rb[s]['avg']}" for _, s in moved)
    )
    out.append(
        f"    route list rows {sum(len(r['list']) for r in ra.values()):,} -> {sum(len(r['list']) for r in rb.values()):,}; league {ro['leagueSize']} -> {rn['leagueSize']}"
    )
    for folder in ("trains", "lines"):
        a, b = (
            {p.stem for p in (Path(old) / folder).glob("*.json")},
            {p.stem for p in (Path(new) / folder).glob("*.json")},
        )
        out.append(f"    {folder} pages {len(a)} -> {len(b)}: gone {sorted(a - b)}, new {sorted(b - a)}")
    tn = load(new, "types.json")
    if tn:
        # The figures of the FlixTrain hub, for a reader of the job summary (types.json is new in Dec 2026).
        for key, v in [*((t, tn["types"][t]) for t in ("FLX", "ICE", "IC") if t in tn["types"]), *tn["groups"].items()]:
            out.append(
                f"    types.json {key}: runs {v['runs']:,}, measured {v['measured']:,}, avg {v['avgDelayMin']} min, "
                f"15+ {v['latePct']}%, 60+ {v['late60Pct']}%, cancelled {v['fullCancelPct']}%"
            )
    for line in out:
        summary(line)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--today")
    p.add_argument("--stats", default=str(ROOT / "data" / "stats.json"))
    p.add_argument("--listing")
    p.add_argument("--recompute", action="store_true")
    p = sub.add_parser("run")
    p.add_argument("--data-dir", required=True)
    p.add_argument("--download", action="store_true")
    p.add_argument("--out-dir", default=str(ROOT / "data"))
    p.add_argument("--stations-csv")
    p.add_argument("--until")
    p.add_argument("--min-trips", type=int)
    p = sub.add_parser("gate")
    p.add_argument("--old", required=True)
    p.add_argument("--new", default=str(ROOT / "data"))
    p.add_argument("--expect", choices=["advance", "same", "recompute"], default="advance")
    args = ap.parse_args()
    {"plan": plan, "run": run, "gate": gate}[args.cmd](args)


if __name__ == "__main__":
    main()
