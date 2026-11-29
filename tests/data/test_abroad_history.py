#!/usr/bin/env python3
"""scripts/abroad_history.py and tests/data/verify_abroad_history.py on synthetic Rijden de Treinen files (no network).

  python tests/data/test_abroad_history.py

Builds two months of services files in RdT's own layout (ICE 121 Amsterdam -> Frankfurt with Dutch and German stops,
a cancelled stop, a delay outside the clamp, a missing delay, a month outside the window, a domestic Intercity, a train
the site does not know), runs the script and the verifier, checks figures by hand, then plants an error and expects
the verifier to catch it.
"""
import csv
import gzip
import importlib.util
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HEAD = ["Service:RDT-ID", "Service:Date", "Service:Type", "Service:Company", "Service:Train number", "Service:Completely cancelled",
        "Service:Partly cancelled", "Service:Maximum delay", "Stop:RDT-ID", "Stop:Station code", "Stop:Station name",
        "Stop:Arrival time", "Stop:Arrival delay", "Stop:Arrival cancelled", "Stop:Departure time", "Stop:Departure delay",
        "Stop:Departure cancelled", "Stop:Platform change", "Stop:Planned platform", "Stop:Actual platform"]
STATIONS = [("ASD", "Amsterdam Centraal", "NL"), ("UT", "Utrecht Centraal", "NL"), ("AH", "Arnhem Centraal", "NL"),
            ("OBH", "Oberhausen Hbf", "D"), ("HT", "'s-Hertogenbosch", "NL")]
NAME = {c: n for c, n, _ in STATIONS}
checks = 0
fails = 0


def ok(cond, msg):
    global checks, fails
    checks += 1
    if not cond:
        fails += 1
        print("FAIL", msg)


def run_rows(sid, date, typ, num, stops):
    """stops: [(code, arr time|'', arr delay|'', arr canc, dep time|'', dep delay|'', dep canc)]"""
    out = []
    for i, (code, at, ad, ac, dt, dd, dc) in enumerate(stops):
        out.append([sid, date, typ, "NS Int", num, "false", "false", "0", str(sid * 100 + i), code, NAME[code], at, ad,
                    ac, dt, dd, dc, "false", "", ""])
    return out


def main():
    tmp = Path(tempfile.mkdtemp(prefix="abroad-hist-"))
    cache = tmp / "cache"
    cache.mkdir()
    with open(cache / "rdt-stations-2023-09.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "code", "uic", "name_short", "name_medium", "name_long", "slug", "country", "type", "geo_lat", "geo_lng"])
        for i, (c, n, cc) in enumerate(STATIONS):
            w.writerow([i, c, "", n, n, n, n.lower(), cc, "x", 0, 0])
    months = ["2026-01", "2026-02"]
    rows = {m: [] for m in months + ["2025-12"]}
    sid = 1
    # ICE 121, 25 runs a month: Amsterdam departure delay = day % 4, Utrecht arrival delay = day (0..24) so 10 of 25
    # are 15+; Arnhem: day 3 cancelled, day 5 delay 700 (outside the clamp), day 7 no delay recorded.
    for m in months:
        for day in range(1, 26):
            date = f"{m}-{day:02d}"
            ah = ("AH", f"{date}T08:00:00+01:00", "700" if day == 5 else ("" if day == 7 else str(day % 6)), "true" if day == 3 else "false",
                  f"{date}T08:02:00+01:00", str(day % 6), "true" if day == 3 else "false")
            rows[m] += run_rows(sid, date, "ICE", "121", [
                ("ASD", "", "", "", f"{date}T06:00:00+01:00", str(day % 4), "false"),
                ("UT", f"{date}T06:25:00+01:00", str(day - 1), "false", f"{date}T06:28:00+01:00", str(day - 1), "false"),
                ah,
                ("OBH", f"{date}T09:00:00+01:00", "50", "false", f"{date}T09:02:00+01:00", "50", "false")])
            sid += 1
            # A domestic Intercity whose number DB also uses: never calls in Germany, so it must not count.
            rows[m] += run_rows(sid, date, "Intercity", "3000", [("UT", "", "", "", f"{date}T07:00:00+01:00", "9", "false"), ("HT", f"{date}T07:30:00+01:00", "99", "false", "", "", "")])
            sid += 1
            rows[m] += run_rows(sid, date, "ICE", "9999", [("ASD", "", "", "", f"{date}T06:00:00+01:00", "30", "false"), ("OBH", f"{date}T08:25:00+01:00", "30", "false", "", "", "")])
            sid += 1
    rows["2025-12"] += run_rows(sid, "2025-12-31", "ICE", "121", [("ASD", "", "", "", "2025-12-31T06:00:00+01:00", "99", "false"), ("UT", "2025-12-31T06:25:00+01:00", "99", "false", "", "", "")])
    for m, rs in rows.items():
        with gzip.open(cache / f"rdt-services-{m}.csv.gz", "wt", newline="") as f:
            w = csv.writer(f)
            w.writerow(HEAD)
            w.writerows(rs)
    # Belgium (Infrabel layout): ICE 10 Frankfurt -> Bruxelles Midi, 30 runs a month. Liège is a stop (planned wait),
    # Hergenrath a passing point (arrival = departure), Bruxelles Midi the end (no departure). Delays in seconds.
    be_head = ["DATDEP", "CIRC_TYP", "TRAIN_NO", "RELATION", "TRAIN_SERV", "OP1_COD", "THOP1_COD", "PTCAR_NO", "PTCAR_LG_NM_NL", "LINE_NO_DEP",
               "REAL_DATE_ARR", "REAL_TIME_ARR", "REAL_DATE_DEP", "REAL_TIME_DEP", "PLANNED_DATE_ARR", "PLANNED_TIME_ARR", "PLANNED_TIME_DEP",
               "PLANNED_DATE_DEP", "DELAY_ARR", "DELAY_DEP", "RELATION_DIRECTION", "LINE_NO_ARR"]
    mon = {"2026-01": "JAN2026", "2026-02": "FEB2026"}
    for m in months:
        with open(cache / f"infrabel-{m}.csv", "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(be_head)
            for day in range(1, 31 if m == "2026-01" else 29):
                d = f"{day:02d}{mon[m]}"
                common = [d, "1", "10", "ICE", "SNCB/NMBS", "=", "="]
                w.writerow(common + ["825", "HERGENRATH", "37", d, "", d, "", d, "16:28:00", "16:28:00", d, str(day * 60), str(day * 60), "ICE: FRANKFURT(MAIN) HBF -> BRUSSEL-ZUID", "37"])
                # Liège: arrival delay = day * 59 s (floor -> day - 1 min for day >= 1), 15+ from day 16 on
                w.writerow(common + ["726", "LIEGE-GUILLEMINS", "36", d, "", d, "", d, "16:50:00", "16:53:00", d, str(day * 59), str(day * 59), "", "36"])
                w.writerow(common + ["1", "BRUSSEL-ZUID", "", d, "", "", "", d, "17:45:00", "", "", "-30", "", "", ""])
                # an IC with a number DB also uses: not an ICE in Belgium, never counted
                w.writerow([d, "1", "121", "IC 01", "SNCB/NMBS", "=", "=", "1", "BRUSSEL-ZUID", "", d, "", "", "", d, "09:00:00", "", "", "600", "", "", ""])
    # Switzerland (opentransportdata.swiss Ist-Daten v2 layout): ECE 151 (labelled EC by SBB!) calling at Basel Bad Bf
    # (excluded from CH stops, marks run cross-border), Basel SBB (REAL), Zug (-> Zug(CH), day 2 cancelled, day 4 PROGNOSE),
    # and a domestic SBB IC 3000 without any German stop (must be excluded).
    ch_head = ["BETRIEBSTAG", "FAHRT_BEZEICHNER", "BETREIBER_ID", "BETREIBER_ABK", "BETREIBER_NAME", "PRODUKT_ID",
               "LINIEN_ID", "LINIEN_TEXT", "UMLAUF_ID", "VERKEHRSMITTEL_TEXT", "ZUSATZFAHRT_TF", "FAELLT_AUS_TF",
               "BPUIC", "HALTESTELLEN_NAME", "ANKUNFTSZEIT", "AN_PROGNOSE", "AN_PROGNOSE_STATUS",
               "ABFAHRTSZEIT", "AB_PROGNOSE", "AB_PROGNOSE_STATUS", "DURCHFAHRT_TF", "SLOID"]
    for m in months:
        y, mo = m.split("-")
        with gzip.open(cache / f"ch-istdaten-{m}.csv.gz", "wt", encoding="utf-8", newline="") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(ch_head)
            for day in range(1, 26):
                bd = f"{day:02d}.{mo}.{y}"
                fid = f"ch:1:151:{day}"
                # Basel Bad Bf (8500090) marks this as cross-border but is itself excluded from CH stops
                w.writerow([bd, fid, "85:11", "SBB", "SBB", "Zug", "151", "EC", "", "EC", "false", "false",
                            "8500090", "Basel Bad Bf", f"{bd} 08:00", f"{bd} 08:05:00", "PROGNOSE", f"{bd} 08:05", f"{bd} 08:10:00", "PROGNOSE", "false", ""])
                # Basel SBB: arrival delay = day minutes + 30 seconds -> truncated to `day` min (1..25; 11 of 25 >= 15)
                arr_h = 8 + (15 + day) // 60
                arr_m = (15 + day) % 60
                w.writerow([bd, fid, "85:11", "SBB", "SBB", "Zug", "151", "EC", "", "EC", "false", "false",
                            "8500010", "Basel SBB", f"{bd} 08:15", f"{bd} {arr_h:02d}:{arr_m:02d}:30", "REAL", f"{bd} 08:20", f"{bd} 08:22:00", "REAL", "false", ""])
                # Zug -> mapped to Zug(CH): day 2 cancelled, day 4 PROGNOSE (not REAL), others 5 min late
                is_c = "true" if day == 2 else "false"
                st_a = "PROGNOSE" if day == 4 else "REAL"
                w.writerow([bd, fid, "85:11", "SBB", "SBB", "Zug", "151", "EC", "", "EC", "false", is_c,
                            "8502204", "Zug", f"{bd} 09:30", f"{bd} 09:35:15", st_a, "", "", "", "false", ""])
                # Pass-through stop: must be skipped
                w.writerow([bd, fid, "85:11", "SBB", "SBB", "Zug", "151", "EC", "", "EC", "false", "false",
                            "8500218", "Olten", f"{bd} 08:45", f"{bd} 08:47:00", "REAL", f"{bd} 08:45", f"{bd} 08:47:00", "REAL", "true", ""])
                # Domestic SBB IC 3000 with no German stop: must not count
                w.writerow([bd, f"ch:1:3000:{day}", "85:11", "SBB", "SBB", "Zug", "3000", "IC", "", "IC", "false", "false",
                            "8503000", "Zürich HB", f"{bd} 10:00", f"{bd} 10:20:00", "REAL", "", "", "", "false", ""])
    stats = {"window": {"firstMonth": months[0], "lastMonth": months[-1], "monthCount": 2, "months": months},
             "params": {"clampMinMinutes": -10, "clampMaxMinutes": 600, "lateMinutes": 15}}
    (tmp / "stats.json").write_text(json.dumps(stats))
    (tmp / "stops.json").write_text(json.dumps({"trains": [["ICE", "121", []], ["IC", "3000", []], ["ICE", "10", []], ["ECE", "151", []]]}))
    out = tmp / "abroad-history.json"
    py = sys.executable
    r = subprocess.run([py, str(ROOT / "scripts/abroad_history.py"), "--stats", str(tmp / "stats.json"), "--stops", str(tmp / "stops.json"),
                        "--cache", str(cache), "--out", str(out)], capture_output=True, text=True)
    ok(r.returncode == 0, "script runs: " + r.stderr[-800:])
    doc = json.loads(out.read_text())
    t = doc["trains"].get("ICE 121", {})
    ok(set(t) == {"Amsterdam Centraal", "Utrecht Centraal", "Arnhem Centraal"}, f"Dutch stops only: {sorted(t)}")
    ok("ICE 9999" not in doc["trains"], "unknown train left out")
    ok("IC 3000" not in doc["trains"], "domestic run with a DB number left out")
    u = t.get("Utrecht Centraal")
    # 50 runs, delays 0..24 twice; 15+ = 15..24 -> 10 per month = 20 of 50 = 40%; mean 12.0; no departure figures there.
    ok(u == ["NL", 50, 50, 40.0, 12.0, 0, None, None, 0.0], f"Utrecht {u}")
    asd = t.get("Amsterdam Centraal")
    # starts there: no arrival; departure delays day % 4 over 1..25 twice: mean = (2*(1+2+3+0)*6 + 2*1)/50
    dep = [d % 4 for d in range(1, 26)] * 2
    ok(asd == ["NL", 50, 0, None, None, 50, 0.0, round(sum(dep) / 50, 1), 0.0], f"Amsterdam {asd}")
    ah = t.get("Arnhem Centraal")
    # 50 runs; 2 cancelled (day 3), 2 outside clamp (day 5), 2 without delay (day 7): 44 measured, all under 15 min.
    arr = [d % 6 for d in range(1, 26) if d not in (3, 5, 7)] * 2
    ok(ah == ["NL", 50, 44, 0.0, round(sum(arr) / 44, 1), 0, None, None, 4.0], f"Arnhem {ah}")
    ok(doc["sources"]["NL"]["months"] == months and doc["window"]["months"] == months, "window = site window")
    be = doc["trains"].get("ICE 10", {})
    ok(set(be) == {"Liège-Guillemins", "Bruxelles Midi"}, f"BE stops only (no passing point): {sorted(be)}")
    lg = [d * 59 // 60 for d in range(1, 31)] + [d * 59 // 60 for d in range(1, 29)]
    ok(be.get("Liège-Guillemins") == ["BE", 58, 58, round(100 * sum(x >= 15 for x in lg) / 58, 1), round(sum(lg) / 58, 1), 0, None, None, None],
       f"Liège {be.get('Liège-Guillemins')}")
    ok(be.get("Bruxelles Midi") == ["BE", 58, 58, 0.0, 0.0, 0, None, None, None], f"Bruxelles Midi (30 s early -> 0 min) {be.get('Bruxelles Midi')}")
    ok("BE" in doc["sources"] and doc["sources"]["BE"]["licence"] == "CC0", "Infrabel credited")
    ch = doc["trains"].get("ECE 151", {})
    ok(set(ch) == {"Basel SBB", "Zug(CH)"}, f"CH stops only (no Basel Bad Bf, no pass-through): {sorted(ch)}")
    # Basel SBB: 50 runs, delays 1..25 twice -> 11*2=22 >= 15 (44.0%), mean 13.0, 0% cancelled
    ok(ch.get("Basel SBB") == ["CH", 50, 50, 44.0, 13.0, 0, None, None, 0.0], f"Basel SBB {ch.get('Basel SBB')}")
    # Zug(CH): 50 runs, 2 cancelled (4.0%), 2 PROGNOSE (not REAL) -> 46 measured, all 5 min late
    ok(ch.get("Zug(CH)") == ["CH", 50, 46, 0.0, 5.0, 0, None, None, 4.0], f"Zug(CH) {ch.get('Zug(CH)')}")
    ok("CH" in doc["sources"] and "opentransportdata.swiss" in doc["sources"]["CH"]["name"], "opentransportdata.swiss credited")
    r = subprocess.run([py, str(ROOT / "tests/data/verify_abroad_history.py"), "--cache", str(cache), "--json", str(out), "--stats", str(tmp / "stats.json"), "--stops", str(tmp / "stops.json")],
                       capture_output=True, text=True)
    ok(r.returncode == 0 and "0 differences" in r.stdout, "verifier agrees: " + r.stdout[-500:])
    doc["trains"]["ICE 121"]["Utrecht Centraal"][3] = 41.0
    bad = tmp / "bad.json"
    bad.write_text(json.dumps(doc))
    r = subprocess.run([py, str(ROOT / "tests/data/verify_abroad_history.py"), "--cache", str(cache), "--json", str(bad), "--stats", str(tmp / "stats.json"), "--stops", str(tmp / "stops.json")],
                       capture_output=True, text=True)
    ok(r.returncode == 1 and "1 differences" in r.stdout, "planted error caught: " + r.stdout[-300:])
    # Directly exercise ch_month_file() on a real ZIP with two daily CSVs (CRLF, missing EOF newline on day 1, Bus row).
    spec = importlib.util.spec_from_file_location("abroad_history", ROOT / "scripts/abroad_history.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    zcache = tmp / "zcache"
    zcache.mkdir()
    hdr = ";".join(ch_head)
    day1 = (
        f"{hdr}\r\n"
        f"01.01.2026;f1;85:11;SBB;SBB;Bus;1;B1;;B;false;false;8503000;Zürich HB;;;;;;false;\r\n"
        f"01.01.2026;f2;85:11;SBB;SBB;Zug;151;EC;;EC;false;false;8500010;Basel SBB;01.01.2026 08:15;01.01.2026 08:20:00;REAL;;;;false;"
    )  # intentionally no trailing newline on day 1
    day2 = (
        f"{hdr}\n"
        f"02.01.2026;f3;85:11;SBB;SBB;Zug;151;EC;;EC;false;false;8500010;Basel SBB;02.01.2026 08:15;02.01.2026 08:16:00;REAL;;;;false;\n"
    )
    with zipfile.ZipFile(zcache / "ch-tmp-2026-01.zip", "w") as zf:
        zf.writestr("2026-01-01_IstDaten.csv", day1)
        zf.writestr("2026-01-02_IstDaten.csv", day2)
    gz = mod.ch_month_file(zcache, "2026-01")
    with gzip.open(gz, "rt", encoding="utf-8") as f:
        got_lines = [l.rstrip("\r\n") for l in f]
    ok(len(got_lines) == 3 and all(";Bus;" not in l for l in got_lines), f"ch_month_file zip filter + EOF newline: {len(got_lines)} lines")
    ok(not (zcache / "ch-tmp-2026-01.zip").exists(), "ch_month_file deletes temp zip after extract")
    print(f"abroad history: {checks - fails} of {checks} checks passed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
