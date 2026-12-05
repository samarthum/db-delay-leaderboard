"""Synthetic monthly Parquet files for testing scripts/monthly.py and tests/data/verify_monthly.py."""

import random, sys
from datetime import datetime, timedelta
from pathlib import Path
import pyarrow as pa, pyarrow.parquet as pq

CORRIDOR_A = ["Düsseldorf Hbf", "Köln Hbf", "Frankfurt (Main) Hbf", "Stuttgart Hbf", "Ulm Hbf", "München Hbf"]
HOPS_A = [24, 70, 80, 60, 75]
CORRIDOR_B, HOPS_B = ["Hamburg Hbf", "Hannover Hbf", "Berlin Hauptbahnhof"], [80, 100]
CORRIDOR_C, HOPS_C = ["Hannover Hbf", "Köln Hbf"], [160]
BERLIN_TIEF, DETOUR = 8098160, ["Uelzen", "Stendal Hbf"]
REGIONAL_STATIONS = [f"Halt {i:04d}" for i in range(1100)]
EVA = {
    **{
        name: 8000100 + i
        for i, name in enumerate(dict.fromkeys(CORRIDOR_A + CORRIDOR_B + CORRIDOR_C + DETOUR))
    },
    **{name: 8100000 + i for i, name in enumerate(REGIONAL_STATIONS)},
}
COLUMNS = [
    "id",
    "train_type",
    "train_number",
    "line_number",
    "train_line_station_num",
    "eva",
    "station_name",
    "final_destination_station",
    "arrival_planned_time",
    "arrival_change_time",
    "arrival_is_canceled",
    "departure_planned_time",
    "departure_change_time",
    "departure_is_canceled",
    "is_replacement_train",
]


def delay(rng):
    x = rng.random()
    return (
        rng.randint(0, 4)
        if x < 0.55
        else rng.randint(5, 14)
        if x < 0.8
        else rng.randint(15, 59)
        if x < 0.95
        else rng.randint(60, 180)
        if x < 0.995
        else rng.choice([-15, 700])
    )


def ride(
    rows,
    rng,
    trip,
    tt,
    num,
    line,
    names,
    hops,
    start,
    dest=None,
    reverse_seq=False,
    replacement=False,
    cancel_all=False,
    cancel_at=None,
    line2=None,
    num2=None,
    extra=(),
    dup=None,
):
    times, t = [], start
    for i in range(len(names)):
        times.append(t)
        if i < len(hops):
            t += timedelta(minutes=hops[i])
    stamp, late, n, first = start.strftime("%y%m%d%H%M"), 0, len(names), len(rows)
    for i, (name, t) in enumerate(zip(names, times)):
        seq = (n - i) if reverse_seq else (i + 1)
        late = delay(rng) if i == n - 1 else (max(late + rng.randint(-2, 3), 0) if i else 0)
        canc, arr, dep = (
            cancel_all or (cancel_at == i),
            (t if i > 0 else None),
            (t + timedelta(minutes=2) if i < n - 1 else None),
        )
        rows.append(
            {
                "id": f"{trip}-{stamp}-{seq}",
                "train_type": tt,
                "train_number": num2 if num2 and i >= n // 2 else num,
                "line_number": line2 if line2 and i >= n // 2 else line,
                "train_line_station_num": seq,
                "eva": str(EVA[name]),
                "station_name": name,
                "final_destination_station": dest or names[-1],
                "arrival_planned_time": arr,
                "arrival_change_time": arr + timedelta(minutes=late) if arr else None,
                "arrival_is_canceled": canc and arr is not None,
                "departure_planned_time": dep,
                "departure_change_time": dep + timedelta(minutes=max(late - 1, 0)) if dep else None,
                "departure_is_canceled": canc and dep is not None,
                "is_replacement_train": replacement,
            }
        )
    for name, minutes, seq in extra:
        t = start + timedelta(minutes=minutes)
        rows.append(
            {
                **rows[first],
                "id": f"{trip}-{stamp}-{seq}",
                "train_line_station_num": seq,
                "eva": str(EVA[name]),
                "station_name": name,
                "arrival_planned_time": t,
                "arrival_change_time": t + timedelta(minutes=3),
                "arrival_is_canceled": cancel_all,
                "departure_planned_time": t + timedelta(minutes=2),
                "departure_change_time": t + timedelta(minutes=5),
                "departure_is_canceled": cancel_all,
            }
        )
    if dup is not None:
        i, seq, later, eva = dup
        r = rows[first + i]
        shift = lambda x: x + timedelta(minutes=later) if x else None
        rows.append(
            {
                **r,
                "id": f"{trip}-{stamp}-{seq}",
                "train_line_station_num": seq,
                "eva": str(eva or r["eva"]),
                "arrival_change_time": shift(r["arrival_change_time"]),
                "departure_change_time": shift(r["departure_change_time"]),
            }
        )


def month_rows(month, rng):
    y, m = map(int, month.split("-"))
    first = datetime(y, m, 1)
    last = (first.replace(day=28) + timedelta(days=4)).replace(day=1)
    rows, trip, day = [], 7_000_000_000_000_000_000 + y * 100_000_000 + m * 1_000_000, first
    while day < last:
        for k in range(50):
            dep = day + timedelta(hours=4 + (k * 20) // 60, minutes=(10 + k * 20) % 60)
            for south in (True, False):
                num = str(501 + 2 * k if south else 500 + 2 * k)
                names = CORRIDOR_A if south else CORRIDOR_A[::-1]
                trip += 1
                ride(
                    rows,
                    rng,
                    trip,
                    "ICE",
                    num,
                    None,
                    names,
                    HOPS_A if south else HOPS_A[::-1],
                    dep,
                    dest="Amsterdam Centraal" if num == "500" else None,
                    reverse_seq=num == "517" and day.weekday() == 2,
                    cancel_all=rng.random() < 0.02,
                    cancel_at=(len(names) - 1) if rng.random() < 0.02 else None,
                )
        for k in range(50):
            dep = day + timedelta(hours=5 + (k * 18) // 60, minutes=(5 + k * 18) % 60)
            for east in (True, False):
                num = str(701 + 2 * k if east else 700 + 2 * k)
                wd = day.weekday()
                trip += 1
                extra = [("Uelzen", 40, 100), ("Stendal Hbf", 140, 101)] if num == "703" and wd == 0 else ()
                dup = (
                    (1, 100, 7, None)
                    if num == "702" and wd == 1
                    else (2, 100, 20, BERLIN_TIEF)
                    if num == "705" and wd == 3
                    else None
                )
                ride(
                    rows,
                    rng,
                    trip,
                    "IC" if k % 5 == 0 else "ICE",
                    num,
                    None,
                    CORRIDOR_B if east else CORRIDOR_B[::-1],
                    HOPS_B if east else HOPS_B[::-1],
                    dep,
                    cancel_all=rng.random() < 0.02,
                    extra=extra,
                    dup=dup,
                )
        # Corridor C: mostly ICE, every fifth train a FlixTrain, so the ICE+IC pool of types.json differs from the
        # long-distance total (a wrong pool would otherwise go unnoticed).
        for k in range(30):
            dep = day + timedelta(hours=6, minutes=7 + k * 29)
            for west in (True, False):
                trip += 1
                ride(
                    rows,
                    rng,
                    trip,
                    "FLX" if k % 5 == 0 else "ICE",
                    str(901 + 2 * k if west else 900 + 2 * k),
                    None,
                    CORRIDOR_C if west else CORRIDOR_C[::-1],
                    HOPS_C,
                    dep,
                    cancel_all=rng.random() < 0.03,
                )
        trip += 1
        ride(
            rows,
            rng,
            trip,
            "ICE",
            "99999",
            None,
            CORRIDOR_B,
            HOPS_B,
            day + timedelta(hours=12),
            replacement=True,
        )
        for ln in range(110):
            stations = REGIONAL_STATIONS[ln * 10 : (ln + 1) * 10]
            for k in range(12 if ln < 3 else 2):
                trip += 1
                change = ln == 3 and k == 0
                ride(
                    rows,
                    rng,
                    trip,
                    "RE",
                    str(10000 + ln * 100 + k),
                    f"RE{ln + 1}",
                    stations if k % 2 == 0 else stations[::-1],
                    [6] * 9,
                    day + timedelta(hours=6 + k, minutes=ln % 60),
                    line2="RE50" if change else None,
                    num2="99999" if change else None,
                )
        day += timedelta(days=1)
    return rows


def write_month(out_dir, month):
    rows = month_rows(month, random.Random(f"gp-fixture-{month}"))
    ts = pa.timestamp("us")
    schema = pa.schema(
        [
            ("id", pa.string()),
            ("train_type", pa.string()),
            ("train_number", pa.string()),
            ("line_number", pa.string()),
            ("train_line_station_num", pa.int64()),
            ("eva", pa.string()),
            ("station_name", pa.string()),
            ("final_destination_station", pa.string()),
            ("arrival_planned_time", ts),
            ("arrival_change_time", ts),
            ("arrival_is_canceled", pa.bool_()),
            ("departure_planned_time", ts),
            ("departure_change_time", ts),
            ("departure_is_canceled", pa.bool_()),
            ("is_replacement_train", pa.bool_()),
        ]
    )
    path = Path(out_dir) / f"data-{month}.parquet"
    pq.write_table(pa.table({c: [r[c] for r in rows] for c in COLUMNS}, schema=schema), path)
    return path, len(rows)


def write_stations_csv(out_dir):
    path = Path(out_dir) / "stations.csv"
    lines = ["id;name;db_id;latitude;longitude;is_main_station"] + [
        f"{i + 1};{name};{eva};{50 + (i % 100) / 50:.4f};{8 + (i // 100) / 10:.4f};t"
        for i, (name, eva) in enumerate(sorted(EVA.items(), key=lambda kv: kv[1]))
    ]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    write_stations_csv(out)
    for month in sys.argv[2:]:
        path, n = write_month(out, month)
        print(f"{path}: {n} rows")


if __name__ == "__main__":
    main()
