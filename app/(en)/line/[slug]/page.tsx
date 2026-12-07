import type { Metadata } from "next";
import { getRetired, getRetiredSlugs } from "@/lib/retired";
import { RetiredPage } from "@/components/pages/RetiredPage";
import { getLatePct, getUnit, getUnitSlugs } from "@/lib/data";
import { retiredMetadata, unitMetadata } from "@/lib/seo";
import { UnitPage } from "@/components/pages/UnitPage";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return [...getUnitSlugs("regional"), ...getRetiredSlugs("lines")].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const retired = getRetired("lines", slug);
  if (retired) return retiredMetadata("lines", slug, retired, "en");
  const u = getUnit("regional", slug);
  return unitMetadata(u, "en", getLatePct(slug) ?? 0);
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const retired = getRetired("lines", slug);
  if (retired) return <RetiredPage kind="lines" entry={retired} lang="en" />;
  return <UnitPage category="regional" slug={slug} lang="en" />;
}
