"""Check static train and station pages, excluding the framework's embedded payload."""
import re
from pathlib import Path

root = Path("out")
paths = set(re.findall(r"<loc>https://zugmonitor.de(/[^<]*)</loc>", (root / "sitemap.xml").read_text()))


def block(path, marker, end):
    return (root / path[1:] / "index.html").read_text().partition(marker)[2].split(end, 1)[0]


def links(body, prefix):
    return re.findall(r'href="(' + prefix + r'[^"]+/)"', body)


for name, train, station in [("de", "/de/zug/", "/de/bahnhof/"), ("en", "/train/", "/station/")]:
    from_hub, from_train = set(), set()
    tables = lists = 0
    for path in paths:
        if path.startswith(station):
            body = block(path, 'aria-labelledby="station-trains"', "</section>")
            urls = links(body, train)
            assert len(urls) == len(set(urls)), f"{path} repeats a train"
            from_hub.update((url, path) for url in urls)
        elif path.startswith(train):
            body = block(path, 'class="fold usual-stops"', "</details>")
            if not body:
                continue
            if "<table" in body:
                tables += 1
            else:
                assert "<ul>" in body, f"{path} has neither times nor stops"
                lists += 1
            from_train.update((path, url) for url in links(body, station))

    assert from_hub and tables, f"{name} missing station links or timetables"
    assert from_hub == from_train, sorted(from_hub ^ from_train)[:10]
    print(f"{name}: {len(from_hub)} reciprocal links, {tables} timetables, {lists} stop lists")
