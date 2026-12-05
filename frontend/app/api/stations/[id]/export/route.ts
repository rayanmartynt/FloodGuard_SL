import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

function csvCell(value: unknown) {
  let text = value == null ? "" : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid station id." }, { status: 400 });
  }
  const { supabase, user } = await getCurrentUser();
  if (!supabase || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { data: station, error: stationError } = await supabase.from("monitoring_stations")
    .select("station_name").eq("id", id).maybeSingle();
  if (stationError || !station) return NextResponse.json({ error: "Station not found." }, { status: 404 });

  const [{ data: readings, error: readingsError }, { data: alerts, error: alertsError }] = await Promise.all([
    supabase.from("sensor_readings").select("recorded_at,water_depth_cm,distance_cm,water_sensor_value,water_contact,sensor_status")
      .eq("station_id", id).order("recorded_at", { ascending: true }).limit(10000),
    supabase.from("flood_alerts").select("created_at,alert_type,severity,message,acknowledged,acknowledged_at,response")
      .eq("station_id", id).order("created_at", { ascending: true }).limit(10000),
  ]);
  if (readingsError || alertsError) return NextResponse.json({ error: "Unable to export station records." }, { status: 503 });

  const rows: unknown[][] = [
    ["FLOODGUARD SL", station.station_name, "Generated", new Date().toISOString()],
    ["Reporting period", readings?.[0]?.recorded_at || "", readings?.at(-1)?.recorded_at || ""],
    [],
    ["Record type", "Recorded at", "Water depth cm", "Distance cm", "Water sensor value", "Water contact", "Sensor status", "Alert type", "Severity", "Message", "Acknowledged", "Acknowledged at", "Response"],
    ...(readings || []).map((reading) => ["reading", reading.recorded_at, reading.water_depth_cm, reading.distance_cm, reading.water_sensor_value, reading.water_contact, reading.sensor_status, "", "", "", "", "", ""]),
    ...(alerts || []).map((alert) => ["alert", alert.created_at, "", "", "", "", "", alert.alert_type, alert.severity, alert.message, alert.acknowledged, alert.acknowledged_at, alert.response]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="floodguard-station-${id}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
