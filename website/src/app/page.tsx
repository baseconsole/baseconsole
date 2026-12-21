import Link from "next/link";

const FEATURES = [
  {
    title: "Real isolation",
    body: "Every exec runs inside its own Linux user, mount, pid, uts and ipc namespace via bubblewrap. No shared filesystem, no shared process table, no network unless a sandbox explicitly asks for it.",
  },
  {
    title: "Versioned memory",
    body: "Every write to a memory key is a new version. Read any version, see the full history, or roll a key back - without losing anything in between.",
  },
  {
    title: "Budget circuit breakers",
    body: "Set a spend ceiling per sandbox. Crossing it trips the breaker and blocks further exec calls until you reset it, so a runaway agent can't run up an unbounded bill.",
  },
  {
    title: "Checkpoint & fork",
    body: "Snapshot a sandbox's filesystem and a memory namespace together, then fork as many independent branches from that point as you need - each with its own isolated state.",
  },
];

export default function Home() {
  return (
    <>
      <header className="flex items-center justify-between px-8 py-6 max-w-6xl mx-auto w-full">
        <span className="font-semibold text-lg tracking-tight">
          Base<span className="text-[#2EE6A6]">Console</span>
        </span>
        <nav className="flex items-center gap-6 text-sm text-[#9FE6C9]">
          <Link href="/pricing" className="hover:text-[#F3FBF8]">
            Pricing
          </Link>
          <a
            href="https://github.com/baseconsole/baseconsole"
            className="hover:text-[#F3FBF8]"
          >
            GitHub
          </a>
          <Link
            href="/dashboard"
            className="rounded-md bg-[#2EE6A6] px-4 py-2 text-[#0D1512] font-medium hover:bg-[#67f0c0]"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="max-w-4xl mx-auto px-8 pt-20 pb-24 text-center">
          <h1 className="text-5xl font-semibold tracking-tight leading-tight">
            The control plane for
            <br />
            <span className="text-[#2EE6A6]">autonomous AI agents</span>
          </h1>
          <p className="mt-6 text-lg text-[#9FE6C9] max-w-2xl mx-auto">
            Sandboxed execution, versioned memory, budget limits and
            time-travel checkpoints - the infrastructure every serious agent
            deployment needs and nobody wants to build twice.
          </p>
          <div className="mt-10 flex items-center justify-center gap-4">
            <Link
              href="/dashboard"
              className="rounded-md bg-[#2EE6A6] px-6 py-3 font-medium text-[#0D1512] hover:bg-[#67f0c0]"
            >
              Get started
            </Link>
            <a
              href="https://github.com/baseconsole/baseconsole"
              className="rounded-md border border-[#1F3A30] px-6 py-3 font-medium hover:border-[#2EE6A6]"
            >
              Read the docs
            </a>
          </div>
        </section>

        <section className="max-w-6xl mx-auto px-8 pb-24 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="rounded-lg border border-[#1F3A30] p-6"
            >
              <h3 className="font-medium text-[#2EE6A6]">{f.title}</h3>
              <p className="mt-2 text-sm text-[#9FE6C9]">{f.body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-[#1F3A30] px-8 py-8 text-sm text-[#9FE6C9] text-center">
        BaseConsole
      </footer>
    </>
  );
}
