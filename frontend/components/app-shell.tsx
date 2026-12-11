import Link from "next/link";
import {
  Activity, Bell, ChevronDown, ClipboardList, Droplets, LayoutDashboard, Map,
  Radio, Settings, Waves, BarChart3, Users, UserRound,
} from "lucide-react";
import type { UserRole } from "@/lib/auth";
import { RealtimeRefresh } from "@/components/realtime-refresh";
import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/notification-bell";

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

export function AppShell({
  children,
  role,
  name,
  activePath,
  authenticated = false,
}: {
  children: React.ReactNode;
  role: UserRole;
  name?: string | null;
  activePath?: string;
  authenticated?: boolean;
}) {
  const initials = name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "FG";
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark"><Droplets size={22} /></span>
          <span><span className="brand-name">FLOODGUARD SL</span><span className="brand-caption">WATER INTELLIGENCE</span></span>
        </Link>
        <div className="nav-label">Monitoring</div>
        {links.slice(0, 9).filter((link) => link.roles.includes(role)).map(({ label, href, icon: Icon }) => (
          <Link className={`nav-link ${activePath === href ? "active" : ""}`} href={href} key={href}>
            <Icon size={17} strokeWidth={1.8} />{label}
          </Link>
        ))}
        <div className="nav-label" style={{ marginTop: 16 }}>Administration</div>
        {links.slice(9).filter((link) => link.roles.includes(role)).map(({ label, href, icon: Icon }) => (
          <Link className={`nav-link ${activePath === href ? "active" : ""}`} href={href} key={href}>
            <Icon size={17} strokeWidth={1.8} />{label}
          </Link>
        ))}
        <div className="side-bottom"><div className="connection-pill"><span className="dot" />Database-backed monitoring</div></div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <MobileNav role={role} activePath={activePath} />
            <div className="topbar-title">Flood monitoring</div>
          </div>
          <div className="topbar-right">
            {authenticated ? <RealtimeRefresh /> : <span className="status-tag"><span className="dot" /> Sign in to connect</span>}
            <ThemeToggle />
            {authenticated ? <NotificationBell /> : <Link href="/notifications" className="icon-button" aria-label="Notifications"><Bell size={18} /></Link>}
            <Link href={authenticated ? "/profile" : "/login"} className="user-chip">
              <span className="avatar">{initials}</span>
              <span><span className="user-name">{authenticated ? name || "Account" : "Sign in"}</span><span className="user-role">{authenticated ? role.replace("_", " ") : "Connect to the dashboard"}</span></span>
              <ChevronDown size={14} color="#8190a0" />
            </Link>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
