import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HarborChain AI — Safe Harbor for Pi Network Wallets & P2P Trust",
  description:
    "AI-powered Pi blockchain explorer, lockup forecaster, scam-wallet detector, and P2P trust verification.",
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
