"use client";

import { useEffect, useState } from "react";
import { getSierraLeoneGreeting } from "@/lib/format";

export function DashboardGreeting() {
  const [greeting, setGreeting] = useState("Overview");

  useEffect(() => {
    const updateGreeting = () => setGreeting(getSierraLeoneGreeting(new Date()));
    updateGreeting();
    const timer = window.setInterval(updateGreeting, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return <h1>{greeting}</h1>;
}
