import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-12 text-slate-200 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-slate-800 bg-slate-900/75 p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-white">FlowLens AI — Privacy & Architecture Policy</h1>
          <Link
            href="/"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:border-sky-500"
          >
            Back to 3D Explorer
          </Link>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">1. Zero Image Binary & Zero Chat History Storage</h2>
          <p>
            FlowLens AI never stores user photos, voice audio, or conversational chat logs. Landmark imagery is streamed directly by your browser from public Wikimedia Commons URLs returned by Wikipedia GeoSearch, and only structured city routes and short-lived external API metadata caches are stored in PostgreSQL.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">2. Autonomous MCP Tool Grounding</h2>
          <p>
            Destination plans are verified through typed Model Context Protocol (MCP) tools backed by Open-Meteo Geocoding, Open-Meteo Forecast, Wikipedia GeoSearch, Photon OpenStreetMap, and deterministic Haversine spatial guardrails (`CLEAR`, `CAUTION`, `HUMAN_CHECK`).
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">3. Pi Network Identity & Testnet Bookings</h2>
          <p>
            When opened in Pi Browser with live Pi Developer Portal credentials configured, FlowLens verifies only your Pi UID and username for saving and reserving passes. In Testnet Demo mode, reservation codes (`FL-...`) represent preview passes without real-money bank or Mainnet transactions.
          </p>
        </section>
      </div>
    </main>
  );
}
