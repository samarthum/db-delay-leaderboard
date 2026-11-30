import Link from "next/link";
import { delayColor } from "@/lib/colors";
import { getAllLongDistanceTrains, getStats, type TrainDirectoryRow } from "@/lib/data";
import { fmt1, fmtInt, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { trainsIndexMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { PageLd } from "../PageLd";

const TYPE_ORDER = ["ICE", "IC", "EC", "ECE", "RJX", "RJ", "FLX", "TGV", "WB"];

/**
 * Complete directory of every regular long-distance train page (~1,766 trains), grouped by train type.
 * Gives every train page a clean, crawlable internal link path from the site architecture.
 */
export function TrainsPage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const w = getStats().window;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const all = getAllLongDistanceTrains();
  const grouped = new Map<string, TrainDirectoryRow[]>();
  for (const row of all) {
    let list = grouped.get(row.type);
    if (!list) {
      list = [];
      grouped.set(row.type, list);
    }
    list.push(row);
  }
  const types = [...grouped.keys()].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a);
    const ib = TYPE_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  const countStr = fmtInt(all.length, lang);

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "trains")}
        meta={trainsIndexMetadata(all.length, lang)}
        name={t("trains.title", { n: countStr })}
        kind="CollectionPage"
        trail={[{ name: t("nav.ranking"), path: route(lang, "ranking") }]}
      />
      <Link href={route(lang, "ranking")} className="back" prefetch={false}>
        <Arrow back /> {t("rank.title")}
      </Link>
      <h1 className="h1" style={{ marginTop: 4 }}>
        {t("trains.title", { n: countStr })}
      </h1>
      <p className="lead" style={{ marginTop: 8 }}>
        {t("trains.sub", { span })}
      </p>

      <nav aria-label={t("route.th.train")} style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px", marginTop: 14, fontSize: 14 }}>
        {types.map((ty) => (
          <a key={ty} href={`#t-${ty.toLowerCase()}`} className="tl">
            {ty} ({fmtInt(grouped.get(ty)!.length, lang)})
          </a>
        ))}
      </nav>

      {types.map((ty) => {
        const list = grouped.get(ty)!;
        return (
          <section key={ty} className="sec" id={`t-${ty.toLowerCase()}`} aria-labelledby={`h-${ty.toLowerCase()}`}>
            <h2 id={`h-${ty.toLowerCase()}`}>
              {ty} ({fmtInt(list.length, lang)})
            </h2>
            <table className="tt">
              <colgroup>
                <col style={{ width: 92 }} />
                <col />
                <col style={{ width: 72 }} />
              </colgroup>
              <tbody>
                {list.map((row) => (
                  <tr key={row.slug} className="tap">
                    <td>
                      <Link href={route(lang, "train", row.slug)} prefetch={false}>
                        <b>{row.name}</b>
                      </Link>
                    </td>
                    <td>
                      <Link href={route(lang, "train", row.slug)} prefetch={false}>
                        {row.origin} → {row.dest}
                      </Link>
                    </td>
                    <td className="num" style={{ textAlign: "right", color: delayColor(row.avg) }}>
                      <Link href={route(lang, "train", row.slug)} prefetch={false}>
                        <b>{t("list.avg", { x: fmt1(Math.max(0, row.avg), lang) })}</b>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}
