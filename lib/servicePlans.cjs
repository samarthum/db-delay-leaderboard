// The same dated plan drives build-time pages, search, live lookups and push.
// Leave the monthly history intact, including per-stop delay measurements.
const { fold } = require("./tripStops.cjs");
const hhmm = m => [Math.floor(m / 60) % 24, m % 60].map(x => String(x).padStart(2, "0")).join(":");

function servicePlans(doc, known) {
  const names = new Map(Object.entries(known).map(([label, s]) => [s.eva, label]));
  const labels = new Map(Object.entries(known).map(([label, s]) => [s.name, label]));
  const label = id => names.get(id) || labels.get(doc.stations[id]) || doc.stations[id];
  const trains = {};
  for (const [name, plan] of Object.entries(doc.trains)) {
    const variants = plan.variants.map(([from, dep, to, arr, days]) =>
      [from, label(from), hhmm(dep), to, label(to), hhmm(arr), days, arr - dep]);
    trains[name] = [...variants[0], ...(variants.length > 1 ? [variants.slice(1)] : [])];
  }
  // The two levels carry different services. A single sparse archive must not
  // switch either off. Only combine station IDs known to be one interchange.
  const berlin = ["8098160", "8011160"];
  const ids = id => berlin.includes(id) ? berlin : [id];

  function stops(raw) {
    const stations = [...raw.stations];
    const byName = new Map(stations.map((n, i) => [fold(n), i]));
    const station = id => {
      const key = fold(doc.stations[id]);
      const old = byName.get(key) ?? byName.get(fold(label(id)));
      if (old !== undefined) return old;
      const i = stations.push(doc.stations[id]) - 1;
      byName.set(key, i);
      return i;
    };
    const byTrain = new Map(raw.trains.map(t => [t[0] + " " + t[1], t]));
    for (const [name, plan] of Object.entries(doc.trains)) {
      const history = new Map(byTrain.get(name)?.[2].map(s => [s[0], s]));
      const calls = plan.calls.map(([id, arr, dep]) => {
        const i = station(id), prev = history.get(i);
        const stats = prev ? prev.slice(3, 8) : [0, 0, null, null, 0];
        return [i, dep === null ? null : dep % 1440, arr === null ? null : arr % 1440,
          ...stats, arr ?? dep];
      });
      byTrain.set(name, [...name.split(" "), calls]);
    }
    return { ...raw, stations, trains: Array.from(byTrain.values()) };
  }
  return { ids, trains, stops, label };
}
module.exports = { servicePlans };
