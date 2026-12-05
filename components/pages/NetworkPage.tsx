import Link from "next/link";
import { getMonthly, getStations, getStats } from "@/lib/data";
import { fmt1, fmtShare1, monthLong } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { getLatestMonthSlug, getMonthReport } from "@/lib/months";
import { networkMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { MonthlyChart } from "../MonthlyChart";
import { StationMap } from "../StationMap";
import { PageLd } from "../PageLd";

export function NetworkPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    stats = getStats(),
    latestMonth = getMonthReport(getLatestMonthSlug()),
    stations = getStations().stations;
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "network")}
        meta={networkMetadata(lang, stations.length)}
        name={t("network.title")}
      />
      <div style={{ maxWidth: 720 }}>
        <h1 className="h1" style={{ marginTop: 20 }}>
          {t("network.title")}
        </h1>
        <section className="blk net-month" aria-labelledby="monthly-title" style={{ marginTop: 16 }}>
          <h2 id="monthly-title" className="visually-hidden">
            {t("network.monthly.title")}
          </h2>
          <MonthlyChart series={getMonthly().series} lang={lang} />
          <Link
            href={route(lang, "month", latestMonth.month)}
            className="rowlink"
            prefetch={false}
            style={{ marginTop: 14, borderTop: "1px solid var(--rule)" }}
          >
            <span>
              {t("month.latestLink", { month: monthLong(latestMonth.month, lang) })}
              <small>
                {t("month.latestSub", {
                  avg: fmt1(latestMonth.longDistance.avgDelayMin, lang),
                  canc: fmtShare1(latestMonth.longDistance.fullCancelPct, lang),
                })}
              </small>
            </span>
          </Link>
        </section>
        <StationMap stations={stations} params={stats.params} window={stats.window} lang={lang} />
      </div>
    </main>
  );
}
