import { getArrivals } from "@/lib/data";
import { arrivalData } from "@/lib/arrivalData";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  const { window, matched } = getArrivals();
  return Object.keys(matched).map(slug => ({ file: `${window.lastMonth}-${slug}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const slug = file.slice(8, -5);
  return Response.json(arrivalData(slug, true));
}
