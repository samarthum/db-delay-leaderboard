import Link from "next/link";
import { Arrow } from "../Arrow";
import { getConnectionsMeta } from "@/lib/data";
import { spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { ChangeTrains, TypicalGuide } from "../ChangeTrains";
import { PageLd } from "../PageLd";
import { changeMetadata } from "@/lib/seo";

export function ChangePage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    w = getConnectionsMeta(),
    span = w ? spanLabel(w.firstMonth, w.lastMonth, lang) : "";
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={route(lang, "change")} meta={changeMetadata(lang)} name={t("conn.title")} />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("conn.title")}
      </h1>
      <div style={{ maxWidth: 720 }}>
        <ChangeTrains lang={lang} span={span} />
        <TypicalGuide lang={lang} />
        <Link className="rowlink" href={route(lang,"alarm")} prefetch={false}>
          <span>{t("alarm.link")}</span>
        </Link>
        <Link className="more" href={route(lang, "transfer")} prefetch={false}>
          {t("transfer.compare")} <Arrow />
        </Link>
      </div>
    </main>
  );
}
