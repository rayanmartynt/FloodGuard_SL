"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminDeviceStatus({ id, deviceName, active }: { id: string; deviceName: string; active: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);

  async function setActive(nextActive: boolean) {
    if (!window.confirm(`${nextActive ? "Activate" : "Disable"} this device?`)) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/devices/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "Unable to update device.");
      else router.refresh();
    } catch {
      setMessage("Network error: device status could not be updated.");
    } finally {
      setPending(false);
    }
  }

  async function rotateKey() {
    if (!window.confirm("Rotate this API key? The old key will stop working immediately.")) return;
    setPending(true);
    setMessage("");
    setSecret("");
    try {
      const response = await fetch(`/api/admin/devices/${id}/rotate-key`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "Unable to rotate API key.");
      else {
        setSecret(result.api_key);
        setMessage("Copy this new key securely now. The previous key is invalid.");
      }
    } catch {
      setMessage("Network error: check device status, then rotate the key again if needed.");
    } finally {
      setPending(false);
    }
  }

  async function deleteDevice() {
    if (!window.confirm(`Delete "${deviceName}" from the device list? Its API key will stop working. Existing readings and alerts will be kept.`)) return;
    setPending(true);
    setMessage("");
    setSecret("");
    try {
      const response = await fetch(`/api/admin/devices/${id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "Unable to delete device.");
      else router.refresh();
    } catch {
      setMessage("Network error: the result is unknown. Refresh the device list to check.");
    } finally {
      setPending(false);
    }
  }

  return <div style={{ minWidth: 180 }}>
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
      <button className="button-primary" disabled={pending} onClick={() => void setActive(!active)}>{active ? "Disable" : "Activate"}</button>
      <button className="button-primary" disabled={pending} onClick={() => void rotateKey()}>Rotate key</button>
      <button className="button-primary" disabled={pending} onClick={() => void deleteDevice()}>Delete</button>
    </div>
    {message && <div role="status" className="muted" style={{ fontSize: 10, marginTop: 4 }}>{message}</div>}
    {secret && <div className="callout" style={{ overflowWrap: "anywhere", padding: 6 }}>{secret}</div>}
  </div>;
}
