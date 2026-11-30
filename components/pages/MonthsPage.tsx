import Link from "next/link";
import { delayColor } from "@/lib/colors";
import { getMonthly, getStats } from "@/lib/data";
import { fmt1, monthLong, spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { getMonthSlugs } from "@/lib/months";
import { monthsIndexMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { Arrow } from "../Arrow";
import { PageLd } from "../PageLd";

/** Month-by-month punctuality archive linking to every frozen monthly report card. */
export function MonthsPage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const w = getStats().window;
  const span = spanLabel(w.firstMonth, w.lastMonth, lang);
  const monthly = getMonthly();
  const frozen = new Set(getMonthSlugs());
  const regMap = new Map(monthly.series.regional.map((m) => [m.month, m]));
  const rows = [...monthly.series.longDistance].reverse();

  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "months")}
        meta={monthsIndexMetadata(lang)}
        name={t("months.title")}
        kind="CollectionPage"
        trail={[{ name: t("nav.recap"), path: route(lang, "recap") }]}
      />
      <Link href={route(lang, "recap")} className="back" prefetch={false}>
        <Arrow back /> {t("nav.recap")}
      </Link>
      <h1 className="h1" style={{ marginTop: 4 }}>
        {t("months.title")}
      </h1>
      <p className="lead" style={{ marginTop: 8 }}>
        {t("months.sub", { span })}
      </p>

      <section className="sec" style={{ maxWidth: 720 }}>
        <table className="bt">
          <colgroup>
            <col />
            <col style={{ width: 84 }} />
            <col style={{ width: 76 }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t("months.th.month")}</th>
              <th scope="col" className="r">
                {t("months.th.ld")}
              </th>
              <th scope="col" className="r">
                {t("months.th.reg")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const reg = regMap.get(m.month);
              const label = monthLong(m.month, lang);
              const hasReport = frozen.has(m.month);
              return (
                <tr key={m.month} className={hasReport ? "tap" : undefined}>
                  <td className="two">
                    {hasReport ? (
                      <Link href={route(lang, "month", m.month)} prefetch={false}>
                        <b>{label}</b>
                        <span>
                          {t("months.report")} <Arrow />
                        </span>
                      </Link>
                    ) : (
                      <span>{label}</span>
                    )}
                  </td>
                  <td className="v" style={{ color: delayColor(m.avgDelayMin) }}>
                    <b>{t("rank.avg", { x: fmt1(Math.max(0, m.avgDelayMin), lang) })}</b>
                  </td>
                  <td className="v" style={{ color: reg ? delayColor(reg.avgDelayMin) : undefined }}>
                    {reg ? t("rank.avg", { x: fmt1(Math.max(0, reg.avgDelayMin), lang) }) : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </main>
  );
}
