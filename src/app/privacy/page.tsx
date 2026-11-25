import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen max-w-2xl mx-auto px-4 py-12 space-y-6 text-slate-300">
      <Link
        href="/"
        className="text-sm text-amber-400 hover:underline inline-block"
      >
        &larr; Back to HarborChain AI
      </Link>
      <h1 className="text-3xl font-bold text-white">Privacy Policy</h1>
      <p className="text-sm leading-relaxed">
        HarborChain AI analyzes publicly available blockchain data from the Pi
        Network Horizon APIs. We never request, collect, or store your wallet
        passphrase or private keys.
      </p>
      <p className="text-sm leading-relaxed">
        When you sign in via Pi Authentication or verify a transaction via Pi
        Payments, only your public Pi username, unique Pi identifier, and audit
        metadata are stored in our PostgreSQL database to provide watchlist,
        scam-reporting, and trust-report features.
      </p>
    </main>
  );
}
