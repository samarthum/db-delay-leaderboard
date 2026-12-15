import { arriveMetadata } from "@/lib/seo";
import { ArrivePage } from "@/components/pages/ArrivePage";

export const metadata = arriveMetadata("de");

export default function Page() {
  return <ArrivePage lang="de" />;
}
