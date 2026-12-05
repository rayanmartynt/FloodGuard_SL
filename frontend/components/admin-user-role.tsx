"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminUserRole({ id, role }: { id: string; role: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function change(nextRole: string) {
    if (nextRole === role || !window.confirm(`Change this user's role to ${nextRole.replaceAll("_", " ")}?`)) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${id}/role`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "Unable to update role.");
      else router.refresh();
    } catch {
      setMessage("Network error: role update could not be completed.");
    } finally {
      setPending(false);
    }
  }

  return <div><select aria-label="User role" defaultValue={role} disabled={pending} onChange={(event) => void change(event.target.value)}>{["viewer", "monitoring_officer", "administrator"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select>{message && <div role="status" className="muted">{message}</div>}</div>;
}
