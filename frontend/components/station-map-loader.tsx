"use client";

import dynamic from "next/dynamic";
import type { MapStation } from "@/components/station-map";

const StationMap = dynamic(
  () => import("@/components/station-map").then((module) => module.StationMap),
  { ssr: false, loading: () => <div className="map-placeholder">Loading station map…</div> },
);

export function StationMapLoader({ stations }: { stations: MapStation[] }) {
  return <StationMap stations={stations} />;
}
