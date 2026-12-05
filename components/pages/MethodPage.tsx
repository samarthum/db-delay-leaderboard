import { getStats } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { methodItems } from "@/lib/methodFaq";
import { plainText } from "@/lib/jsonld";
import { methodMetadata } from "@/lib/seo";
import { DATA_SOURCE_URL, REPO_URL } from "@/lib/site";
import { route, type Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";
import { PageLd } from "../PageLd";
import { Rich } from "../Rich";
import styles from "./Method.module.css";

export function MethodPage({ lang }: { lang: Lang }) {
  const t = makeT(lang),
    items = methodItems(lang),
    generatedAt = getStats().generatedAt;
  const faq = items.map((i) => ({ q: i.q, a: plainText([...i.paras, ...(i.bullets ?? [])].join(" ")) }));
  return (
    <main id="main" className="container page">
      <PageLd
        lang={lang}
        path={route(lang, "method")}
        meta={methodMetadata(lang)}
        name={t("method.title")}
        faq={faq}
      />
      <h1 className="h1" style={{ marginTop: 20 }}>
        {t("method.title")}
      </h1>
      <p className="lead" style={{ marginTop: 8 }}>
        {t("method.sub")}
      </p>
      <div className={styles.list}>
        {items.map((item, i) => (
          <details key={i} className={styles.item}>
            <summary className={styles.summary}>
              <span>{item.q}</span>
              <span className={styles.icon} aria-hidden="true" />
            </summary>
            <div className={styles.body}>
              {item.paras.map((p, j) => (
                <p key={j}>
                  <Rich text={p} />
                </p>
              ))}
              {item.bullets ? (
                <ul className={styles.bullets}>
                  {item.bullets.map((b, j) => (
                    <li key={j}>{b}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </details>
        ))}
      </div>
      <section className="sec" aria-labelledby="credits" style={{ maxWidth: 760 }}>
        <h2 id="credits">{t("credits.title")}</h2>
        <ul className="credits">
          <li>
            <Rich text={t("footer.data", { dataUrl: DATA_SOURCE_URL })} />
          </li>
          <li>
            <Rich text={t("footer.stations")} />
          </li>
          <li>
            <Rich text={t("footer.live")} />
          </li>
          <li>
            <Rich text={t("footer.liveAbroad")} />
          </li>
          <li>
            <Rich text={t("footer.histAbroad")} />
          </li>
          <li>
            <Rich text={t("footer.map")} />
          </li>
          <li>{t("footer.affiliation")}</li>
          <li>
            <Rich text={t("footer.source", { repoUrl: REPO_URL })} />
          </li>
          <li>{t("footer.updated", { date: fmtDate(generatedAt, lang) })}</li>
        </ul>
      </section>
    </main>
  );
}
