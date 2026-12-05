"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function AdminStationThresholds({
  stationId,
  warning,
  critical,
  calibrated,
}: {
  stationId: string;
  warning: number;
  critical: number;
  calibrated: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(`/api/admin/stations/${stationId}/thresholds`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          warning_threshold_cm: Number(form.get("warning_threshold_cm")),
          critical_threshold_cm: Number(form.get("critical_threshold_cm")),
          thresholds_calibrated: form.get("thresholds_calibrated") === "on",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error || "Unable to update thresholds.");
      } else {
        setMessage("Thresholds saved. Refresh the station view to see the latest status.");
        router.refresh();
      }
    } catch {
      setMessage("Network error: threshold update could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return <form key={`${stationId}-${warning}-${critical}-${calibrated}`} onSubmit={submit} style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
    <input aria-label="Warning threshold cm" name="warning_threshold_cm" type="number" step="0.1" min="0.1" max="1000" defaultValue={warning} required style={{ width: 75, padding: 6 }} />
    <input aria-label="Critical threshold cm" name="critical_threshold_cm" type="number" step="0.1" min="0.1" max="1000" defaultValue={critical} required style={{ width: 75, padding: 6 }} />
    <label style={{ fontSize: 10 }}><input type="checkbox" name="thresholds_calibrated" defaultChecked={calibrated} /> Field calibrated</label>
    <button className="button-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    {message && <span role="status" className="muted">{message}</span>}
  </form>;
}
