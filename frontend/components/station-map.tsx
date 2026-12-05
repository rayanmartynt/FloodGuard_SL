"use client";

import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export type MapStation = {
  id: string;
  station_name: string;
  location: string;
  latitude: number;
  longitude: number;
  status: string;
  water_depth_cm: number | null;
  recorded_at: string | null;
};

const colors: Record<string, string> = {
  normal: "#16a34a",
  warning: "#eab308",
  critical: "#dc2626",
  offline: "#8795a4",
};

export function StationMap({ stations }: { stations: MapStation[] }) {
  return (
    <MapContainer center={[8.5, -11.8]} zoom={7} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {stations.map((station) => (
        <CircleMarker
          key={station.id}
          center={[station.latitude, station.longitude]}
          radius={9}
          pathOptions={{ color: "#fff", weight: 3, fillColor: colors[station.status] || colors.offline, fillOpacity: 1 }}
        >
          <Popup>
            <strong>{station.station_name}</strong><br />
            {station.location}<br />
            {typeof station.water_depth_cm === "number" ? `${station.water_depth_cm.toFixed(1)} cm` : "No reading"} · {station.status}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
