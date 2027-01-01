#!/usr/bin/env python3
"""Cross-border train delay history at stops abroad (NL, BE, CH open data)."""

import argparse, concurrent.futures, gzip, io, json, multiprocessing, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path
import duckdb

ROOT = Path(__file__).resolve().parent.parent
UA = "zugmonitor/1.0 (+https://zugmonitor.de)"
MIN_STOP_RUNS = 20
RDT = "https://opendata.rijdendetreinen.nl/public"
NL_TYPES = {"ICE": "ICE", "EuroCity": "EC", "Intercity": "IC", "Eurocity Direct": "ECD", "Nightjet": "NJ"}
INFRABEL = "https://opendata.infrabel.be/api/explore/v2.1/catalog/datasets/stiptheid-gegevens-maandelijksebestanden/records"
CH_ARCHIVE = "https://archive.opentransportdata.swiss/istdaten"
CH_TYPES = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "NJ", "EN", "FLX"}
CH_FAST_RE = re.compile(rb";(?:ICE|IC|EC|ECE|RJ|RJX|TGV|NJ|EN|FLX);")
CH_NAMES = {"Zug": "Zug(CH)"}
SOURCES = {
    "NL": {
        "name": "Rijden de Treinen",
        "url": "https://www.rijdendetreinen.nl/en/open-data",
        "licence": "CC BY 4.0",
    },
    "BE": {
        "name": "Infrabel",
        "url": "https://opendata.infrabel.be/explore/dataset/stiptheid-gegevens-maandelijksebestanden/",
        "licence": "CC0",
    },
    "CH": {
        "name": "opentransportdata.swiss",
        "url": "https://opentransportdata.swiss/en/terms-of-use/",
        "licence": "opentransportdata.swiss terms of use",
    },
}
BE_NAMES = {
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
MIN_TRAINS, MAX_LAG_MONTHS, MAX_BYTES = {"NL": 20, "BE": 4, "CH": 40}, 2, 150_000

log = lambda msg: print(msg, file=sys.stderr, flush=True)
sql_str = lambda s: "'" + str(s).replace("'", "''") + "'"


def fetch(url, dest, missing_ok=False):
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    for attempt in range(4):
        try:
            with (
                urllib.request.urlopen(
                    urllib.request.Request(url, headers={"User-Agent": UA}), timeout=600
                ) as r,
                open(tmp, "wb") as f,
            ):
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            tmp.rename(dest)
            log(f"downloaded {url} ({dest.stat().st_size / 1e6:.1f} MB)")
            return dest
        except urllib.error.HTTPError as e:
            if e.code == 404 and missing_ok:
                log(f"not published yet: {url}")
                return None
            log(f"retry {attempt + 1} {url}: {e}")
            time.sleep(10 * (attempt + 1))
        except Exception as e:
            log(f"retry {attempt + 1} {url}: {e}")
            time.sleep(10 * (attempt + 1))
    raise SystemExit(f"cannot download {url}")


def nl_stations(cache):
    cached = sorted(cache.glob("rdt-stations-*.csv"))
    try:
        with urllib.request.urlopen(
            urllib.request.Request(f"{RDT}/stations/", headers={"User-Agent": UA}), timeout=60
        ) as r:
            names = sorted(
                set(re.findall(r"stations-(\d{4}-\d{2})\.csv", r.read().decode("utf-8", "replace")))
            )
    except Exception as e:
        if not cached:
            raise
        log(f"station list: {e}; using {cached[-1].name}")
        return cached[-1]
    if not names:
        raise SystemExit("no RdT station list found")
    if cached and cached[-1].name >= f"rdt-stations-{names[-1]}.csv":
        return cached[-1]  # a cached list at least as new (the fixture test's own list: no network dependence)
    return fetch(f"{RDT}/stations/stations-{names[-1]}.csv", cache / f"rdt-stations-{names[-1]}.csv")


def agg_query(tbl, a_ok, d_ok, canc_expr, has_arr_expr, p):
    lo, hi, late = p["clampMinMinutes"], p["clampMaxMinutes"], p["lateMinutes"]
    ac, dc = f"{a_ok} and arr_d between {lo} and {hi}", f"{d_ok} and dep_d between {lo} and {hi}"
    return f"""select train, name, count(*) runs,
      count(*) filter (where {ac}) am, 100.0 * count(*) filter (where {ac} and arr_d >= {late}) / nullif(count(*) filter (where {ac}), 0) al, avg(arr_d) filter (where {ac}) aa,
      count(*) filter (where {dc}) dm, 100.0 * count(*) filter (where {dc} and dep_d >= {late}) / nullif(count(*) filter (where {dc}), 0) dl, avg(dep_d) filter (where {dc}) da,
      {canc_expr} canc, count(*) filter (where {has_arr_expr}) has_arr
    from {tbl} group by train, name order by train, name"""


def compute_nl(con, cache, window, wanted, p):
    got = [
        (m, fetch(f"{RDT}/services/services-{m}.csv.gz", cache / f"rdt-services-{m}.csv.gz", missing_ok=True))
        for m in window
    ]
    months, files = [m for m, f in got if f], [f for _, f in got if f]
    if not files:
        raise SystemExit("NL: no services file for the window")
    st, types = nl_stations(cache), ", ".join(f"({sql_str(k)}, {sql_str(v)})" for k, v in NL_TYPES.items())
    con.execute(
        f"create or replace table nlst as select code, country from read_csv({sql_str(str(st))}, header=true, all_varchar=true)"
    )
    con.execute("create or replace table want(name varchar)")
    con.executemany("insert into want values (?)", [(w,) for w in sorted(wanted)])
    src = "[" + ", ".join(sql_str(str(f)) for f in files) + "]"
    con.execute(f"""
    create or replace table nl as
    with raw as (
      select "Service:RDT-ID" run, "Service:Date" sdate, t.db || ' ' || "Service:Train number" train, "Stop:RDT-ID" sid,
        "Stop:Station code" code, "Stop:Station name" name, "Stop:Arrival time" arr_t, try_cast("Stop:Arrival delay" as integer) arr_d,
        "Stop:Arrival cancelled" = 'true' arr_c, "Stop:Departure time" dep_t, try_cast("Stop:Departure delay" as integer) dep_d, "Stop:Departure cancelled" = 'true' dep_c
      from read_csv({src}, header=true, all_varchar=true, compression='gzip') join (values {types}) t(rdt, db) on t.rdt = "Service:Type")
    select raw.* from raw join nlst using (code)
    where nlst.country = 'NL' and train in (select name from want)
      and strftime(cast(sdate as date), '%Y-%m') in (select unnest([{", ".join(sql_str(m) for m in months)}]))
      and run in (select r."Service:RDT-ID" from read_csv({src}, header=true, all_varchar=true, compression='gzip') r join nlst g on g.code = r."Stop:Station code" where g.country = 'D')
    qualify row_number() over (partition by run, name order by try_cast(sid as bigint)) = 1""")
    rows = con.execute(
        agg_query(
            "nl",
            "not coalesce(arr_c, false) and coalesce(arr_t, '') <> ''",
            "not coalesce(dep_c, false) and coalesce(dep_t, '') <> ''",
            "100.0 * avg((coalesce(arr_c, false) or coalesce(dep_c, false))::int)",
            "coalesce(arr_t, '') <> ''",
            p,
        )
    ).fetchall()
    log(
        f"NL: {con.execute('select count(*) from nl').fetchone()[0]} stop rows, {len(rows)} train-stops, months {months[0]}..{months[-1]}"
    )
    return months, rows


def be_files(cache, window):
    q = urllib.parse.urlencode({"limit": 100, "where": f'mois >= "{window[0]}" and mois <= "{window[-1]}"'})
    try:
        with urllib.request.urlopen(
            urllib.request.Request(f"{INFRABEL}?{q}", headers={"User-Agent": UA}), timeout=60
        ) as r:
            links = {x["mois"]: x["link_to_data"] for x in json.loads(r.read())["results"]}
    except Exception as e:
        cached = [(m, cache / f"infrabel-{m}.csv") for m in window if (cache / f"infrabel-{m}.csv").exists()]
        if not cached:
            raise
        log(f"BE file list: {e}; using {len(cached)} cached files")
        return cached
    out = []
    for m in window:
        if m in links and (f := fetch(links[m], cache / f"infrabel-{m}.csv", missing_ok=True)):
            out.append((m, f))
        elif m not in links:
            log(f"BE: {m} not published yet")
    return out


def compute_be(con, cache, window, wanted, p):
    got = be_files(cache, window)
    if not got:
        raise SystemExit("BE: no Infrabel file for the window")
    months, names, src = (
        [m for m, _ in got],
        ", ".join(f"({sql_str(k)}, {sql_str(v)})" for k, v in BE_NAMES.items()),
        "[" + ", ".join(sql_str(str(f)) for _, f in got) + "]",
    )
    con.execute("create or replace table bewant(name varchar)")
    con.executemany("insert into bewant values (?)", [(w,) for w in sorted(wanted)])
    con.execute(f"""
    create or replace table be as
    with raw as (
      select make_date(cast(substr(DATDEP, 6, 4) as integer), list_position(['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'], upper(substr(DATDEP, 3, 3))),
          cast(substr(DATDEP, 1, 2) as integer)) sdate, 'ICE ' || TRAIN_NO train, PTCAR_LG_NM_NL pt,
        nullif(PLANNED_TIME_ARR, '') pa, nullif(PLANNED_TIME_DEP, '') pd, try_cast(DELAY_ARR as integer) da_s, try_cast(DELAY_DEP as integer) dd_s
      from read_csv({src}, header=true, all_varchar=true) where RELATION = 'ICE')
    select sdate, train, coalesce(n.site, pt) name, pa, pd, trunc(da_s / 60.0)::integer arr_d, trunc(dd_s / 60.0)::integer dep_d
    from raw left join (values {names}) n(inf, site) on n.inf = pt
    where train in (select name from bewant) and strftime(sdate, '%Y-%m') in (select unnest([{", ".join(sql_str(m) for m in months)}])) and (pa is null or pd is null or pd <> pa)""")
    rows = con.execute(
        agg_query("be", "pa is not null", "pd is not null", "null", "pa is not null", p)
    ).fetchall()
    log(
        f"BE: {con.execute('select count(*) from be').fetchone()[0]} stop rows, {len(rows)} train-stops, months {months[0]}..{months[-1]}"
    )
    return months, rows


def ch_month_file(cache, month):
    dest = cache / f"ch-istdaten-{month}.csv.gz"
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    tmp_zip, tmp_gz = cache / f"ch-tmp-{month}.zip", dest.with_suffix(".gz.part")
    if fetch(f"{CH_ARCHIVE}/{month[:4]}/ist-daten-v2-{month}.zip", tmp_zip, missing_ok=True) is None:
        return None
    kept = 0
    try:
        with zipfile.ZipFile(tmp_zip) as zf, gzip.open(tmp_gz, "wb", compresslevel=6) as out:
            first_cols = None
            for info in sorted(zf.infolist(), key=lambda x: x.filename):
                if not info.filename.lower().endswith(".csv"):
                    continue
                with zf.open(info) as zraw:
                    raw = io.BufferedReader(zraw, 1 << 20)
                    header = raw.readline()
                    if not header:
                        continue
                    cols = header.decode("utf-8", "replace").rstrip("\r\n").split(";")
                    if first_cols is None:
                        first_cols = cols
                        out.write(header)
                        if not header.endswith(b"\n"):
                            out.write(b"\n")
                    elif cols != first_cols:
                        raise SystemExit(
                            f"CH {info.filename}: header columns changed ({cols} != {first_cols})"
                        )
                    try:
                        i_prod, i_vt, i_lt = (
                            cols.index("PRODUKT_ID"),
                            cols.index("VERKEHRSMITTEL_TEXT"),
                            cols.index("LINIEN_TEXT"),
                        )
                    except ValueError as e:
                        raise SystemExit(f"CH {info.filename}: unexpected columns {cols[:12]} ({e})")
                    need = max(i_prod, i_vt, i_lt) + 1
                    for line in raw:
                        if b";Zug;" not in line or not CH_FAST_RE.search(line):
                            continue
                        parts = line.split(b";", need)
                        if (
                            len(parts) >= need
                            and parts[i_prod] == b"Zug"
                            and (
                                parts[i_vt].decode("ascii", "ignore") in CH_TYPES
                                or parts[i_lt].decode("ascii", "ignore") in CH_TYPES
                            )
                        ):
                            out.write(line)
                            kept += 1
                            if not line.endswith(b"\n"):
                                out.write(b"\n")
        tmp_gz.rename(dest)
        log(
            f"CH {month}: extracted {kept} long-distance rows -> {dest.name} ({dest.stat().st_size / 1e6:.2f} MB)"
        )
        return dest
    finally:
        tmp_zip.unlink(missing_ok=True)
        tmp_gz.unlink(missing_ok=True)


def compute_ch(con, cache, window, wanted, p, workers=2):
    if workers > 1 and len(window) > 1:
        with concurrent.futures.ProcessPoolExecutor(
            max_workers=workers, mp_context=multiprocessing.get_context("spawn")
        ) as pool:
            got = [
                (m, fut.result()) for m, fut in [(m, pool.submit(ch_month_file, cache, m)) for m in window]
            ]
    else:
        got = [(m, ch_month_file(cache, m)) for m in window]
    months, files = [m for m, f in got if f], [f for _, f in got if f]
    if not files:
        raise SystemExit("CH: no Ist-Daten file for the window")
    con.execute("create or replace table chwant(name varchar)")
    con.executemany("insert into chwant values (?)", [(w,) for w in sorted(wanted)])
    names, src = (
        ", ".join(f"({sql_str(k)}, {sql_str(v)})" for k, v in CH_NAMES.items()),
        "[" + ", ".join(sql_str(str(f)) for f in files) + "]",
    )
    con.execute(f"""
    create or replace table ch_raw as
    select BETRIEBSTAG bday, FAHRT_BEZEICHNER fid, coalesce(nullif(VERKEHRSMITTEL_TEXT, ''), LINIEN_TEXT) vt,
      LINIEN_ID lid, BPUIC bpuic, HALTESTELLEN_NAME stname, FAELLT_AUS_TF = 'true' canc, DURCHFAHRT_TF = 'true' pass,
      coalesce(try_strptime(nullif(ANKUNFTSZEIT, ''), '%d.%m.%Y %H:%M'), try_strptime(nullif(ANKUNFTSZEIT, ''), '%d.%m.%Y %H:%M:%S')) pa,
      coalesce(try_strptime(nullif(AN_PROGNOSE, ''), '%d.%m.%Y %H:%M:%S'), try_strptime(nullif(AN_PROGNOSE, ''), '%d.%m.%Y %H:%M')) aa, AN_PROGNOSE_STATUS ast,
      coalesce(try_strptime(nullif(ABFAHRTSZEIT, ''), '%d.%m.%Y %H:%M'), try_strptime(nullif(ABFAHRTSZEIT, ''), '%d.%m.%Y %H:%M:%S')) pd,
      coalesce(try_strptime(nullif(AB_PROGNOSE, ''), '%d.%m.%Y %H:%M:%S'), try_strptime(nullif(AB_PROGNOSE, ''), '%d.%m.%Y %H:%M')) ad, AB_PROGNOSE_STATUS dst
    from read_csv({src}, header=true, delim=';', all_varchar=true, compression='gzip')
    where PRODUKT_ID = 'Zug' and substr(BETRIEBSTAG, 7, 4) || '-' || substr(BETRIEBSTAG, 4, 2) in (select unnest([{", ".join(sql_str(m) for m in months)}]))""")
    con.execute(f"""
    create or replace table ch as
    with de_runs as (select distinct bday, fid from ch_raw where starts_with(bpuic, '80') or bpuic = '8500090'),
    matched as (
      select r.bday, r.fid,
        case when (r.vt || ' ' || r.lid) in (select name from chwant) then r.vt || ' ' || r.lid
             when r.vt = 'EC' and ('ECE ' || r.lid) in (select name from chwant) then 'ECE ' || r.lid end train,
        coalesce(n.site, r.stname) name, r.canc, r.pa, r.pd,
        case when not r.canc and r.pa is not null and r.aa is not null and r.ast = 'REAL' then trunc((epoch(r.aa) - epoch(r.pa)) / 60.0)::integer end arr_d,
        case when not r.canc and r.pd is not null and r.ad is not null and r.dst = 'REAL' then trunc((epoch(r.ad) - epoch(r.pd)) / 60.0)::integer end dep_d
      from ch_raw r join de_runs d using (bday, fid) left join (values {names}) n(sbb, site) on n.sbb = r.stname
      where starts_with(r.bpuic, '85') and r.bpuic <> '8500090' and not r.pass)
    select * from matched where train is not null
    qualify row_number() over (partition by bday, train, name order by canc asc, (arr_d is null and dep_d is null) asc, coalesce(pa, pd), fid) = 1""")
    rows = con.execute(
        agg_query("ch", "true", "true", "100.0 * avg(canc::int)", "pa is not null", p)
    ).fetchall()
    log(
        f"CH: {con.execute('select count(*) from ch').fetchone()[0]} stop rows, {len(rows)} train-stops, months {months[0]}..{months[-1]}"
    )
    return months, rows


def cell(cc, runs, am, al, aa, dm, dl, da, canc, has_arr):
    ok_a, ok_d, starts = am >= MIN_STOP_RUNS, dm >= MIN_STOP_RUNS, has_arr * 2 < runs
    r1 = lambda x: None if x is None else (0.0 if round(x, 1) == 0 else round(x, 1))
    return [
        cc,
        runs,
        am,
        r1(al) if ok_a else None,
        r1(aa) if ok_a else None,
        dm if starts else 0,
        r1(dl) if starts and ok_d else None,
        r1(da) if starts and ok_d else None,
        None if canc is None else r1(canc),
    ]


def check(path, stats):
    doc, w, bad = json.loads(Path(path).read_text()), json.loads(Path(stats).read_text())["window"], []
    if doc["window"]["months"] != w["months"]:
        bad.append(f"window {doc['window']['months']} != site window {w['months']}")
    for cc, n in MIN_TRAINS.items():
        if (have := sum(1 for t in doc["trains"].values() if any(v[0] == cc for v in t.values()))) < n:
            bad.append(f"{cc}: {have} trains, need {n}")
        if cc not in doc["sources"]:
            bad.append(f"{cc}: no source block")
            continue
        got = doc["sources"][cc]["months"]
        if (
            not set(got) <= set(w["months"])
            or len(got) < len(w["months"]) - MAX_LAG_MONTHS
            or got != sorted(got)
        ):
            bad.append(f"{cc}: months {got} vs window {w['months']}")
    size = Path(path).stat().st_size
    if size > MAX_BYTES:
        bad.append(f"{size} bytes > {MAX_BYTES}")
    for b in bad:
        log("GATE " + b)
    log(
        f"abroad history: {len(doc['trains'])} trains, {sum(len(t) for t in doc['trains'].values())} stops, {size} bytes; {'OK' if not bad else 'FAILED'}"
    )
    return not bad


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--stats", default=str(ROOT / "data/stats.json"))
    ap.add_argument("--stops", default=str(ROOT / "data/stops.json"))
    ap.add_argument("--cache", required=True)
    ap.add_argument("--out", default=str(ROOT / "data/abroad-history.json"))
    ap.add_argument("--ch-workers", type=int, default=2)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    if a.check:
        sys.exit(0 if check(a.out, a.stats) else 1)
    stats = json.loads(Path(a.stats).read_text())
    w, p = stats["window"], stats["params"]
    wanted = {f"{t[0]} {t[1]}" for t in json.loads(Path(a.stops).read_text())["trains"]}
    con = duckdb.connect()
    con.execute("set memory_limit = '2GB'; set preserve_insertion_order = false")
    trains, used = {}, {}
    for cc, fn in (
        ("NL", compute_nl),
        ("BE", compute_be),
        ("CH", lambda *args: compute_ch(*args, workers=a.ch_workers)),
    ):
        used[cc], rows = fn(con, Path(a.cache), w["months"], wanted, p)
        for train, name, *vals in rows:
            trains.setdefault(train, {})[name] = cell(cc, *vals)
    doc = {
        "window": {k: w[k] for k in ("firstMonth", "lastMonth", "monthCount", "months")},
        "params": {
            "minStopRuns": MIN_STOP_RUNS,
            "lateMinutes": p["lateMinutes"],
            "clampMinMinutes": p["clampMinMinutes"],
            "clampMaxMinutes": p["clampMaxMinutes"],
        },
        "sources": {cc: {**s, "months": used[cc]} for cc, s in SOURCES.items() if cc in used},
        "trains": {k: dict(sorted(v.items())) for k, v in sorted(trains.items())},
    }
    Path(a.out).write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    log(f"wrote {a.out}: {len(trains)} trains, {sum(len(v) for v in trains.values())} stops abroad")


if __name__ == "__main__":
    main()
