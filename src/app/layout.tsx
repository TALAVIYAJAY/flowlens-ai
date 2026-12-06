import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { PiProvider } from "@/components/PiProvider";

export const metadata: Metadata = {
  title: "FlowLens AI — 3D Visual City & Travel Flow Platform",
  description:
    "Explore any city in interactive 3D with verified landmark coordinates, live Open-Meteo weather guardrails, real Wikimedia photos, autonomous MCP planning, and Pi Testnet experience passes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#060b16] text-slate-100">
        <Script
          src="https://sdk.minepi.com/pi-sdk.js"
          strategy="afterInteractive"
        />
        <PiProvider>{children}</PiProvider>
      </body>
    </html>
  );
}
