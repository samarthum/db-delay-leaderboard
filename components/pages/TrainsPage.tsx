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

export function TrainsPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    w = getStats().window,
    all = getAllLongDistanceTrains(),
    grouped = new Map<string, TrainDirectoryRow[]>();
  for (const row of all)
    (grouped.get(row.type) ?? (grouped.set(row.type, []), grouped.get(row.type)!)).push(row);
  const types = [...grouped.keys()].sort(
    (a, b) => (TYPE_ORDER.indexOf(a) + 1 || 99) - (TYPE_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
  );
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
        {t("trains.sub", { span: spanLabel(w.firstMonth, w.lastMonth, lang) })}
      </p>
      <Link href={route(lang,"alarm")} className="more" prefetch={false}>
        {t("alarm.link")} <Arrow />
      </Link>
      <nav
        aria-label={t("route.th.train")}
        style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px", marginTop: 14, fontSize: 14 }}
      >
        {types.map((ty) => (
          <a key={ty} href={`#t-${ty.toLowerCase()}`} className="tl">
            {ty} ({fmtInt(grouped.get(ty)!.length, lang)})
          </a>
        ))}
      </nav>
      {types.map((ty) => {
        const list = grouped.get(ty)!;
        return (
          <section
            key={ty}
            className="sec"
            id={`t-${ty.toLowerCase()}`}
            aria-labelledby={`h-${ty.toLowerCase()}`}
          >
            <h2 id={`h-${ty.toLowerCase()}`}>
              {ty} ({fmtInt(list.length, lang)})
            </h2>
            {ty === "FLX" ? (
              <p className="basis" style={{ marginBottom: 8 }}>
                <Link href={route(lang, "flixtrain")} className="tl" prefetch={false}>
                  {t("flx.dirLink")}
                </Link>
              </p>
            ) : null}
            <table className="tt">
              <colgroup>
                <col style={{ width: 92 }} />
                <col />
                <col style={{ width: 72 }} />
              </colgroup>
              <tbody>
                {list.map((row) => {
                  const href = route(lang, "train", row.slug);
                  return (
                    <tr key={row.slug} className="tap">
                      <td>
                        <Link href={href} prefetch={false}>
                          <b>{row.name}</b>
                        </Link>
                      </td>
                      <td>
                        <Link href={href} prefetch={false}>
                          {row.origin} → {row.dest}
                        </Link>
                      </td>
                      <td className="num" style={{ textAlign: "right", color: row.avg === null ? undefined : delayColor(row.avg) }}>
                        <Link href={href} prefetch={false}>
                          {row.avg === null ? "–" : <b>{t("list.avg", { x: fmt1(Math.max(0, row.avg), lang) })}</b>}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}
