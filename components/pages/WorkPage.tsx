import { getArrivals } from "@/lib/data";
import { commuteRoutes } from "@/lib/commuteRoutes";
import { route, type Lang } from "@/lib/i18n";
import { workMetadata } from "@/lib/seo";
import { makeT } from "@/lib/t";
import { CommuteEditor } from "../CommuteEditor";
import { PageLd } from "../PageLd";
import css from "../CommuteBoard.module.css";

export function WorkPage({lang}:{lang:Lang}) {
  const t = makeT(lang);
  return <main id="main" className="container page">
    <PageLd lang={lang} name={t("work.title")} path={route(lang,"work")} meta={workMetadata(lang)} />
    <div className={css.wrap}>
      <h1 className="h1">{t("work.title")}</h1>
      <p className="basis">{t("work.subtitle")}</p>
      <CommuteEditor lang={lang} routes={commuteRoutes()} month={getArrivals().window.lastMonth}/>
      <details className="disc">
        <summary>{t("work.how")}</summary>
        <p>{t("work.buffer")} {t("work.local")}</p>
        <p>{t("work.explain")}</p>
        <p>{t("work.caution")}</p>
      </details>
    </div>
  </main>;
}
