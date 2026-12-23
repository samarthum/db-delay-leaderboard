"""Small synthetic service days. Also run verify_service_plans.py on the real archive."""
from contextlib import redirect_stdout
from datetime import date
from io import StringIO
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from service_plans import build, check

DAY = date(2026, 12, 21)
TRAIN = "ICE 999"


def trips(days=(17, 18, 19), dest="8000030", number=123):
    rows = []
    for day in days:
        start = f"2612{day}2300"
        ride = f"{number}-{start}"
        rows.extend([
            (ride, 1, TRAIN, "8000010", "Start", None, start, False, False),
            (ride, 2, TRAIN, "8000020", "Middle", f"2612{day}2320", f"2612{day}2323", False, False),
            (ride, 3, TRAIN, dest, "End " + dest, f"2612{day+1}0040", None, False, False),
        ])
    return rows


def trains(rows):
    return build(rows, DAY, set())["trains"]


class Timetables(unittest.TestCase):
    def test_complete(self):
        plan = trains(trips() * 2)[TRAIN]
        self.assertEqual(plan["date"], "2026-12-19")
        self.assertEqual(plan["calls"][-1][1], 1480)
        self.assertEqual(plan["variants"], [("8000010", 1380, "8000030", 1480, 56)])
        self.assertEqual(build(trips(), DAY, {TRAIN})["trains"], {})

    def test_missing_ambiguous_or_outside_window(self):
        rows = trips()
        self.assertFalse(trains(rows[:1] + rows[2:]))
        self.assertFalse(trains(rows + trips([18], number=789)))
        self.assertFalse(trains(trips([14, 17, 18, 22]) * 2))
        rows[1] = (*rows[1][:6], "2612172319", False, False)
        self.assertFalse(trains(rows))

    def test_one_way_and_hidden(self):
        for hidden, expected in [((True, False), (None, 1403)), ((False, True), (1400, None)),
                                 ((True, True), None)]:
            rows = trips()
            rows[-2] = (*rows[-2][:-2], *hidden)
            calls = trains(rows)[TRAIN]["calls"]
            self.assertEqual(calls[1][1:] if len(calls) == 3 else None, expected)

    def test_transition(self):
        # Even split follows the more recent corridor. A one-day diversion cannot take over.
        rows = trips([15, 16, 17]) + trips([18, 19, 20], "8000040") + trips([21], "8000050")
        plan = trains(rows)[TRAIN]
        self.assertEqual(plan["date"], "2026-12-20")
        self.assertEqual(plan["calls"][-1][0], "8000040")
        self.assertEqual(len(plan["variants"]), 2)

    def test_guard(self):
        sample = {"asOf": DAY.isoformat(), "stations": {},
                  "trains": dict.fromkeys(map(str, range(600)), trains(trips())[TRAIN])}
        previous = json.loads(json.dumps(sample))
        with redirect_stdout(StringIO()) as out:
            check(sample, previous)
        self.assertIn("0 primary timetable changes", out.getvalue())
        with self.assertRaises(ValueError):
            check({**sample, "asOf": "2026-12-20"}, previous)
        with self.assertRaises(ValueError):
            check({**sample, "trains": {}}, previous)


if __name__ == "__main__":
    unittest.main()
