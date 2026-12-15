import { workMetadata } from "@/lib/seo";
import { WorkPage } from "@/components/pages/WorkPage";

export const metadata = workMetadata("en");

export default function Page() {
  return <WorkPage lang="en" />;
}
