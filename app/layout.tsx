import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TradeDesk",
  description: "The back office for trades businesses — comms, follow-ups, and payments on autopilot.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
