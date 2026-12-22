import { getArrivals, getRoutes } from "@/lib/data";
import { arrivalData } from "@/lib/arrivalData";
import { earlierStudy } from "@/lib/earlierStudy";
import { supportsCommute } from "@/lib/commuteRoutes";
import { spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { arriveMetadata, earlierMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { PageLd } from "../PageLd";
import css from "../ArrivalPlanner.module.css";
import { ArrivalPlanner } from "../ArrivalPlanner";

export function ArrivePage({ lang, earlier = false }: { lang: Lang; earlier?: boolean }) {
  const t = makeT(lang);
  const file = getArrivals();
  const routes = getRoutes().routes
    .filter(r => earlier ? file.matched[r.slug] : file.routes[r.slug])
    .map(({ slug, from, to }) => ({ slug, from, to, commute: supportsCommute({ slug, from, to }), paired: !!file.matched[slug] }))
    .sort((a, b) => a.from.localeCompare(b.from, "de") || a.to.localeCompare(b.to, "de"));
  const study = earlier ? earlierStudy() : [];
  const example = study.find(r => r.slug === "dortmund-hbf-frankfurt-flughafen") ?? study[0];
  const initial = example ?? routes.find(r => r.slug === "hamburg-hbf-berlin-hbf") ?? routes[0];
  const ahead = study.filter(r => r.onlyA > r.onlyB).length;
  const behind = study.filter(r => r.onlyA < r.onlyB).length;
  const span = spanLabel(file.window.firstMonth, file.window.lastMonth, lang);
  const title = t(earlier ? "early.title" : "by.title");
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, earlier ? "earlier" : "arrive")} meta={earlier ? earlierMetadata(lang) : arriveMetadata(lang)} name={title}
        trail={[{ name: t("routes.title"), path: route(lang, "routes") }]} />
      <div style={{ maxWidth: 700, marginTop: 20 }}>
        <h1 className="h1">{title}</h1>
        <p className="basis">{t("by.caption", { span })}</p>
        <ArrivalPlanner routes={routes} initial={arrivalData(initial.slug, earlier)} lang={lang} />
        {earlier && (
          <section id="study" className={css.study}>
            <h2 className="sec-h">{t("early.studyTitle")}</h2>
            <p className="basis">{t("early.studyScope", { n: study.length, span })}</p>
            <dl className={css.exclusive}>
              <div><dt>{t("early.earlier")}</dt><dd>{ahead}</dd></div>
              <div><dt>{t("early.later")}</dt><dd>{behind}</dd></div>
              <div><dt>{t("early.tied")}</dt><dd>{study.length - ahead - behind}</dd></div>
            </dl>
            <p className="basis">{t("early.studyNote")}</p>
            <a className="more" download href="/earlier-train.csv">{t("early.download")}</a>
          </section>
        )}
      </div>
    </main>
  );
}
