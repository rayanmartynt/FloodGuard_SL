"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Activity, BarChart3, Bell, ClipboardList, Droplets, LayoutDashboard,
  Map, Menu, Radio, Settings, UserRound, Users, Waves, X,
} from "lucide-react";
import type { UserRole } from "@/lib/auth";

const links = [
  { label: "Overview", href: "/", icon: LayoutDashboard, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Live Monitoring", href: "/monitoring", icon: Waves, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Monitoring Map", href: "/map", icon: Map, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Stations", href: "/stations", icon: Droplets, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Flood Alerts", href: "/alerts", icon: Bell, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Device Management", href: "/devices", icon: Radio, roles: ["administrator", "monitoring_officer"] },
  { label: "Sensor History", href: "/history", icon: Activity, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Analytics & Reports", href: "/analytics", icon: BarChart3, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Notifications", href: "/notifications", icon: ClipboardList, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "User Management", href: "/users", icon: Users, roles: ["administrator"] },
  { label: "Settings", href: "/settings", icon: Settings, roles: ["administrator", "monitoring_officer", "viewer"] },
  { label: "Profile", href: "/profile", icon: UserRound, roles: ["administrator", "monitoring_officer", "viewer"] },
];

export function MobileNav({ role, activePath }: { role: UserRole; activePath?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="icon-button mobile-menu" aria-label="Open navigation menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={19} /></button>
    {open && <div className="mobile-nav-backdrop" onClick={() => setOpen(false)}>
      <nav className="mobile-nav-drawer" aria-label="Mobile navigation" onClick={(event) => event.stopPropagation()}>
        <div className="mobile-nav-title"><strong>FLOODGUARD SL</strong><button className="icon-button" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={19} /></button></div>
        {links.filter((link) => link.roles.includes(role)).map(({ label, href, icon: Icon }) => <Link className={`nav-link ${activePath === href ? "active" : ""}`} href={href} key={href} onClick={() => setOpen(false)}><Icon size={17} />{label}</Link>)}
      </nav>
    </div>}
  </>;
}
