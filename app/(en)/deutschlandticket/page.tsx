import { dticketMetadata } from "@/lib/seo";
import { DticketPage } from "@/components/pages/DticketPage";

export const metadata = dticketMetadata("en");

export default function Page() {
  return <DticketPage lang="en" />;
}
