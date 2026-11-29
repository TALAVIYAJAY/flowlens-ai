import type { Metadata } from "next";
import "./globals.css";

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
        {children}
      </body>
    </html>
  );
}
