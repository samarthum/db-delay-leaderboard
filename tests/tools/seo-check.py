"""SEO / answer-engine checks over a built out/ directory (no server needed).

Usage: python3 -I tests/tools/seo-check.py out [--all]   (after npm run build; no server needed)
Checks the key page types; --all checks every HTML page for the cheap invariants (title, description, canonical,
hreflang pair, one h1, JSON-LD parses, no old brand).
"""
import json, os, re, sys, html, collections

out = sys.argv[1]
ALL = "--all" in sys.argv
SITE = "https://zugmonitor.de"
problems = []
notes = []

def read(p):
    return open(os.path.join(out, p), encoding="utf8").read()

def page_path(url_path):
    return os.path.join(url_path.strip("/"), "index.html") if url_path.strip("/") else "index.html"

def one(rx, s, flags=0):
    m = re.search(rx, s, flags)
    return html.unescape(m.group(1)) if m else None

def ld_blocks(s):
    blocks = []
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', s, re.S):
        try:
            blocks.append(json.loads(m.group(1)))
        except Exception as e:
            problems.append(f"invalid JSON-LD: {e}")
    return blocks

def nodes(blocks):
    for b in blocks:
        for n in b.get("@graph", [b]):
            yield n

def check_page(url_path, strict=True):
    s = read(page_path(url_path))
    where = url_path
    title = one(r"<title>([^<]*)</title>", s)
    desc = one(r'<meta name="description" content="([^"]*)"', s)
    canon = one(r'<link rel="canonical" href="([^"]*)"', s)
    robots = one(r'<meta name="robots" content="([^"]*)"', s)
    h1s = re.findall(r"<h1[ >]", s)
    if not title: problems.append(f"{where}: no <title>")
    elif strict and len(title) > 75: notes.append(f"{where}: long title ({len(title)}): {title}")
    if not desc: problems.append(f"{where}: no meta description")
    elif strict and len(desc) > 200: notes.append(f"{where}: long description ({len(desc)})")
    if canon != SITE + url_path: problems.append(f"{where}: canonical {canon}")
    if len(h1s) != 1: problems.append(f"{where}: {len(h1s)} <h1>")
    if re.search(r"german punctuality|german-punctuality", s, re.I): problems.append(f"{where}: old brand")
    m_main = re.search(r"<main\b[^>]*>(.*?)</main>", s, re.S)
    if m_main:
        vis = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", m_main.group(1), flags=re.S)
        vis = re.sub(r"<[^>]+>", " ", vis)
        bad_ph = re.search(r"\{[a-zA-Z0-9_]+\}", vis)
        if bad_ph: problems.append(f"{where}: unfilled placeholder {bad_ph.group(0)}")
    langs = re.findall(r'<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"', s)
    if len({l for l, _ in langs}) < 3: problems.append(f"{where}: hreflang set {langs}")
    blocks = ld_blocks(s)
    if not blocks and robots is None: problems.append(f"{where}: no JSON-LD")
    for n in nodes(blocks):
        for key in ("url", "@id"):
            v = n.get(key)
            if isinstance(v, str) and v.startswith("http") and not v.startswith(SITE) and "github" not in v and "creativecommons" not in v:
                problems.append(f"{where}: JSON-LD {key} off-site {v}")
    return s, title, desc, robots, blocks

# ---- key pages
KEY = ["/", "/de/", "/ranking/", "/de/ranking/", "/routes/", "/de/strecken/", "/change/", "/de/umsteigen/", "/compensation/", "/de/entschaedigung/",
       "/recap/", "/de/rueckblick/", "/network/", "/de/netz/", "/method/", "/de/methode/",
       "/month/2026-10/", "/de/monat/2026-10/",
       "/station/muenchen-hbf/", "/de/bahnhof/muenchen-hbf/",
       "/route/hamburg-hbf-berlin-hbf/", "/de/strecke/hamburg-hbf-berlin-hbf/", "/train/ice-1541/", "/de/zug/ice-1541/"]
for p in KEY:
    check_page(p)

# types per page
s, *_rest = check_page("/")
b = ld_blocks(s)
types = collections.Counter(n.get("@type") for n in nodes(b))
for need in ("Organization", "WebSite", "Dataset", "WebPage"):
    if types[need] != 1: problems.append(f"/: expected one {need}, got {types[need]}")
home_ld = [n for n in nodes(b) if n.get("@type") == "BreadcrumbList"]
if home_ld and len(home_ld[0]["itemListElement"]) != 1: problems.append("/: home breadcrumb should be one item")

for p, kind in (("/method/", "FAQPage"), ("/de/methode/", "FAQPage"), ("/compensation/", "FAQPage"), ("/de/entschaedigung/", "FAQPage"), ("/ranking/", "FAQPage"), ("/de/ranking/", "FAQPage"), ("/recap/", "FAQPage"), ("/de/rueckblick/", "FAQPage"), ("/routes/", "CollectionPage"), ("/trains/", "CollectionPage"), ("/de/zuege/", "CollectionPage"), ("/months/", "CollectionPage"), ("/de/monate/", "CollectionPage")):
    s, *_ = check_page(p)
    ks = [n.get("@type") for n in nodes(ld_blocks(s))]
    if kind not in ks: problems.append(f"{p}: expected {kind}, got {ks}")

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
    s_g, *_ = check_page(p)
    if p.startswith(("/compensation/", "/de/entschaedigung/")):
        ks_g = [n.get("@type") for n in nodes(ld_blocks(s_g))]
        if "FAQPage" not in ks_g:
            problems.append(f"{p}: expected FAQPage, got {ks_g}")
s, *_ = check_page("/method/")
faq = [n for n in nodes(ld_blocks(s)) if n.get("@type") == "FAQPage"][0]
qs = [q["name"] for q in faq["mainEntity"]]
visible = re.findall(r'<summary[^>]*><span>(.*?)</span>', s)
visible = [html.unescape(re.sub(r"<[^>]+>", "", v)) for v in visible]
if qs != visible: problems.append(f"/method/: FAQ questions differ from visible ones: {set(qs) ^ set(visible)}")

s, *_ = check_page("/route/hamburg-hbf-berlin-hbf/")
bc = [n for n in nodes(ld_blocks(s)) if n.get("@type") == "BreadcrumbList"][0]
if [i["name"] for i in bc["itemListElement"]][:3] != ["Zugmonitor", "Rankings", "Routes, ranked"]: problems.append(f"route breadcrumb: {[i['name'] for i in bc['itemListElement']]}")

# titles for the three families
for p, rx in (("/train/ice-1541/", r"^ICE 1541 delays: live today, \d+ min avg · Zugmonitor$"),
              ("/route/hamburg-hbf-berlin-hbf/", r"^Hamburg Hbf → Berlin Hbf train delays: live today, \d+ min avg · Zugmonitor$"),
              ("/de/zug/ice-1541/", r"^ICE 1541 Verspätung: heute live, Ø\u00a0\d+\u00a0Min\. · Zugmonitor$"),
              ("/de/strecke/hamburg-hbf-berlin-hbf/", r"^Verspätung Hamburg Hbf → Berlin Hbf: heute live, Ø\u00a0\d+\u00a0Min\. · Zugmonitor$")):
    _, title, *_ = check_page(p)
    if not re.search(rx, title or ""): problems.append(f"{p}: unexpected title {title!r}")
# routes and trains without live data must not claim live/heute/today
_data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data")
_ls = json.load(open(os.path.join(_data, "live-stations.json"), encoding="utf8"))
_lt = json.load(open(os.path.join(_data, "live-trains.json"), encoding="utf8"))
_rk = json.load(open(os.path.join(_data, "stats.json"), encoding="utf8"))["rankings"]["longDistance"]
_nolive = [f"/route/{r['slug']}/" for r in json.load(open(os.path.join(_data, "routes.json"), encoding="utf8"))["routes"] if not (r["from"] in _ls and r["to"] in _ls)][:1]
_nolive += [f"/train/{u['slug']}/" for u in _rk["minutes"] + _rk["percent"] if u["name"] not in _lt][:1]
for _p in _nolive:
    _de = ("/de/strecke/" if _p.startswith("/route/") else "/de/zug/") + _p.split("/")[2] + "/"
    for _q, _rx in ((_p, r"\blive\b|\btoday\b"), (_de, r"\blive\b|\bheute\b")):
        _, _t, *_ = check_page(_q, strict=False)
        if re.search(_rx, _t or "", re.I): problems.append(f"no-live page claims live: {_q} {_t!r}")
line_dirs = sorted(os.listdir(os.path.join(out, "line")))
line_dirs = [d for d in line_dirs if os.path.isdir(os.path.join(out, "line", d))]
_, lt, *_ = check_page(f"/line/{line_dirs[0]}/")
if " – " not in (lt or ""): problems.append(f"line title lacks route: {lt}")

# non-ranked long-distance train pages (all ~1,765 trains): valid page, home OG fallback, no negative "zu spät", no false live
for p, og_rx in (("/train/ice-1103/", r"/og/\d{4}-\d\d/home\.png$"), ("/de/zug/ice-1103/", r"/og/\d{4}-\d\d/de/home\.png$")):
    s_tr, t_tr, *_ = check_page(p)
    og = one(r'<meta property="og:image" content="([^"]*)"', s_tr)
    if not (og and re.search(og_rx, og)): problems.append(f"{p}: expected home OG image matching {og_rx}, got {og!r}")
# check an unranked non-live train does not claim live/today/heute, and no early train prints negative "late"
_sdir = os.path.join(_data, "search")
_checked_early = False
_checked_unranked_nolive = False
for _fn in sorted(os.listdir(_sdir)):
    if not _fn.startswith("s-") or not _fn.endswith(".json"): continue
    for _r in json.load(open(os.path.join(_sdir, _fn), encoding="utf8")):
        if _r[2] != 0: continue
        _slug = _r[12] or f"{_r[0]}-{_r[1]}".lower()
        if not _checked_early and _r[5] < 0:
            for _ep in (f"/train/{_slug}/", f"/de/zug/{_slug}/"):
                _, _, _ed, *_ = check_page(_ep, strict=False)
                if re.search(r"-\d", _ed or ""): problems.append(f"{_ep}: negative number in description {_ed!r}")
            _checked_early = True
        if not _checked_unranked_nolive and not _r[12] and f"{_r[0]} {_r[1]}" not in _lt:
            for _ep, _rx in ((f"/train/{_slug}/", r"\blive\b|\btoday\b"), (f"/de/zug/{_slug}/", r"\blive\b|\bheute\b")):
                _, _et, *_ = check_page(_ep, strict=False)
                if re.search(_rx, _et or "", re.I): problems.append(f"no-live unranked train claims live: {_ep} {_et!r}")
            _checked_unranked_nolive = True
        if _checked_early and _checked_unranked_nolive:
            break
    if _checked_early and _checked_unranked_nolive:
        break

# monthly report card: dedicated OG image and portrait card exist in out/
for p, og_path, port_path in (
    ("/month/2026-10/", "/og/months/2026-10/month.png", "/og/months/2026-10/month-portrait.png"),
    ("/de/monat/2026-10/", "/og/months/2026-10/de/month.png", "/og/months/2026-10/de/month-portrait.png"),
):
    s_m, *_ = check_page(p)
    og_m = one(r'<meta property="og:image" content="([^"]*)"', s_m)
    if og_m != SITE + og_path:
        problems.append(f"{p}: expected og:image {SITE + og_path}, got {og_m!r}")
    for img_p in (og_path, port_path):
        if not os.path.exists(os.path.join(out, img_p.lstrip("/"))):
            problems.append(f"{p}: missing image file {img_p}")

# station pages: all non-live stations (missing from live-stations.json OR in NO_LONG) must not claim live/today/heute
_no_long = {"Düsseldorf Flughafen", "Köln Messe/Deutz", "Stendal Hbf", "Wolfsburg Hbf"}
_station_names = sorted({r["from"] for r in json.load(open(os.path.join(_data, "routes.json"), encoding="utf8"))["routes"]} |
                        {r["to"] for r in json.load(open(os.path.join(_data, "routes.json"), encoding="utf8"))["routes"]})
def _slugify(s):
    s = s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")
for _sn in _station_names:
    if _sn not in _ls or _sn in _no_long:
        _sl = _slugify(_sn)
        for _sp, _rx in ((f"/station/{_sl}/", r"\blive\b|\btoday\b"), (f"/de/bahnhof/{_sl}/", r"\blive\b|\bheute\b")):
            _, _st, _sd, *_ = check_page(_sp, strict=False)
            if re.search(_rx, (_st or "") + " " + (_sd or ""), re.I):
                problems.append(f"no-live station claims live: {_sp} {_st!r} {_sd!r}")

# more page: noindex
s = read(page_path("/more/"))
if 'name="robots" content="noindex' not in s: problems.append("/more/ is not noindex")

# ---- text files
for f, must in (("robots.txt", ["Sitemap: " + SITE + "/sitemap.xml", "User-Agent: GPTBot", "User-Agent: *", "Disallow: /api/"]),
                ("llms.txt", ["# Zugmonitor", "## Pages", SITE + "/route/", "llms-full.txt", "/de/llms.txt"]),
                ("llms-full.txt", ["### Where does the data come from?", "## The 25 most delayed routes", "Licence"]),
                ("de/llms.txt", ["# Zugmonitor", "## Seiten", SITE + "/de/strecke/", "## Methodik"])):
    p = os.path.join(out, f)
    if not os.path.exists(p): problems.append(f"missing {f}"); continue
    t = open(p, encoding="utf8").read()
    for m in must:
        if m not in t: problems.append(f"{f}: missing {m!r}")
    if re.search(r"\{[a-zA-Z0-9_]+\}", t): problems.append(f"{f}: unfilled placeholder")
    if "german-punctuality" in t.lower(): problems.append(f"{f}: old brand")
    print(f"{f}: {len(t)} bytes")
# every URL in llms.txt resolves to a built page
for u in re.findall(r"\]\((https://zugmonitor\.de[^)\s]*)\)", read("llms.txt") + read("llms-full.txt") + read("de/llms.txt")):
    path = u[len(SITE):]
    if path.endswith(".txt"):
        ok = os.path.exists(os.path.join(out, path.strip("/")))
    else:
        ok = os.path.exists(os.path.join(out, page_path(path)))
    if not ok: problems.append(f"llms link not built: {u}")

# sitemap
sm = read("sitemap.xml")
locs = re.findall(r"<loc>([^<]+)</loc>", sm)
if any(not l.startswith(SITE) for l in locs): problems.append("sitemap has off-site URL")
if any("/more/" in l or "/mehr/" in l for l in locs): problems.append("sitemap lists /more/")
print("sitemap URLs:", len(locs))

# ---- all pages
if ALL:
    n = 0
    for l in locs:
        path = l[len(SITE):]
        try:
            check_page(path, strict=False)
        except FileNotFoundError:
            problems.append(f"sitemap URL not built: {path}")
        n += 1
    print("checked pages:", n)

print("notes:", len(notes))
for x in notes[:15]: print("  note:", x)
print("problems:", len(problems))
for x in problems[:60]: print("  PROBLEM:", x)
sys.exit(1 if problems else 0)
