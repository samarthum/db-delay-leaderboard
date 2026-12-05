"""The monthly refresh end to end on synthetic months (tests/data/monthly_fixture.py): no network."""

import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT, PY = Path(__file__).resolve().parents[2], sys.executable
passed, failed = 0, 0


def ok(cond, msg):
    global passed, failed
    if cond:
        passed += 1
        print(f"ok   {msg}", flush=True)
    else:
        failed += 1
        print(f"FAIL {msg}", flush=True)


def run(*cmd, env=None):
    r = subprocess.run(
        [PY, *map(str, cmd)], cwd=ROOT, capture_output=True, text=True, env={**os.environ, **(env or {})}
    )
    return r.returncode, r.stdout + r.stderr


def ride_delays(pq_dir, months, units):
    import pyarrow.parquet as pq_

    rides = {}
    for m in months:
        for r in pq_.read_table(Path(pq_dir) / f"data-{m}.parquet").to_pylist():
            if (unit := f"{r['train_type']} {r['train_number']}") in units and not r["is_replacement_train"]:
                rides.setdefault((unit, r["id"].rsplit("-", 1)[0]), []).append(r)
    out = {u: ([], []) for u in units}
    measurable = lambda r: (
        not (r["arrival_is_canceled"] or r["departure_is_canceled"])
        and r["arrival_planned_time"]
        and r["arrival_change_time"]
    )
    for (unit, _), rs in rides.items():
        if (
            min(r["departure_planned_time"] or r["arrival_planned_time"] for r in rs).strftime("%Y-%m")
            not in months
        ):
            continue
        low = {}
        for r in rs:
            k = (r["station_name"], r["arrival_planned_time"], r["departure_planned_time"])
            low[k] = min(low.get(k, 10**9), r["train_line_station_num"])
        kept = [
            r
            for r in rs
            if low[(r["station_name"], r["arrival_planned_time"], r["departure_planned_time"])]
            == r["train_line_station_num"]
        ]
        for rule, rows_, key in (
            (0, kept, lambda r: (r["arrival_planned_time"], r["train_line_station_num"])),
            (1, rs, lambda r: r["train_line_station_num"]),
        ):
            if cand := [r for r in rows_ if measurable(r)]:
                r = max(cand, key=key)
                if (
                    -10
                    <= (
                        d := int((r["arrival_change_time"] - r["arrival_planned_time"]).total_seconds() // 60)
                    )
                    <= 600
                ):
                    out[unit][rule].append(d)
    return out


def edit(path, fn):
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    fn(doc)
    Path(path).write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def ice_only_pool(doc):
    """A planted error: the "ICE+IC" pool holds ICE alone, with ICE's own figures, so it agrees with its member list."""
    doc["groups"]["ICE+IC"] = {**json.loads(json.dumps(doc["types"]["ICE"])), "types": ["ICE"]}


def main():
    tmp = Path(tempfile.mkdtemp(prefix="gp-monthly-"))
    pq, pq4, old, new = tmp / "pq", tmp / "pq4", tmp / "old", tmp / "new"
    try:
        code, out = run(
            "tests/data/monthly_fixture.py", pq, "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"
        )
        assert code == 0, out
        pq4.mkdir()
        csv = pq / "stations.csv"
        for m in ("06", "07", "08", "09"):
            os.symlink(pq / f"data-2026-{m}.parquet", pq4 / f"data-2026-{m}.parquet")

        old.mkdir()
        code, out = run(
            "scripts/monthly.py", "run", "--data-dir", pq4, "--out-dir", old, "--stations-csv", csv
        )
        ok(code == 0, "pipeline on June-September" + ("" if code == 0 else "\n" + out[-3000:]))
        shutil.copytree(old, new)
        code, out = run(
            "scripts/monthly.py",
            "run",
            "--data-dir",
            pq,
            "--out-dir",
            new,
            "--stations-csv",
            csv,
            "--until",
            "2026-10",
        )
        ok(code == 0, "pipeline with October added" + ("" if code == 0 else "\n" + out[-3000:]))
        w = json.loads((new / "stats.json").read_text())["window"]
        ok(
            (w["firstMonth"], w["lastMonth"], w["monthCount"]) == ("2026-06", "2026-10", 5),
            f"window {w['firstMonth']}..{w['lastMonth']}",
        )
        (tmp / "capped").mkdir()
        code, out = run(
            "scripts/monthly.py",
            "run",
            "--data-dir",
            pq,
            "--out-dir",
            tmp / "capped",
            "--stations-csv",
            csv,
            "--until",
            "2026-09",
        )
        w = json.loads((tmp / "capped" / "stats.json").read_text())["window"]
        ok(
            code == 0 and w["lastMonth"] == "2026-09",
            f"--until 2026-09 leaves October out ({w['lastMonth']})",
        )

        listing = tmp / "listing.json"
        for published, today, stats, want in [
            (["2026-08", "2026-09", "2026-10"], "2026-11-02", old, "act=true"),
            (["2026-08", "2026-09"], "2026-11-02", old, "act=false"),
            (["2026-08", "2026-09", "2026-10"], "2026-11-05", new, "act=false"),
            (["2026-09", "2026-10", "2026-11"], "2026-12-03", old, "act=true"),
        ]:
            listing.write_text(json.dumps(published))
            code, out = run(
                "scripts/monthly.py",
                "plan",
                "--today",
                today,
                "--stats",
                stats / "stats.json",
                "--listing",
                listing,
            )
            ok(
                code == 0 and want in out,
                f"plan {today}, published up to {published[-1]}, window ends {json.loads((stats / 'stats.json').read_text())['window']['lastMonth']}: {want}",
            )
        listing.write_text(json.dumps(["2026-08", "2026-09", "2026-10"]))
        code, out = run(
            "scripts/monthly.py",
            "plan",
            "--today",
            "2026-11-02",
            "--stats",
            old / "stats.json",
            "--listing",
            listing,
            "--recompute",
        )
        ok(
            code == 0
            and all(x in out for x in ("act=true", "expect=recompute", "until=2026-09", "recompute=true")),
            "plan --recompute: acts on the committed window (until 2026-09) even with October out",
        )
        code, out = run(
            "scripts/monthly.py",
            "plan",
            "--today",
            "2026-11-02",
            "--stats",
            old / "stats.json",
            "--listing",
            listing,
        )
        ok("recompute=false" in out and "expect=advance" in out, "plan without --recompute: a normal refresh")

        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", new)
        ok(code == 0 and "All" in out, "gate passes the refresh" + ("" if code == 0 else "\n" + out[-3000:]))
        ok(
            "ok   types.json agrees with compensation.json on measured runs and the 60+ share for FLX, IC, ICE" in out
            and "ok   types.json: the one pool is ICE+IC = ICE and IC" in out
            and "types.json ICE+IC: runs" in out,
            "gate cross-checks types.json against compensation.json and prints its figures",
        )
        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", old)
        ok(code == 1 and "FAIL window end moved forward" in out, "gate refuses a window that did not move")
        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", old, "--expect", "same")
        ok(code == 0, "gate --expect same passes a recompute of the same window")
        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", old, "--expect", "recompute")
        ok(code == 0 and "runs per month unchanged" in out, "gate --expect recompute passes the same window")
        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", new, "--expect", "recompute")
        ok(
            code == 1 and "FAIL window unchanged" in out,
            "gate --expect recompute refuses a window that moved",
        )

        def mutated(label, fn, base=new):
            m = tmp / label
            if m.exists():
                shutil.rmtree(m)
            shutil.copytree(base, m)
            fn(m)
            return m

        m = mutated(
            "recompute-bad",
            lambda d: edit(
                d / "monthly.json",
                lambda doc: (
                    doc["series"]["longDistance"][0].__setitem__(
                        "runs", doc["series"]["longDistance"][0]["runs"] + 1
                    ),
                    doc["series"]["regional"][1].__setitem__(
                        "avgDelayMin", doc["series"]["regional"][1]["avgDelayMin"] + 2.5
                    ),
                ),
            ),
            base=old,
        )
        code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", m, "--expect", "recompute")
        ok(
            code == 1
            and "FAIL longDistance: runs per month unchanged" in out
            and "FAIL regional: monthly average moved" in out,
            "gate --expect recompute refuses a lost run and a month moving 2.5 min",
        )
        for label, fn, expect_s, msg in [
            (
                "nofield",
                lambda d: edit(d / "routes.json", lambda doc: [r.pop("late6") for r in doc["routes"]]),
                "routes.json: no field vanished",
                "gate refuses a vanished field (routes late6)",
            ),
            (
                "shortrec",
                lambda d: [
                    edit(p, lambda doc: [r.pop() for r in doc]) for p in (d / "search").glob("s-*.json")
                ],
                "FAIL search records keep all",
                "gate refuses search records that lost a position",
            ),
            (
                "fewroutes",
                lambda d: edit(
                    d / "routes.json",
                    lambda doc: doc.__setitem__("routes", doc["routes"][: len(doc["routes"]) // 2]),
                ),
                "FAIL route pages",
                "gate refuses half the route pages gone",
            ),
            (
                "typesum",
                lambda d: edit(
                    d / "types.json", lambda doc: doc["types"]["IC"].__setitem__("runs", doc["types"]["IC"]["runs"] - 1)
                ),
                "FAIL types.json: types add up",
                "gate refuses types.json types that do not add up to the long-distance runs",
            ),
            (
                "type60",
                lambda d: edit(
                    d / "types.json",
                    lambda doc: doc["types"]["IC"].__setitem__("late60Pct", doc["types"]["IC"]["late60Pct"] + 0.1),
                ),
                "FAIL types.json agrees with compensation.json",
                "gate refuses a types.json 60+ share that compensation.json does not reproduce",
            ),
            (
                "typepool",
                lambda d: edit(d / "types.json", ice_only_pool),
                "FAIL types.json: the one pool is ICE+IC",
                "gate refuses an ICE+IC pool that is not exactly ICE and IC (here ICE alone, self-consistent)",
            ),
            (
                "backward",
                lambda d: edit(
                    d / "routes.json",
                    lambda doc: doc["routes"][0]["list"][0].__setitem__(
                        3, (doc["routes"][0]["list"][0][2] - 60) % 1440
                    ),
                ),
                "FAIL route lists: 1 rows",
                "gate refuses a route row running the other way",
            ),
        ]:
            m = mutated(label, fn)
            code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", m)
            ok(code == 1 and expect_s in out, msg)

        def shift_month(month, runs=0, measured=0, avg=0.0):
            return lambda d: edit(
                d / "monthly.json",
                lambda doc: [
                    row.update(
                        runs=row["runs"] + runs,
                        measured=row["measured"] + measured,
                        avgDelayMin=round(row["avgDelayMin"] + avg, 1),
                    )
                    for rows in doc["series"].values()
                    for row in rows
                    if row["month"] == month
                ],
            )

        for label, fn, rc, expect_s, msg in [
            (
                "edge-small",
                shift_month("2026-09", runs=1, measured=3, avg=0.1),
                0,
                "ok   longDistance: 2026-09 (old window's last month) shifted",
                "gate accepts a tiny shift of the old window's last month",
            ),
            (
                "edge-big",
                shift_month("2026-09", avg=1.0),
                1,
                "FAIL longDistance: 2026-09 (old window's last month) shifted",
                "gate refuses the old window's last month moving 1 min",
            ),
            (
                "edge-runs",
                shift_month("2026-09", runs=400, measured=400),
                1,
                "FAIL longDistance: 2026-09 (old window's last month) shifted",
                "gate refuses the old window's last month gaining many runs",
            ),
            (
                "edge-earlier",
                shift_month("2026-08", avg=0.1),
                1,
                "FAIL longDistance: 3 months both windows hold are unchanged (differ: ['2026-08'])",
                "gate refuses any change to an earlier month",
            ),
        ]:
            code, out = run("scripts/monthly.py", "gate", "--old", old, "--new", mutated(label, fn))
            ok(code == rc and expect_s in out, msg)

        with_skipped = lambda month: (
            lambda d: [
                edit(
                    d / name,
                    lambda doc: doc["window"].__setitem__(
                        "skipped",
                        [
                            {
                                "month": month,
                                "reason": "partial month: 131 stations, need 1000",
                                "stations": 131,
                            }
                        ],
                    ),
                )
                for name in ("stats.json", "monthly.json")
            ]
        )
        code, out = run(
            "scripts/monthly.py",
            "gate",
            "--old",
            mutated("old-skipped", with_skipped("2026-05"), base=old),
            "--new",
            new,
        )
        ok(
            code == 0 and "stats.json: no field vanished" in out,
            "gate lets the note on a partial month go once that month left the published list",
        )
        code, out = run(
            "scripts/monthly.py",
            "gate",
            "--old",
            mutated("old-skipped", with_skipped("2026-08"), base=old),
            "--new",
            new,
        )
        ok(
            code == 1 and "FAIL stats.json: no field vanished" in out,
            "gate refuses the note going while its month is still published",
        )

        code, out = run("tests/data/verify_monthly.py", "--parquet", pq, "--data", new, "--sample", "1000")
        ok(
            code == 0 and "0 differences" in out.splitlines()[-1],
            "verify_monthly: new files agree with the Parquet" + ("" if code == 0 else "\n" + out[-3000:]),
        )
        ok("OK   types.json" in out, "verify_monthly checks types.json (per type and the ICE+IC pool)")
        types = json.loads((new / "types.json").read_text())
        ld = json.loads((new / "stats.json").read_text())["overall"]["longDistance"]
        ok(
            sorted(types["types"]) == ["FLX", "IC", "ICE"]
            and sum(v["runs"] for v in types["types"].values()) == ld["runs"]
            and types["groups"]["ICE+IC"]["types"] == ["ICE", "IC"]
            and types["groups"]["ICE+IC"]["measured"]
            == types["types"]["ICE"]["measured"] + types["types"]["IC"]["measured"]
            < ld["measuredRuns"],
            f"types.json: FLX, ICE and IC add up to the long-distance runs ({ld['runs']}); the ICE+IC pool is ICE and IC"
            " only, fewer than all measured runs",
        )
        ok(
            all(len(v["monthly"]) == 5 for v in types["types"].values()),
            "types.json: a 5-month series per type",
        )
        code, out = run(
            "tests/data/verify_monthly.py",
            "--parquet",
            pq,
            "--data",
            mutated(
                "types",
                lambda d: edit(
                    d / "types.json",
                    lambda doc: (
                        doc["types"]["IC"].__setitem__("avgDelayMin", doc["types"]["IC"]["avgDelayMin"] + 0.2),
                        doc["groups"]["ICE+IC"]["monthly"][2].__setitem__(
                            "runs", doc["groups"]["ICE+IC"]["monthly"][2]["runs"] - 1
                        ),
                    ),
                ),
            ),
        )
        ok(
            code == 1 and "DIFF types.json" in out and "IC avgDelayMin" in out and "ICE+IC 2026-08 runs" in out,
            "verify_monthly catches a type average and a pooled month count in types.json",
        )
        pool_v = mutated("typepool-v", lambda d: edit(d / "types.json", ice_only_pool))
        code, out = run("tests/data/verify_monthly.py", "--parquet", pq, "--data", pool_v)
        ok(
            code == 1
            and "DIFF types.json" in out
            and "groups: file {'ICE+IC': ['ICE']}" in out
            and "ICE+IC runs" not in out,
            "verify_monthly catches an ICE+IC pool that is ICE alone, though its figures match its own member list",
        )
        code, out = run("tests/data/verify_bins.py", env={"GP_PARQUET": str(pq), "GP_DATA": str(new)})
        ok(
            code == 0 and "differences 0" in out,
            "verify_bins: connection pairs agree" + ("" if code == 0 else "\n" + out[-2000:]),
        )
        code, out = run("scripts/check_headline.py", "--data-dir", pq, "--stats", new / "stats.json")
        ok(code == 0, "check_headline: headline agrees" + ("" if code == 0 else "\n" + out[-2000:]))
        code, out = run("tests/data/verify_monthly.py", "--parquet", pq, "--data", m)
        ok(
            code == 1 and "DIFF routes.json: no row runs the other way" in out,
            "verify_monthly catches a backward route row",
        )

        def tamper_search(d):
            done = set()
            for p in sorted((d / "search").glob("s-*.json")):

                def f(doc):
                    for r in doc:
                        if r[2] == 0 and r[17] and 0 not in done:
                            r[17][-1][2] = round(r[17][-1][2] + 0.2, 1)
                            done.add(0)
                        elif r[2] == 2 and r[17] and 2 not in done:
                            r[17][-1][1] += 1
                            done.add(2)

                edit(p, f)

        code, out = run(
            "tests/data/verify_monthly.py", "--parquet", pq, "--data", mutated("search", tamper_search)
        )
        ok(
            code == 1 and "DIFF search kind 0" in out and "DIFF search kind 2" in out,
            "verify_monthly catches a changed latest month (train and regional number)",
        )
        code, out = run(
            "tests/data/verify_monthly.py",
            "--parquet",
            pq,
            "--data",
            mutated(
                "trainpage",
                lambda d: edit(
                    sorted((d / "trains").glob("*.json"))[0],
                    lambda t: t["monthly"][-1].__setitem__("runs", t["monthly"][-1]["runs"] + 1),
                ),
            ),
        )
        ok(code == 1 and "DIFF trains/*.json" in out, "verify_monthly catches a train page's month count")

        rows517 = [
            (r["slug"], x[2], x[3])
            for r in json.loads((new / "routes.json").read_text())["routes"]
            for x in r["list"]
            if x[1] == "517"
        ]
        ok(
            rows517 and all((a - d) % 1440 <= 720 for _, d, a in rows517),
            f"ICE 517 listed only in its direction ({len(rows517)} rows)",
        )
        ok(
            not any(
                s.startswith(
                    ("ulm-hbf-k", "ulm-hbf-f", "stuttgart-hbf-f", "stuttgart-hbf-k", "frankfurt-hbf-k")
                )
                for s, _, _ in rows517
            ),
            "ICE 517 not on the reverse-direction routes (Ulm -> Köln, Frankfurt -> Köln ...)",
        )
        recent = [
            r
            for p in (new / "search").glob("s-*.json")
            for r in json.loads(p.read_text())
            if r[2] == 0 and r[0] == "ICE" and r[1] == "517"
        ]
        ok(
            recent and [m_[0] for m_ in recent[0][17]] == ["2026-08", "2026-09", "2026-10"],
            "search: ICE 517 has its last 3 months",
        )
        lines = [r for p in (new / "search").glob("s-*.json") for r in json.loads(p.read_text()) if r[2] == 1]
        ok(lines and all(len(r[17]) <= 1 for r in lines), "search: regional lines keep only the latest month")

        months = json.loads((new / "stats.json").read_text())["window"]["months"]
        units = ["ICE 703", "ICE 702", "ICE 705"]
        mine = ride_delays(pq, months, units)
        recs = {
            f"{r[0]} {r[1]}": r
            for p in (new / "search").glob("s-*.json")
            for r in json.loads(p.read_text())
            if r[2] == 0
        }
        for u in units:
            new_d, old_d = mine[u]
            avg_new, avg_old, rec = sum(new_d) / len(new_d), sum(old_d) / len(old_d), recs[u]
            ok(
                rec[4] == len(new_d) and abs(rec[5] - avg_new) <= 0.05,
                f"{u}: search record {rec[4]} runs, avg {rec[5]} = plain-Python rule {len(new_d)}, {avg_new:.2f}",
            )
            ok(abs(avg_old - avg_new) > 0.05, f"{u}: the stop-number rule would differ (avg {avg_old:.2f})")
        stops = json.loads((new / "stops.json").read_text())
        counts = {
            stops["stations"][x[0]]: x[3]
            for x in next(t for t in stops["trains"] if t[:2] == ["ICE", "702"])[2]
        }
        ok(
            counts.get("Hannover Hbf") == counts.get("Hamburg Hbf"),
            f"stops.json ICE 702: Hannover counted once per run {counts}",
        )
        old703 = mine["ICE 703"][1]
        m = mutated(
            "oldrule",
            lambda d: [
                edit(
                    p,
                    lambda doc: [
                        r.__setitem__(5, round(sum(old703) / len(old703), 1))
                        for r in doc
                        if r[2] == 0 and r[:2] == ["ICE", "703"]
                    ],
                )
                for p in sorted((d / "search").glob("s-*.json"))
            ],
        )
        code, out = run("tests/data/verify_monthly.py", "--parquet", pq, "--data", m)
        ok(
            code == 1 and "DIFF search kind 0" in out and "ICE 703 avg" in out,
            "verify_monthly catches ICE 703's average measured at its highest stop number (Stendal on Mondays)",
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"{passed} passed, {failed} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
