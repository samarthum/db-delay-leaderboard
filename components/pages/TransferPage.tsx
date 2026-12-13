import { getConnections } from "@/lib/data";
import { spanLabel } from "@/lib/format";
import { route, type Lang } from "@/lib/i18n";
import { transferMetadata } from "@/lib/seo";
import { absoluteUrl, portraitPath } from "@/lib/site";
import { makeT } from "@/lib/t";
import { transferRows } from "@/lib/transferTimes";
import { PageLd } from "../PageLd";
import { ShareButton } from "../ShareButton";
import { TransferTable } from "../TransferTable";

export function TransferPage({ lang }: { lang: Lang }) {
  const t = makeT(lang);
  const file = getConnections();
  const { firstMonth, lastMonth } = file.window;
  const path = route(lang, "transfer");
  const title = t("transfer.title", { gap: 10 });
  return (
    <main id="main" className="container page">
      <PageLd lang={lang} path={path} meta={transferMetadata(lang)} name={title}
        trail={[{ name: t("conn.title"), path: route(lang, "change") }]} />
      <div style={{ maxWidth: 720, marginTop: 20 }}>
        <TransferTable rows={transferRows(file)} span={spanLabel(firstMonth, lastMonth, lang)} lang={lang} />
        <ShareButton lang={lang} title={title} text={title} url={absoluteUrl(path)}
          image={portraitPath(lastMonth, "transfer-times", lang)} filename="zugmonitor-10-min"
          label={t("transfer.picture")} />
      </div>
    </main>
  );
}
