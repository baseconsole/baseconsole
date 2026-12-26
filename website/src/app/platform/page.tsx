import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Platform: model gateway, memory, sandboxes, budgets and keys",
  description:
    "Everything BaseConsole offers AI teams and what is available today: a model gateway with budgets per key, versioned agent memory, sandboxes on your own servers, usage records, and what is still planned.",
  alternates: { canonical: "/platform" },
};

// Every row states what runs today. Move a row up only when it works.
const AREAS: { name: string; rows: { what: string; hosted: string; self: string }[] }[] = [
  {
    name: "Models",
    rows: [
      { what: "One OpenAI-compatible API over your model providers (chat, streaming, embeddings, model list)", hosted: "Preview", self: "Yes" },
      { what: "Your own GPU servers behind the same API, if they speak the OpenAI format", hosted: "Preview, public HTTPS", self: "Yes" },
      { what: "GPU capacity sold through BaseConsole", hosted: "Planned", self: "No" },
    ],
  },
  {
    name: "Agents",
    rows: [
      { what: "Versioned memory with history and rollback", hosted: "Preview", self: "Yes" },
      { what: "Sandboxed code execution, checkpoint and fork", hosted: "Through your own server", self: "Yes" },
      { what: "Sandboxes hosted by BaseConsole", hosted: "Planned", self: "Not needed" },
      { what: "Evaluation and release checks (Foundry, a separate app)", hosted: "Separate app", self: "No" },
    ],
  },
  {
    name: "Control",
    rows: [
      { what: "API keys with expiry, rotation, revocation and read-only access", hosted: "Preview", self: "Keys per customer" },
      { what: "Monthly budgets and allowed models", hosted: "Per key: tokens and dollars", self: "Per customer: tokens" },
      { what: "Usage, request logs, activity history and CSV download", hosted: "Preview", self: "Model token totals" },
      { what: "Teams, roles and single sign-on", hosted: "Planned", self: "No" },
      { what: "Invoices and card top-ups", hosted: "Planned", self: "Not needed" },
    ],
  },
];

const CARD = "rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-6";

export default function PlatformPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold">Platform</h1>
        <p className="mt-3 max-w-2xl text-[var(--text-dim)]">
          Models, memory, sandboxes and spend control for AI teams, in one place. Run it yourself from the open-source server, or sign in to
          the hosted preview. The table says what works today.
        </p>
        <div className="mt-6 flex flex-wrap gap-3 text-sm font-medium">
          <Link href="/login" className="rounded-sm bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]">
            Sign in to the preview
          </Link>
          <Link href="/developers" className="rounded-sm border border-[var(--border-strong)] px-4 py-2 hover:bg-[var(--bg-elev)]">
            Run it yourself
          </Link>
        </div>

        {AREAS.map((area) => (
          <section key={area.name} className={`mt-8 ${CARD}`}>
            <h2 className="font-medium text-lg">{area.name}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="stack w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-left text-xs text-[var(--text-dim)]">
                    <th className="py-2 pr-3 font-medium">What</th>
                    <th className="w-44 py-2 pr-3 font-medium">Hosted</th>
                    <th className="w-36 py-2 font-medium">Self-hosted</th>
                  </tr>
                </thead>
                <tbody>
                  {area.rows.map((r) => (
                    <tr key={r.what} className="border-b border-[var(--border)] last:border-0 align-top">
                      <td className="py-2 pr-3">{r.what}</td>
                      <td data-label="Hosted" className={`py-2 pr-3 ${r.hosted === "Planned" ? "text-[var(--text-faint)]" : ""}`}>{r.hosted}</td>
                      <td data-label="Self-hosted" className={`py-2 ${r.self === "No" ? "text-[var(--text-faint)]" : ""}`}>{r.self}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}

        <section className={`mt-8 ${CARD}`}>
          <h2 className="font-medium text-lg">If you own the hardware</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            Data centres, operators and GPU owners can run the open-source server next to their own model servers. Their customers get one
            API with keys, token budgets and usage records, and prompts stay on the operator&apos;s network. For help setting it up, or to
            offer capacity through BaseConsole,{" "}
            <a className="underline underline-offset-4" href="https://github.com/baseconsole/baseconsole/issues">
              open an issue on GitHub
            </a>
            .
          </p>
        </section>

        <section className={`mt-8 ${CARD}`}>
          <h2 className="font-medium text-lg">What the hosted preview keeps</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--text-dim)]">
            <li>Your GitHub account id, name and email.</li>
            <li>The values you store in memory, until you delete them.</li>
            <li>Provider and server keys, encrypted. They are never shown again.</li>
            <li>Usage counts, and request log lines for 30 days.</li>
            <li>Not prompts, replies, sandbox commands or their output. These pass through and are not stored.</li>
          </ul>
          <p className="mt-3 text-sm text-[var(--text-dim)]">This is a preview without a service level agreement. Do not send it data you are not allowed to share with your provider.</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
