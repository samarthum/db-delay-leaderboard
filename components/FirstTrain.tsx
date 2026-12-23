import { trainWindows } from "@/lib/data";
import type { Lang } from "@/lib/i18n";
import { makeT } from "@/lib/t";

// The export has no request-time server. Use the same public request as
// useLiveAnswer and hand it off to useLiveFeed. Keep the script constant:
// React escapes the data attributes and DB text is only ever written as text.
export function FirstTrain({ train, lang }: { train: string; lang: Lang }) {
  const t = makeT(lang);
  const labels = {
    from: t("live.dep"), to: t("live.arr"), next: t("live.next"), when: t("live.next.when"), usual: t("train.expectedRun"), check: t("train.liveTime"),
    delay: t("live.late"), none: t("live.onTime"), cancelled: t("live.canc"),
    platform: t("live.platChanged"), source: t("live.now.src"),
  };
  return <>
    <p className="train-loading" role="status" data-nosnippet="" suppressHydrationWarning>{t("check.loading")}</p>
    <script data-url={`/api/live/?train=${encodeURIComponent(train)}`} data-labels={JSON.stringify(labels)}
      data-windows={JSON.stringify(trainWindows(train))} dangerouslySetInnerHTML={{ __html: firstLookup }} />
  </>;
}

const firstLookup = `
(() => {
  const script = document.currentScript;
  const slot = script.previousElementSibling;
  const query = new URLSearchParams(location.search);
  if (query.has("on") || query.has("off")) {
    slot.dataset.segment = "1";
    return;
  }
  if (document.hidden) return;
  const {url, labels, windows} = script.dataset;
  const controller = new AbortController();
  const original = slot.textContent;
  const stop = () => {
    controller.abort();
    slot.textContent = original;
    document.removeEventListener("visibilitychange", stop);
  };
  const timer = setTimeout(stop, 15000);
  document.addEventListener("visibilitychange", stop, {once:true});
  const response = fetch(url, {signal:controller.signal, priority:"high"})
    .then(r => r.ok ? r.json() : null).catch(() => null);
  window.zmFirstTrain = {url, controller, response, started:Date.now(), release() {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", stop);
  }};

  // The usual timetable sizes the placeholder only. It never supplies a live fact.
  const berlin = new Date(new Date().toLocaleString("sv-SE",{timeZone:"Europe/Berlin"}).replace(" ","T")+"Z");
  const minute = berlin.getUTCHours()*60 + berlin.getUTCMinutes();
  const day = (berlin.getUTCDay()+6)%7;
  if (JSON.parse(windows).some(([start,end,mask]) => [0,1].some(back =>
    (mask >> ((day+7-back)%7) & 1) && minute+1440*back >= start && minute+1440*back <= end
  ))) slot.dataset.running = "1";

  // Give slow devices a short reading until the interactive timetable takes over.
  const t = JSON.parse(labels);
  const clock = s => s.slice(6,8)+":"+s.slice(8,10);
  const format = (text, vars) => text.replace(/\\{(\\w+)\\}/g, (_, key) => vars[key]);
  const station = s => s === "Frankfurt" ? "Frankfurt (Oder)" : s;
  response.then(a => {
    if (!a?.ok || !slot.isConnected || controller.signal.aborted) return;
    const r = a.run, next = a.next;
    if (!r && next?.pd && next.liveFrom) {
      const d = new Date(Date.UTC(2000+Number(next.pd.slice(0,2)), Number(next.pd.slice(2,4))-1, Number(next.pd.slice(4,6))));
      const day = d.toLocaleDateString(document.documentElement.lang,{weekday:"long",timeZone:"UTC"});
      slot.textContent = format(next.estimated ? t.usual : t.next,{day,time:clock(next.pd),from:station(a.from)})+" "+format(next.estimated ? t.check : t.when,{time:clock(next.liveFrom)});
      return;
    }
    if (!r?.found || !r.asOf || r.abroad || r.abroadDest || r.borderUnknown) return;
    const lines = [format(t.source,{time:clock(r.asOf)})];
    function end(label, name, late, cancelled, changed, platform) {
      if (!cancelled && late == null) return;
      lines.push(label+" · "+station(name));
      lines.push(cancelled ? t.cancelled : late > 0 ? format(t.delay,{n:late}) : t.none);
      if (!cancelled && changed && platform) lines.push(format(t.platform,{p:platform}));
    }
    end(t.from,a.from,r.late,r.canc,r.platChanged,r.plat);
    if (!r.canc && (r.arrCanc || (r.pa && r.arrLive !== false)))
      end(t.to,a.to,r.lateArr,r.arrCanc,r.arrPlatChanged,r.arrPlat);
    if (lines.length > 1) slot.textContent = lines.join("\\n");
  }).catch(() => {});
})();
`;
