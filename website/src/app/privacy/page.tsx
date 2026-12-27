import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT, LINK, LegalPage, OPERATOR } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What BaseConsole holds about you, why, for how long and who else processes it.",
  alternates: { canonical: "/privacy" },
};

const HELD: [string, string, string][] = [
  ["Sign-in provider and account id, email, name", "To run your account", "Until the account is deleted"],
  ["API key names, short prefixes and one-way hashes", "To check your requests", "Until the account is deleted"],
  ["Memory you store", "To return it to you", "Until you delete the namespace or the account"],
  ["Provider and sandbox server addresses and keys, keys encrypted", "To call them for you", "Until you remove them"],
  ["Prompts and model replies", "Passed between you and your provider", "Not stored"],
  ["Request log: time, operation, namespace, status, duration, token counts, cost", "To show what happened", "About 30 days"],
  ["Usage totals, budgets, credit and account activity", "To show usage and apply limits", "Until the account is deleted"],
  ["Sign-in link: email address and a hash of the link", "Email sign-in, when offered", "Works for 15 minutes, removed on use or at a later clean-up"],
  ["Waitlist email address", "To tell you when paid plans open", "Until you ask us to remove it"],
  ["Server logs", "To find faults and abuse", "For our host’s standard log period"],
];

// Three columns do not fit a phone, so each row stacks there.
const CELL = "block py-0.5 sm:table-cell sm:py-2 sm:pr-4 sm:align-top";
const PHONE_LABEL = "text-[var(--text-dim)] sm:hidden";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy notice">
      <p>
        {OPERATOR}, is responsible for the personal information BaseConsole processes. We do not sell it or use it
        for advertising.
      </p>

      <h2>What we hold, why, and for how long</h2>
      <table className="block w-full border-collapse text-sm sm:table">
        <thead className="hidden sm:table-header-group">
          <tr className="border-b border-[var(--border-strong)] text-left">
            <th className="py-2 pr-4 font-medium">Information</th>
            <th className="py-2 pr-4 font-medium">Why</th>
            <th className="py-2 font-medium">Kept</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {HELD.map(([what, why, kept]) => (
            <tr key={what} className="block border-b border-[var(--border)] py-3 sm:table-row sm:py-0">
              <td className={`${CELL} font-medium sm:font-normal`}>{what}</td>
              <td className={CELL}>
                <span className={PHONE_LABEL}>Why: </span>
                {why}
              </td>
              <td className={CELL}>
                <span className={PHONE_LABEL}>Kept: </span>
                {kept}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>You choose whether to give us any of this. Without sign-in details we cannot give you a hosted account.</p>

      <h2>Cookies and measurement</h2>
      <p>
        We set cookies needed for signing in and keep your display settings in your browser. Cloudflare Web
        Analytics counts page views and load times without cookies.
      </p>

      <h2>Who else processes it</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Cloudflare</strong> hosts the service and its database and provides the analytics.</li>
        <li><strong>GitHub or Google</strong> confirm who you are when you sign in with them.</li>
        <li><strong>Zoho</strong> hosts the mailbox that receives messages you send us and notices of waitlist sign-ups.</li>
        <li><strong>Resend</strong> delivers our email.</li>
        <li><strong>The model providers and servers you connect</strong> receive what you send them through us.</li>
      </ul>
      <p>
        These companies may process information outside South Africa. We may also disclose information when the law
        requires it.
      </p>

      <h2>Your rights</h2>
      <p>
        You may ask to see, correct or delete your information, or object to how we use it. Write to{" "}
        <a className={LINK} href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      <p>
        You may also complain to the Information Regulator of South Africa through its{" "}
        <a className={LINK} href="https://inforegulator.org.za/complaints/">complaints page</a>, at
        enquiries@inforegulator.org.za or on 010 023 5200.
      </p>

      <h2>Changes</h2>
      <p>We will post changes on this page with a new date.</p>
      <p>
        See also the <Link className={LINK} href="/terms">terms of service</Link>.
      </p>
    </LegalPage>
  );
}
