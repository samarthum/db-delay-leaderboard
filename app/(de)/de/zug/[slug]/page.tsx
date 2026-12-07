import type { Metadata } from "next";
import { getRetired, getRetiredSlugs } from "@/lib/retired";
import { RetiredPage } from "@/components/pages/RetiredPage";
import { getAllTrainSlugs, getLatePct, getSearchTrain, getUnit, hasFullUnit } from "@/lib/data";
import { retiredMetadata, searchTrainMetadata, unitMetadata } from "@/lib/seo";
import { SearchTrainPage, UnitPage } from "@/components/pages/UnitPage";

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return [...getAllTrainSlugs(), ...getRetiredSlugs("trains")].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const retired = getRetired("trains", slug);
  if (retired) return retiredMetadata("trains", slug, retired, "de");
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
  const retired = getRetired("trains", slug);
  if (retired) return <RetiredPage kind="trains" entry={retired} lang="de" />;
  if (hasFullUnit("longDistance", slug)) {
    return <UnitPage category="longDistance" slug={slug} lang="de" />;
  }
  const u = getSearchTrain(slug);
  if (!u) throw new Error(`no train "${slug}"`);
  return <SearchTrainPage unit={u} slug={slug} lang="de" />;
}
