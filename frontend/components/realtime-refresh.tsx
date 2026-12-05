"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function RealtimeRefresh() {
  const router = useRouter();
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "unconfigured">("connecting");

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      setStatus("unconfigured");
      return;
    }

    const supabase = createBrowserClient(url, key);
    const channel = supabase.channel("floodguard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "sensor_readings" }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "monitoring_stations" }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "flood_alerts" }, () => router.refresh())
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => router.refresh())
      .subscribe((state) => setStatus(state === "SUBSCRIBED" ? "connected" : state === "CHANNEL_ERROR" || state === "TIMED_OUT" || state === "CLOSED" ? "disconnected" : "connecting"));
    return () => { void supabase.removeChannel(channel); };
  }, [router]);

  const text = status === "connected" ? "Realtime connected" : status === "connecting" ? "Connecting" : status === "unconfigured" ? "Supabase not configured" : "Realtime disconnected";
  return <span className="status-tag" title={text}><span className={`dot ${status === "connected" ? "green" : status === "disconnected" ? "red" : ""}`} />{text}</span>;
}
