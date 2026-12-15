import { pageview } from "@vercel/analytics";

// Fixed paths only. Never include a train, stop, URL, token or browser identifier.
export function countAlert(action:"open"|"activated"|"saved"|"return"|"push-open"|"push-focus") {
  const path = "/out/alerts/" + action;
  try { pageview({route:path, path}); } catch { /* Analytics must not block setup. */ }
}
