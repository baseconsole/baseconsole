import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const SECTIONS = [
  {
    name: "Sandboxed execution",
    body: "Every POST /v1/sandboxes/{id}/exec runs inside its own Linux user, mount, pid, uts and ipc namespace via bubblewrap. It sees a read-only base system and its own private work directory, with no network access unless the sandbox asks for it. This is namespace isolation on a shared kernel, not a virtual machine; a Firecracker microVM driver is planned and not yet implemented.",
  },
  {
    name: "Versioned memory",
    body: "PUT /v1/memory/{namespace}/{key} never overwrites - every write is a new version. GET the current value, GET the full history, fetch any specific version, or roll a key back to an earlier one. An agent's memory is an audit trail, not a mutable blob.",
  },
  {
    name: "Budget circuit breakers",
    body: "Record spend against a sandbox with POST /v1/sandboxes/{id}/spend. Cross the configured ceiling and the breaker trips: further exec calls are blocked with a 402 until you explicitly reset it. A runaway agent loop can't run up an unbounded bill while nobody's watching.",
  },
  {
    name: "Checkpoint & fork",
    body: "POST /v1/sandboxes/{id}/checkpoints snapshots a sandbox's filesystem and a memory namespace together. POST /v1/checkpoints/{id}/fork then creates as many independent branches from that point as you need, each with its own isolated state - useful for trying several agent strategies from the same starting point without re-running everything that got you there.",
  },
  {
    name: "Per-customer keys and limits",
    body: "Issue a separate API key for each customer with POST /v1/admin/keys. Each one sees only its own sandboxes, memory and checkpoints, within limits you set on sandboxes, concurrent commands, requests per minute, run time, checkpoints and stored memory. Disk use is not limited yet.",
  },
];

export const metadata: Metadata = {
  title: "Product: sandboxes, versioned memory, budgets, fork",
  description:
    "What the BaseConsole control plane does: namespace-isolated execution, versioned agent memory, spend circuit breakers, and checkpoint and fork.",
  alternates: { canonical: "/products" },
};

export default function ProductsPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Product</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          One control-plane API for the infrastructure every serious AI agent
          deployment ends up needing.
        </p>
        <div className="mt-12 space-y-10">
          {SECTIONS.map((s) => (
            <div key={s.name} className="rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8">
              <h2 className="text-xl font-medium text-[var(--accent)]">{s.name}</h2>
              <p className="mt-3 text-[var(--text-dim)]">{s.body}</p>
            </div>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
