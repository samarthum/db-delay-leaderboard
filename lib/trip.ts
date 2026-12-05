export interface TripParams {
  on: string;
  off: string;
}

export function tripFromUrl(search: string): TripParams | null {
  const p = new URLSearchParams(search),
    on = (p.get("on") ?? "").trim(),
    off = (p.get("off") ?? "").trim();
  return on && off && on !== off && on.length <= 80 && off.length <= 80 ? { on, off } : null;
}

export const tripQuery = (trip: TripParams | null | undefined, join = false) =>
  trip ? `${join ? "&" : "?"}${new URLSearchParams({ on: trip.on, off: trip.off }).toString()}` : "";
