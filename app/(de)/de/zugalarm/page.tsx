import { alarmMetadata } from "@/lib/seo";
import { TrainAlertsPage } from "@/components/pages/TrainAlertsPage";

export const metadata = alarmMetadata("de");

export default function Page() {
  return <TrainAlertsPage lang="de" />;
}
