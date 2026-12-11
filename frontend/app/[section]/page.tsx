import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { AdminDeviceForm, AdminStationForm } from "@/components/admin-forms";
import { AdminStationThresholds } from "@/components/admin-station-thresholds";
import { AdminDeviceStatus } from "@/components/admin-device-status";
import { AdminUserRole } from "@/components/admin-user-role";
import { EmptyState } from "@/components/empty-state";
import { HistoryChart } from "@/components/history-chart";
import { StationMapLoader } from "@/components/station-map-loader";
import type { MapStation } from "@/components/station-map";
import { formatDate, formatMeasurement } from "@/lib/format";
import { getCurrentUser } from "@/lib/auth";

const sections: Record<string, { title: string; subtitle: string }> = {
  monitoring: { title: "Live monitoring", subtitle: "Latest readings from registered monitoring stations." },
  map: { title: "Monitoring map", subtitle: "Stations appear on the map only when verified deployment coordinates are configured." },
  stations: { title: "Monitoring stations", subtitle: "Registered locations, live status and latest verified measurements." },
  alerts: { title: "Flood alerts", subtitle: "Review and acknowledge active station alerts." },
  devices: { title: "Device management", subtitle: "Device health and recent communications from registered hardware." },
  history: { title: "Sensor history", subtitle: "Recorded sensor measurements, in chronological order." },
  analytics: { title: "Analytics & reports", subtitle: "Summaries derived only from recorded sensor measurements." },
  notifications: { title: "Notification centre", subtitle: "In-app notifications for your account." },
  users: { title: "User management", subtitle: "View account roles and access status." },
  settings: { title: "Settings", subtitle: "Account and monitoring system configuration." },
  profile: { title: "User profile", subtitle: "Review your FloodGuard account information." },
};

export const dynamic = "force-dynamic";

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const info = sections[section];
  if (!info) notFound();
  const { supabase, user, role } = await getCurrentUser();
  if (section === "users" && role !== "administrator") {
    return <AppShell role={role} name={user?.user_metadata?.full_name} activePath="/users"><PageHeading info={info} /><EmptyState title="Administrator access required" message="User roles are visible to administrators only." /></AppShell>;
  }

  let data: Record<string, unknown>[] = [];
  let stationsForDevices: { id: string; station_name: string }[] = [];
  let loadError = false;
  if (supabase && user) {
    const queries = {
      monitoring: () => supabase.from("monitoring_stations_with_status").select("id,station_name,location,latitude,longitude,status,warning_threshold_cm,critical_threshold_cm,thresholds_calibrated").order("station_name"),
      stations: () => supabase.from("monitoring_stations_with_status").select("id,station_name,location,latitude,longitude,status,warning_threshold_cm,critical_threshold_cm,thresholds_calibrated").order("station_name"),
      map: () => supabase.from("monitoring_stations_with_status").select("id,station_name,location,latitude,longitude,status").order("station_name"),
      alerts: () => supabase.from("flood_alerts").select("id,alert_type,severity,message,acknowledged,acknowledged_at,created_at,station:monitoring_stations(station_name,location)").order("created_at", { ascending: false }).limit(100),
      devices: () => supabase.from("iot_devices_with_status").select("id,device_id,device_name,hardware_type,station_id,firmware_version,sensor_status,is_active,last_seen,connection_status").order("device_id"),
      history: () => supabase.from("sensor_readings").select("id,station_id,device_id,distance_cm,water_depth_cm,water_sensor_value,water_contact,sensor_status,recorded_at").order("recorded_at", { ascending: false }).limit(300),
      analytics: () => supabase.from("sensor_readings").select("id,station_id,water_depth_cm,recorded_at").gte("recorded_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).order("recorded_at", { ascending: false }).limit(500),
      notifications: () => supabase.from("notifications").select("id,title,message,is_read,created_at,alert_id").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100),
      users: () => supabase.from("user_profiles").select("id,full_name,role,created_at").order("created_at", { ascending: false }).limit(100),
      profile: () => supabase.from("user_profiles").select("id,full_name,role,created_at").eq("id", user.id),
    };
    const selectedQuery = Object.hasOwn(queries, section)
      ? queries[section as keyof typeof queries]
      : undefined;
    if (selectedQuery) {
      const result = await selectedQuery();
      data = (result.data || []) as Record<string, unknown>[];
      loadError = Boolean(result.error);
    }
    if (["stations", "monitoring", "map"].includes(section) && data.length) {
      const { data: readings, error } = await supabase.from("latest_sensor_readings")
        .select("station_id,water_depth_cm,recorded_at")
        .in("station_id", data.map((station) => String(station.id)));
      loadError = loadError || Boolean(error);
      const latestByStation = new Map((readings || []).map((reading) => [reading.station_id, reading]));
      data = data.map((station) => ({
        ...station,
        water_depth_cm: latestByStation.get(String(station.id))?.water_depth_cm ?? null,
        reading_recorded_at: latestByStation.get(String(station.id))?.recorded_at ?? null,
      }));
    }
    if (section === "devices" && role === "administrator") {
      const { data: stations, error } = await supabase.from("monitoring_stations")
        .select("id,station_name").order("station_name");
      stationsForDevices = stations || [];
      loadError = loadError || Boolean(error);
    }
  }

  const activePath = `/${section}`;
  return (
    <AppShell role={role} name={user?.user_metadata?.full_name} activePath={activePath} authenticated={Boolean(user)}>
      <PageHeading info={info} />
      {!supabase || !user ? <EmptyState title="Sign in to view monitoring data" message="Connect Supabase and sign in with an authorized account to access live station records." /> :
        loadError ? <EmptyState title="Unable to load records" message="Check Supabase connectivity, permissions, and row-level security policies. No fallback values are shown." /> :
        <>{renderSection(section, data, role, user.id)}{section === "stations" && role === "administrator" && <div style={{ marginTop: 16 }}><AdminStationForm /></div>}{section === "devices" && role === "administrator" && <div style={{ marginTop: 16 }}><AdminDeviceForm stations={stationsForDevices} /></div>}</>}
    </AppShell>
  );
}

function PageHeading({ info }: { info: { title: string; subtitle: string } }) {
  return <div className="page-heading"><div><div className="eyebrow">FloodGuard SL</div><h1>{info.title}</h1><p>{info.subtitle}</p></div></div>;
}

function renderSection(section: string, data: Record<string, unknown>[], role: string, currentUserId: string) {
  if (section === "map") {
    const stations = data.filter((item) => typeof item.latitude === "number" && typeof item.longitude === "number");
    const mapStations: MapStation[] = stations.map((station) => ({
      id: String(station.id), station_name: String(station.station_name), location: String(station.location),
      latitude: Number(station.latitude), longitude: Number(station.longitude), status: String(station.status),
      water_depth_cm: typeof station.water_depth_cm === "number" ? station.water_depth_cm : null,
      recorded_at: typeof station.reading_recorded_at === "string" ? station.reading_recorded_at : null,
    }));
    return <><section className="panel"><div className="panel-header"><div><div className="panel-title">Sierra Leone station map</div><div className="panel-subtitle">Map center is for orientation only; no station markers are invented.</div></div></div>
      {mapStations.length ? <StationMapLoader stations={mapStations} /> : <div className="map-placeholder"><div><div className="empty-title">No deployment coordinates configured</div><div className="empty-copy">Administrators can add verified latitude and longitude for installed stations.</div></div></div>}
    </section><div className="panel" style={{ marginTop: 16 }}><div className="panel-title">Registered locations</div>{data.length ? data.map((item) => <div className="list-row" key={String(item.id)}><span>{String(item.station_name)} · {String(item.location)}</span><span className="muted">{typeof item.latitude === "number" ? `${item.latitude}, ${item.longitude}` : "Coordinates not set"}</span></div>) : <EmptyState title="No stations registered" message="Registered stations will be listed here." />}</div></>;
  }
  if (section === "monitoring" || section === "stations") {
    return <section className="panel"><div className="table-wrap"><table><thead><tr><th>Station</th><th>Location</th><th>Water depth</th><th>Status</th><th>Warning</th><th>Critical</th><th>Thresholds</th></tr></thead><tbody>
      {data.map((item) => <tr key={String(item.id)}><td><Link href={`/stations/${item.id}`} style={{ color: "#1677d2", fontWeight: 700 }}>{String(item.station_name)}</Link></td><td>{String(item.location)}</td><td>{formatMeasurement(item.water_depth_cm as number | null, "cm")}</td><td><span className={`risk-status ${String(item.status)}`}>{String(item.status)}</span></td><td>{formatMeasurement(Number(item.warning_threshold_cm), "cm")}</td><td>{formatMeasurement(Number(item.critical_threshold_cm), "cm")}</td><td>{role === "administrator" ? <AdminStationThresholds stationId={String(item.id)} warning={Number(item.warning_threshold_cm)} critical={Number(item.critical_threshold_cm)} calibrated={Boolean(item.thresholds_calibrated)} /> : item.thresholds_calibrated ? "Field calibrated" : "Uncalibrated defaults"}</td></tr>)}
      </tbody></table>{!data.length && <EmptyState title="No stations registered" message="An administrator can add monitoring stations after authenticating with the configured Supabase project." />}</div></section>;
  }
  if (section === "history" || section === "analytics") {
    const readings = data.filter((item) => typeof item.water_depth_cm === "number");
    const values = readings.map((item) => Number(item.water_depth_cm));
    const avg = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    return <><section className="metrics"><Metric label="Measurements" value={String(readings.length)} /><Metric label="Average depth" value={formatMeasurement(avg, "cm")} /><Metric label="Maximum depth" value={formatMeasurement(values.length ? Math.max(...values) : null, "cm")} /><Metric label="Minimum depth" value={formatMeasurement(values.length ? Math.min(...values) : null, "cm")} /></section>
      <section className="panel"><div className="panel-header"><div><div className="panel-title">Measured water depth</div><div className="panel-subtitle">Recorded readings only · past 24 hours</div></div></div>{readings.length ? <HistoryChart data={readings.map((item) => ({ recorded_at: String(item.recorded_at), water_depth_cm: Number(item.water_depth_cm) }))} /> : <EmptyState title="No measurement history" message="Sensor history and analytics will be available when physical devices report readings." />}</section></>;
  }
  if (section === "alerts") {
    return <section className="panel"><div className="table-wrap"><table><thead><tr><th>Severity</th><th>Station</th><th>Alert</th><th>Created</th><th>Status</th><th>Response</th></tr></thead><tbody>
      {data.map((item) => {
        const station = item.station as { station_name?: string } | null;
        return <tr key={String(item.id)}><td><span className={`risk-status ${String(item.severity)}`}>{String(item.severity)}</span></td><td>{station?.station_name || "Unknown station"}</td><td>{String(item.message)}</td><td>{formatDate(String(item.created_at))}</td><td>{item.acknowledged ? "Acknowledged" : "Open"}</td><td>{!item.acknowledged && role !== "viewer" ? <form action={`/api/alerts/${item.id}/acknowledge`} method="post"><input name="response" maxLength={4000} placeholder="Response (optional)" aria-label="Response" style={{ maxWidth: 140, padding: 8, border: "1px solid #d9e2eb", borderRadius: 6, marginRight: 6 }} /><button className="button-primary" type="submit">Acknowledge</button></form> : item.acknowledged ? formatDate(String(item.acknowledged_at)) : "Officer action required"}</td></tr>;
      })}
      </tbody></table>{!data.length && <EmptyState title="No alert history" message="Alerts are created when real sensor readings cross configured thresholds or diagnostics indicate failure." />}</div></section>;
  }
  if (section === "devices") return <section className="panel"><div className="table-wrap"><table><thead><tr><th>Device</th><th>Hardware</th><th>Firmware</th><th>Sensor diagnostics</th><th>Connection</th><th>Last seen</th>{role === "administrator" && <th>Management</th>}</tr></thead><tbody>{data.map((item) => <tr key={String(item.id)}><td>{String(item.device_name)}<div className="muted">{String(item.device_id)}</div></td><td>{String(item.hardware_type)}</td><td>{String(item.firmware_version || "Not reported")}</td><td>{String(item.sensor_status)}</td><td><span className={`risk-status ${String(item.connection_status)}`}>{String(item.connection_status)}</span></td><td>{formatDate(item.last_seen as string | null)}</td>{role === "administrator" && <td><AdminDeviceStatus id={String(item.id)} deviceName={String(item.device_name)} active={Boolean(item.is_active)} /></td>}</tr>)}</tbody></table>{!data.length && <EmptyState title="No devices registered" message="Create a device record and securely provision its API key hash before connecting hardware." />}</div></section>;
  if (section === "notifications") return <section className="panel"><div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}><form action="/api/notifications/mark-read" method="post"><button className="button-primary" type="submit">Mark all as read</button></form></div>{data.map((item) => <div className="list-row" key={String(item.id)}><span><strong>{String(item.title)}</strong><div className="muted">{String(item.message)}</div></span><span style={{ display: "flex", gap: 8, alignItems: "center" }}><span className="muted">{formatDate(String(item.created_at))} · {item.is_read ? "Read" : "Unread"}</span>{!item.is_read && <form action="/api/notifications/mark-read" method="post"><input type="hidden" name="id" value={String(item.id)} /><button className="button-primary" type="submit">Mark read</button></form>}</span></div>)}{!data.length && <EmptyState title="No notifications" message="In-app alerts for your account will appear here. Email, SMS and WhatsApp delivery are not configured." />}</section>;
  if (section === "users") return <section className="panel"><div className="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Created</th><th>Manage access</th></tr></thead><tbody>{data.map((item) => <tr key={String(item.id)}><td>{String(item.full_name || "Unnamed user")}</td><td>{String(item.role).replaceAll("_", " ")}</td><td>{formatDate(String(item.created_at))}</td><td>{String(item.id) === currentUserId ? "Current administrator" : <AdminUserRole id={String(item.id)} role={String(item.role)} />}</td></tr>)}</tbody></table>{!data.length && <EmptyState title="No user profiles found" />}</div></section>;
  if (section === "settings") return <div className="panel"><div className="panel-title">System configuration</div><div className="callout">Threshold values of 25 cm (warning) and 40 cm (critical) are uncalibrated database defaults only. Administrators must set location-specific field-calibrated values before operational use.</div><div className="list-row"><span>Notification providers</span><span className="muted">In-app only · no external provider configured</span></div><div className="list-row"><span>Device key management</span><span className="muted">Hash-only storage; provision through secure server-side operations</span></div></div>;
  if (section === "profile") return <section className="panel">{data.map((item) => <div key={String(item.id)}><div className="list-row"><span>Full name</span><span>{String(item.full_name || "Not set")}</span></div><div className="list-row"><span>Role</span><span>{String(item.role).replaceAll("_", " ")}</span></div><div className="list-row"><span>Account created</span><span>{formatDate(String(item.created_at))}</span></div></div>)}<div style={{ display: "flex", gap: 10, marginTop: 16 }}><Link href="/reset-password" className="button-primary">Change password</Link><form action="/auth/sign-out" method="post"><button className="button-primary" type="submit">Sign out</button></form></div></section>;
  return <EmptyState />;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric-card"><div className="metric-top">{label}</div><div className="metric-value">{value}</div></div>;
}
