const fold = (s) =>
  String(s)
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/hauptbahnhof/g, "hbf")
    .replace(/[^a-z0-9]/g, "");

const PRETTY = {
  "Brussel-Zuid": "Bruxelles Midi",
  "Bruxelles-Midi": "Bruxelles Midi",
  "Brussels-Midi": "Bruxelles Midi",
  "Brussel-Noord": "Bruxelles Nord",
  "Bruxelles-Nord": "Bruxelles Nord",
  "Bruxelles-Central": "Bruxelles Central",
  "Brussel-Centraal": "Bruxelles Central",
  "Luik-Guillemins": "Liège-Guillemins",
  "Liège, Guillemins Bf": "Liège-Guillemins",
  "Brussels Airport - Zaventem": "Brussels Airport",
  "Liege-Guillemins": "Liège-Guillemins",
  "Antwerpen-Centraal": "Antwerpen Centraal",
  "Koebenhavn H": "København H",
  "Kobenhavn H": "København H",
  "Koebenhavns Lufthavn st": "Københavns Lufthavn",
  "Praha hlavni nadrazi": "Praha hl.n.",
  "Praha hl. n.": "Praha hl.n.",
};

const stationKey = (name) =>
  String(name)
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/å/g, "a")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/,\s*stazione di .*$/, "")
    .replace(/\/.*$/, "")
    .replace(/hauptbahnhof/g, "hbf")
    .replace(/hlavni\s+nadrazi|\bhl\.?\s*n\.?(?=\s|$)/g, " hln ")
    .replace(/koebenhavn/g, "kobenhavn")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/\b(stazione|bahnhof|station|st|bf|gare)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");

function canonical(name, labels) {
  let n = String(name).trim();
  if (n === n.toUpperCase() && /[A-Z]{3}/.test(n))
    n = n
      .toLowerCase()
      .replace(/(^|[\s\-/(])(\p{L})(\p{L}*)/gu, (_, a, b, c) => a + b.toUpperCase() + c)
      .replace(/\b(Sbb|Hb|Ffs|Cff|Ch)\b/g, (w) => w.toUpperCase());
  n = n.replace(/\s+st$/, "");
  if (PRETTY[n]) return PRETTY[n];
  const k = stationKey(n);
  for (const l of labels || []) if (stationKey(l) === k) return PRETTY[l] || l;
  return n;
}

function spellingCost(name) {
  const n = String(name);
  return (
    (n === n.toUpperCase() && /[A-Z]{3}/.test(n) ? 8 : 0) +
    (/stazione|bahnhof\b|, .* bf$/i.test(n) && !/hauptbahnhof/i.test(n) ? 4 : 0) +
    (/hauptbahnhof|hlavní nádraží|hlavni nadrazi/i.test(n) ? 2 : 0) +
    (/ st$/.test(n) ? 2 : 0) +
    n.length / 100
  );
}

const mod = (m) => ((m % 1440) + 1440) % 1440;

function tripStops(stops, foreignStops, train, record) {
  const [tt, num] = train.split(" ");
  const tr =
    record ||
    stops.trains.filter((t) => t[0] === tt && t[1] === num).sort((x, y) => y[2].length - x[2].length)[0];
  if (!tr) return null;
  const st = tr[2],
    out = st.map((s, i) => ({
      name: stops.stations[s[0]],
      dep: s[1],
      arr: s[2],
      off: s[8],
      cc: null,
      de: i,
    }));
  const f = foreignStops?.trains?.[train],
    a = f ? st.find((s) => stops.stations[s[0]] === f.at) : null;
  if (!a) return out;
  const dwell = a[1] !== null && a[2] !== null ? mod(a[1] - a[2]) : 0,
    base = a[8] + (dwell < 60 ? dwell : 0);
  const here = new Set(out.map((s) => stationKey(s.name)));
  for (const [name, arr, dep] of f.s) {
    if (here.has(stationKey(name))) continue;
    here.add(stationKey(name));
    out.push({
      name,
      dep: dep === null ? null : mod(f.t + dep),
      arr: arr === null ? null : mod(f.t + arr),
      off: base + (arr ?? dep),
      cc: foreignStops.stations?.[name]?.[0] ?? null,
      de: null,
    });
  }
  return out.sort((x, y) => x.off - y.off);
}

module.exports = { fold, stationKey, spellingCost, canonical, tripStops };
