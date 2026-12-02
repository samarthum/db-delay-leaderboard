"""fused.py OUT YEAR MONTH THREADS FILE... : raw DB API parquet -> piebro-identical monthly release in one DuckDB session.
Stage 1 keeps only tag strings per stop snapshot; stage 2 dedups to the latest snapshot per id, then parses attributes
for survivors only and applies piebro's merge/transform SQL verbatim."""
import os, sys, json, time, duckdb, pyarrow as pa
from datetime import datetime
from pathlib import Path

PRE = "https://apis.deutschebahn.com/db-api-marketplace/apis/"
WORK = Path(os.environ.get("GP_WORK", Path.home() / "gp-selfbuild"))  # piebro clone, raw data, outputs (see README.md)
STATIONS = WORK / "piebro/config/eva_to_station_name.json"

def G(t, name):
    return f"CASE WHEN contains({t}, ' {name}=\"') THEN unesc(regexp_extract({t}, ' {name}=\"([^\"]*)\"', 1)) END"
def TS(e): return f"try_strptime({e}, '%y%m%d%H%M')::TIMESTAMP_NS"
def PATH(e): return f"CASE WHEN ({e}) IS NULL THEN NULL WHEN ({e}) = '' THEN []::VARCHAR[] ELSE string_split({e}, '|') END"
def ROOTATTR(t, name):  # root tag may use either quote style
    return (f"CASE WHEN regexp_matches({t}, '\\s{name}\\s*=\\s*\"') THEN unesc(regexp_extract({t}, '\\s{name}\\s*=\\s*\"([^\"]*)\"', 1)) "
            f"WHEN regexp_matches({t}, '\\s{name}\\s*=\\s*''') THEN unesc(regexp_extract({t}, '\\s{name}\\s*=\\s*''([^'']*)''', 1)) END")
# lxml decodes the five predefined XML entities; anything else (numeric refs, stray &) is rejected by the guard
ENT = "&(?:lt|gt|amp|quot|apos);"
STRICT = '^<(?:s|tl|ar|dp)(?: [\\w-]+="(?:[^"&]|' + ENT + ')*")*/?>$'
UNESC = ("CREATE MACRO unesc(v) AS CASE WHEN contains(v, '&') THEN replace(replace(replace(replace(replace(v, "
         "'&lt;', '<'), '&gt;', '>'), '&quot;', '\"'), '&apos;', ''''), '&amp;', '&') ELSE v END")

def stage1(files):
    tag = lambda n: f"nullif(regexp_extract(noref, '<{n}\\b[^>]*>'), '')"
    lst = ", ".join(f"'{f}'" for f in files)
    return f"""
    CREATE TEMP TABLE s1 AS
    WITH r AS (
      SELECT "timestamp"::TIMESTAMP_NS AS snapshot_timestamp, url, api_name = 'timetables/v1/fchg' AS is_fchg, response_data AS x
      FROM read_parquet([{lst}])
      WHERE status_code = '200' AND api_name IN ('timetables/v1/plan', 'timetables/v1/fchg')
        AND response_data IS NOT NULL AND response_data <> ''),
    b AS (
      SELECT snapshot_timestamp, is_fchg,
        split_part(CASE WHEN starts_with(url, '{PRE}' || CASE WHEN is_fchg THEN 'timetables/v1/fchg/' ELSE 'timetables/v1/plan/' END)
                        THEN substr(url, {len(PRE) + len('timetables/v1/plan/') + 1}) ELSE url END, '/', 1) AS eva,
        regexp_extract(x, '<timetable\\b([^>]*)>', 1) AS root,
        regexp_extract_all(x, '(?s)<s\\b[^>]*?(?:/>|>.*?</s>)') AS blocks FROM r),
    b2 AS (SELECT snapshot_timestamp, is_fchg, eva, {ROOTATTR("root", "station")} AS xml_station_name,
             regexp_matches(replace(replace(replace(replace(replace(root, '&lt;', ''), '&gt;', ''), '&amp;', ''), '&quot;', ''), '&apos;', ''), '&') AS badroot,
             unnest(blocks) AS blk FROM b),
    v AS (
      SELECT * EXCLUDE (blk), regexp_extract(blk, '^<s\\b[^>]*>') AS stag,
        CASE WHEN contains(blk, '<ref') THEN regexp_replace(blk, '(?s)<ref\\b[^>]*?/>|<ref\\b.*?</ref>', '', 'g') ELSE blk END AS noref,
        CASE WHEN contains(blk, '<ref') THEN nullif(regexp_extract(blk, '(?s)<ref\\b[^>]*>.*?(<tl\\b[^>]*>)', 1), '') END AS reftl FROM b2),
    t AS (SELECT * EXCLUDE (noref), {tag("tl")} AS tl, {tag("ar")} AS ar, {tag("dp")} AS dp FROM v),
    p AS (
      SELECT snapshot_timestamp, is_fchg, eva, xml_station_name, {G("stag", "id")} AS id,
        {G("tl","n")} AS train_number, {G("ar","l")} AS arrival_line_number, {G("dp","l")} AS departure_line_number,
        CASE WHEN {G("dp","ppth")} = '' THEN NULL ELSE split_part({G("dp","ppth")}, '|', -1) END AS departure_planned_destination,
        coalesce(contains(dp, ' ppth="'), false) AS has_departure_planned_path,
        {G("tl","c")} AS train_type, {TS(G("ar","pt"))} AS arrival_planned_time, {TS(G("dp","pt"))} AS departure_planned_time,
        CASE WHEN is_fchg THEN {G("tl","t")} END AS train_label_type,
        CASE WHEN is_fchg THEN {TS(G("ar","ct"))} END AS arrival_change_time, CASE WHEN is_fchg THEN {TS(G("dp","ct"))} END AS departure_change_time,
        CASE WHEN is_fchg THEN {TS(G("ar","clt"))} END AS arrival_cancellation_time, CASE WHEN is_fchg THEN {TS(G("dp","clt"))} END AS departure_cancellation_time,
        CASE WHEN is_fchg THEN {G("ar","ps")} END AS arrival_planned_status, CASE WHEN is_fchg THEN {G("dp","ps")} END AS departure_planned_status,
        CASE WHEN is_fchg THEN {G("ar","cs")} END AS arrival_change_status, CASE WHEN is_fchg THEN {G("dp","cs")} END AS departure_change_status,
        {G("reftl","c")} AS replaced_train_type, {G("reftl","n")} AS replaced_train_number, {G("reftl","t")} AS replaced_train_label_type,
        {G("reftl","o")} AS replaced_train_owner, {G("reftl","f")} AS replaced_train_filter_flags,
        (contains(ar, '=') OR contains(dp, '=') OR reftl IS NOT NULL) AS fchg_has_content,
        badroot OR NOT (regexp_full_match(stag, '{STRICT}') AND coalesce(regexp_full_match(tl, '{STRICT}'), true)
           AND coalesce(regexp_full_match(ar, '{STRICT}'), true) AND coalesce(regexp_full_match(dp, '{STRICT}'), true)
           AND coalesce(regexp_full_match(reftl, '{STRICT}'), true)) AS bad
      FROM t)
    SELECT * FROM p
    WHERE bad OR NOT is_fchg OR (
      -- piebro parse-level keep rule
      (fchg_has_content OR train_label_type IS NOT DISTINCT FROM 'e')
      -- piebro release-level filter
      AND (arrival_change_time IS NOT NULL OR departure_change_time IS NOT NULL
        OR arrival_cancellation_time IS NOT NULL OR departure_cancellation_time IS NOT NULL
        OR arrival_planned_status = 'a' OR departure_planned_status = 'a'
        OR arrival_change_status IS NOT NULL OR departure_change_status IS NOT NULL
        OR train_label_type = 'e' OR replaced_train_type IS NOT NULL OR replaced_train_number IS NOT NULL
        OR replaced_train_label_type IS NOT NULL OR replaced_train_owner IS NOT NULL OR replaced_train_filter_flags IS NOT NULL))"""

PLAN_COLS = ("id, eva, xml_station_name, train_number, arrival_line_number, departure_line_number, departure_planned_destination, "
             "has_departure_planned_path, train_type, arrival_planned_time, departure_planned_time")
FCHG_COLS = PLAN_COLS + (", train_label_type, arrival_change_time, departure_change_time, arrival_cancellation_time, "
             "departure_cancellation_time, arrival_planned_status, departure_planned_status, arrival_change_status, departure_change_status, "
             "replaced_train_type, replaced_train_number, replaced_train_label_type, replaced_train_owner, replaced_train_filter_flags")

def stage2(out, year, month):
    s = datetime(year, month, 1); e = datetime(year + 1, 1, 1) if month == 12 else datetime(year, month + 1, 1)
    return f"""
    COPY (
      WITH plan_deduped AS (
        SELECT d.*, st.station_name FROM (SELECT DISTINCT ON (id) {PLAN_COLS} FROM s1 WHERE NOT is_fchg ORDER BY id, snapshot_timestamp DESC) d
        LEFT JOIN st ON st.e = d.eva),
      fchg_deduped AS (
        SELECT d.*, st.station_name FROM (SELECT DISTINCT ON (id) {FCHG_COLS} FROM s1 WHERE is_fchg ORDER BY id, snapshot_timestamp DESC) d
        LEFT JOIN st ON st.e = d.eva),
      {MERGE}
      SELECT * FROM transformed
      WHERE time >= TIMESTAMP '{s:%Y-%m-%d %H:%M:%S}' AND time < TIMESTAMP '{e:%Y-%m-%d %H:%M:%S}'
    ) TO '{out}' (FORMAT PARQUET, COMPRESSION ZSTD, COMPRESSION_LEVEL 3)"""

# piebro's merged + transformed CTEs, copied verbatim from create_monthly_data_release.py
_src = (WORK / "piebro/scripts/create_monthly_data_release.py").read_text()
MERGE = _src[_src.index("merged AS ("):_src.index("SELECT * FROM transformed")].rstrip().rstrip(",").replace("{{", "{").replace("}}", "}")
MERGE = MERGE.replace("\\\\d", "\\d")

def argmax_dedup(cols, kind):
    """Latest snapshot per id (piebro: DISTINCT ON (id) ORDER BY id, snapshot_timestamp DESC), as a hash aggregate."""
    names = [x.strip() for x in cols.split(",") if x.strip() != "id"]
    return (f"SELECT id, unnest(w) FROM (SELECT id, arg_max({{{', '.join(f'{n}: {n}' for n in names)}}}, snapshot_timestamp) AS w "
            f"FROM s1 WHERE {kind} GROUP BY id)")

def build(out, year, month, threads, files, tmp=str(WORK / "duck-tmp"), buckets=4, mem="12GB"):
    t0 = time.time()
    c = duckdb.connect(config={"threads": threads, "temp_directory": tmp, "preserve_insertion_order": False, "memory_limit": mem})
    st = json.loads(STATIONS.read_text())
    c.execute(UNESC)
    c.register("st", pa.table({"e": list(st), "station_name": list(st.values())}))
    s1file = f"{tmp}/s1-{year}-{month:02d}.parquet"
    # stage 1 streams to disk, tagged with an id-hash bucket (dedup and plan/fchg merge are both keyed on id)
    q1 = stage1(files).replace("CREATE TEMP TABLE s1 AS", "COPY (SELECT *, hash(id) % " + str(buckets) + " AS bkt FROM (") + f")) TO '{s1file}' (FORMAT PARQUET)"
    c.execute(q1); t1 = time.time()
    n, bad = c.execute(f"SELECT count(*), count(*) FILTER (WHERE bad) FROM '{s1file}'").fetchone()
    if bad:
        for row in c.execute(f"SELECT is_fchg, eva, xml_station_name, id FROM '{s1file}' WHERE bad LIMIT 5").fetchall(): print("BAD", row)
        raise SystemExit(f"{bad} stop tags outside the supported format")
    q = stage2("X", year, month)
    body = q[q.index("COPY (") + 6:q.rindex(") TO 'X'")]
    body = body.replace(f"SELECT DISTINCT ON (id) {PLAN_COLS} FROM s1 WHERE NOT is_fchg ORDER BY id, snapshot_timestamp DESC", argmax_dedup(PLAN_COLS, "NOT is_fchg"))
    body = body.replace(f"SELECT DISTINCT ON (id) {FCHG_COLS} FROM s1 WHERE is_fchg ORDER BY id, snapshot_timestamp DESC", argmax_dedup(FCHG_COLS, "is_fchg"))
    assert body.count("arg_max(") == 2 and body.count("ORDER BY time\n") == 1
    body = body.replace("ORDER BY time\n", "\n")  # sorted once at the end instead of per bucket
    for k in range(buckets):
        c.execute(f"CREATE OR REPLACE VIEW s1 AS SELECT * EXCLUDE (bkt) FROM '{s1file}' WHERE bkt = {k}")
        c.execute(f"CREATE TABLE res AS {body}" if k == 0 else f"INSERT INTO res {body}")
    c.execute(f"COPY (SELECT * FROM res ORDER BY time) TO '{out}' (FORMAT PARQUET, COMPRESSION ZSTD, COMPRESSION_LEVEL 3)")
    Path(s1file).unlink(); t2 = time.time()
    print(f"stage1 {t1-t0:.1f}s ({n:_} stop snapshots), stage2 {t2-t1:.1f}s, total {t2-t0:.1f}s")

if __name__ == "__main__":
    build(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5:])
