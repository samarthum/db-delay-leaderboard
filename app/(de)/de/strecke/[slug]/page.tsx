import type { Metadata } from "next";
import { getCrossBorderRoute, getCrossBorderRoutes } from "@/lib/crossBorderRoutes";
import { getRoute, getRoutes } from "@/lib/data";
import { crossBorderRouteMetadata, routeMetadata } from "@/lib/seo";
import { CrossBorderRoutePage } from "@/components/pages/CrossBorderRoutePage";
import { RoutePage } from "@/components/pages/RoutePage";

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
  return out;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const cb = getCrossBorderRoute(slug);
  return cb ? crossBorderRouteMetadata(cb, "de") : routeMetadata(getRoute(slug), "de");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const cb = getCrossBorderRoute(slug);
  return cb ? <CrossBorderRoutePage r={cb} lang="de" /> : <RoutePage r={getRoute(slug)} lang="de" />;
}
