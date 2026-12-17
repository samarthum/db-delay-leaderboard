import json, sys
o = sys.argv[1]
m = json.load(open(f"{o}/months.json"))
cur = {r["slug"] for r in json.load(open(f"{o}/routes-4000.json"))["routes"]}
rows = []
for t in (2500, 3000, 3500, 4000):
    if len(sys.argv) > 2 and sys.argv[2] == "0":
        print(f"::notice title=count {t}::pages at {t}: {len(json.load(open(f'{o}/routes-{t}.json'))['routes'])}")
for r in json.load(open(f"{o}/routes-2500.json"))["routes"]:
    if r["trips"] >= 6000:
        continue
    mm = m["pairs"].get(r["slug"], {}).get("months", {})
    rows.append(";".join([r["slug"], str(r["trips"]), "1" if r["slug"] in cur else "0"] + [str(mm.get(x, 0)) for x in m["window"]]))
chunks, cur_c = [], ""
for r in rows:
    if len(cur_c) + len(r) + 1 > 3800:
        chunks.append(cur_c); cur_c = ""
    cur_c += r + "\n"
chunks.append(cur_c)
part = int(sys.argv[2])
print(len(rows), "rows", len(chunks), "chunks", file=sys.stderr)
for i, c in enumerate(chunks):
    if i // 5 != part:
        continue
    print(f"::notice title=probe {i:02d}::" + c.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A"))
