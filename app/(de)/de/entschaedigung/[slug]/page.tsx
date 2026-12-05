import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompGuidePage } from "@/components/pages/CompensationPage";
import { getCompGuideBySlug, getCompGuideSlugs } from "@/lib/compGuides";
import { compGuideMetadata } from "@/lib/seo";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getCompGuideSlugs("de").map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const g = getCompGuideBySlug(slug, "de");
  if (!g) notFound();
  return compGuideMetadata(g.id, "de");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const g = getCompGuideBySlug(slug, "de");
  if (!g) notFound();
  return <CompGuidePage id={g.id} lang="de" />;
}
