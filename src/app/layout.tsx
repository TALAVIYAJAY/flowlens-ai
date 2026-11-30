import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { PiProvider } from "@/components/PiProvider";

export const metadata: Metadata = {
  title: "FlowLens AI — 3-Tap AI Workflow Auditor & Automation Blueprints",
  description:
    "AI-powered workflow bottleneck auditor, safety gate classifier, and MCP-ready automation blueprint generator for Pi Network.",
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
