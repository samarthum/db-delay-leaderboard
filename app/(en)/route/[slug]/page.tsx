import type { Metadata } from "next";
import { getRetired, getRetiredSlugs } from "@/lib/retired";
import { RetiredPage } from "@/components/pages/RetiredPage";
import { getCrossBorderRoute, getCrossBorderRoutes } from "@/lib/crossBorderRoutes";
import { getRoute, getRoutes } from "@/lib/data";
import { crossBorderRouteMetadata, retiredMetadata, routeMetadata } from "@/lib/seo";
import { CrossBorderRoutePage, RoutePage } from "@/components/pages/RoutePage";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  const seen = new Set<string>();
  const out: Params[] = [];
  for (const r of getRoutes().routes) {
    seen.add(r.slug);
    out.push({ slug: r.slug });
  }
  for (const r of getCrossBorderRoutes()) {
    if (!seen.has(r.slug)) out.push({ slug: r.slug });
  }
  for (const slug of getRetiredSlugs("routes")) if (!seen.has(slug)) out.push({ slug });
  return out;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const retired = getRetired("routes", slug);
  if (retired) return retiredMetadata("routes", slug, retired, "en");
  const cb = getCrossBorderRoute(slug);
  return cb ? crossBorderRouteMetadata(cb, "en") : routeMetadata(getRoute(slug), "en");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const retired = getRetired("routes", slug);
  if (retired) return <RetiredPage kind="routes" entry={retired} lang="en" />;
  const cb = getCrossBorderRoute(slug);
  return cb ? <CrossBorderRoutePage r={cb} lang="en" /> : <RoutePage r={getRoute(slug)} lang="en" />;
}
