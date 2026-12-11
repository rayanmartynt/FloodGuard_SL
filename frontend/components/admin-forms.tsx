"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

type StationOption = { id: string; station_name: string };

export function AdminStationForm() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const latitude = String(form.get("latitude") || "");
    const longitude = String(form.get("longitude") || "");
    const payload = {
      station_name: form.get("station_name"),
      location: form.get("location"),
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      reference_height_cm: Number(form.get("reference_height_cm")),
      warning_threshold_cm: Number(form.get("warning_threshold_cm")),
      critical_threshold_cm: Number(form.get("critical_threshold_cm")),
      thresholds_calibrated: false,
    };
    try {
      const response = await fetch("/api/admin/stations", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error || "Unable to save station.");
        return;
      }
      setMessage(`Station registered: ${result.station.station_name}. Refresh to view it.`);
      formElement.reset();
      router.refresh();
    } catch {
      setMessage("Network error: station registration could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return <form className="panel" onSubmit={submit}>
    <div className="panel-title">Register monitoring station</div>
    <div className="sensor-grid">
      <label className="field">Station name<input name="station_name" required minLength={2} maxLength={120} /></label>
      <label className="field">Location<input name="location" required minLength={2} maxLength={200} /></label>
      <label className="field">Reference height (cm)<input name="reference_height_cm" type="number" min="0.1" max="1000" step="0.1" required /></label>
      <label className="field">Warning threshold (cm)<input name="warning_threshold_cm" type="number" min="0.1" max="1000" step="0.1" defaultValue="25" required /></label>
      <label className="field">Critical threshold (cm)<input name="critical_threshold_cm" type="number" min="0.1" max="1000" step="0.1" defaultValue="40" required /></label>
      <label className="field">Latitude (optional)<input name="latitude" type="number" min="-90" max="90" step="any" /></label>
      <label className="field">Longitude (optional)<input name="longitude" type="number" min="-180" max="180" step="any" /></label>
    </div>
    <p className="muted" style={{ fontSize: 11 }}>Threshold defaults are uncalibrated examples. Enter verified coordinates and field-calibrated thresholds before operations.</p>
    <button className="button-primary" disabled={pending}>{pending ? "Registering…" : "Register station"}</button>
    {message && <p role="status" className="muted">{message}</p>}
  </form>;
}

export function AdminDeviceForm({ stations }: { stations: StationOption[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSecret("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await fetch("/api/admin/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_id: form.get("device_id"),
          device_name: form.get("device_name"),
          station_id: form.get("station_id"),
          firmware_version: form.get("firmware_version") || undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error || "Unable to register device.");
        return;
      }
      setMessage(`${result.warning} Store it securely now.`);
      setSecret(result.api_key);
      formElement.reset();
      router.refresh();
    } catch {
      setMessage("Network error: the registration result is unknown. Refresh the device list before retrying.");
    } finally {
      setPending(false);
    }
  }

  return <form className="panel" onSubmit={submit}>
    <div className="panel-title">Register Arduino device</div>
    {!stations.length ? <p className="muted">Create a monitoring station before registering a device.</p> : <>
      <div className="sensor-grid">
        <label className="field">Device ID<input name="device_id" required maxLength={80} pattern="[A-Za-z0-9_-]+" /></label>
        <label className="field">Device name<input name="device_name" required minLength={2} maxLength={120} /></label>
        <label className="field">Monitoring station<select name="station_id" required defaultValue=""><option value="" disabled>Select a station</option>{stations.map((station) => <option value={station.id} key={station.id}>{station.station_name}</option>)}</select></label>
        <label className="field">Firmware version<input name="firmware_version" maxLength={80} /></label>
      </div>
      <p className="muted" style={{ fontSize: 11 }}>Reusing a deleted device ID restores that device and its history with the details above and a new API key. The old key will not work.</p>
      <button className="button-primary" disabled={pending}>{pending ? "Registering…" : "Register device"}</button>
    </>}
    {message && <p role="status" className="muted">{message}</p>}
    {secret && <div className="callout" style={{ overflowWrap: "anywhere" }}><strong>Copy this device secret now:</strong><br />{secret}</div>}
  </form>;
}
