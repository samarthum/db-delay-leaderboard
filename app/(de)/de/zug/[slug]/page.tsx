import type { Metadata } from "next";
import { getAllTrainSlugs, getLatePct, getSearchTrain, getUnit, hasFullUnit } from "@/lib/data";
import { searchTrainMetadata, unitMetadata } from "@/lib/seo";
import { UnitPage } from "@/components/pages/UnitPage";
import { SearchTrainPage } from "@/components/pages/SearchTrainPage";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getAllTrainSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  if (hasFullUnit("longDistance", slug)) {
    const u = getUnit("longDistance", slug);
    return unitMetadata(u, "de", getLatePct(slug) ?? 0);
  }
  const u = getSearchTrain(slug);
  if (!u) throw new Error(`no train "${slug}"`);
  return searchTrainMetadata(u, slug, "de");
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (hasFullUnit("longDistance", slug)) {
    return <UnitPage category="longDistance" slug={slug} lang="de" />;
  }
  const u = getSearchTrain(slug);
  if (!u) throw new Error(`no train "${slug}"`);
  return <SearchTrainPage unit={u} slug={slug} lang="de" />;
}
