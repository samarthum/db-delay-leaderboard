import { earlierMetadata } from "@/lib/seo";
import { ArrivePage } from "@/components/pages/ArrivePage";

export const metadata = earlierMetadata("de");

export default function Page() {
  return <ArrivePage lang="de" earlier />;
}
