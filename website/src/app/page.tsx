import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { WaitlistForm } from "@/components/waitlist-form";

const SURFACES: { host: string; href: string; body: string; external?: boolean }[] = [
  {
    host: "baseconsole.dev",
    href: "/",
    body: "product, pricing, docs - this page",
  },
  {
    host: "app.baseconsole.dev",
    href: "/login",
    body: "the console - sign in, manage sandboxes, billing",
  },
  {
    host: "foundry.baseconsole.dev",
    href: "https://foundry.baseconsole.dev",
    body: "Foundry - eval gates, signed artifacts, promotion",
    external: true,
  },
];

const FEATURES = [
  {
    name: "Real isolation",
    body: "Every exec runs inside its own Linux user, mount, pid, uts and ipc namespace via bubblewrap. No shared filesystem, no shared process table, no network unless a sandbox explicitly asks for it.",
  },
  {
    name: "Versioned memory",
    body: "Every write to a memory key is a new version. Read any version, see the full history, or roll a key back - without losing anything in between.",
  },
  {
    name: "Budget circuit breakers",
    body: "Set a spend ceiling per sandbox. Crossing it trips the breaker and blocks further exec calls until you reset it, so a runaway agent can't run up an unbounded bill.",
  },
  {
    name: "Checkpoint & fork",
    body: "Snapshot a sandbox's filesystem and a memory namespace together, then fork as many independent branches from that point as you need - each with its own isolated state.",
  },
];

const FOUNDRY_STAGES = [
  {
    name: "Draft & sandbox",
    body: "Register a pipeline against a model ref and a project. Nothing is gated yet - this is where you iterate.",
  },
  {
    name: "Evaluation gate",
    body: "Dispatch the pipeline's outputs against a golden dataset. A run passes only if its PII leak rate is zero and task accuracy clears the bar you set - scored, not self-reported.",
  },
  {
    name: "Artifact signing",
    body: "A passed run becomes an Ed25519-signed Release Artifact & Audit Certificate - a manifest, its hash, and a signature, not just a status flag.",
  },
  {
    name: "Target promotion",
    body: "Promote a signed artifact to record the decision, or export it as a checksummed, air-gapped bundle for a network that never touches the cloud at all.",
  },
];

const SDKS = [
  { name: "Python", install: "pip install baseconsole" },
  { name: "Go", install: "go get github.com/baseconsole/baseconsole-go" },
  { name: "TypeScript", install: "npm install @baseconsole/sdk" },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-6 sm:px-8 pt-20 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-12 items-start">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl leading-tight">
                The control plane for
                <br />
                autonomous AI agents
              </h1>
              <p className="mt-6 text-base max-w-lg text-[var(--text-dim)] leading-relaxed">
                Sandboxed execution, versioned memory, budget limits and
                time-travel checkpoints - the infrastructure every serious
                agent deployment needs and nobody wants to build twice.
              </p>
              {/*
                Sign-in isn't wired up yet (no GitHub OAuth App exists - see
                website/README.md), so a waitlist is the only honest primary
                call to action right now. Swap this back to a "Get started"
                button pointing at /login once sign-in actually works.
              */}
              <div className="mt-8 flex flex-col items-start gap-4">
                <WaitlistForm />
                <Link
                  href="/developers"
                  className="text-sm text-[var(--text-dim)] hover:text-[var(--text)] underline underline-offset-4"
                >
                  Already building with it? Read the docs
                </Link>
              </div>
            </div>

            <div className="border border-[var(--border)] bg-[var(--bg-elev-2)]">
              <div className="px-4 py-2 border-b border-[var(--border)] text-xs text-[var(--text-faint)] font-display">
                three surfaces, one account
              </div>
              <div>
                {SURFACES.map((s, i) => {
                  const inner = (
                    <>
                      <div className="font-display text-sm text-[var(--text)]">
                        {s.host}
                        <span className="text-[var(--text-faint)]">/</span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-dim)]">{s.body}</div>
                    </>
                  );
                  const className = `block px-4 py-4 hover:bg-[var(--bg-elev)] transition-colors ${
                    i !== SURFACES.length - 1 ? "border-b border-[var(--border)]" : ""
                  }`;
                  return s.external ? (
                    <a key={s.host} href={s.href} className={className}>
                      {inner}
                    </a>
                  ) : (
                    <Link key={s.host} href={s.href} className={className}>
                      {inner}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-6 sm:px-8 py-16">
          <h2 className="font-display text-lg text-[var(--text-faint)]">baseconsole.dev</h2>
          <div className="mt-6 divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
            {FEATURES.map((f) => (
              <div key={f.name} className="py-6 grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-2 sm:gap-8">
                <h3 className="font-display text-sm text-[var(--accent)]">{f.name}</h3>
                <p className="text-sm text-[var(--text-dim)] leading-relaxed">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[var(--bg-elev)] py-16">
          <div className="max-w-5xl mx-auto px-6 sm:px-8">
            <div className="flex items-baseline justify-between flex-wrap gap-2">
              <h2 className="font-display text-lg text-[var(--text-faint)]">foundry.baseconsole.dev</h2>
              <a
                href="https://foundry.baseconsole.dev"
                className="text-sm text-[var(--accent)] hover:underline"
              >
                Open Foundry →
              </a>
            </div>
            <p className="mt-3 max-w-xl text-sm text-[var(--text-dim)] leading-relaxed">
              Evaluation, signing and promotion for a pipeline you&apos;re ready to
              trust with production traffic - four stages, each one an
              auditable checkpoint rather than a status flag.
            </p>
            <div className="mt-8 divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
              {FOUNDRY_STAGES.map((s) => (
                <div key={s.name} className="py-6 grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-2 sm:gap-8">
                  <h3 className="font-display text-sm text-[var(--accent)]">{s.name}</h3>
                  <p className="text-sm text-[var(--text-dim)] leading-relaxed">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="max-w-5xl mx-auto px-6 sm:px-8 py-16">
          <h2 className="font-display text-lg text-[var(--text-faint)]">connect your stack</h2>
          <p className="mt-3 max-w-xl text-sm text-[var(--text-dim)] leading-relaxed">
            Official SDKs so your agents talk to BaseConsole from whatever
            you&apos;re already writing them in.
          </p>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-px bg-[var(--border)]">
            {SDKS.map((sdk) => (
              <div key={sdk.name} className="bg-[var(--bg-elev-2)] p-6">
                <h3 className="font-display text-sm">{sdk.name}</h3>
                <code className="mt-3 block text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text-dim)] px-3 py-2 overflow-x-auto">
                  {sdk.install}
                </code>
              </div>
            ))}
          </div>
          <p className="mt-6">
            <Link href="/developers" className="text-[var(--accent)] hover:underline text-sm">
              See full quickstarts and the API reference →
            </Link>
          </p>
        </section>

        <section className="max-w-5xl mx-auto px-6 sm:px-8 py-16">
          <h2 className="font-display text-lg text-[var(--text-faint)]">vs. rolling it yourself</h2>
          <div className="mt-8 overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-left">
                  <th className="py-3 font-normal text-[var(--text-faint)]"></th>
                  <th className="py-3 font-display font-normal">BaseConsole</th>
                  <th className="py-3 font-normal text-[var(--text-faint)]">Hand-rolled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {[
                  ["Sandbox isolation", "Namespaced per exec, out of the box", "Your own container/VM plumbing"],
                  ["Memory", "Versioned, queryable history", "A database schema you design and maintain"],
                  ["Cost control", "Per-sandbox budget breaker", "Custom metering code, often added after an incident"],
                  ["Recovery", "Checkpoint and fork in one call", "Manual snapshotting, if it exists at all"],
                ].map(([row, ours, theirs]) => (
                  <tr key={row}>
                    <td className="py-3 text-[var(--text-dim)]">{row}</td>
                    <td className="py-3 font-medium">{ours}</td>
                    <td className="py-3 text-[var(--text-faint)]">{theirs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
