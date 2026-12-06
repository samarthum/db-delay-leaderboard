import { imprintMetadata } from "@/lib/seo";
import { ImprintPage } from "@/components/pages/ImprintPage";
import { PRIVACY_PUBLISHED } from "@/lib/privacy";

export const metadata = imprintMetadata("en", PRIVACY_PUBLISHED);

export default function Page() {
  return <ImprintPage lang="en" />;
}
