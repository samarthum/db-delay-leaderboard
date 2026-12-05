"""Map route-page stations to DB Timetables API station names and EVA numbers (data/live-stations.json)."""

import datetime, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV = Path(os.environ.get("DB_ENV_FILE") or ROOT / ".env.local")
BASE = "https://apis.deutschebahn.com/db-api-marketplace/apis/timetables/v1"
LONG = {"ICE", "IC", "EC", "ECE", "RJ", "RJX", "TGV", "FLX"}
PATTERN = {
    "Frankfurt Hbf": "Frankfurt(Main)Hbf",
    "Frankfurt Flughafen": "Frankfurt(M) Flughafen Fernbf",
    "Freiburg Hbf": "Freiburg(Breisgau) Hbf",
    "Halle Hbf": "Halle(Saale)Hbf",
    "Hamm Hbf": "Hamm(Westf)Hbf",
    "Köln Messe/Deutz": "Köln Messe",
    "Minden": "Minden(Westf)",
    "Münster Hbf": "Münster(Westf)Hbf",
    "Siegburg/Bonn": "Siegburg",
    "Singen (Hohentwiel)": "Singen(Hohentwiel)",
}
env = {
    m.group(1): m.group(2).strip("\"'")
    for line in ENV.read_text().splitlines()
    if (m := re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line))
}
HEAD = {
    "DB-Client-Id": env["DB_CLIENT_ID"],
    "DB-Api-Key": env["DB_API_KEY"],
    "Accept": "application/xml",
    "User-Agent": "zugmonitor.de",
}
norm = lambda s: re.sub(
    r"[^a-z0-9]", "", s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
)


def get(path: str) -> ET.Element:
    time.sleep(1.1)
    return ET.fromstring(
        urllib.request.urlopen(urllib.request.Request(BASE + path, headers=HEAD), timeout=30).read()
    )


def long_trains(eva: str) -> int:
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=1)))
    return sum(
        1
        for t in (now + datetime.timedelta(hours=h) for h in range(1, 3))
        for s in get(f"/plan/{eva}/{t:%y%m%d}/{t:%H}").findall("s")
        if (tl := s.find("tl")) is not None and tl.get("c") in LONG and s.find("dp") is not None
    )


def main() -> int:
    names = sorted(
        {
            x
            for r in json.loads((ROOT / "data/routes.json").read_text())["routes"]
            for x in (r["from"], r["to"])
        }
    )
    out, problems = {}, []
    for name in names:
        try:
            cands = [
                (s.get("name") or "", s.get("eva") or "")
                for s in get("/station/" + urllib.parse.quote(PATTERN.get(name, name))).findall("station")
            ]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            cands = []
        exact = [c for c in cands if norm(c[0]) in (norm(PATTERN.get(name, name)), norm(name))]
        if len(exact) != 1:
            problems.append((name, cands[:6]))
            print("AMBIGUOUS", name, cands[:6])
            continue
        out[name] = {"eva": exact[0][1], "name": exact[0][0]}
        print("ok", name, "->", exact[0])
    if problems:
        print(len(problems), "stations need a decision; nothing written")
        (ROOT / "data/live-stations.todo.json").write_text(json.dumps(problems, ensure_ascii=False, indent=1))
        return 1
    quiet = [name for name, v in out.items() if long_trains(v["eva"]) == 0]
    print("stations with no long-distance departure in the next two hours:", quiet)
    (ROOT / "data/live-stations.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
    print("wrote", len(out), "stations")
    return 0


if __name__ == "__main__":
    sys.exit(main())
