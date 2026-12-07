// Prints, as JSON, every train, line and route page that the data folder in the current directory builds, with the
// names a retired page needs. It runs the site's own code in lib/, so it follows the same rules as the build.
// Run by scripts/retired.mjs: node --experimental-strip-types --no-warnings --import <repo>/scripts/ts/register.mjs scripts/pages-list.mjs
const lib = new URL("../lib/", import.meta.url);
const data = await import(new URL("data.ts", lib).href);
const { getCrossBorderRoutes } = await import(new URL("crossBorderRoutes.ts", lib).href);

const stats = data.getStats();
const ranked = (cat) => [...stats.rankings[cat].minutes, ...stats.rankings[cat].percent];
const full = new Map(ranked("longDistance").map((u) => [u.slug, u]));
const trains = {},
  lines = {},
  routes = {};
for (const slug of data.getAllTrainSlugs()) {
  const f = full.get(slug),
    u = f ? null : data.getSearchTrain(slug);
  trains[slug] = f ? { name: f.name, from: f.origin, to: f.dest } : { name: `${u.type} ${u.num}`, from: u.origin, to: u.dest };
}
for (const u of ranked("regional")) lines[u.slug] = { name: u.name, from: u.origin, to: u.dest };
for (const r of data.getRoutes().routes) routes[r.slug] = { from: r.from, to: r.to };
for (const r of getCrossBorderRoutes()) routes[r.slug] ??= { from: r.from, to: r.to, abroad: true };
process.stdout.write(JSON.stringify({ lastMonth: stats.window.lastMonth, trains, lines, routes }));
