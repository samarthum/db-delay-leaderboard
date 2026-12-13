import { getConnections } from "@/lib/data";
import { transferRows } from "@/lib/transferTimes";

export const dynamic = "force-static";

export function GET() {
  const file = getConnections();
  const { firstMonth, lastMonth } = file.window;
  const lines = transferRows(file).map(({ name, gap, n, cancelled, fast, slow }) =>
    [firstMonth, lastMonth, `"${name.replaceAll('"', '""')}"`, gap, n, cancelled, fast, slow].join(","),
  );
  lines.unshift("first_month,last_month,station,scheduled_minutes,pairs,cancelled_departures,at_least_2_min,at_least_6_min");
  return new Response(lines.join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8" } });
}
