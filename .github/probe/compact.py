import json, sys
o = sys.argv[1]
m = json.load(open(f"{o}/months.json"))
cur = {r["slug"] for r in json.load(open(f"{o}/routes-4000.json"))["routes"]}
rows = []
for t in (2500, 3000, 3500, 4000):
    print(f"pages at {t}: {len(json.load(open(f'{o}/routes-{t}.json'))['routes'])}", file=sys.stderr)
for r in json.load(open(f"{o}/routes-2500.json"))["routes"]:
    if r["trips"] >= 6000:
        continue
    mm = m["pairs"].get(r["slug"], {}).get("months", {})
    rows.append(";".join([r["slug"], str(r["trips"]), "1" if r["slug"] in cur else "0"] + [str(mm.get(x, 0)) for x in m["window"]]))
text = "\n".join(rows)
chunks = [text[i:i + 6000] for i in range(0, len(text), 6000)]
print(len(rows), "rows", len(chunks), "chunks", file=sys.stderr)
for i, c in enumerate(chunks):
    print(f"::notice title=probe {i:02d}::" + c.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A"))
