"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildStops, type StopsIndex, type StopsRaw } from "@/lib/routeSearch";
import { loadStops } from "@/lib/searchClient";

const TrainStops = createContext<StopsIndex | null>(null);

export function TrainStopsProvider({ raw, children }: { raw: StopsRaw | null; children: ReactNode }) {
  const idx = useMemo(() => raw && buildStops(raw), [raw]);
  return <TrainStops.Provider value={idx}>{children}</TrainStops.Provider>;
}

export const usePageStops = () => useContext(TrainStops);

// Search result cards already load the network index. Dedicated pages carry their own slice.
export function useStops() {
  const page = usePageStops();
  const [network, setNetwork] = useState<StopsIndex | null>(null);
  useEffect(() => {
    if (!page) void loadStops().then(setNetwork, () => undefined);
  }, [page]);
  return page ?? network;
}
