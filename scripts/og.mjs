// Share images built at deploy time with satori + resvg (EN + DE).
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { makeT } from "./dict-load.mjs";

let sharp = null;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.warn("og: sharp not installed, route cards are written uncompressed");
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "data"),
  FONT_DIR = path.join(ROOT, "scripts", "fonts"),
  OUT_DIR = path.join(ROOT, "public", "og");
const SAMPLE = process.env.OG_SAMPLE || "",
  ONLY_MONTHS = process.env.OG_ONLY === "months",
  W = 1200,
  H = 630;
const SANS = "Archivo",
  COND = "Archivo Condensed",
  NBSP = "\u00a0";
const SITE_HOST = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://zugmonitor.de")
  .replace(/^https?:\/\//, "")
  .replace(/\/+$/, "");
const FONTS = [
  { file: "Archivo-Medium.ttf", name: SANS, weight: 500 },
  { file: "Archivo-SemiBold.ttf", name: SANS, weight: 600 },
  { file: "ArchivoCondensed-Bold.ttf", name: COND, weight: 700 },
  { file: "ArchivoCondensed-ExtraBold.ttf", name: COND, weight: 800 },
];
const C = {
  paper: "#fafaf8",
  ink: "#14161a",
  ink2: "#40464f",
  muted: "#5d646e",
  rule: "#dadde1",
  track: "#eceef0",
  safe: "#1d7a49",
  fair: "#7f9a1c",
  warn: "#d46a00",
  late: "#c42b1c",
};
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
};
const MONTHS_LONG = {
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  de: [
    "Januar",
    "Februar",
    "März",
    "April",
    "Mai",
    "Juni",
    "Juli",
    "August",
    "September",
    "Oktober",
    "November",
    "Dezember",
  ],
};

const monthLabel = (m, lang) => `${MONTHS[lang][Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const monthLong = (m, lang) => `${MONTHS_LONG[lang][Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const spanLabel = (a, b, lang) =>
  `${monthLabel(a, lang)} ${lang === "de" ? "bis" : "to"} ${monthLabel(b, lang)}`;
const fmt1 = (n, lang) => n.toFixed(1).replace(".", lang === "de" ? "," : ".");
const fmtShare = (n, lang) => (lang === "de" ? `${Math.round(n)}${NBSP}%` : `${Math.round(n)}%`);
const fmtShare1 = (n, lang) => (lang === "de" ? `${fmt1(n, lang)}${NBSP}%` : `${fmt1(n, lang)}%`);
const fmtInt = (n, lang) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "de" ? "." : ",");
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const lateColor = (pct) => (pct < 20 ? C.safe : pct < 35 ? C.fair : pct < 50 ? C.warn : C.late);
const delayColor = (min) => (min < 5 ? C.safe : min < 15 ? C.fair : min < 30 ? C.warn : C.late);
const cardName = (n) =>
  n
    .replace("Hauptbahnhof", "Hbf")
    .replace(/^Frankfurt am Main Flughafen Fernbahnhof$/, "Frankfurt Flughafen")
    .replace(/^Frankfurt \(Main\) /, "Frankfurt ")
    .replace(/^Frankfurt \(Main\)$/, "Frankfurt")
    .replace(/ \((?:Westf|Breisgau|Saale|Oder)\)/, "");

function h(type, props, ...children) {
  const kids = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: { ...props, children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids },
  };
}
const d = (style, ...kids) => h("div", { style: { display: "flex", ...style } }, ...kids);

function rich(text, size, color = C.ink, bold = 600, keepNbsp = false) {
  const words = [];
  text.split("**").forEach((part, i) =>
    part
      .split(keepNbsp ? /[^\S\u00a0]+/ : /\s+/)
      .filter(Boolean)
      .forEach((w) => words.push({ w, b: i % 2 === 1 })),
  );
  return d(
    { flexWrap: "wrap", fontSize: size, lineHeight: 1.22, color },
    words.map((x) => d({ marginRight: Math.round(size * 0.27), fontWeight: x.b ? bold : 500 }, x.w)),
  );
}

const arrow = (size, color = C.ink, both = false) =>
  h(
    "svg",
    { width: size, height: size, viewBox: "0 0 24 24", style: { flexShrink: 0 } },
    h("path", {
      d: both ? "M3 12h18M9 6l-6 6 6 6M15 6l6 6-6 6" : "M2 12h18M13 5l7 7-7 7",
      fill: "none",
      stroke: color,
      strokeWidth: 2.6,
      strokeLinecap: "square",
      strokeLinejoin: "miter",
    }),
  );

const MARK_SVG = await fs.readFile(path.join(ROOT, "scripts", "brand", "mark.svg"), "utf8");
const MARK_SRC = `data:image/svg+xml;base64,${Buffer.from(MARK_SVG).toString("base64")}`;
const [, , MARK_VW, MARK_VH] = MARK_SVG.match(/viewBox="([^"]+)"/)[1]
  .split(/[\s,]+/)
  .map(Number);
const MARK_RATIO = MARK_VW / MARK_VH;

const watermark = (size = 34) => {
  const mh = Math.round(size * 1.3);
  return d(
    { alignItems: "center", fontFamily: COND, fontWeight: 800, fontSize: size, color: C.ink },
    h("img", { src: MARK_SRC, width: Math.round(mh * MARK_RATIO), height: mh, style: { marginRight: 12 } }),
    "Zugmonitor",
  );
};
const topBar = (right, w) =>
  d(
    {
      width: w,
      alignItems: "center",
      justifyContent: "space-between",
      paddingBottom: 16,
      borderBottom: `3px solid ${C.ink}`,
      fontSize: 24,
      fontWeight: 500,
      color: C.ink2,
    },
    watermark(),
    d({}, right),
  );
const footer = (w, t, small = 20) =>
  d(
    {
      width: w,
      alignItems: "flex-end",
      justifyContent: "space-between",
      paddingTop: 14,
      borderTop: `2px solid ${C.rule}`,
      fontSize: small,
      color: C.muted,
      lineHeight: 1.3,
    },
    d({ flexDirection: "column", maxWidth: w - 400 }, t("card.data")),
    d({ fontSize: small + 4, fontWeight: 600, color: C.ink }, SITE_HOST),
  );
const sheet = (w, hh, pad, right, t, ...content) =>
  d(
    {
      flexDirection: "column",
      width: w,
      height: hh,
      background: C.paper,
      fontFamily: SANS,
      fontWeight: 500,
      color: C.ink,
    },
    d(
      { flexDirection: "column", flexGrow: 1, padding: `${pad[0]}px ${pad[1]}px ${pad[2]}px` },
      topBar(right, w - 2 * pad[1]),
      d({ flexDirection: "column", flexGrow: 1 }, ...content),
      footer(w - 2 * pad[1], t, w > 1100 && hh > 1300 ? 24 : 20),
    ),
  );
const vrule = () => d({ width: 2, background: C.rule, alignSelf: "stretch", margin: "0 40px" });
const wideSheet = (right, t, left, body) =>
  sheet(W, H, [34, 60, 26], right, t, d({ flexGrow: 1, alignItems: "center" }, left, vrule(), body));

function ruleBar(label, small, value, text, o) {
  const color = lateColor(o.colorFrom ?? value);
  const fill = o.db
    ? {
        backgroundImage: `repeating-linear-gradient(135deg, ${color} 0px, ${color} 7px, #ffffff 7px, #ffffff 12px)`,
      }
    : { background: color };
  return d(
    { alignItems: "center", marginTop: o.gap },
    d(
      { flexDirection: "column", width: o.labelW, fontSize: o.fs, fontWeight: 600, lineHeight: 1.15 },
      d({}, label),
      small ? d({ fontSize: Math.round(o.fs * 0.82), fontWeight: 500, color: C.muted }, small) : null,
    ),
    d(
      { flexGrow: 1, height: o.barH, background: C.track, position: "relative" },
      d({
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        width: `${Math.max(0.8, Math.min(100, value))}%`,
        ...fill,
      }),
    ),
    d(
      {
        width: o.valW,
        justifyContent: "flex-end",
        fontFamily: COND,
        fontWeight: 800,
        fontSize: Math.round(o.fs * 1.7),
        lineHeight: 1,
      },
      text,
    ),
  );
}

function figure(avg, pct, pct6, sentence, t, lang, o) {
  const big = d(
    {
      alignItems: "flex-end",
      fontFamily: COND,
      fontWeight: 800,
      fontSize: o.big,
      lineHeight: 0.8,
      letterSpacing: -4,
      color: C.ink,
    },
    String(Math.max(0, Math.round(avg))),
    d(
      {
        fontSize: Math.round(o.big * 0.36),
        lineHeight: 1,
        marginLeft: 10,
        marginBottom: Math.round(o.big * 0.04),
        letterSpacing: 0,
      },
      t("unit.min"),
    ),
  );
  return d(
    { flexDirection: "column", width: o.width },
    o.stack
      ? d({ flexDirection: "column" }, big, d({ marginTop: 18 }, rich(sentence, o.sentence)))
      : d(
          { alignItems: "flex-end" },
          big,
          d({ flexGrow: 1, marginLeft: o.gapText, paddingBottom: 4 }, rich(sentence, o.sentence)),
        ),
    d(
      { flexDirection: "column", marginTop: o.barsTop },
      ruleBar(t("rule.ours"), t("rule.ours15"), pct, fmtShare(pct, lang), { ...o.bar, db: false }),
      // FlixTrain (o.flix): the 6-minute bar is our count at DB's threshold, labelled "6+ min late" alone, never
      // "DB's own rule" (as on the page, components/Figure.tsx).
      pct6 !== null && pct6 !== undefined
        ? ruleBar(o.flix ? t("rule.db6") : t("rule.db"), o.flix ? null : t("rule.db6"), pct6, fmtShare(pct6, lang), {
            ...o.bar,
            db: true,
            colorFrom: pct,
          })
        : null,
    ),
  );
}

const WIDE_FIG = {
  width: 560,
  stack: true,
  big: 190,
  sentence: 29,
  gapText: 22,
  barsTop: 26,
  bar: { gap: 14, labelW: 190, valW: 100, barH: 26, fs: 20 },
};
const TALL_FIG = {
  width: 952,
  big: 330,
  sentence: 44,
  gapText: 30,
  barsTop: 40,
  bar: { gap: 22, labelW: 290, valW: 150, barH: 34, fs: 30 },
};
const nameSize = (r, width, max) =>
  Math.max(
    46,
    Math.min(max, Math.floor(width / (0.5 * Math.max(cardName(r.from).length, cardName(r.to).length + 1.5)))),
  );
const routeNames = (r, size) =>
  d(
    { flexDirection: "column", fontFamily: COND, fontWeight: 800, fontSize: size, lineHeight: 0.98 },
    d({ whiteSpace: "nowrap" }, cardName(r.from)),
    d(
      { alignItems: "center", whiteSpace: "nowrap" },
      arrow(Math.round(size * 0.72)),
      d({ marginLeft: Math.round(size * 0.12) }, cardName(r.to)),
    ),
  );
const trainName = (name, width, max) =>
  d(
    {
      fontFamily: COND,
      fontWeight: 800,
      fontSize: Math.max(60, Math.min(max, Math.floor(width / (0.5 * name.length)))),
      lineHeight: 0.95,
    },
    name,
  );
const factRow = (value, label, size) =>
  d(
    {
      alignItems: "baseline",
      justifyContent: "space-between",
      padding: `${Math.round(size * 0.32)}px 0`,
      borderBottom: `2px solid ${C.rule}`,
      fontSize: size,
    },
    d({ color: C.ink2, maxWidth: "70%" }, label),
    d({ fontFamily: COND, fontWeight: 800, fontSize: Math.round(size * 1.6) }, value),
  );

function curveChart(points, w, hh, o = {}) {
  const top = Math.max(...points.map((p) => p[1])),
    color = o.color ?? lateColor;
  const ymax = o.ymax ? o.ymax(top) : Math.min(100, Math.max(40, Math.ceil((top * 1.18) / 10) * 10));
  const padX = 20,
    padY = 20;
  const x = (i) => padX + (i * (w - 2 * padX)) / (points.length - 1);
  const y = (v) => hh - padY - (v / ymax) * (hh - 2 * padY);
  const grid = [0, 0.5, 1].map((f) =>
    h("path", {
      d: `M${padX} ${y(ymax * f)}H${w - padX}`,
      stroke: C.rule,
      strokeWidth: 2,
      strokeDasharray: f === 0 ? undefined : "6 8",
    }),
  );
  const line = h("path", {
    d: points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(p[1])}`).join(" "),
    stroke: C.ink,
    strokeWidth: 5,
    fill: "none",
    strokeLinejoin: "round",
  });
  const dots = points.map((p, i) =>
    h("circle", {
      cx: x(i),
      cy: y(p[1]),
      r: i === points.length - 1 ? 12 : 8,
      fill: color(p[1]),
      stroke: C.paper,
      strokeWidth: 3,
    }),
  );
  return { ymax, svg: h("svg", { width: w, height: hh, viewBox: `0 0 ${w} ${hh}` }, grid, line, dots) };
}

function homeCard(stats, t, lang) {
  const {
      window: w,
      recap: { longDistance: ld },
    } = stats,
    span = spanLabel(w.firstMonth, w.lastMonth, lang);
  return wideSheet(
    span,
    t,
    d(
      { flexDirection: "column", width: 480 },
      d(
        { fontFamily: COND, fontWeight: 800, fontSize: lang === "de" ? 84 : 92, lineHeight: 0.98 },
        t("home.title"),
      ),
      d(
        { fontSize: 24, color: C.ink2, marginTop: 22, lineHeight: 1.3 },
        t("home.networkBasis", { trips: fmtInt(ld.measured, lang), span }),
      ),
    ),
    figure(ld.avgDelayMin, ld.latePct, ld.late6Pct, t("fig.home"), t, lang, WIDE_FIG),
  );
}

/** The FlixTrain hub's card (/flixtrain/), from the same figures and window rules as the page (lib/data.ts
 *  getFlixHub): FlixTrain's own figure from types.json, or until that file exists the verified 60+ shares of
 *  compensation.json (FLX against ICE). Null when neither is there for the site's window: the hub then keeps the
 *  home card. */
function flixHub(stats, comp, types) {
  const w = stats.window,
    same = (x) => x?.window?.firstMonth === w.firstMonth && x?.window?.lastMonth === w.lastMonth;
  const flx = same(types) ? types.types?.FLX : null,
    db = same(types) ? types.groups?.["ICE+IC"] : null;
  if (
    flx &&
    db &&
    [...(db.types ?? [])].sort().join() === "IC,ICE" &&
    flx.avgDelayMin != null &&
    flx.latePct != null &&
    db.avgDelayMin != null
  )
    return { full: flx };
  const cf = comp?.types?.FLX,
    ci = comp?.types?.ICE;
  return same(comp) && cf?.p60 != null && ci?.p60 != null
    ? { lite: { flxP60: cf.p60, iceP60: ci.p60, measured: cf.measured } }
    : null;
}

function flixCard(hub, stats, t, lang) {
  const w = stats.window,
    span = spanLabel(w.firstMonth, w.lastMonth, lang),
    measured = hub.full ? hub.full.measured : hub.lite.measured;
  const left = d(
    { flexDirection: "column", width: 480 },
    d({ fontFamily: COND, fontWeight: 800, fontSize: 92, lineHeight: 0.98 }, t("flx.h1")),
    d(
      { fontSize: 24, color: C.ink2, marginTop: 22, lineHeight: 1.3 },
      t("home.networkBasis", { trips: fmtInt(measured, lang), span }),
    ),
  );
  if (hub.full)
    return wideSheet(
      span,
      t,
      left,
      figure(hub.full.avgDelayMin, hub.full.latePct, hub.full.late6Pct, t("flx.fig"), t, lang, {
        ...WIDE_FIG,
        flix: true,
      }),
    );
  // The page's own sentence: "**16.0%** of FlixTrain trips reached their last stop 60+ minutes late. ICE trains: 7.2%."
  // The bold share at the start becomes the card's big number, the rest its sentence.
  const text = t("flx.lite", { p60: fmtShare1(hub.lite.flxP60, lang), ice60: fmtShare1(hub.lite.iceP60, lang) }),
    parts = text.split("**");
  const right =
    parts.length === 3 && parts[0].trim() === ""
      ? d(
          { flexDirection: "column", width: WIDE_FIG.width },
          d(
            { fontFamily: COND, fontWeight: 800, fontSize: 170, lineHeight: 0.8, letterSpacing: -4, color: C.ink },
            parts[1],
          ),
          // keepNbsp: "7,2 %" stays on one line.
          d({ marginTop: 26 }, rich(parts[2].trim(), 32, C.ink, 600, true)),
        )
      : d({ width: WIDE_FIG.width }, rich(text, 36, C.ink, 600, true));
  return wideSheet(span, t, left, right);
}

function unitKind(u, t) {
  const kind = u.category === "longDistance" ? t("res.kind.0") : t("res.kind.1");
  return {
    kindLine:
      u.rank.minutes != null && u.category === "longDistance"
        ? t("unit.rankLine", { kind, n: u.rank.minutes })
        : kind,
    regional: u.category === "regional",
  };
}

function unitCard(u, late, span, t, lang) {
  const { kindLine, regional } = unitKind(u, t);
  return wideSheet(
    span,
    t,
    d(
      { flexDirection: "column", width: 480 },
      d({ fontSize: 22, fontWeight: 600, color: C.ink2, marginBottom: 10 }, kindLine),
      trainName(u.name, 480, 150),
      d(
        {
          flexWrap: "wrap",
          alignItems: "center",
          fontSize: 28,
          fontWeight: 500,
          lineHeight: 1.25,
          marginTop: 18,
          color: C.ink2,
        },
        d({ marginRight: 10 }, clip(cardName(u.origin), 28)),
        d({ marginRight: 10, alignItems: "center" }, arrow(26, C.ink2, regional)),
        d({}, clip(cardName(u.dest), 28)),
      ),
      d(
        { fontSize: 22, color: C.muted, marginTop: 16 },
        t("home.networkBasis", { trips: fmtInt(u.measured, lang), span }).replace(/,.*$/, ""),
      ),
    ),
    figure(u.minutes.avg, late, u.late6Pct, t("fig.unit"), t, lang, { ...WIDE_FIG, flix: u.type === "FLX" }),
  );
}

function unitPortrait(u, late, span, t, lang) {
  const { kindLine, regional } = unitKind(u, t),
    min = t("unit.min"),
    stops = u.stops ?? [];
  const chart =
    stops.length >= 3
      ? curveChart(
          stops.map((x) => [cardName(x.name), x.avgDelay]),
          952,
          180,
          { color: delayColor, ymax: (top) => Math.max(20, Math.ceil((top * 1.15) / 10) * 10) },
        )
      : null;
  const bottom = chart
    ? [
        d(
          { justifyContent: "space-between", fontSize: 24, fontWeight: 600, color: C.ink2, marginBottom: 8 },
          d({}, t("unit.stops.cap", { extra: "" }).replace(/\.$/, "")),
          d({}, t("route.card.scale", { pct: `${chart.ymax} ${min}` })),
        ),
        chart.svg,
        d(
          { justifyContent: "space-between", fontSize: 26, fontWeight: 600, marginTop: 6 },
          d({}, clip(cardName(stops[0].name), 26)),
          d({}, clip(cardName(stops[stops.length - 1].name), 26)),
        ),
      ]
    : d(
        { flexDirection: "column", borderTop: `3px solid ${C.ink}` },
        factRow(`${fmt1(u.minutes.avg, lang)} ${min}`, t("unit.avgTile"), 34),
        factRow(fmtShare1(u.fullCancelPct, lang), t("unit.cancTile"), 34),
        u.worstRun ? factRow(`${fmtInt(u.worstRun.delayMin, lang)} ${min}`, t("unit.worst"), 34) : null,
      );
  return sheet(
    1080,
    1350,
    [56, 64, 44],
    span,
    t,
    d({ fontSize: 28, fontWeight: 600, color: C.ink2, marginTop: 34 }, kindLine),
    d({ marginTop: 6 }, trainName(u.name, 952, 190)),
    d(
      {
        flexWrap: "wrap",
        alignItems: "center",
        fontSize: 38,
        fontWeight: 500,
        lineHeight: 1.2,
        marginTop: 14,
        color: C.ink2,
      },
      d({ marginRight: 12 }, clip(cardName(u.origin), 30)),
      d({ marginRight: 12, alignItems: "center" }, arrow(34, C.ink2, regional)),
      d({}, clip(cardName(u.dest), 30)),
    ),
    d(
      { fontSize: 26, color: C.muted, marginTop: 14 },
      t("home.networkBasis", { trips: fmtInt(u.measured, lang), span }).replace(/,.*$/, ""),
    ),
    d(
      { marginTop: 30 },
      figure(u.minutes.avg, late, u.late6Pct, t("fig.unit"), t, lang, {
        ...TALL_FIG,
        flix: u.type === "FLX",
        big: 290,
        sentence: 40,
        barsTop: 30,
      }),
    ),
    d({ flexDirection: "column", flexGrow: 1, justifyContent: "flex-end", marginBottom: 18 }, bottom),
  );
}

const recapRows = (ld, t, lang, size) => [
  factRow(`${fmt1(ld.avgDelayMin, lang)} ${t("unit.min")}`, t("recap.fact.avg"), size),
  factRow(fmtShare1(ld.late60Pct, lang), t("recap.fact.late60"), size),
  factRow(fmtShare1(ld.cancelledPct, lang), t("recap.fact.canc"), size),
];

const recapWide = (f, t, lang) =>
  wideSheet(
    f.span,
    t,
    d(
      { flexDirection: "column", width: 480 },
      d({ fontFamily: COND, fontWeight: 800, fontSize: 70, lineHeight: 0.98 }, t("recap.title")),
      d({ flexDirection: "column", marginTop: 22 }, recapRows(f.ld, t, lang, 22)),
    ),
    figure(f.ld.avgDelayMin, f.ld.latePct, f.ld.late6Pct, t("fig.home"), t, lang, WIDE_FIG),
  );

const recapTall = (f, t, lang) =>
  sheet(
    1080,
    1920,
    [60, 64, 54],
    f.span,
    t,
    d(
      { fontFamily: COND, fontWeight: 800, fontSize: 124, lineHeight: 0.96, marginTop: 56 },
      t("recap.title"),
    ),
    d(
      { fontSize: 32, color: C.ink2, marginTop: 20 },
      t("home.networkBasis", { trips: fmtInt(f.ld.measured, lang), span: f.span }),
    ),
    d(
      { marginTop: lang === "de" ? 56 : 80 },
      figure(f.ld.avgDelayMin, f.ld.latePct, f.ld.late6Pct, t("fig.home"), t, lang, {
        ...TALL_FIG,
        big: lang === "de" ? 380 : 420,
        sentence: 48,
        stack: lang === "de",
      }),
    ),
    d({ flexDirection: "column", marginTop: 90 }, ...recapRows(f.ld, t, lang, 36)),
    d(
      { fontSize: 32, lineHeight: 1.3, color: C.ink2, marginTop: 40, marginBottom: 20 },
      t("recap.regional", {
        avg: fmt1(f.reg.avgDelayMin, lang),
        late: fmtShare1(f.reg.latePct, lang),
        canc: fmtShare1(f.reg.cancelledPct, lang),
      }),
    ),
  );

const pickRow = (label, [type, num, pct], color, lang) =>
  d(
    {
      alignItems: "center",
      justifyContent: "space-between",
      padding: "10px 0",
      borderBottom: `2px solid ${C.rule}`,
    },
    d(
      { flexDirection: "column" },
      d({ fontSize: 24, fontWeight: 600, color: C.ink2 }, label),
      d({ fontFamily: COND, fontWeight: 800, fontSize: 52, lineHeight: 1.05 }, `${type} ${num}`),
    ),
    d({ fontFamily: COND, fontWeight: 800, fontSize: 72, color }, fmtShare1(pct, lang)),
  );

function routePortrait(r, t, lang, span) {
  const chart = r.curve ? curveChart(r.curve.points, 952, 180) : null,
    pts = r.curve ? r.curve.points : [];
  const picks =
    !chart && r.bestTrain && r.worstTrain
      ? d(
          { flexDirection: "column", borderTop: `3px solid ${C.ink}` },
          d({ fontSize: 26, fontWeight: 600, color: C.ink2, margin: "14px 0 4px" }, t("route.picks.title")),
          pickRow(t("route.picks.best"), r.bestTrain, lateColor(r.bestTrain[2]), lang),
          pickRow(t("route.picks.worst"), r.worstTrain, lateColor(r.worstTrain[2]), lang),
        )
      : null;
  return sheet(
    1080,
    1350,
    [56, 64, 44],
    span,
    t,
    d({ marginTop: 34 }, routeNames(r, nameSize(r, 950, 140))),
    d(
      { fontSize: 28, color: C.ink2, marginTop: 16 },
      t("route.card.facts", { trains: fmtInt(r.trains, lang), trips: fmtInt(r.trips, lang) }),
    ),
    d(
      { marginTop: 34 },
      figure(r.avg, r.late, r.late6, t("fig.route", { to: cardName(r.to) }), t, lang, {
        ...TALL_FIG,
        big: 290,
        sentence: 40,
        barsTop: 32,
      }),
    ),
    d(
      { flexDirection: "column", flexGrow: 1, justifyContent: "flex-end", marginBottom: 18 },
      chart
        ? [
            d(
              {
                justifyContent: "space-between",
                fontSize: 24,
                fontWeight: 600,
                color: C.ink2,
                marginBottom: 8,
              },
              d({}, t("route.card.curve", { train: r.curve.train })),
              d({}, t("route.card.scale", { pct: `${chart.ymax}%` })),
            ),
            chart.svg,
            d(
              { justifyContent: "space-between", fontSize: 26, fontWeight: 600, marginTop: 6 },
              d({}, clip(pts[0][0], 26)),
              d({}, clip(pts[pts.length - 1][0], 26)),
            ),
          ]
        : picks,
    ),
  );
}

const routeWide = (r, t, lang, span) =>
  wideSheet(
    span,
    t,
    d(
      { flexDirection: "column", width: 480 },
      routeNames(r, nameSize(r, 480, 88)),
      d(
        { fontSize: 24, color: C.ink2, marginTop: 22 },
        t("route.card.facts", { trains: fmtInt(r.trains, lang), trips: fmtInt(r.trips, lang) }),
      ),
    ),
    figure(r.avg, r.late, r.late6, t("fig.route", { to: cardName(r.to) }), t, lang, WIDE_FIG),
  );

function leagueRow(r, i, top, o) {
  const barW = Math.max(3, Math.round((r.avg / top) * 100));
  return d(
    { alignItems: "center", height: o.rowH, borderBottom: `2px solid ${C.rule}` },
    d({ width: o.rankW, fontFamily: COND, fontWeight: 800, fontSize: o.fs + 6, color: C.ink2 }, String(i)),
    d(
      { flexDirection: "column", flexGrow: 1 },
      d(
        {
          alignItems: "center",
          fontFamily: COND,
          fontWeight: 800,
          fontSize: o.fs,
          lineHeight: 1.05,
          whiteSpace: "nowrap",
        },
        clip(cardName(r.from), 19),
        d({ margin: "0 8px" }, arrow(Math.round(o.fs * 0.74))),
        clip(cardName(r.to), 19),
      ),
      d(
        { width: o.barW, height: o.barH, background: C.track, marginTop: 6, position: "relative" },
        d({
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: `${barW}%`,
          background: delayColor(r.avg),
        }),
      ),
    ),
    d(
      { flexDirection: "column", alignItems: "flex-end", width: o.valW },
      d(
        { fontFamily: COND, fontWeight: 800, fontSize: o.fs + 12, lineHeight: 1 },
        `${fmt1(r.avg, o.lang)} ${o.min}`,
      ),
      o.db
        ? d({ fontSize: o.fs * 0.55, color: C.muted, marginTop: 2 }, `${fmtShare(r.late, o.lang)} 15+`)
        : null,
    ),
  );
}

function leaguePortrait(worst, best, t, lang, span, n) {
  const top = Math.max(...worst.map((r) => r.avg)),
    de = lang === "de";
  const o = {
    rowH: de ? 96 : 104,
    rankW: 64,
    fs: 40,
    barW: 560,
    barH: 14,
    valW: 210,
    lang,
    db: true,
    min: t("unit.min"),
  };
  return sheet(
    1080,
    1350,
    [56, 64, 44],
    span,
    t,
    d(
      {
        fontFamily: COND,
        fontWeight: 800,
        fontSize: de ? 90 : 116,
        lineHeight: 0.96,
        marginTop: de ? 26 : 34,
      },
      t("routes.card.title"),
    ),
    d({ fontSize: 28, color: C.ink2, marginTop: 14, marginBottom: 22 }, t("routes.card.sub", { n })),
    d(
      { flexDirection: "column", borderTop: `3px solid ${C.ink}` },
      worst.map((r, i) => leagueRow(r, i + 1, top, o)),
    ),
    d(
      { fontFamily: COND, fontWeight: 800, fontSize: 36, marginTop: 24, marginBottom: 4, color: C.safe },
      t("routes.card.best"),
    ),
    d(
      { flexDirection: "column", flexGrow: 1 },
      best.map((r, i) =>
        leagueRow(r, n - best.length + i + 1, top, { ...o, rowH: de ? 80 : 84, fs: 34, barW: 560, db: true }),
      ),
    ),
  );
}

function alarmCard(t) {
  const copy = key => key === "card.data" ? t("alarm.saved") : t(key);
  return wideSheet("ICE · IC · EC", copy,
    d({ flexDirection:"column", width:620 },
      d({fontFamily:COND,fontWeight:800,fontSize:86,lineHeight:1.04},t("alarm.title")),
      d({fontSize:27,color:C.ink2,marginTop:24,lineHeight:1.3},t("alarm.desc"))),
    d({width:350,justifyContent:"center"},
      h("svg",{width:300,height:300,viewBox:"0 0 300 300",fill:"none",stroke:C.ink,strokeWidth:11,strokeLinecap:"round",strokeLinejoin:"round"},
        h("path",{d:"M78 123a72 72 0 0 1 144 0c0 65 29 85 29 85H49s29-20 29-85Z M121 241a32 32 0 0 0 58 0 M39 101Q44 60 79 32 M261 101Q256 60 221 32"}))));
}

function arrivalCard(t, span, mode = "by", portrait = false) {
  const work = mode === "work", hour = mode === "early" ? 10 : 9;
  const hand = (angle, inner, outer, strokeWidth) => {
    const x = Math.sin(angle), y = -Math.cos(angle);
    return h("line", { x1: 180 + inner*x, y1: 180 + inner*y, x2: 180 + outer*x, y2: 180 + outer*y,
      stroke: C.ink, strokeWidth });
  };
  const copy = key => work && key === "card.data" ? t("work.buffer") : t(key);
  const title = d({ flexDirection: "column", width: portrait ? 952 : 610, marginTop: portrait ? 54 : 0 },
    d({ fontFamily: COND, fontWeight: 800, fontSize: portrait ? 98 : 74, lineHeight: 1.02 }, t(mode + ".title")),
    d({ fontSize: portrait ? 38 : 25, color: C.ink2, marginTop: 24, lineHeight: 1.28 }, t(mode + ".desc")));
  const size = portrait ? 515 : 340;
  const clock = d({ width: portrait ? 952 : 380, marginTop: portrait ? 56 : 0, justifyContent: "center" },
    h("svg", { width: size, height: size, viewBox: "0 0 360 360" },
      h("circle", { cx: 180, cy: 180, r: 175, fill: "none", stroke: C.ink, strokeWidth: 7 }),
      Array.from({ length: 60 }, (_, i) => hand(i * Math.PI / 30, i % 5 ? 151 : 124, 160, i % 5 ? 3 : 11)),
      hand(0, -20, 141, 10), hand((hour - 12) * Math.PI / 6, -20, 109, 16),
      h("circle", { cx: 180, cy: 180, r: 14, fill: C.ink })));
  return portrait
    ? sheet(1080, 1350, [56, 64, 44], span, copy, title, clock)
    : wideSheet(work ? "ICE · IC · EC" : span, copy, title, clock);
}

function transferCard(file, t, lang, portrait) {
  const col = file.params.walk.indexOf(2);
  const rows = file.stations
    .map(({ name, gaps }) => ({ name, row: gaps.find(([gap, n]) => gap === 10 && n >= 500) }))
    .filter(({ row }) => row)
    .sort((a, b) => b.row[1] - a.row[1])
    .slice(0, 5);
  if (rows.length !== 5 || col < 0) throw new Error("Missing transfer card data");
  const span = spanLabel(file.window.firstMonth, file.window.lastMonth, lang);
  const title = d(
    { flexDirection: "column", width: portrait ? 952 : 426, marginTop: portrait ? 44 : 0 },
    d({ fontFamily: COND, fontWeight: 800, fontSize: portrait ? 96 : 72, lineHeight: 0.99 },
      t("transfer.title", { gap: 10 })),
    d({ color: C.ink2, fontSize: portrait ? 36 : 24, marginTop: 22, lineHeight: 1.26 }, t("transfer.card")),
  );
  const chart = d(
    { flexDirection: "column", width: portrait ? 952 : 572, marginTop: portrait ? 42 : 0 },
    rows.map(({ name, row }) => {
      const pct = (100 * row[3 + col]) / row[1];
      return d(
        { flexDirection: "column", marginBottom: portrait ? 30 : 14 },
        d({ alignItems: "baseline", justifyContent: "space-between", marginBottom: portrait ? 12 : 7 },
          d({ fontSize: portrait ? 44 : 30, fontWeight: 600 }, cardName(name)),
          d({ fontSize: portrait ? 60 : 38, fontFamily: COND, fontWeight: 800 }, fmtShare(pct, lang))),
        d({ width: "100%", height: portrait ? 16 : 10, background: C.track },
          d({ width: pct + "%", height: "100%", background: C.safe })),
      );
    }),
  );
  return portrait
    ? sheet(1080, 1350, [56, 64, 44], span, t, title, chart)
    : wideSheet(span, t, title, chart);
}

function leagueWide(worst, t, lang, span, n) {
  const top = Math.max(...worst.map((r) => r.avg));
  const o = {
    rowH: 78,
    rankW: 48,
    fs: 31,
    barW: 380,
    barH: 12,
    valW: 160,
    lang,
    db: true,
    min: t("unit.min"),
  };
  return wideSheet(
    span,
    t,
    d(
      { flexDirection: "column", width: 400 },
      d({ fontFamily: COND, fontWeight: 800, fontSize: 80, lineHeight: 0.98 }, t("routes.card.title")),
      d({ fontSize: 22, color: C.ink2, marginTop: 18, lineHeight: 1.3 }, t("routes.card.sub", { n })),
    ),
    d(
      { flexDirection: "column", width: 600, borderTop: `3px solid ${C.ink}` },
      worst.slice(0, 5).map((r, i) => leagueRow(r, i + 1, top, o)),
    ),
  );
}

function monthVsLine(r, t, lang) {
  const prev = r.prevMonth;
  if (!prev) return null;
  const diff = Math.round((r.longDistance.avgDelayMin - prev.avgDelayMin) * 10) / 10,
    prevLabel = monthLong(prev.month, lang),
    prevAvg = fmt1(prev.avgDelayMin, lang);
  return diff < 0
    ? t("month.vsDown", { diff: fmt1(-diff, lang), prev: prevLabel, prevAvg })
    : diff > 0
      ? t("month.vsUp", { diff: fmt1(diff, lang), prev: prevLabel, prevAvg })
      : t("month.vsSame", { prev: prevLabel, prevAvg });
}

function monthWide(r, t, lang) {
  const label = monthLong(r.month, lang),
    ld = r.longDistance,
    reg = r.regional,
    sp = lang === "de" ? NBSP : " ",
    vsLine = monthVsLine(r, t, lang);
  const worseLine =
    r.worseMonths === 0
      ? t("month.worse0", { n: r.windowMonths })
      : t("month.worse", { worse: r.worseMonths, n: r.windowMonths });
  return wideSheet(
    t("month.kicker"),
    t,
    d(
      { flexDirection: "column", width: 480 },
      d({ fontFamily: COND, fontWeight: 800, fontSize: 74, lineHeight: 0.98 }, label),
      d({ flexDirection: "column", marginTop: 22 }, [
        factRow(`${fmt1(ld.medianDelayMin, lang)}${sp}${t("unit.min")}`, t("month.fact.median"), 22),
        factRow(fmtShare1(ld.fullCancelPct, lang), t("month.fact.canc"), 22),
        factRow(`${fmt1(reg.avgDelayMin, lang)}${sp}${t("unit.min")}`, t("month.fact.regional"), 22),
      ]),
    ),
    d(
      { flexDirection: "column", width: 560 },
      d(
        {
          alignItems: "flex-end",
          fontFamily: COND,
          fontWeight: 800,
          fontSize: 190,
          lineHeight: 0.8,
          letterSpacing: -4,
          color: C.ink,
        },
        String(Math.max(0, Math.round(ld.avgDelayMin))),
        d({ fontSize: 68, lineHeight: 1, marginLeft: 10, marginBottom: 8, letterSpacing: 0 }, t("unit.min")),
      ),
      d({ marginTop: 18 }, rich(t("month.fig", { month: label }), 29)),
      vsLine
        ? d({ fontSize: 22, fontWeight: 600, color: C.ink2, marginTop: 22, lineHeight: 1.25 }, vsLine)
        : null,
      d({ fontSize: 20, color: C.muted, marginTop: 8, lineHeight: 1.25 }, worseLine),
    ),
  );
}

function monthTrainRow(row, i, top, lang, min) {
  const sp = lang === "de" ? NBSP : " ",
    barW = Math.max(3, Math.round((Math.max(0, row.avg) / top) * 100));
  return d(
    { alignItems: "center", height: 84, borderBottom: `2px solid ${C.rule}` },
    d({ width: 48, fontFamily: COND, fontWeight: 800, fontSize: 36, color: C.ink2 }, String(i)),
    d(
      { flexDirection: "column", flexGrow: 1 },
      d(
        { alignItems: "center", whiteSpace: "nowrap" },
        d({ fontFamily: COND, fontWeight: 800, fontSize: 36, lineHeight: 1 }, row.name),
        d(
          { alignItems: "center", fontSize: 22, color: C.muted, marginLeft: 14 },
          clip(cardName(row.origin), 18),
          d({ margin: "0 6px" }, arrow(18, C.muted)),
          clip(cardName(row.dest), 18),
        ),
      ),
      d(
        { width: 620, height: 12, background: C.track, marginTop: 8, position: "relative" },
        d({
          position: "absolute",
          left: 0,
          top: 0,
          bottom: 0,
          width: `${barW}%`,
          background: delayColor(Math.max(0, row.avg)),
        }),
      ),
    ),
    d(
      {
        width: 190,
        justifyContent: "flex-end",
        fontFamily: COND,
        fontWeight: 800,
        fontSize: 44,
        lineHeight: 1,
      },
      `${fmt1(row.avg, lang)}${sp}${min}`,
    ),
  );
}

function monthPortrait(r, t, lang) {
  const label = monthLong(r.month, lang),
    ld = r.longDistance,
    reg = r.regional,
    sp = lang === "de" ? NBSP : " ",
    min = t("unit.min"),
    vsLine = monthVsLine(r, t, lang);
  const worst = r.worstTrains.slice(0, 5),
    top = Math.max(1, ...worst.map((x) => x.avg));
  const statCell = (l, v, last = false) =>
    d(
      {
        flexDirection: "column",
        flexGrow: 1,
        paddingRight: last ? 0 : 20,
        marginRight: last ? 0 : 20,
        borderRight: last ? "none" : `2px solid ${C.rule}`,
      },
      d({ fontSize: 22, color: C.muted, fontWeight: 500 }, l),
      d({ fontFamily: COND, fontWeight: 800, fontSize: 48, lineHeight: 1.05, marginTop: 4 }, v),
    );
  return sheet(
    1080,
    1350,
    [56, 64, 44],
    t("month.kicker"),
    t,
    d({ fontFamily: COND, fontWeight: 800, fontSize: 108, lineHeight: 0.96, marginTop: 26 }, label),
    d(
      { fontSize: 26, color: C.ink2, marginTop: 12 },
      t("month.lede", { measured: fmtInt(ld.measured, lang), runs: fmtInt(ld.runs, lang) }),
    ),
    d(
      { alignItems: "flex-end", marginTop: 28 },
      d(
        {
          alignItems: "flex-end",
          fontFamily: COND,
          fontWeight: 800,
          fontSize: lang === "de" ? 220 : 240,
          lineHeight: 0.8,
          letterSpacing: -4,
          color: C.ink,
        },
        String(Math.max(0, Math.round(ld.avgDelayMin))),
        d({ fontSize: 78, lineHeight: 1, marginLeft: 10, marginBottom: 10, letterSpacing: 0 }, min),
      ),
      d(
        { flexDirection: "column", flexGrow: 1, marginLeft: 28, paddingBottom: 6 },
        rich(t("month.fig", { month: label }), 36),
        vsLine
          ? d({ fontSize: 24, fontWeight: 600, color: C.ink2, marginTop: 10, lineHeight: 1.2 }, vsLine)
          : null,
      ),
    ),
    d(
      {
        marginTop: 30,
        padding: "18px 0",
        borderTop: `3px solid ${C.ink}`,
        borderBottom: `2px solid ${C.rule}`,
      },
      statCell(t("month.fact.median"), `${fmt1(ld.medianDelayMin, lang)}${sp}${min}`),
      statCell(t("month.fact.canc"), fmtShare1(ld.fullCancelPct, lang)),
      statCell(t("month.fact.regional"), `${fmt1(reg.avgDelayMin, lang)}${sp}${min}`, true),
    ),
    d(
      { flexDirection: "column", flexGrow: 1, marginTop: 28 },
      d({ fontFamily: COND, fontWeight: 800, fontSize: 34, marginBottom: 8 }, t("month.card.worst")),
      d(
        { flexDirection: "column", borderTop: `2px solid ${C.ink}` },
        worst.map((row, i) => monthTrainRow(row, i + 1, top, lang, min)),
      ),
    ),
  );
}

const readJson = async (file) => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    throw new Error(`cannot read ${path.relative(ROOT, file)}: ${e.message}`);
  }
};
async function readUnits(folder) {
  const dir = path.join(DATA_DIR, folder),
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  if (!files.length) throw new Error(`data/${folder}/ has no files`);
  const units = await Promise.all(files.map((f) => readJson(path.join(dir, f))));
  units.forEach((u, i) => {
    if (`${u.slug}.json` !== files[i]) throw new Error(`${folder}/${files[i]} has slug "${u.slug}"`);
  });
  return units;
}

async function readSearchShards() {
  const sdir = path.join(DATA_DIR, "search"),
    rows = [];
  for (const name of (await fs.readdir(sdir)).sort())
    if (/^s-.+\.json$/.test(name)) rows.push(...(await readJson(path.join(sdir, name))));
  return rows;
}

async function readMonths(shards) {
  const bySlug = new Map(),
    mdir = path.join(DATA_DIR, "months");
  for (const f of (await fs.readdir(mdir).catch(() => [])).sort())
    if (/^\d{4}-\d{2}\.json$/.test(f)) bySlug.set(f.slice(0, 7), await readJson(path.join(mdir, f)));
  const mf = path.join(DATA_DIR, "monthly.json");
  if (
    await fs.stat(mf).then(
      () => true,
      () => false,
    )
  ) {
    const m = await readJson(mf),
      ldSeries = m.series.longDistance,
      latest = ldSeries.at(-1);
    if (latest && !bySlug.has(latest.month)) {
      const reg = m.series.regional.find((x) => x.month === latest.month);
      if (reg) {
        const origins = await readJson(path.join(DATA_DIR, "foreign-origins.json")).catch(() => ({})),
          trains = [];
        for (const r of shards) {
          if (r[2] !== 0) continue;
          const hit = (r[17] || []).find((x) => x[0] === latest.month && x[1] >= 15);
          if (!hit) continue;
          const name = `${r[0]} ${r[1]}`;
          trains.push({
            name,
            slug: typeof r[12] === "string" ? r[12] : `${r[0]}-${r[1]}`.toLowerCase(),
            origin: origins[name]?.[0] ?? r[9],
            dest: r[10],
            runs: hit[1],
            avg: Math.round(hit[2] * 10) / 10,
          });
        }
        const prev = ldSeries.length > 1 ? ldSeries.at(-2) : null;
        bySlug.set(latest.month, {
          month: latest.month,
          generatedAt: m.generatedAt,
          windowMonths: ldSeries.length,
          worseMonths: ldSeries.filter((x) => x.avgDelayMin > latest.avgDelayMin).length,
          longDistance: {
            runs: latest.runs,
            measured: latest.measured,
            avgDelayMin: latest.avgDelayMin,
            medianDelayMin: latest.medianDelayMin,
            fullCancelPct: latest.fullCancelPct,
          },
          prevMonth: prev
            ? { month: prev.month, avgDelayMin: prev.avgDelayMin, fullCancelPct: prev.fullCancelPct }
            : null,
          regional: {
            runs: reg.runs,
            measured: reg.measured,
            avgDelayMin: reg.avgDelayMin,
            fullCancelPct: reg.fullCancelPct,
          },
          minTrainRuns: 15,
          worstTrains: [...trains]
            .sort((a, b) => b.avg - a.avg || b.runs - a.runs || a.name.localeCompare(b.name))
            .slice(0, 10),
          bestTrains: [...trains]
            .sort((a, b) => a.avg - b.avg || b.runs - a.runs || a.name.localeCompare(b.name))
            .slice(0, 5),
        });
      }
    }
  }
  return [...bySlug.values()].sort((a, b) => b.month.localeCompare(a.month));
}

const CACHE_DIR = path.join(ROOT, ".next", "cache", "og-cards"),
  RENDER_VERSION = "3";
const cacheUsed = new Set(),
  cacheStats = { hit: 0, drawn: 0 };
let fontKey = "";

async function render(node, fonts, file, w = W, hh = H, compress = false) {
  const packed = compress && sharp ? 1 : 0;
  const key = createHash("sha1")
    .update(RENDER_VERSION)
    .update(fontKey)
    .update(`${w}x${hh}:${packed}:`)
    .update(JSON.stringify(node))
    .digest("hex")
    .slice(0, 28);
  const cached = path.join(CACHE_DIR, `${key}.png`);
  if (!SAMPLE) cacheUsed.add(cached);
  try {
    await fs.copyFile(cached, file);
    cacheStats.hit += 1;
    return;
  } catch {}
  const rendered = new Resvg(await satori(node, { width: w, height: hh, fonts }), {
    fitTo: { mode: "width", value: w },
    font: { loadSystemFonts: false },
  }).render();
  const { width, height, pixels } = rendered;
  for (let y = height - 10; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (Math.abs(pixels[i] - 0xfa) + Math.abs(pixels[i + 1] - 0xfa) + Math.abs(pixels[i + 2] - 0xf8) > 24)
        throw new Error(`content touches the bottom edge of ${path.basename(file)} at y=${y}`);
    }
  const png = rendered.asPng();
  const out = packed
    ? await sharp(png)
        .png({ palette: true, quality: 92, effort: 5, compressionLevel: 9, colours: 160, dither: 0.5 })
        .toBuffer()
    : png;
  await fs.writeFile(file, out);
  if (!SAMPLE) await fs.writeFile(cached, out);
  cacheStats.drawn += 1;
}

const SAMPLE_UNITS = new Set([
  "ice-1541",
  "rb-28-bad-koetzting-cham-oberpf",
  "re-49-friedrichsfeld-niederrhein-wuppertal-hbf",
  "re-25-muenchen-hbf-furth-im-wald",
  "ic-306",
  "flx-1807",
]);
const SAMPLE_ROUTES = new Set([
  "koeln-hbf-berlin-hbf",
  "berlin-suedkreuz-lutherstadt-wittenberg-hbf",
  "muenchen-hbf-nuernberg-hbf",
  "aschaffenburg-hbf-frankfurt-flughafen",
]);

async function main() {
  const started = performance.now(),
    stats = await readJson(path.join(DATA_DIR, "stats.json"));
  const { firstMonth, lastMonth } = stats.window ?? {};
  if (!/^\d{4}-\d{2}$/.test(lastMonth ?? "") || !/^\d{4}-\d{2}$/.test(firstMonth ?? ""))
    throw new Error("stats.json window missing or malformed");
  if (!stats.recap?.longDistance) throw new Error("stats.json recap is missing");
  const units = [...(await readUnits("trains")), ...(await readUnits("lines"))],
    shards = await readSearchShards();
  const typesFile = path.join(DATA_DIR, "types.json");
  const flix = flixHub(
    stats,
    await readJson(path.join(DATA_DIR, "compensation.json")),
    await fs.readFile(typesFile, "utf8").then(JSON.parse, () => null),
  );
  const late = new Map(shards.filter((r) => typeof r[12] === "string").map((r) => [r[12], r[6]]));
  const fonts = await Promise.all(
    FONTS.map(async ({ file, name, weight }) => ({
      name,
      weight,
      style: "normal",
      data: await fs.readFile(path.join(FONT_DIR, file)),
    })),
  );
  fontKey = createHash("sha1")
    .update(Buffer.concat(fonts.map((f) => Buffer.from(f.data))))
    .digest("hex");

  const dir = SAMPLE || path.join(OUT_DIR, lastMonth);
  const prepDir = async (d0) => {
    await fs.rm(d0, { recursive: true, force: true });
    await fs.mkdir(path.join(d0, "de"), { recursive: true });
  };
  if (SAMPLE) await fs.mkdir(SAMPLE, { recursive: true });
  else {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    if (!ONLY_MONTHS) await prepDir(dir);
  }
  const where = (base, lang, name) =>
    SAMPLE
      ? path.join(SAMPLE, `${lang}-${name}.png`)
      : path.join(lang === "de" ? path.join(base, "de") : base, `${name}.png`);
  const runJobs = async (base, lang, jobs, label, forceCompress) => {
    for (const [name, node, w, hh, packed] of jobs) {
      try {
        await render(node, fonts, where(base, lang, name), w, hh, Boolean(forceCompress ?? packed));
      } catch (e) {
        throw new Error(`render ${label}${lang}/${name}.png failed: ${e.message}`);
      }
    }
    return jobs.length;
  };

  const transfers = await readJson(path.join(DATA_DIR, "connections.json"));
  let count = 0,
    routeCount = 0,
    monthCount = 0;
  if (!ONLY_MONTHS)
    for (const lang of ["en", "de"]) {
      const t = makeT(lang),
        span = spanLabel(firstMonth, lastMonth, lang),
        facts = { span, ld: stats.recap.longDistance, reg: stats.recap.regional };
      const jobs = [
        ["train-alerts", alarmCard(t), W, H],
        ["arrive-by", arrivalCard(t, span), W, H],
        ["commute", arrivalCard(t, span, "work"), W, H],
        ["earlier-train", arrivalCard(t, span, "early"), W, H],
        ["earlier-train-portrait", arrivalCard(t, span, "early", true), 1080, 1350],
        ["transfer-times", transferCard(transfers, t, lang, false), W, H],
        ["transfer-times-portrait", transferCard(transfers, t, lang, true), 1080, 1350],
        ["home", homeCard(stats, t, lang), W, H],
        ...(flix ? [["flixtrain", flixCard(flix, stats, t, lang), W, H]] : []),
        ["recap", recapWide(facts, t, lang), W, H],
        ["recap-tall", recapTall(facts, t, lang), 1080, 1920],
        ...units
          .filter((u) => !SAMPLE || SAMPLE_UNITS.has(u.slug))
          .flatMap((u) => {
            const share = late.get(u.slug);
            if (share === undefined) throw new Error(`no search record for ${u.slug}`);
            return [
              [u.slug, unitCard(u, share, span, t, lang), W, H],
              [`${u.slug}-portrait`, unitPortrait(u, share, span, t, lang), 1080, 1350, true],
            ];
          }),
      ];
      count += await runJobs(dir, lang, jobs, "");
    }

  const routesFile = path.join(DATA_DIR, "routes.json");
  if (
    !ONLY_MONTHS &&
    (await fs.stat(routesFile).then(
      () => true,
      () => false,
    ))
  ) {
    const rd = await readJson(routesFile),
      rdir = path.join(OUT_DIR, "routes", lastMonth);
    if (!SAMPLE) {
      await fs.rm(path.join(OUT_DIR, "routes"), { recursive: true, force: true });
      await fs.mkdir(path.join(rdir, "de"), { recursive: true });
    }
    const league = rd.routes.filter((r) => r.rank !== null).sort((a, b) => b.avg - a.avg);
    for (const lang of ["en", "de"]) {
      const t = makeT(lang),
        span = spanLabel(rd.window.firstMonth, rd.window.lastMonth, lang);
      const jobs = [
        ["ranking", leagueWide(league.slice(0, 5), t, lang, span, league.length), W, H],
        [
          "ranking-portrait",
          leaguePortrait(league.slice(0, 5), league.slice(-3), t, lang, span, league.length),
          1080,
          1350,
        ],
        ...rd.routes
          .filter((r) => !SAMPLE || SAMPLE_ROUTES.has(r.slug))
          .flatMap((r) => [
            [r.slug, routeWide(r, t, lang, span), W, H],
            [`${r.slug}-portrait`, routePortrait(r, t, lang, span), 1080, 1350],
          ]),
      ];
      routeCount += await runJobs(rdir, lang, jobs, "routes/", true);
    }
  }

  for (const r of await readMonths(shards)) {
    const mdir = path.join(OUT_DIR, "months", r.month);
    if (!SAMPLE) await prepDir(mdir);
    for (const lang of ["en", "de"]) {
      const t = makeT(lang),
        suf = SAMPLE ? `-${r.month}` : "";
      monthCount += await runJobs(
        mdir,
        lang,
        [
          [`month${suf}`, monthWide(r, t, lang), W, H],
          [`month-portrait${suf}`, monthPortrait(r, t, lang), 1080, 1350],
        ],
        `months/${r.month}/`,
        true,
      );
    }
  }

  if (!SAMPLE && !ONLY_MONTHS) {
    for (const e of await fs.readdir(OUT_DIR, { withFileTypes: true }))
      if (e.isDirectory() && /^\d{4}-\d{2}$/.test(e.name) && e.name !== lastMonth)
        await fs.rm(path.join(OUT_DIR, e.name), { recursive: true, force: true });
  }
  let pruned = 0;
  if (!SAMPLE && !ONLY_MONTHS)
    for (const name of await fs.readdir(CACHE_DIR).catch(() => [])) {
      const f = path.join(CACHE_DIR, name);
      if (!cacheUsed.has(f)) {
        await fs.rm(f, { force: true });
        pruned += 1;
      }
    }
  const ms = Math.round(performance.now() - started);
  console.log(
    ONLY_MONTHS
      ? `og: ${monthCount} month images -> public/og/months/ in ${ms} ms (${cacheStats.hit} cached, ${cacheStats.drawn} drawn)`
      : `og: ${count} images, ${routeCount} routes, ${monthCount} months in ${ms} ms (${cacheStats.hit} cached, ${cacheStats.drawn} drawn, ${pruned} pruned)`,
  );
}

main().catch((e) => {
  console.error(`og: FAILED: ${e.message}`);
  process.exit(1);
});
