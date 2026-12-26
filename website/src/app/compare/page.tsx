import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "BaseConsole vs E2B",
  description:
    "An honest comparison of BaseConsole and E2B: hosting, isolation, self-hosting requirements and price, checked 26 December 2026.",
  alternates: { canonical: "/compare" },
};

const ROWS: [string, string, string][] = [
  ["How you get it", "Open source, self-hosted. Hosted cloud not yet available.", "Hosted service, with an open-source runtime you can self-host."],
  ["Isolation", "Linux namespaces via bubblewrap, shared host kernel.", "A Firecracker microVM per sandbox."],
  ["To self-host", "Linux with bubblewrap. No root or KVM.", "A Linux host with KVM for one machine, or a cloud deployment."],
  ["Hosted price", "Planned, not on sale: Pro $49 a month plus usage.", "Hobby: free with $100 one-time credit. Pro: $150 a month plus usage."],
  ["Hosted usage rate", "Planned: $0.035 per vCPU-hour and $0.011 per GiB-hour.", "$0.0504 per vCPU-hour and $0.0162 per GiB-hour."],
  ["License", "Apache-2.0", "Runtime: Apache-2.0"],
];

export default function ComparePage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">BaseConsole vs E2B</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          Both run code for AI agents. They suit different situations.
        </p>

        <div className="mt-12 overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-left">
                <th className="py-3 pr-4 font-normal"></th>
                <th className="py-3 pr-4 font-display font-normal">BaseConsole</th>
                <th className="py-3 font-display font-normal">E2B</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {ROWS.map(([label, ours, theirs]) => (
                <tr key={label} className="align-top">
                  <th scope="row" className="py-3 pr-4 text-left font-normal text-[var(--text-faint)]">{label}</th>
                  <td className="py-3 pr-4">{ours}</td>
                  <td className="py-3">{theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-12 font-medium">Choose E2B if</h2>
        <p className="mt-2 text-sm text-[var(--text-dim)] leading-relaxed">
          You want hosted sandboxes today, or you run untrusted code from strangers and need
          hardware-level isolation.
        </p>
        <h2 className="mt-8 font-medium">Choose BaseConsole if</h2>
        <p className="mt-2 text-sm text-[var(--text-dim)] leading-relaxed">
          You want a small control plane on your own Linux machine for your own agents, with
          versioned memory, spend ceilings and checkpoint and fork in the same API.
        </p>

        <p className="mt-12 text-xs text-[var(--text-faint)]">
          E2B details are from <a className="underline" href="https://e2b.dev/pricing">e2b.dev/pricing</a> and{" "}
          <a className="underline" href="https://github.com/e2b-dev/infra">github.com/e2b-dev/infra</a>, checked
          26 December 2026. Check there for current figures. E2B is a trademark of its owner.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
