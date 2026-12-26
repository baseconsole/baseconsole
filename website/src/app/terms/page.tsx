import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, LINK, LegalPage, OPERATOR } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The terms that cover the hosted BaseConsole service.",
  alternates: { canonical: "/terms" },
};

const LIMITS: [string, string][] = [
  ["Requests per account", "120 a minute"],
  ["One stored memory value", "64 KiB"],
  ["Total stored memory", "10 MiB"],
  ["Active API keys", "20"],
  ["Model providers", "10"],
  ["One gateway request", "4 MiB"],
];

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service">
      <p>
        These terms cover the hosted BaseConsole service at baseconsole.dev and its subdomains. It is run by{" "}
        {OPERATOR}. By signing in you agree to them.
      </p>

      <h2>The service</h2>
      <p>
        The hosted service is a preview. It offers a model gateway, versioned memory, API keys, budgets, usage
        records and a connection to your own sandbox server. No payment is taken. Credit shown in your account has
        no cash value and cannot be withdrawn or transferred.
      </p>
      <p>
        The BaseConsole software is open source under Apache 2.0. Running it yourself is governed by that licence,
        not by these terms.
      </p>

      <h2>Your account</h2>
      <p>
        You must be at least 18. Each sign-in method creates its own account. You are responsible for your API keys
        and for everything done with them. Revoke a key at once if it may have leaked.
      </p>

      <h2>Your providers and content</h2>
      <p>
        You connect model providers with your own keys. Their terms apply to your calls and they bill you directly.
        Cost figures in BaseConsole are estimates from prices you enter.
      </p>
      <p>What you store or send stays yours. You give us permission to process it only to provide the service.</p>

      <h2>Acceptable use</h2>
      <p>
        Do not use the service to break the law, attack or probe systems without permission, send spam, process
        data you have no right to process, create accounts to collect extra free credit, or get around limits.
      </p>

      <h2>Limits</h2>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-[var(--border-strong)] text-left">
            <th className="py-2 pr-4 font-medium">Limit</th>
            <th className="py-2 font-medium">Current value</th>
          </tr>
        </thead>
        <tbody>
          {LIMITS.map(([name, value]) => (
            <tr key={name} className="border-b border-[var(--border)]">
              <td className="py-2 pr-4">{name}</td>
              <td className="py-2">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Changes, availability and ending</h2>
      <p>
        The preview may change, pause or stop, and it carries no uptime promise. Keep your own copy of anything you
        cannot lose. We will give notice of a shutdown or a material change to these terms where we reasonably can.
        If the company or country that runs BaseConsole changes, we will update these terms and tell you first.
      </p>
      <p>
        You may stop at any time and ask us to delete your account. We may suspend an account that breaks these
        terms or puts the service at risk.
      </p>

      <h2>Warranties and liability</h2>
      <p>
        The preview is provided as is, without warranties. As far as the law allows, Afrosoltech (Pty) Ltd is not
        liable for indirect or consequential loss, lost profit or lost data, or for charges from your model
        providers. Nothing here limits rights that consumer protection law gives you.
      </p>

      <h2>Law and contact</h2>
      <p>
        South African law applies. Questions go to{" "}
        <a className={LINK} href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      <p>
        See also the <Link className={LINK} href="/privacy">privacy notice</Link>.
      </p>
    </LegalPage>
  );
}
