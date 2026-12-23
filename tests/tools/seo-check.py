"""SEO / answer-engine checks over a built out/ directory (no server needed)."""

import collections, html, json, os, re, sys

out, ALL, SITE = sys.argv[1], "--all" in sys.argv, "https://zugmonitor.de"
problems, notes = [], []
read = lambda p: open(os.path.join(out, p), encoding="utf8").read()
page_path = lambda u: os.path.join(u.strip("/"), "index.html") if u.strip("/") else "index.html"
one = lambda rx, s, flags=0: html.unescape(m.group(1)) if (m := re.search(rx, s, flags)) else None


def ld_blocks(s):
    blocks = []
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', s, re.S):
        try:
            blocks.append(json.loads(m.group(1)))
        except Exception as e:
            problems.append(f"invalid JSON-LD: {e}")
    return blocks


nodes = lambda blocks: (n for b in blocks for n in b.get("@graph", [b]))


def check_page(where, strict=True):
    s = read(page_path(where))
    title, desc, canon, robots = (
        one(r"<title>([^<]*)</title>", s),
        one(r'<meta name="description" content="([^"]*)"', s),
        one(r'<link rel="canonical" href="([^"]*)"', s),
        one(r'<meta name="robots" content="([^"]*)"', s),
    )
    h1s = re.findall(r"<h1[ >]", s)
    if not title:
        problems.append(f"{where}: no <title>")
    elif strict and len(title) > 75:
        notes.append(f"{where}: long title ({len(title)}): {title}")
    if not desc:
        problems.append(f"{where}: no meta description")
    elif strict and len(desc) > 200:
        notes.append(f"{where}: long description ({len(desc)})")
    if canon != SITE + where:
        problems.append(f"{where}: canonical {canon}")
    if len(h1s) != 1:
        problems.append(f"{where}: {len(h1s)} <h1>")
    if re.search(r"german punctuality|german-punctuality", s, re.I):
        problems.append(f"{where}: old brand")
    if m_main := re.search(r"<main\b[^>]*>(.*?)</main>", s, re.S):
        vis = re.sub(
            r"<[^>]+>", " ", re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", m_main.group(1), flags=re.S)
        )
        if bad_ph := re.search(r"\{[a-zA-Z0-9_]+\}", vis):
            problems.append(f"{where}: unfilled placeholder {bad_ph.group(0)}")
    langs = re.findall(r'<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"', s)
    if len({l for l, _ in langs}) < 3:
        problems.append(f"{where}: hreflang set {langs}")
    blocks = ld_blocks(s)
    if not blocks and robots is None:
        problems.append(f"{where}: no JSON-LD")
    for n in nodes(blocks):
        for key in ("url", "@id"):
            v = n.get(key)
            if (
                isinstance(v, str)
                and v.startswith("http")
                and not v.startswith(SITE)
                and "github" not in v
                and "creativecommons" not in v
            ):
                problems.append(f"{where}: JSON-LD {key} off-site {v}")
    return s, title, desc, robots, blocks


KEY = [
    "/",
    "/de/",
    "/ranking/",
    "/de/ranking/",
    "/routes/",
    "/de/strecken/",
    "/change/",
    "/de/umsteigen/",
    "/compensation/",
    "/de/entschaedigung/",
    "/recap/",
    "/de/rueckblick/",
    "/network/",
    "/de/netz/",
    "/method/",
    "/de/methode/",
    "/month/2026-10/",
    "/de/monat/2026-10/",
    "/station/muenchen-hbf/",
    "/de/bahnhof/muenchen-hbf/",
    "/route/hamburg-hbf-berlin-hbf/",
    "/de/strecke/hamburg-hbf-berlin-hbf/",
    "/train/ice-1541/",
    "/de/zug/ice-1541/",
    "/flixtrain/",
    "/de/flixtrain/",
]
for p in KEY:
    check_page(p)

s, *_ = check_page("/")
b = ld_blocks(s)
types = collections.Counter(n.get("@type") for n in nodes(b))
for need in ("Organization", "WebSite", "Dataset", "WebPage"):
    if types[need] != 1:
        problems.append(f"/: expected one {need}, got {types[need]}")
if (home_ld := [n for n in nodes(b) if n.get("@type") == "BreadcrumbList"]) and len(
    home_ld[0]["itemListElement"]
) != 1:
    problems.append("/: home breadcrumb should be one item")

for p, kind in (
    ("/method/", "FAQPage"),
    ("/de/methode/", "FAQPage"),
    ("/compensation/", "FAQPage"),
    ("/de/entschaedigung/", "FAQPage"),
    ("/ranking/", "CollectionPage"),
    ("/routes/", "CollectionPage"),
    ("/trains/", "CollectionPage"),
    ("/de/zuege/", "CollectionPage"),
    ("/months/", "CollectionPage"),
    ("/de/monate/", "CollectionPage"),
    ("/flixtrain/", "CollectionPage"),
    ("/de/flixtrain/", "CollectionPage"),
):
    ks = [n.get("@type") for n in nodes(ld_blocks(check_page(p)[0]))]
    if kind not in ks:
        problems.append(f"{p}: expected {kind}, got {ks}")

for p in (
    "/route/frankfurt-hbf-amsterdam-centraal/",
    "/de/strecke/frankfurt-hbf-amsterdam-centraal/",
    "/compensation/train-binding-lifted/",
    "/de/entschaedigung/zugbindung-aufgehoben/",
    "/compensation/deutschlandticket-delay/",
    "/de/entschaedigung/deutschlandticket-verspaetung/",
    "/compensation/hotel-taxi-missed-last-train/",
    "/de/entschaedigung/hotel-taxi-letzter-zug/",
    "/compensation/bahncard-100-season-ticket/",
    "/de/entschaedigung/bahncard-100-zeitkarte/",
):
    s_g = check_page(p)[0]
    if p.startswith(("/compensation/", "/de/entschaedigung/")) and "FAQPage" not in [
        n.get("@type") for n in nodes(ld_blocks(s_g))
    ]:
        problems.append(f"{p}: expected FAQPage")

s = check_page("/method/")[0]
qs = [q["name"] for q in [n for n in nodes(ld_blocks(s)) if n.get("@type") == "FAQPage"][0]["mainEntity"]]
visible = [
    html.unescape(re.sub(r"<[^>]+>", "", v)) for v in re.findall(r"<summary[^>]*><span>(.*?)</span>", s)
]
if qs != visible:
    problems.append(f"/method/: FAQ questions differ from visible ones: {set(qs) ^ set(visible)}")

bc = [
    n
    for n in nodes(ld_blocks(check_page("/route/hamburg-hbf-berlin-hbf/")[0]))
    if n.get("@type") == "BreadcrumbList"
][0]
if [i["name"] for i in bc["itemListElement"]][:3] != ["Zugmonitor", "Rankings", "Routes, ranked"]:
    problems.append(f"route breadcrumb: {[i['name'] for i in bc['itemListElement']]}")

for p, rx in (
    ("/train/ice-1541/", r"^ICE 1541 live today – Check delays and platforms · Zugmonitor$"),
    ("/train/ice-558/", r"^ICE 558 delays: live today, \d+ min avg · Zugmonitor$"),
    (
        "/route/hamburg-hbf-berlin-hbf/",
        r"^Hamburg → Berlin train delays: live today, \d+ min avg · Zugmonitor$",
    ),
    ("/de/zug/ice-1541/", r"^ICE 1541 heute live – Verspätung und Gleis prüfen · Zugmonitor$"),
    ("/de/zug/ice-558/", r"^ICE 558 Verspätung: heute live, Ø\u00a0\d+\u00a0Min\. · Zugmonitor$"),
    (
        "/de/strecke/hamburg-hbf-berlin-hbf/",
        r"^Zug Hamburg → Berlin: Verspätung heute live, Ø\u00a0\d+\u00a0Min\. · Zugmonitor$",
    ),
):
    if not re.search(rx, check_page(p)[1] or ""):
        problems.append(f"{p}: unexpected title {check_page(p)[1]!r}")

_data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data")
_j = lambda f: json.load(open(os.path.join(_data, f), encoding="utf8"))
_ls, _lt, _rk, _routes = (
    _j("live-stations.json"),
    _j("live-trains.json"),
    _j("stats.json")["rankings"]["longDistance"],
    _j("routes.json")["routes"],
)
_recent = _j("service-plans.json")["trains"]
_lt.update(_recent)
_nolive = [f"/route/{r['slug']}/" for r in _routes if not (r["from"] in _ls and r["to"] in _ls)][:1] + [
    f"/train/{u['slug']}/" for u in _rk["minutes"] + _rk["percent"] if u["name"] not in _lt
][:1]
for _p in _nolive:
    _de = ("/de/strecke/" if _p.startswith("/route/") else "/de/zug/") + _p.split("/")[2] + "/"
    for _q, _rx in ((_p, r"\blive\b|\btoday\b"), (_de, r"\blive\b|\bheute\b")):
        if re.search(_rx, (_t := check_page(_q, strict=False)[1]) or "", re.I):
            problems.append(f"no-live page claims live: {_q} {_t!r}")

# FlixTrain: the hub's titles, and every FLX train page names the brand and sends riders to Flix, never to DB's claim.
for p, rx in (
    ("/flixtrain/", r"^FlixTrain delays: "),
    ("/de/flixtrain/", r"^FlixTrain Verspätung: "),
):
    if not re.search(rx, check_page(p)[1] or ""):
        problems.append(f"{p}: unexpected title {check_page(p)[1]!r}")
# Retired FLX trains (data/retired.json, noindex, out of the sitemap) keep only a name and a search box: not checked here.
_retired_file = os.path.join(os.path.dirname(os.path.abspath(out)), "data", "retired.json")
_retired = set(json.load(open(_retired_file, encoding="utf-8")).get("trains", {})) if os.path.exists(_retired_file) else set()
_flx = [d for d in sorted(os.listdir(os.path.join(out, "train"))) if d.startswith("flx-") and d not in _retired]
if not _flx:
    problems.append("no FLX train pages built")
for _d in _flx:
    for _fp in (f"/train/{_d}/", f"/de/zug/{_d}/"):
        _fs, _ft, *_ = check_page(_fp, strict=False)
        _main = (re.search(r"<main\b[^>]*>(.*?)</main>", _fs, re.S) or [None, ""])[1]
        if not (_ft or "").startswith("FlixTrain FLX "):
            problems.append(f"{_fp}: title lacks FlixTrain: {_ft!r}")
        if "FlixTrain FLX " not in (one(r"<h1[^>]*>(.*?)</h1>", _fs, re.S) or ""):
            problems.append(f"{_fp}: h1 lacks FlixTrain")
        if re.search(r'href="(/de/entschaedigung/|/compensation/)', _main) or "bahn.de" in _main:
            problems.append(f"{_fp}: links to DB's compensation")
        if ("/de/flixtrain/#compensation" if _fp.startswith("/de/") else '"/flixtrain/#compensation"') not in _main:
            problems.append(f"{_fp}: no link to the FlixTrain compensation fold")

line_dirs = [
    d for d in sorted(os.listdir(os.path.join(out, "line"))) if os.path.isdir(os.path.join(out, "line", d))
]
if " – " not in (lt := check_page(f"/line/{line_dirs[0]}/")[1] or ""):
    problems.append(f"line title lacks route: {lt}")

for p, og_rx in (
    ("/train/ice-1103/", r"/og/\d{4}-\d\d/home\.png$"),
    ("/de/zug/ice-1103/", r"/og/\d{4}-\d\d/de/home\.png$"),
):
    og = one(r'<meta property="og:image" content="([^"]*)"', check_page(p)[0])
    if not (og and re.search(og_rx, og)):
        problems.append(f"{p}: expected home OG image matching {og_rx}, got {og!r}")

_sdir, _checked_early, _checked_unranked = os.path.join(_data, "search"), False, False
_archive_trains = {f"{r[0]} {r[1]}" for file in os.listdir(_sdir) if file.startswith("s-") and file.endswith(".json")
                   for r in _j("search/" + file) if r[2] == 0}
for _fn in sorted(os.listdir(_sdir)):
    if not (_fn.startswith("s-") and _fn.endswith(".json")):
        continue
    for _r in json.load(open(os.path.join(_sdir, _fn), encoding="utf8")):
        if _r[2] != 0:
            continue
        _slug = _r[12] or f"{_r[0]}-{_r[1]}".lower()
        if not _checked_early and _r[5] < 0:
            for _ep in (f"/train/{_slug}/", f"/de/zug/{_slug}/"):
                if re.search(r"-\d", (_ed := check_page(_ep, strict=False)[2]) or ""):
                    problems.append(f"{_ep}: negative number in description {_ed!r}")
            _checked_early = True
        if not _checked_unranked and not _r[12] and f"{_r[0]} {_r[1]}" not in _lt:
            for _ep, _rx in (
                (f"/train/{_slug}/", r"\blive\b|\btoday\b"),
                (f"/de/zug/{_slug}/", r"\blive\b|\bheute\b"),
            ):
                if re.search(_rx, (_et := check_page(_ep, strict=False)[1]) or "", re.I):
                    problems.append(f"no-live unranked train claims live: {_ep} {_et!r}")
            _checked_unranked = True
        if _checked_early and _checked_unranked:
            break
    if _checked_early and _checked_unranked:
        break

for p, og_path, port_path in (
    ("/month/2026-10/", "/og/months/2026-10/month.png", "/og/months/2026-10/month-portrait.png"),
    ("/de/monat/2026-10/", "/og/months/2026-10/de/month.png", "/og/months/2026-10/de/month-portrait.png"),
):
    if (og_m := one(r'<meta property="og:image" content="([^"]*)"', check_page(p)[0])) != SITE + og_path:
        problems.append(f"{p}: expected og:image {SITE + og_path}, got {og_m!r}")
    for img_p in (og_path, port_path):
        if not os.path.exists(os.path.join(out, img_p.lstrip("/"))):
            problems.append(f"{p}: missing image file {img_p}")

_no_long = {"Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"}
_slugify = lambda s: re.sub(
    r"[^a-z0-9]+", "-", s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
).strip("-")
for _sn in sorted({x for r in _routes for x in (r["from"], r["to"])}):
    if _sn not in _ls or _sn in _no_long:
        _sl = _slugify(_sn)
        for _sp, _rx in (
            (f"/station/{_sl}/", r"\blive\b|\btoday\b"),
            (f"/de/bahnhof/{_sl}/", r"\blive\b|\bheute\b"),
        ):
            _, _st, _sd, *_ = check_page(_sp, strict=False)
            if re.search(_rx, (_st or "") + " " + (_sd or ""), re.I):
                problems.append(f"no-live station claims live: {_sp} {_st!r} {_sd!r}")

if 'name="robots" content="noindex' not in read(page_path("/more/")):
    problems.append("/more/ is not noindex")

for f, must in (
    (
        "robots.txt",
        ["Sitemap: " + SITE + "/sitemap.xml", "User-Agent: GPTBot", "User-Agent: *", "Disallow: /api/"],
    ),
    ("llms.txt", ["# Zugmonitor", "## Pages", SITE + "/route/", "llms-full.txt", "/de/llms.txt"]),
    ("llms-full.txt", ["### Where does the data come from?", "## The 25 most delayed routes", "Licence"]),
    ("de/llms.txt", ["# Zugmonitor", "## Seiten", SITE + "/de/strecke/", "## Methodik"]),
):
    p = os.path.join(out, f)
    if not os.path.exists(p):
        problems.append(f"missing {f}")
        continue
    t = open(p, encoding="utf8").read()
    for m in must:
        if m not in t:
            problems.append(f"{f}: missing {m!r}")
    if re.search(r"\{[a-zA-Z0-9_]+\}", t):
        problems.append(f"{f}: unfilled placeholder")
    if "german-punctuality" in t.lower():
        problems.append(f"{f}: old brand")
    print(f"{f}: {len(t)} bytes")

for u in re.findall(
    r"\]\((https://zugmonitor\.de[^)\s]*)\)", read("llms.txt") + read("llms-full.txt") + read("de/llms.txt")
):
    path = u[len(SITE) :]
    if not os.path.exists(os.path.join(out, path.strip("/") if path.endswith(".txt") else page_path(path))):
        problems.append(f"llms link not built: {u}")

locs = re.findall(r"<loc>([^<]+)</loc>", read("sitemap.xml"))
if any(not l.startswith(SITE) for l in locs):
    problems.append("sitemap has off-site URL")
if any("/more/" in l or "/mehr/" in l for l in locs):
    problems.append("sitemap lists /more/")
print("sitemap URLs:", len(locs))

if ALL:
    for l in locs:
        try:
            path = l[len(SITE) :]
            s, title, desc, robots, blocks = check_page(path, strict=False)
            if ice := re.fullmatch(r"/(train|de/zug)/ice-(\d+)/", path):
                number = ice[2]
                live = f"ICE {number}" in _lt
                schedule_only = f"ICE {number}" in _recent and f"ICE {number}" not in _archive_trains
                today = schedule_only or (live and ((int(number) * 0x9E3779B1) & 0x80000000) == 0)
                term = "heute live" if ice[1] == "de/zug" else "live today"
                if title.startswith(f"ICE {number} {term}") != today or ("live" in title) != live:
                    problems.append(f"{path}: wrong live title group {title!r}")
                if today:
                    name = title.removesuffix(" · Zugmonitor")
                    graph = next((n for n in nodes(blocks) if n.get("@type") == "WebPage"), {})
                    if ("→" not in desc or "DB" not in desc or graph.get("description") != desc
                            or graph.get("name") != name or "noindex" in (robots or "")):
                        problems.append(f"{path}: incomplete or inconsistent train search metadata")
        except FileNotFoundError:
            problems.append(f"sitemap URL not built: {l[len(SITE) :]}")
    print("checked pages:", len(locs))

print("notes:", len(notes))
for x in notes[:15]:
    print("  note:", x)
print("problems:", len(problems))
for x in problems[:60]:
    print("  PROBLEM:", x)
sys.exit(1 if problems else 0)
