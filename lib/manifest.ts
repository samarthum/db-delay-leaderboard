import type { MetadataRoute } from "next";
import { route, type Lang } from "./i18n";
import { SITE_NAME } from "./site";
import { makeT } from "./t";

export const manifestPath = (lang: Lang) =>
  lang === "de" ? "/de/manifest.webmanifest" : "/manifest.webmanifest";

export function webManifest(lang: Lang): MetadataRoute.Manifest {
  const home = route(lang, "home");
  return {
    id: home,
    name: SITE_NAME,
    short_name: "Zugmonitor",
    description: makeT(lang)("seo.app.desc"),
    lang: lang === "de" ? "de-DE" : "en-GB",
    dir: "ltr",
    start_url: home,
    scope: "/",
    display: "standalone",
    background_color: "#fafaf8",
    theme_color: "#fafaf8",
    categories: ["travel"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

export const manifestResponse = (lang: Lang) =>
  new Response(`${JSON.stringify(webManifest(lang), null, 2)}\n`, {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" },
  });
