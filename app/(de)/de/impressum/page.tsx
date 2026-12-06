import { imprintMetadata } from "@/lib/seo";
import { ImprintPage } from "@/components/pages/ImprintPage";
import { PRIVACY_PUBLISHED } from "@/lib/privacy";

export const metadata = imprintMetadata("de", PRIVACY_PUBLISHED);

export default function Page() {
  return <ImprintPage lang="de" />;
}
