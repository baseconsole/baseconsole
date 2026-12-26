import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { WaitlistForm } from "@/components/waitlist-form";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "BaseConsole is free and open source to self-host under Apache-2.0. The hosted preview takes no payment yet; a paid cloud is planned at $49 a month plus usage.",
  alternates: { canonical: "/pricing" },
};

// Planned prices for the hosted cloud. Nothing is charged until it opens.
const CLOUD_PRICES = {
  proMonthly: "$49 a month",
  vcpuHour: "$0.035",
  gibHour: "$0.011",
};

const SELF_HOSTED = [
  "Sandboxed command execution",
  "Versioned memory with rollback",
  "Per-sandbox budget breakers",
  "Checkpoint and fork",
  "Python, Go and TypeScript SDKs",
  "No sandbox limits set by us",
];

const CARD = "rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8";

export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Pricing</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          The software is free. The hosted preview takes no payment, and nothing is on sale yet.
        </p>
        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className={CARD}>
            <h2 className="font-medium text-lg">Self-hosted</h2>
            <p className="mt-1 text-2xl font-semibold text-[var(--accent)]">$0</p>
            <p className="mt-2 text-sm text-[var(--text-dim)]">
              Apache-2.0. Available now. You pay only for your own servers.
            </p>
            <ul className="mt-6 space-y-2 text-sm">
              {SELF_HOSTED.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <Link
              href="/developers"
              className="mt-8 block text-center rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Run it yourself
            </Link>
          </div>
          <div className={CARD}>
            <h2 className="font-medium text-lg">BaseConsole Cloud</h2>
            <p className="mt-1 text-2xl font-semibold text-[var(--accent)]">{CLOUD_PRICES.proMonthly}</p>
            <p className="mt-2 text-sm text-[var(--text-dim)]">
              Planned Pro price, plus usage at {CLOUD_PRICES.vcpuHour} per vCPU-hour and{" "}
              {CLOUD_PRICES.gibHour} per GiB-hour. The hosted cloud is not on sale yet and nothing is
              charged today. The{" "}
              <Link href="/platform" className="underline underline-offset-4">
                hosted preview
              </Link>{" "}
              of memory and the model gateway is open now.
            </p>
            <p className="mt-6 mb-4 text-sm">Leave your email to hear when paid plans open.</p>
            <WaitlistForm />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
