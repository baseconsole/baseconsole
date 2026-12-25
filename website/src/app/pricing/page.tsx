import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const TIERS = [
  {
    name: "Free",
    price: "$0",
    blurb: "For evaluating BaseConsole and small personal projects.",
    features: ["Limited sandbox hours", "Community support", "7-day checkpoint retention"],
  },
  {
    name: "Pro",
    price: "$/mo",
    blurb: "For teams running agents in production.",
    features: ["Higher sandbox limits", "Priority support", "30-day checkpoint retention"],
  },
];

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Pricing</h1>
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {TIERS.map((tier) => (
            <div key={tier.name} className="rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8">
              <h2 className="font-medium text-lg">{tier.name}</h2>
              <p className="mt-1 text-2xl font-semibold text-[var(--accent)]">{tier.price}</p>
              <p className="mt-2 text-sm text-[var(--text-dim)]">{tier.blurb}</p>
              <ul className="mt-6 space-y-2 text-sm">
                {tier.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <Link
                href="/dashboard"
                className="mt-8 block text-center rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                {tier.name === "Free" ? "Get started" : "Upgrade"}
              </Link>
            </div>
          ))}
        </div>
        <p className="mt-6 text-xs text-[var(--text-faint)] text-center">
          Pro price shown as a placeholder - set the real figure here and in
          the Stripe Price object once decided.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
