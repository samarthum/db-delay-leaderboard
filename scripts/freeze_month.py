"""Freeze the latest finished month's report card into data/months/<YYYY-MM>.json.

Called by .github/workflows/monthly.yml after the sanity gate so published monthly report cards
stay permanent even after a newer month rolls into data/monthly.json.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
MIN_RUNS = 15


def build_month(target: str | None = None) -> dict:
    monthly = json.load(open(os.path.join(DATA, "monthly.json"), encoding="utf8"))
    ld_series = monthly["series"]["longDistance"]
    reg_series = monthly["series"]["regional"]
    if target is None:
        target = ld_series[-1]["month"]
    idx = next((i for i, x in enumerate(ld_series) if x["month"] == target), -1)
    if idx < 0:
        raise SystemExit(f"month {target!r} not in data/monthly.json")
    ld = ld_series[idx]
    prev = ld_series[idx - 1] if idx > 0 else None
    reg = next((x for x in reg_series if x["month"] == target), None)
    if reg is None:
        raise SystemExit(f"regional month {target!r} not in data/monthly.json")

    worse_months = sum(1 for x in ld_series if x["avgDelayMin"] > ld["avgDelayMin"])
    origins = json.load(open(os.path.join(DATA, "foreign-origins.json"), encoding="utf8"))

    trains = []
    sdir = os.path.join(DATA, "search")
    for fn in sorted(os.listdir(sdir)):
        if not (fn.startswith("s-") and fn.endswith(".json")):
            continue
        for r in json.load(open(os.path.join(sdir, fn), encoding="utf8")):
            if r[2] != 0:
                continue
            hit = next((x for x in (r[17] if len(r) > 17 and r[17] else []) if x[0] == target and x[1] >= MIN_RUNS), None)
            if hit is None:
                continue
            name = f"{r[0]} {r[1]}"
            slug = r[12] if isinstance(r[12], str) and r[12] else f"{r[0]}-{r[1]}".lower()
            origin = origins[name][0] if name in origins else r[9]
            trains.append({
                "name": name,
                "slug": slug,
                "origin": origin,
                "dest": r[10],
                "runs": hit[1],
                "avg": round(hit[2], 1),
            })

    worst = sorted(trains, key=lambda x: (-x["avg"], -x["runs"], x["name"]))[:10]
    best = sorted(trains, key=lambda x: (x["avg"], -x["runs"], x["name"]))[:5]
    return {
        "month": target,
        "generatedAt": monthly["generatedAt"],
        "windowMonths": len(ld_series),
        "worseMonths": worse_months,
        "longDistance": {
            "runs": ld["runs"],
            "measured": ld["measured"],
            "avgDelayMin": ld["avgDelayMin"],
            "medianDelayMin": ld["medianDelayMin"],
            "fullCancelPct": ld["fullCancelPct"],
        },
        "prevMonth": {
            "month": prev["month"],
            "avgDelayMin": prev["avgDelayMin"],
            "fullCancelPct": prev["fullCancelPct"],
        } if prev else None,
        "regional": {
            "runs": reg["runs"],
            "measured": reg["measured"],
            "avgDelayMin": reg["avgDelayMin"],
            "fullCancelPct": reg["fullCancelPct"],
        },
        "minTrainRuns": MIN_RUNS,
        "worstTrains": worst,
        "bestTrains": best,
    }


def main() -> None:
    target = sys.argv[1] if len(sys.argv) > 1 else None
    report = build_month(target)
    out_dir = os.path.join(DATA, "months")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f"{report['month']}.json")
    with open(out_path, "w", encoding="utf8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"froze {os.path.relpath(out_path, ROOT)}: avg={report['longDistance']['avgDelayMin']} worseMonths={report['worseMonths']} worst={report['worstTrains'][0]['name'] if report['worstTrains'] else '-'}")


if __name__ == "__main__":
    main()
