import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-12 text-slate-200 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-slate-800 bg-slate-900/75 p-6 sm:p-10">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-white">FlowLens UrbanTwin — Terms of Service</h1>
          <Link
            href="/"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-sky-300"
          >
            Back to Studio
          </Link>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">1. Service Purpose & Informational Use</h2>
          <p>
            FlowLens UrbanTwin provides AI-assisted geospatial site feasibility estimates, machine learning viability scores, and benchmark retrieval using public OpenStreetMap, Open-Meteo, and curated urban data. Outputs are informational decision-support insights and do not constitute financial, real estate, or legal advice.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">2. Pi Network Authentication & Payments</h2>
          <p>
            When accessed through Pi Browser or Pi Sandbox, optional sign-in and Pro Pack payments use official Pi Network Platform API v2 (`https://api.minepi.com/v2`). You are responsible for reviewing and confirming any Testnet or Mainnet transaction inside Pi&apos;s official wallet prompt.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">3. Acceptable Use & Community Library</h2>
          <p>
            Users may analyze public city coordinates, export generated n8n automation JSON templates, and publish non-sensitive site dossiers to the Community Library. Abuse, automated scraping of our API endpoints, or attempts to bypass Pi Platform verification are prohibited.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">4. Privacy & Updates</h2>
          <p>
            Use of FlowLens UrbanTwin is also governed by our{" "}
            <Link href="/privacy" className="text-sky-300 underline hover:text-sky-200">
              Privacy &amp; Data Policy
            </Link>
            . We may update these terms as features evolve; continued use after updates indicates acceptance.
          </p>
        </section>
      </div>
    </main>
  );
}
