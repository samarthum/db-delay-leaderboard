import { getArrivals } from "@/lib/data";
import { earlierStudy } from "@/lib/earlierStudy";
import { timeParam } from "@/lib/routePage";

export const dynamic = "force-static";

export function GET() {
  const { firstMonth, lastMonth } = getArrivals().window;
  const quote = (s: string) => `"${s.replaceAll('"', '""')}"`;
  const lines = earlierStudy().map(({ from, to, total, services, onlyA, onlyB }) =>
    [firstMonth, lastMonth, "Mon-Fri", "10:00", quote(from), quote(to), total,
      ...services.flatMap(s => [quote(s.train), timeParam(s.departure), timeParam(s.arrival), s.hit, s.cancelled]),
      onlyA, onlyB].join(","));
  lines.unshift("first_month,last_month,days,deadline,from,to,shared_dates,earlier_train,dep_a,arr_a,hits_a,cancelled_a,later_train,dep_b,arr_b,hits_b,cancelled_b,only_earlier,only_later");
  return new Response(lines.join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8" } });
}
