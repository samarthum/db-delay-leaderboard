"""Freeze the latest finished month's report card into data/months/<YYYY-MM>.json."""

import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA, MIN_RUNS = os.path.join(ROOT, "data"), 15


def build_month(target: str | None = None) -> dict:
    monthly = json.load(open(os.path.join(DATA, "monthly.json"), encoding="utf8"))
    ld_series, reg_series = monthly["series"]["longDistance"], monthly["series"]["regional"]
    target = target or ld_series[-1]["month"]
    idx = next((i for i, x in enumerate(ld_series) if x["month"] == target), -1)
    if idx < 0:
        raise SystemExit(f"month {target!r} not in data/monthly.json")
    ld, prev = ld_series[idx], (ld_series[idx - 1] if idx > 0 else None)
    reg = next((x for x in reg_series if x["month"] == target), None)
    if reg is None:
        raise SystemExit(f"regional month {target!r} not in data/monthly.json")
    origins = json.load(open(os.path.join(DATA, "foreign-origins.json"), encoding="utf8"))
    trains, sdir = [], os.path.join(DATA, "search")
    for fn in sorted(os.listdir(sdir)):
        if not (fn.startswith("s-") and fn.endswith(".json")):
            continue
        for r in json.load(open(os.path.join(sdir, fn), encoding="utf8")):
            if r[2] != 0:
                continue
            if (
                hit := next(
                    (
                        x
                        for x in (r[17] if len(r) > 17 and r[17] else [])
                        if x[0] == target and x[1] >= MIN_RUNS
                    ),
                    None,
                )
            ) is None:
                continue
            name = f"{r[0]} {r[1]}"
            trains.append(
                {
                    "name": name,
                    "slug": r[12] if isinstance(r[12], str) and r[12] else f"{r[0]}-{r[1]}".lower(),
                    "origin": origins[name][0] if name in origins else r[9],
                    "dest": r[10],
                    "runs": hit[1],
                    "avg": round(hit[2], 1),
                }
            )
    return {
        "month": target,
        "generatedAt": monthly["generatedAt"],
        "windowMonths": len(ld_series),
        "worseMonths": sum(1 for x in ld_series if x["avgDelayMin"] > ld["avgDelayMin"]),
        "longDistance": {
            k: ld[k] for k in ("runs", "measured", "avgDelayMin", "medianDelayMin", "fullCancelPct")
        },
        "prevMonth": {k: prev[k] for k in ("month", "avgDelayMin", "fullCancelPct")} if prev else None,
        "regional": {k: reg[k] for k in ("runs", "measured", "avgDelayMin", "fullCancelPct")},
        "minTrainRuns": MIN_RUNS,
        "worstTrains": sorted(trains, key=lambda x: (-x["avg"], -x["runs"], x["name"]))[:10],
        "bestTrains": sorted(trains, key=lambda x: (x["avg"], -x["runs"], x["name"]))[:5],
    }


def main() -> None:
    report = build_month(sys.argv[1] if len(sys.argv) > 1 else None)
    out_dir = os.path.join(DATA, "months")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"{report['month']}.json")
    with open(out_path, "w", encoding="utf8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(
        f"froze {os.path.relpath(out_path, ROOT)}: avg={report['longDistance']['avgDelayMin']} worseMonths={report['worseMonths']} worst={report['worstTrains'][0]['name'] if report['worstTrains'] else '-'}"
    )


if __name__ == "__main__":
    main()
