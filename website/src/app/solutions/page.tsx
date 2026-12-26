import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const AUDIENCES = [
  {
    name: "AI agent platform builders",
    body: "You're shipping a product where agents write and run code, browse the web, or call tools on a user's behalf. BaseConsole is the isolation and bookkeeping layer underneath it, so you're not maintaining your own namespace/container plumbing alongside your actual product.",
  },
  {
    name: "Automation and RPA teams",
    body: "LLM-driven workflows that touch real systems need a budget ceiling and an undo button more than most software does. Budget circuit breakers and checkpoint/fork give you both without hand-rolling either.",
  },
  {
    name: "AI dev-tool companies",
    body: "If 'run this agent's code somewhere safe' is a feature of your product rather than the whole product, BaseConsole is infrastructure to build on rather than infrastructure to own.",
  },
];

export const metadata: Metadata = {
  title: "Who BaseConsole is for",
  description: "Agent platform builders, automation teams and AI developer tool companies.",
  alternates: { canonical: "/solutions" },
};

export default function SolutionsPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Solutions</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          BaseConsole is early - this is who it&apos;s being built for, not a
          list of existing customers.
        </p>
        <div className="mt-12 space-y-8">
          {AUDIENCES.map((a) => (
            <div key={a.name} className="rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8">
              <h2 className="text-xl font-medium text-[var(--accent)]">{a.name}</h2>
              <p className="mt-3 text-[var(--text-dim)]">{a.body}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
