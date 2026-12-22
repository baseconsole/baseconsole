import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { WaitlistForm } from "@/components/waitlist-form";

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
        <section className="max-w-4xl mx-auto px-8 pt-20 pb-24 text-center">
          <h1 className="text-5xl font-semibold tracking-tight leading-tight">
            The control plane for
            <br />
            <span className="text-[#2EE6A6]">autonomous AI agents</span>
          </h1>
          <p className="mt-6 text-lg max-w-2xl mx-auto text-[#9FE6C9]">
            Sandboxed execution, versioned memory, budget limits and
            time-travel checkpoints - the infrastructure every serious agent
            deployment needs and nobody wants to build twice.
          </p>
          {/*
            Sign-in isn't wired up yet (no GitHub OAuth App exists - see
            website/README.md), so a waitlist is the only honest primary
            call to action right now. Swap this back to a "Get started"
            button pointing at /login once sign-in actually works.
          */}
          <div className="mt-10 flex flex-col items-center gap-4">
            <WaitlistForm />
            <Link
              href="/developers"
              className="text-sm text-[#9FE6C9] hover:text-[#F3FBF8] underline underline-offset-4"
            >
              Already building with it? Read the docs
            </Link>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-8 pb-20 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {FEATURES.map((f) => (
            <div key={f.name} className="rounded-lg border border-[#1F3A30] bg-[#121F19] p-6">
              <h3 className="font-medium text-[#2EE6A6]">{f.name}</h3>
              <p className="mt-2 text-sm text-[#9FE6C9]">{f.body}</p>
            </div>
          ))}
        </section>

        <section className="bg-[#102019] py-16">
          <div className="max-w-6xl mx-auto px-8">
            <h2 className="text-2xl font-semibold text-center">Connect your stack</h2>
            <p className="mt-2 text-center text-[#9FE6C9]">
              Official SDKs so your agents talk to BaseConsole from whatever
              you&apos;re already writing them in.
            </p>
            <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6">
              {SDKS.map((sdk) => (
                <div key={sdk.name} className="rounded-lg border border-[#1F3A30] bg-[#121F19] p-6">
                  <h3 className="font-medium">{sdk.name}</h3>
                  <code className="mt-3 block text-xs bg-[#0D1512] text-[#9FE6C9] rounded px-3 py-2 overflow-x-auto">
                    {sdk.install}
                  </code>
                </div>
              ))}
            </div>
            <p className="mt-6 text-center">
              <Link href="/developers" className="text-[#2EE6A6] hover:underline text-sm">
                See full quickstarts and the API reference →
              </Link>
            </p>
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-8 py-20">
          <h2 className="text-2xl font-semibold text-center">
            BaseConsole vs. rolling it yourself
          </h2>
          <div className="mt-10 overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#1F3A30] text-left">
                  <th className="py-3 font-medium text-[#9FE6C9]"></th>
                  <th className="py-3 font-medium">BaseConsole</th>
                  <th className="py-3 font-medium text-[#9FE6C9]">Hand-rolled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3A30]">
                {[
                  ["Sandbox isolation", "Namespaced per exec, out of the box", "Your own container/VM plumbing"],
                  ["Memory", "Versioned, queryable history", "A database schema you design and maintain"],
                  ["Cost control", "Per-sandbox budget breaker", "Custom metering code, often added after an incident"],
                  ["Recovery", "Checkpoint and fork in one call", "Manual snapshotting, if it exists at all"],
                ].map(([row, ours, theirs]) => (
                  <tr key={row}>
                    <td className="py-3 text-[#9FE6C9]">{row}</td>
                    <td className="py-3 font-medium">{ours}</td>
                    <td className="py-3 text-[#6FA98C]">{theirs}</td>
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
