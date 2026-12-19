import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-12 text-slate-200 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-slate-800 bg-slate-900/75 p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-white">FlowLens UrbanTwin — Privacy & Data Policy</h1>
          <Link
            href="/"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-sky-300"
          >
            Back to Studio
          </Link>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">1. Zero Document Upload & Minimal PII</h2>
          <p>
            FlowLens UrbanTwin analyzes public geospatial coordinates, OpenStreetMap POI densities, and Open-Meteo forecasts. Users do not need to upload private bank statements, sensitive PDFs, or emails.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">2. Pi Network Authentication & Payments</h2>
          <p>
            Inside Pi Browser or Pi Sandbox, FlowLens verifies only your public Pi UID and username via official Pi Platform API v2 (`https://api.minepi.com/v2/me`) to store workspaces, Watchdog monitors, and Testnet/Mainnet Pro Pack settlements.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">3. Third-Party Data Sources &amp; Retention</h2>
          <p>
            Spatial queries use public OpenStreetMap/Photon POI data and Open-Meteo weather forecasts. We never request or store your Pi wallet passphrase or private keys. See our{" "}
            <Link href="/terms" className="text-sky-300 underline hover:text-sky-200">
              Terms of Service
            </Link>{" "}
            for usage guidelines.
          </p>
        </section>
      </div>
    </main>
  );
}
