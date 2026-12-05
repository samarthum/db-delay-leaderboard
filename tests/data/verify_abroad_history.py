#!/usr/bin/env python3
"""Independent recount of data/abroad-history.json from raw files (csv + dicts, no DuckDB)."""

import argparse, csv, gzip, json, sys
from datetime import datetime
from pathlib import Path

TYPES = {"ICE": "ICE", "EuroCity": "EC", "Intercity": "IC", "Eurocity Direct": "ECD", "Nightjet": "NJ"}
MON = {m: i + 1 for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}
BE_SITE = {
    "BRUSSEL-ZUID": "Bruxelles Midi",
    "BRUSSEL-NOORD": "Bruxelles Nord",
    "BRUSSEL-CENTRAAL": "Bruxelles Central",
    "LIEGE-GUILLEMINS": "Liège-Guillemins",
    "LEUVEN": "Leuven",
    "WELKENRAEDT": "Welkenraedt",
    "EUPEN": "Eupen",
    "VERVIERS-CENTRAL": "Verviers-Central",
    "ANTWERPEN-CENTRAAL": "Antwerpen Centraal",
    "MECHELEN": "Mechelen",
    "BRUSSELS AIRPORT - ZAVENTEM": "Brussels Airport",
}
CH_SITE = {"Zug": "Zug(CH)"}
r1 = lambda x: None if x is None else (0.0 if round(x, 1) == 0 else round(x, 1))


def fmt_cell(cc, n, arr, dep, has_arr, canc_pct, late, need):
    starts, a_ok, d_ok = has_arr * 2 < n, len(arr) >= need, len(dep) >= need
    return [
        cc,
        n,
        len(arr),
        r1(100.0 * sum(x >= late for x in arr) / len(arr)) if a_ok else None,
        r1(sum(arr) / len(arr)) if a_ok else None,
        len(dep) if starts else 0,
        r1(100.0 * sum(x >= late for x in dep) / len(dep)) if starts and d_ok else None,
        r1(sum(dep) / len(dep)) if starts and d_ok else None,
        canc_pct,
    ]


def recount_be(doc, cache, trains, lo, hi, late, need):
    acc = {}
    for m in doc["sources"].get("BE", {}).get("months", []):
        with open(cache / f"infrabel-{m}.csv", newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["RELATION"] != "ICE":
                    continue
                train, d = "ICE " + r["TRAIN_NO"], r["DATDEP"]
                if train not in trains or f"{d[5:9]}-{MON[d[2:5].upper()]:02d}" != m:
                    continue
                pa, pd = r["PLANNED_TIME_ARR"], r["PLANNED_TIME_DEP"]
                if pa and pd and pa == pd:
                    continue
                c = acc.setdefault(
                    (train, BE_SITE.get(r["PTCAR_LG_NM_NL"], r["PTCAR_LG_NM_NL"])),
                    {"n": 0, "arr": [], "dep": [], "has_arr": 0},
                )
                c["n"] += 1
                c["has_arr"] += bool(pa)
                for kind, planned, delay in (("arr", pa, r["DELAY_ARR"]), ("dep", pd, r["DELAY_DEP"])):
                    if not planned or not delay.strip():
                        continue
                    try:
                        mins = int(int(delay) / 60)
                    except ValueError:
                        continue
                    if lo <= mins <= hi:
                        c[kind].append(mins)
    return {
        k: fmt_cell("BE", c["n"], c["arr"], c["dep"], c["has_arr"], None, late, need) for k, c in acc.items()
    }


def parse_ch_ts(s):
    for fmt in ("%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M"):
        try:
            return datetime.strptime(s, fmt) if s else None
        except ValueError:
            continue
    return None


def recount_ch(doc, cache, trains, lo, hi, late, need):
    cells = {}
    for m in doc["sources"].get("CH", {}).get("months", []):
        path, de_runs = cache / f"ch-istdaten-{m}.csv.gz", set()
        with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f, delimiter=";"):
                if (
                    r["PRODUKT_ID"] == "Zug"
                    and f"{r['BETRIEBSTAG'][6:10]}-{r['BETRIEBSTAG'][3:5]}" == m
                    and (r["BPUIC"].startswith("80") or r["BPUIC"] == "8500090")
                ):
                    de_runs.add((r["BETRIEBSTAG"], r["FAHRT_BEZEICHNER"]))
        with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f, delimiter=";"):
                bday, bpuic = r["BETRIEBSTAG"], r["BPUIC"]
                if (
                    r["PRODUKT_ID"] != "Zug"
                    or f"{bday[6:10]}-{bday[3:5]}" != m
                    or (bday, r["FAHRT_BEZEICHNER"]) not in de_runs
                    or not bpuic.startswith("85")
                    or bpuic == "8500090"
                    or r["DURCHFAHRT_TF"] == "true"
                ):
                    continue
                vt, lid = r["VERKEHRSMITTEL_TEXT"] or r["LINIEN_TEXT"], r["LINIEN_ID"]
                train = (
                    f"{vt} {lid}"
                    if f"{vt} {lid}" in trains
                    else (f"ECE {lid}" if vt == "EC" and f"ECE {lid}" in trains else None)
                )
                if not train:
                    continue
                pa, pd, is_canc = (
                    parse_ch_ts(r["ANKUNFTSZEIT"]),
                    parse_ch_ts(r["ABFAHRTSZEIT"]),
                    r["FAELLT_AUS_TF"] == "true",
                )
                has_real = not is_canc and (
                    (
                        pa is not None
                        and r["AN_PROGNOSE_STATUS"] == "REAL"
                        and parse_ch_ts(r["AN_PROGNOSE"]) is not None
                    )
                    or (
                        pd is not None
                        and r["AB_PROGNOSE_STATUS"] == "REAL"
                        and parse_ch_ts(r["AB_PROGNOSE"]) is not None
                    )
                )
                order_key = (is_canc, not has_real, pa or pd or datetime.max, r["FAHRT_BEZEICHNER"])
                runs = cells.setdefault(
                    (train, CH_SITE.get(r["HALTESTELLEN_NAME"], r["HALTESTELLEN_NAME"])), {}
                )
                if bday not in runs or order_key < runs[bday][0]:
                    runs[bday] = (order_key, r, pa, pd)
    out = {}
    for k, runs in cells.items():
        rows, arr, dep, canc, has_arr = list(runs.values()), [], [], 0, 0
        for _, r, pa, pd in rows:
            is_canc = r["FAELLT_AUS_TF"] == "true"
            canc += is_canc
            has_arr += pa is not None
            for pt, st_col, pr_col, dst in (
                (pa, "AN_PROGNOSE_STATUS", "AN_PROGNOSE", arr),
                (pd, "AB_PROGNOSE_STATUS", "AB_PROGNOSE", dep),
            ):
                if (
                    not is_canc
                    and pt is not None
                    and r[st_col] == "REAL"
                    and (act := parse_ch_ts(r[pr_col])) is not None
                ):
                    if lo <= (mins := int((act - pt).total_seconds() / 60)) <= hi:
                        dst.append(mins)
        out[k] = fmt_cell("CH", len(rows), arr, dep, has_arr, r1(100.0 * canc / len(rows)), late, need)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True)
    ap.add_argument("--json", default="data/abroad-history.json")
    ap.add_argument("--stats", default="data/stats.json")
    ap.add_argument("--stops", default="data/stops.json")
    a = ap.parse_args()
    doc, stats, cache = (
        json.loads(Path(a.json).read_text()),
        json.loads(Path(a.stats).read_text()),
        Path(a.cache),
    )
    months = stats["window"]["months"]
    if doc["window"]["months"] != months:
        print(f"DIFF window {doc['window']['months']} vs stats {months}")
        sys.exit(1)
    lo, hi, late, need = (
        stats["params"]["clampMinMinutes"],
        stats["params"]["clampMaxMinutes"],
        doc["params"]["lateMinutes"],
        doc["params"]["minStopRuns"],
    )
    with open(sorted(cache.glob("rdt-stations-*.csv"))[-1], newline="", encoding="utf-8") as f:
        country = {r["code"]: r["country"] for r in csv.DictReader(f)}
    trains = {f"{t[0]} {t[1]}" for t in json.loads(Path(a.stops).read_text())["trains"]}
    nl_months, cells = doc["sources"]["NL"]["months"], {}
    if not set(nl_months) <= set(months):
        print(f"DIFF NL months {nl_months} outside the window {months}")
        sys.exit(1)
    for m in nl_months:
        with gzip.open(cache / f"rdt-services-{m}.csv.gz", "rt", encoding="utf-8", newline="") as f:
            german_runs = {
                r["Service:RDT-ID"] for r in csv.DictReader(f) if country.get(r["Stop:Station code"]) == "D"
            }
        with gzip.open(cache / f"rdt-services-{m}.csv.gz", "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r["Service:RDT-ID"] not in german_runs or not (t := TYPES.get(r["Service:Type"])):
                    continue
                name = f"{t} {r['Service:Train number']}"
                if (
                    name not in trains
                    or country.get(r["Stop:Station code"]) != "NL"
                    or r["Service:Date"][:7] != m
                ):
                    continue
                runs = cells.setdefault((name, r["Stop:Station name"]), {})
                sid = int(r["Stop:RDT-ID"])
                if r["Service:RDT-ID"] not in runs or sid < runs[r["Service:RDT-ID"]][0]:
                    runs[r["Service:RDT-ID"]] = (sid, r)
    expected = {}
    for (train, st), runs in cells.items():
        rows = [x[1] for x in runs.values()]

        def measured(kind):
            out = []
            for r in rows:
                if r[f"Stop:{kind} cancelled"] == "true" or not r[f"Stop:{kind} time"]:
                    continue
                try:
                    if lo <= (d := int(r[f"Stop:{kind} delay"])) <= hi:
                        out.append(d)
                except ValueError:
                    pass
            return out

        canc = sum(
            1
            for r in rows
            if r["Stop:Arrival cancelled"] == "true" or r["Stop:Departure cancelled"] == "true"
        )
        expected[(train, st)] = fmt_cell(
            "NL",
            len(rows),
            measured("Arrival"),
            measured("Departure"),
            sum(1 for r in rows if r["Stop:Arrival time"]),
            r1(100.0 * canc / len(rows)),
            late,
            need,
        )
    expected.update(recount_be(doc, cache, trains, lo, hi, late, need))
    expected.update(recount_ch(doc, cache, trains, lo, hi, late, need))
    got = {
        (t, s): v for t, sts in doc["trains"].items() for s, v in sts.items() if v[0] in ("NL", "BE", "CH")
    }
    diffs = 0
    for k in sorted(set(expected) | set(got)):
        e, g = expected.get(k), got.get(k)
        if e is None or g is None:
            print(f"DIFF {k}: {'missing in file' if g is None else 'not in the raw data'}")
            diffs += 1
        elif e != g:
            print(f"DIFF {k}: file {g} recount {e}")
            diffs += 1
    print(
        f"verify abroad history: {len(expected)} cells recounted (NL {len(nl_months)} months {nl_months[0]}..{nl_months[-1]}, BE {len(doc['sources'].get('BE', {}).get('months', []))} months, CH {len(doc['sources'].get('CH', {}).get('months', []))} months), {diffs} differences"
    )
    sys.exit(1 if diffs else 0)


if __name__ == "__main__":
    main()
