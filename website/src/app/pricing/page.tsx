import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { WaitlistForm } from "@/components/waitlist-form";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "BaseConsole is free and open source to self-host under Apache-2.0. A hosted cloud is in development and is not on sale yet.",
  alternates: { canonical: "/pricing" },
};

// Set this once the hosted prices are decided. While it is null the page
// says so instead of showing a number.
const CLOUD_PRICES: null | {
  proMonthly: string;
  vcpuHour: string;
  gibHour: string;
} = null;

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
          The software is free. A hosted version is in development and nothing is on sale yet.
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
            <p className="mt-1 text-2xl font-semibold text-[var(--accent)]">
              {CLOUD_PRICES ? CLOUD_PRICES.proMonthly : "Not yet on sale"}
            </p>
            <p className="mt-2 text-sm text-[var(--text-dim)]">
              {CLOUD_PRICES
                ? `Planned prices: ${CLOUD_PRICES.vcpuHour} per vCPU-hour and ${CLOUD_PRICES.gibHour} per GiB-hour. Not on sale yet and nothing is charged today.`
                : "A hosted control plane, so you do not run servers. Prices will be published before it opens, and nothing is charged today."}
            </p>
            <p className="mt-6 mb-4 text-sm">Leave your email to hear when it opens.</p>
            <WaitlistForm />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
