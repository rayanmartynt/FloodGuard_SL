import { notFound } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { HistoryChart } from "@/components/history-chart";
import { formatDate, formatMeasurement } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function StationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, role } = await getCurrentUser();
  if (!supabase || !user) return <AppShell role={role}><EmptyState title="Sign in to view station details" /></AppShell>;
  const { data: station, error } = await supabase.from("monitoring_stations_with_status")
    .select("id,station_name,location,latitude,longitude,reference_height_cm,warning_threshold_cm,critical_threshold_cm,thresholds_calibrated,status")
    .eq("id", id).maybeSingle();
  if (error || !station) notFound();
  const [{ data: readings }, { data: devices }, { data: alerts }] = await Promise.all([
    supabase.from("sensor_readings").select("distance_cm,water_depth_cm,water_sensor_value,water_contact,sensor_status,recorded_at").eq("station_id", id).order("recorded_at", { ascending: false }).limit(100),
    supabase.from("iot_devices_with_status").select("device_id,device_name,firmware_version,sensor_status,last_seen,connection_status").eq("station_id", id),
    supabase.from("flood_alerts").select("alert_type,severity,message,created_at,acknowledged").eq("station_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  const latest = readings?.[0];
  return <AppShell role={role} name={user.user_metadata?.full_name} activePath="/stations" authenticated>
    <div className="page-heading"><div><div className="eyebrow">Monitoring station</div><h1>{station.station_name}</h1><p>{station.location} · Station ID {station.id}</p></div><div style={{ display: "flex", gap: 12, alignItems: "center" }}><Link className="button-primary" href={`/api/stations/${station.id}/export`}>Download CSV</Link><span className={`risk-status ${station.status}`}>{station.status}</span></div></div>
    <section className="metrics">
      <DetailMetric label="Water depth" value={formatMeasurement(latest?.water_depth_cm, "cm")} />
      <DetailMetric label="Ultrasonic distance" value={formatMeasurement(latest?.distance_cm, "cm")} />
      <DetailMetric label="Water contact" value={latest ? (latest.water_contact ? "Detected" : "Not detected") : "—"} />
      <DetailMetric label="Last measurement" value={formatDate(latest?.recorded_at)} />
    </section>
    <div className="lower-grid">
      <section className="panel"><div className="panel-title">Station configuration</div>
        <div className="list-row"><span>Coordinates</span><span>{station.latitude == null || station.longitude == null ? "Not configured" : `${station.latitude}, ${station.longitude}`}</span></div>
        <div className="list-row"><span>Reference height</span><span>{formatMeasurement(Number(station.reference_height_cm), "cm")}</span></div>
        <div className="list-row"><span>Warning / Critical thresholds</span><span>{formatMeasurement(Number(station.warning_threshold_cm), "cm")} / {formatMeasurement(Number(station.critical_threshold_cm), "cm")}</span></div>
        <div className="callout">{station.thresholds_calibrated ? "Thresholds marked field-calibrated." : "Thresholds are uncalibrated defaults; verify in the field before relying on alerts."}</div>
      </section>
      <section className="panel"><div className="panel-title">Assigned devices</div>{devices?.length ? devices.map((device) => <div className="list-row" key={device.device_id}><span>{device.device_name} · {device.device_id}<div className="muted">{device.firmware_version || "Firmware not reported"}</div></span><span className={`risk-status ${device.connection_status}`}>{device.connection_status}</span></div>) : <EmptyState title="No assigned device" />}</section>
    </div>
    <section className="panel" style={{ marginTop: 16 }}><div className="panel-header"><div><div className="panel-title">Water depth history</div><div className="panel-subtitle">Latest recorded measurements for this station</div></div></div>{readings?.length ? <HistoryChart data={readings.map((reading) => ({ recorded_at: reading.recorded_at, water_depth_cm: Number(reading.water_depth_cm) }))} /> : <EmptyState title="No measurement history" />}</section>
    <section className="panel" style={{ marginTop: 16 }}><div className="panel-title">Recent alerts</div>{alerts?.length ? alerts.map((alert, index) => <div className="list-row" key={`${alert.created_at}-${index}`}><span>{alert.message}</span><span className="muted">{formatDate(alert.created_at)} · {alert.acknowledged ? "Acknowledged" : "Open"}</span></div>) : <EmptyState title="No alert history for this station" />}</section>
    <section className="panel" style={{ marginTop: 16 }}><div className="panel-title">Recent sensor readings</div><div className="table-wrap"><table><thead><tr><th>Recorded</th><th>Depth</th><th>Distance</th><th>Water contact</th><th>Sensor diagnostics</th></tr></thead><tbody>{readings?.map((reading, index) => <tr key={`${reading.recorded_at}-${index}`}><td>{formatDate(reading.recorded_at)}</td><td>{formatMeasurement(reading.water_depth_cm, "cm")}</td><td>{formatMeasurement(reading.distance_cm, "cm")}</td><td>{reading.water_contact ? "Detected" : "Not detected"}</td><td>{reading.sensor_status}</td></tr>)}</tbody></table>{!readings?.length && <EmptyState title="No readings available" />}</div></section>
  </AppShell>;
}

function DetailMetric({ label, value }: { label: string; value: string }) {
  return <div className="metric-card"><div className="metric-top">{label}</div><div className="metric-value" style={{ fontSize: 20 }}>{value}</div></div>;
}
