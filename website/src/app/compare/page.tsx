import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "BaseConsole vs E2B, Daytona and Modal",
  description:
    "An honest comparison of BaseConsole with E2B, Daytona and Modal: hosting, isolation, self-hosting and price, checked 26 December 2026.",
  alternates: { canonical: "/compare" },
};

const COLUMNS = ["BaseConsole", "E2B", "Daytona", "Modal"];

const ROWS: [string, ...string[]][] = [
  ["Hosted service", "Model gateway, versioned memory, API keys and budgets, using your own provider keys. No hosted sandboxes yet: you run those yourself.", "Sandboxes.", "Sandboxes, including GPU.", "Sandboxes, serverless GPUs and model APIs."],
  ["Self-hosting", "Yes, Apache-2.0. Linux with bubblewrap, no root or KVM.", "Yes, Apache-2.0 runtime. Needs KVM.", "Open-source repository archived on 3 October 2026. Bring your own cloud on Enterprise.", "None listed on its pricing page."],
  ["Isolation", "Linux namespaces, shared host kernel.", "A Firecracker microVM per sandbox.", "Containers by default. VM classes available.", "gVisor containers or microVMs."],
  ["vCPU per hour", "$0.035, planned and not on sale.", "$0.0504", "$0.0504", "$0.1419 per physical core (2 vCPU), sandbox rate."],
  ["GiB of memory per hour", "$0.011, planned and not on sale.", "$0.0162", "$0.0162", "$0.024, sandbox rate."],
  ["Plans", "Planned: Pro $49 a month plus usage.", "Hobby: free with $100 one-time credit. Pro: $150 a month plus usage.", "Pay as you go, with $200 of free compute.", "Starter: free with $30 of compute a month. Team: $250 a month plus compute."],
];

const CHOOSE: [string, string][] = [
  ["E2B", "You want hosted sandboxes with a microVM boundary for code you do not trust."],
  ["Daytona", "You want hosted, long-lived sandboxes, including Windows, macOS or GPU machines."],
  ["Modal", "You want sandboxes, GPUs and model APIs on one bill."],
  ["BaseConsole", "You want one key over your own model providers with monthly budgets and versioned memory, or a small sandbox server on your own Linux machine with checkpoint and fork."],
];

const SOURCES: [string, string][] = [
  ["e2b.dev/pricing", "https://e2b.dev/pricing"],
  ["github.com/e2b-dev/infra", "https://github.com/e2b-dev/infra"],
  ["daytona.io/pricing", "https://www.daytona.io/pricing"],
  ["Daytona sandbox docs", "https://www.daytona.io/docs/en/sandboxes/"],
  ["github.com/daytonaio/daytona", "https://github.com/daytonaio/daytona"],
  ["modal.com/pricing", "https://modal.com/pricing"],
  ["Modal sandbox docs", "https://modal.com/docs/guide/sandboxes"],
];

export default function ComparePage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-6xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">How BaseConsole compares</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          BaseConsole, E2B, Daytona and Modal all run code for AI agents. They suit different situations.
        </p>

        <div className="mt-12 overflow-x-auto">
          <table className="stack w-full min-w-[36rem] text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-left">
                <th className="py-3 pr-4 font-normal"></th>
                {COLUMNS.map((name) => (
                  <th key={name} scope="col" className="py-3 pr-4 font-display font-normal">{name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {ROWS.map(([label, ...cells]) => (
                <tr key={label} className="align-top">
                  <th scope="row" className="py-3 pr-4 text-left font-normal text-[var(--text-faint)]">{label}</th>
                  {cells.map((cell, i) => (
                    <td key={COLUMNS[i]} data-label={COLUMNS[i]} className="py-3 pr-4 w-[21%]">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {CHOOSE.map(([name, reason]) => (
          <section key={name} className="mt-8 max-w-2xl">
            <h2 className="font-medium">Choose {name} if</h2>
            <p className="mt-2 text-sm text-[var(--text-dim)] leading-relaxed">{reason}</p>
          </section>
        ))}

        <p className="mt-12 text-xs text-[var(--text-faint)] leading-relaxed">
          Checked 26 December 2026. Check the sources for current figures:{" "}
          {SOURCES.map(([label, href], i) => (
            <span key={href}>
              {i > 0 && ", "}
              <a className="underline" href={href}>{label}</a>
            </span>
          ))}
          . E2B, Daytona and Modal are trademarks of their owners.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
