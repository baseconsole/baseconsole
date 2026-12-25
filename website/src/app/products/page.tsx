import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const SECTIONS = [
  {
    name: "Sandboxed execution",
    body: "Every POST /v1/sandboxes/{id}/exec runs inside its own Linux user, mount, pid, uts and ipc namespace via bubblewrap. No shared filesystem, no shared process table, no network access unless the sandbox explicitly asks for it. A Firecracker microVM driver exists for stronger isolation and is selectable with the BASECONSOLE_DRIVER environment variable - it fails honestly (not silently) on hosts without KVM, rather than pretending to isolate.",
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
];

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
