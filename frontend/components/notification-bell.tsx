"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useState } from "react";

export function NotificationBell() {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    const supabase = createBrowserClient(url, key);
    let active = true;
    const updateCount = async () => {
      const { count, error } = await supabase.from("notifications")
        .select("id", { count: "exact", head: true }).eq("is_read", false);
      if (active && !error) setUnread(count || 0);
    };
    void updateCount();
    const channel = supabase.channel("floodguard-notification-count")
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => void updateCount())
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  return <Link href="/notifications" className="icon-button notification-button" aria-label={`${unread} unread notifications`}><Bell size={18} />{unread > 0 && <span className="notification-count">{unread > 99 ? "99+" : unread}</span>}</Link>;
}
