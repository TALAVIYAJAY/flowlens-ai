import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { PiProvider } from "@/components/PiProvider";

export const metadata: Metadata = {
  title: "FlowLens UrbanTwin — AI Micro-Location, ML & LangGraph MCP Studio",
  description:
    "Tap any city street to score business viability with NumPy Ridge ML, Hybrid Neon pgvector RAG, LangGraph cyclic critics, 3D Space Twin layouts, 24/7 Watchdog sweeps, n8n workflows, and Pi Network.",
  icons: { icon: "/icon.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#060b16] text-slate-100">
        <Script src="https://sdk.minepi.com/pi-sdk.js" strategy="afterInteractive" />
        <PiProvider>{children}</PiProvider>
      </body>
    </html>
  );
}
