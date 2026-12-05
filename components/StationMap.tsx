import Link from "next/link";
import type { Params, Station, WindowInfo } from "@/lib/types";
import { STATION_SCALE, stationBucket } from "@/lib/colors";
import { fmt1, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { getAllStations, getStationSlugMap } from "@/lib/stations";
import { makeT } from "@/lib/t";
import germany from "@/lib/germany.json";
import styles from "./StationMap.module.css";

const BOX = { west: 5.7, east: 15.2, south: 47.1, north: 55.2 },
  KX = Math.cos((51.2 * Math.PI) / 180),
  H = 1000,
  SCALE = H / (BOX.north - BOX.south),
  W = Math.round((BOX.east - BOX.west) * KX * SCALE);
const CITIES: [string, number, number][] = [
  ["Hamburg", 10.007, 53.553],
  ["Berlin", 13.369, 52.525],
  ["Hannover", 9.742, 52.377],
  ["Düsseldorf", 6.794, 51.22],
  ["Köln", 6.959, 50.943],
  ["Leipzig", 12.382, 51.345],
  ["Dresden", 13.732, 51.04],
  ["Frankfurt", 8.663, 50.107],
  ["Nürnberg", 11.082, 49.446],
  ["Stuttgart", 9.182, 48.784],
  ["München", 11.558, 48.14],
];
const project = (lon: number, lat: number): [number, number] => [
  (lon - BOX.west) * KX * SCALE,
  (BOX.north - lat) * SCALE,
];
const OUTLINE = germany.rings
  .map(
    (ring) =>
      `M${ring
        .map(([lon, lat]) =>
          project(lon, lat)
            .map((v) => v.toFixed(1))
            .join(","),
        )
        .join("L")}Z`,
  )
  .join("");

function scaleLabel(label: string, t: ReturnType<typeof makeT>): string {
  const m1 = /^under (\d+)$/.exec(label);
  if (m1) return t("scale.under", { n: m1[1] });
  const m2 = /^(\d+) to (\d+)$/.exec(label);
  if (m2) return t("scale.range", { a: m2[1], b: m2[2] });
  const m3 = /^(\d+)\+ min$/.exec(label);
  if (m3) return t("scale.plus", { n: m3[1] });
  return label;
}

function dotPaths(stations: Station[], bigMin: number) {
  const groups = new Map<string, { big: boolean; bucket: number; d: string[] }>();
  for (const big of [false, true])
    STATION_SCALE.forEach((_, bucket) => groups.set(`${big}-${bucket}`, { big, bucket, d: [] }));
  for (const s of stations) {
    const [x, y] = project(s.lon, s.lat);
    if (x >= 0 && y >= 0 && x <= W && y <= H)
      groups.get(`${s.n >= bigMin}-${stationBucket(s.avg)}`)!.d.push(`M${Math.round(x)} ${Math.round(y)}h0`);
  }
  return [...groups.values()].filter((g) => g.d.length > 0);
}

export function StationMap({
  stations,
  params: p,
  window: w,
  lang,
}: {
  stations: Station[];
  params: Params;
  window: WindowInfo;
  lang: Lang;
}) {
  const t = makeT(lang),
    big = stations.filter((s) => s.n >= p.bigStationMinArrivals),
    slugMap = getStationSlugMap(),
    hubs = getAllStations();
  const latest = [...big].sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name)).slice(0, 5);
  return (
    <section id="map" className="blk net-map" aria-labelledby="map-title">
      <div>
        <h2 id="map-title">{t("network.map.title")}</h2>
        <p className="sec-sub">
          {t("network.map.sub", { span: spanLabel(w.firstMonth, w.lastMonth, lang) })}
        </p>
        <div className={styles.layout}>
          <figure className={styles.card}>
            <svg
              className={styles.map}
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={t("network.map.aria", { n: fmtInt(stations.length, lang) })}
            >
              <path d={OUTLINE} className={styles.land} />
              {dotPaths(stations, p.bigStationMinArrivals).map((g) => (
                <path
                  key={`${g.big}-${g.bucket}`}
                  d={g.d.join("")}
                  className={g.big ? styles.bigDots : styles.dots}
                  stroke={STATION_SCALE[g.bucket].color}
                />
              ))}
              {CITIES.map(([name, lon, lat]) => {
                const [x, y] = project(lon, lat);
                return (
                  <text key={name} x={x + 12} y={y + 8} className={styles.city}>
                    {name}
                  </text>
                );
              })}
            </svg>
            <figcaption className={styles.legend}>
              <span className={styles.legendTitle}>{t("network.map.legend")}</span>
              <ul className={styles.keys}>
                {STATION_SCALE.map((b) => (
                  <li key={b.label}>
                    <span className={styles.swatch} style={{ background: b.color }} aria-hidden="true" />
                    {scaleLabel(b.label, t)}
                  </li>
                ))}
                <li>
                  <span className={styles.bigSwatch} aria-hidden="true" />
                  {t("network.map.big", { n: fmtInt(p.bigStationMinArrivals, lang) })}
                </li>
              </ul>
            </figcaption>
          </figure>
          <div className={styles.side}>
            <h3 className={styles.listTitle}>{t("network.map.latest")}</h3>
            <ol className={styles.list}>
              {latest.map((s) => {
                const slug = slugMap.get(s.name);
                return (
                  <li key={s.name} className={styles.item}>
                    <span className={styles.name}>
                      {slug ? (
                        <Link href={route(lang, "station", slug)} prefetch={false}>
                          {s.name}
                        </Link>
                      ) : (
                        s.name
                      )}
                    </span>
                    <span className={styles.value}>
                      {fmt1(s.avg, lang)} {t("unit.min")}
                    </span>
                    <span className={styles.count}>
                      {t("network.map.arrivals", { n: fmtInt(s.n, lang) })}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className={styles.note}>
              {t("network.map.bigNote", {
                min: fmtInt(p.bigStationMinArrivals, lang),
                n: fmtInt(big.length, lang),
              })}
            </p>
          </div>
        </div>
        <details className="fold" style={{ marginTop: 18 }}>
          <summary>
            <span>
              {t("station.allLink", { n: fmtInt(hubs.length, lang) })}
              <small>{t("station.allSub", { n: fmtInt(hubs.length, lang) })}</small>
            </span>
          </summary>
          <div className="body">
            <ul className="hub-grid">
              {hubs.map((h) => (
                <li key={h.slug}>
                  <Link href={route(lang, "station", h.slug)} prefetch={false}>
                    <span>{h.name}</span>
                    <span className="v">{t("list.avg", { x: fmt1(h.avg, lang) })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </details>
        <p className={styles.credit}>{t("network.map.credit")}</p>
      </div>
    </section>
  );
}
