import { Activity, AlertTriangle, Droplets, Radio, ShieldCheck, Waves } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { HistoryChart } from "@/components/history-chart";
import { DashboardGreeting } from "@/components/dashboard-greeting";
import { formatDate, formatMeasurement } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";
import Link from "next/link";

type Station = {
  id: string;
  station_name: string;
  location: string;
  status: string;
  reference_height_cm: number;
  latest_reading?: {
    water_depth_cm: number | null;
    distance_cm: number | null;
    water_contact: boolean;
    recorded_at: string;
  } | null;
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { supabase, user, role } = await getCurrentUser();
  let stations: Station[] = [];
  let alertCount = 0;
  let alertRows: { id: number; message: string; severity: string; created_at: string; station_id: string }[] = [];
  let deviceCount = 0;
  let activeDeviceCount = 0;
  let offlineDeviceCount = 0;
  let chartReadings: { recorded_at: string; water_depth_cm: number }[] = [];
  let queryError = false;

  if (supabase && user) {
    const [stationResult, alertResult, deviceResult, readingsResult] = await Promise.all([
      supabase.from("monitoring_stations_with_status").select("id,station_name,location,status,reference_height_cm").order("station_name"),
      supabase.from("flood_alerts").select("id,message,severity,created_at,station_id", { count: "exact" }).eq("acknowledged", false).order("created_at", { ascending: false }).limit(5),
      supabase.from("iot_devices_with_status").select("id,connection_status"),
      supabase.from("sensor_readings").select("recorded_at,water_depth_cm").gte("recorded_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).order("recorded_at", { ascending: true }).limit(500),
    ]);
    queryError = Boolean(stationResult.error || alertResult.error || deviceResult.error || readingsResult.error);
    stations = (stationResult.data || []) as Station[];
    if (stationResult.data?.length) {
      const { data: readings, error: readingsError } = await supabase
        .from("latest_sensor_readings")
        .select("station_id,water_depth_cm,distance_cm,water_contact,recorded_at")
        .in("station_id", stationResult.data.map((station) => station.id));
      queryError = queryError || Boolean(readingsError);
      const latestByStation = new Map((readings || []).map((reading) => [reading.station_id, reading]));
      stations = stations.map((station) => ({ ...station, latest_reading: latestByStation.get(station.id) || null }));
    }
    alertRows = alertResult.data || [];
    alertCount = alertResult.count || 0;
    deviceCount = deviceResult.data?.length || 0;
    activeDeviceCount = deviceResult.data?.filter((device) => device.connection_status !== "disabled").length || 0;
    offlineDeviceCount = deviceResult.data?.filter((device) => device.connection_status === "offline").length || 0;
    chartReadings = readingsResult.data || [];
  }

  const normalCount = stations.filter((station) => station.status === "normal").length;
  const warningCount = stations.filter((station) => station.status === "warning").length;
  const criticalCount = stations.filter((station) => station.status === "critical").length;
  const metrics = [
    { label: "Monitoring stations", value: supabase && user && !queryError ? String(stations.length) : "—", foot: "Registered locations", icon: Droplets },
    { label: "Active IoT devices", value: supabase && user && !queryError ? String(activeDeviceCount) : "—", foot: `${supabase && user && !queryError ? deviceCount : "—"} registered`, icon: Radio },
    { label: "Offline devices", value: supabase && user && !queryError ? String(offlineDeviceCount) : "—", foot: "No heartbeat in 5 minutes", icon: Radio },
    { label: "Normal locations", value: supabase && user && !queryError ? String(normalCount) : "—", foot: "Within configured thresholds", icon: ShieldCheck },
    { label: "Warning locations", value: supabase && user && !queryError ? String(warningCount) : "—", foot: "At warning threshold", icon: AlertTriangle },
    { label: "Critical locations", value: supabase && user && !queryError ? String(criticalCount) : "—", foot: "At critical threshold", icon: AlertTriangle },
  ];

  return (
    <AppShell role={role} name={user?.user_metadata?.full_name} activePath="/" authenticated={Boolean(user)}>
      <div className="page-heading">
        <div><div className="eyebrow">Operational overview</div><DashboardGreeting /><p>Flood risk and drainage status across registered monitoring locations.</p></div>
        <span className="status-tag"><span className={`dot ${user && !queryError ? "green" : ""}`} /> {user ? queryError ? "Data unavailable" : `${alertCount} active alerts` : "Read-only preview"}</span>
      </div>
      {!supabase && <div className="callout" role="status" style={{ marginBottom: 18 }}>Supabase is not configured. Add your project settings to frontend\.env.local and restart the app. See the project README for setup instructions.</div>}
      {supabase && !user && <div className="callout" role="status" style={{ marginBottom: 18 }}>Sign in to load monitoring data. <Link href="/login">Go to sign in</Link></div>}

      <div className="metrics">
        {metrics.map(({ label, value, foot, icon: Icon }) => (
          <section className="metric-card" key={label}>
            <div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={17} /></span></div>
            <div className="metric-value">{value}</div><div className="metric-foot">{foot}</div>
          </section>
        ))}
      </div>

      <div className="grid-main">
        <section className="panel">
          <div className="panel-header"><div><div className="panel-title">Water-level monitoring</div><div className="panel-subtitle">Latest readings stored in the database; check timestamps and station status for freshness.</div></div></div>
          {queryError ? <EmptyState title="Unable to load monitoring data" message="Check the database connection and Supabase policies, then refresh. No values are substituted for missing sensor data." /> : stations.some((station) => station.latest_reading) ? (
            <div className="table-wrap"><table><thead><tr><th>Station</th><th>Water depth</th><th>Risk</th><th>Last updated</th></tr></thead><tbody>
              {stations.map((station) => {
                const reading = station.latest_reading;
                return <tr key={station.id}><td>{station.station_name}</td><td>{formatMeasurement(reading?.water_depth_cm, "cm")}</td><td><span className={`risk-status ${station.status}`}>{station.status}</span></td><td>{formatDate(reading?.recorded_at)}</td></tr>;
              })}
            </tbody></table></div>
          ) : <EmptyState />}
          {(() => {
            const latestStation = [...stations].filter((station) => station.latest_reading)
              .sort((a, b) => Date.parse(b.latest_reading!.recorded_at) - Date.parse(a.latest_reading!.recorded_at))[0];
            const latest = latestStation?.latest_reading;
            return !queryError && latestStation && latest ? <div className="current-reading">
              <div className="water-meter"><div className="water-level" style={{ height: `${Math.min(100, Math.max(0, (Number(latest.water_depth_cm) / latestStation.reference_height_cm) * 100))}%` }} /><span className="water-meter-value">{formatMeasurement(latest.water_depth_cm, "cm")}</span></div>
              <div><div className="panel-title">{latestStation.station_name}</div><div className="panel-subtitle">Most recent stored station reading · {latestStation.status}</div><div className="sensor-grid">
                <div className="sensor-item"><div className="sensor-label">Ultrasonic distance</div><div className="sensor-value">{formatMeasurement(latest.distance_cm, "cm")}</div></div>
                <div className="sensor-item"><div className="sensor-label">Water contact</div><div className="sensor-value">{latest.water_contact ? "Detected" : "Not detected"}</div></div>
                <div className="sensor-item"><div className="sensor-label">Last update</div><div className="sensor-value" style={{ fontSize: 11 }}>{formatDate(latest.recorded_at)}</div></div>
              </div></div>
            </div> : null;
          })()}
        </section>
        <section className="panel">
          <div className="panel-header"><div><div className="panel-title">Station flood status</div><div className="panel-subtitle">Risk derived from configured thresholds</div></div></div>
          <div className="risk-list">
            {[
              ["Normal", normalCount, "normal"],
              ["Warning", warningCount, "warning"],
              ["Critical", criticalCount, "critical"],
              ["Offline", Math.max(0, stations.length - normalCount - warningCount - criticalCount), "offline"],
            ].map(([label, count, status]) => <div className="risk-row" key={label}><div><div className="risk-name">{label}</div><div className="risk-count">Registered stations</div></div><div className={`risk-status ${status}`}>{supabase && user && !queryError ? count : "—"}</div></div>)}
          </div>
          <div className="callout">Thresholds must be calibrated for each field location. No emergency notifications are configured in this environment.</div>
        </section>
      </div>

      <div className="lower-grid">
        <section className="panel">
          <div className="panel-header"><div><div className="panel-title">Water depth · last 24 hours</div><div className="panel-subtitle">Readings stored in the database</div></div><Activity size={17} color="#8494a4" /></div>
          {queryError ? <EmptyState title="Unable to load measurement history" message="Check the database connection and permissions." /> : chartReadings.length ? <HistoryChart data={chartReadings} /> : <EmptyState title="No measurement history" message="Historical charts will appear when registered hardware reports sensor measurements." />}
        </section>
        <section className="panel">
          <div className="panel-header"><div><div className="panel-title">Active alerts</div><div className="panel-subtitle">Latest station events</div></div><Waves size={17} color="#8494a4" /></div>
          {queryError ? <EmptyState title="Unable to load alerts" message="Check the database connection and permissions." /> : alertRows.length ? alertRows.map((alert) => <div className="list-row" key={alert.id}><span><span className={`risk-status ${alert.severity}`}>{alert.severity}</span><div style={{ marginTop: 5 }}>{alert.message}</div><div className="muted">{stations.find((station) => station.id === alert.station_id)?.station_name || "Station"} · {formatDate(alert.created_at)}</div></span></div>) : <EmptyState title="No active alerts" message="Alert activity will appear here after stations and real sensor readings are configured." />}
        </section>
      </div>
    </AppShell>
  );
}
