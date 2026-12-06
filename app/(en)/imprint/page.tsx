import { imprintMetadata } from "@/lib/seo";
import { ImprintPage } from "@/components/pages/ImprintPage";
import { IMPRINT_PUBLISHED } from "@/lib/privacy";

export const metadata = imprintMetadata("en", IMPRINT_PUBLISHED);

export default function Page() {
  return <ImprintPage lang="en" />;
}
