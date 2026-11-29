import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen max-w-2xl mx-auto px-4 py-12 space-y-6 text-slate-300">
      <Link
        href="/"
        className="text-sm text-amber-400 hover:underline inline-block"
      >
        &larr; Back to FlowLens AI
      </Link>
      <h1 className="text-3xl font-bold text-white">Privacy Policy</h1>
      <p className="text-sm leading-relaxed">
        FlowLens AI analyzes workflow scenarios and task selections you submit
        to generate automation blueprints, safety gates, and tracking schemas.
        We do not store uploaded images, files, or sensitive financial
        credentials.
      </p>
      <p className="text-sm leading-relaxed">
        When you sign in via Pi Authentication or unlock Pro Blueprint Packs via
        Pi Payments, only your public Pi username, unique Pi identifier, and
        your saved blueprint records are stored in our PostgreSQL database.
      </p>
    </main>
  );
}
