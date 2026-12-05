import { dticketIcMetadata } from "@/lib/seo";
import { DticketIcPage } from "@/components/pages/DticketPage";

export const metadata = dticketIcMetadata("de");

export default function Page() {
  return <DticketIcPage lang="de" />;
}
