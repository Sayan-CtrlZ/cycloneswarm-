import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CycloneSwarm — Operations Studio",
  description:
    "Post-cyclone multi-drone coastal survey, live digital twin, and incident triage.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
