import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FLOODGUARD SL | Flood monitoring",
  description: "IoT-based flood early warning and urban drainage monitoring for Sierra Leone.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
