import type { Metadata } from "next";
import Link from "next/link";
import { emailSignIn, providerSignIn } from "./actions";
import { Icon, type IconName } from "@/components/icons";
import { signInOptions } from "@/lib/sign-in-options";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Sign in" };

const STATUS: Record<string, string> = {
  sent: "Check your inbox. The link works once and for 15 minutes.",
  address: "That does not look like an email address.",
  wait: "Too many links requested. Use one you already have, or try again in a few minutes.",
  failed: "The email could not be sent. Try again, or use another way to sign in.",
  expired: "That link has expired or was already used. Ask for a new one.",
};

const INSIDE: [IconName, string, string][] = [
  ["model", "Models", "One API for your providers, with usage per key"],
  ["budget", "Budgets", "A key stops when it reaches its limit"],
  ["memory", "Memory", "Every write is a version you can roll back to"],
];

const OPTION =
  "flex w-full items-center justify-between border border-[var(--border-strong)] bg-[var(--bg-elev)] px-4 py-3 text-sm font-medium hover:bg-[var(--bg-elev-2)]";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; status?: string }>;
}) {
  const { callbackUrl = "/dashboard", status } = await searchParams;
  const options = signInOptions();
  const back = <input type="hidden" name="callbackUrl" value={callbackUrl} />;

  return (
    <main className="grid min-h-screen flex-1 md:grid-cols-2">
      <div className="flex items-center justify-center px-6 py-14">
        <div className="w-full max-w-sm">
          <Link href="/" className="logo-page mb-8 inline-block">
            <Logo className="h-8" />
          </Link>
          <h1 className="text-2xl font-semibold">Sign in to BaseConsole</h1>
          <p className="mt-2 text-sm text-[var(--text-dim)]">The first sign-in creates your account.</p>

          {status && STATUS[status] && (
            <p role="status" className="mt-6 border-l-[3px] border-[var(--accent)] bg-[var(--bg-elev-2)] px-3 py-2 text-sm">
              {STATUS[status]}
            </p>
          )}

          <form action={providerSignIn} className="mt-6 flex flex-col gap-2">
            {back}
            <button type="submit" name="provider" value="github" className={OPTION}>
              <span>Continue with GitHub</span>
              <Icon name="arrow" />
            </button>
            {options.google && (
              <button type="submit" name="provider" value="google" className={OPTION}>
                <span>Continue with Google</span>
                <Icon name="arrow" />
              </button>
            )}
          </form>

          {options.email && (
            <form action={emailSignIn} className="mt-6 border-t border-[var(--border)] pt-6">
              {back}
              <label htmlFor="email" className="text-sm">
                Or get a sign-in link by email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="mt-2 w-full border-b border-[var(--border-strong)] bg-[var(--bg-elev)] px-3 py-3 text-sm"
              />
              <button
                type="submit"
                className="mt-2 w-full bg-[var(--accent)] px-4 py-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Email me a link
              </button>
            </form>
          )}

          {(options.google || options.email) && (
            <p className="mt-6 text-xs text-[var(--text-faint)]">
              Each way of signing in is its own account, so use the same one each time.
            </p>
          )}
          <p className="mt-4 text-xs text-[var(--text-faint)]">
            By signing in you agree to the{" "}
            <Link href="/terms" className="underline underline-offset-4">terms of service</Link>. See the{" "}
            <Link href="/privacy" className="underline underline-offset-4">privacy notice</Link>.
          </p>
          <p className="mt-4 text-sm">
            <Link href="/developers" className="underline underline-offset-4">
              Or run the open-source server yourself
            </Link>
          </p>
          <p className="mt-4 text-sm">
            Trouble signing in? Email{" "}
            <a href="mailto:support@baseconsole.dev" className="underline underline-offset-4">support@baseconsole.dev</a>.
          </p>
        </div>
      </div>

      <div className="flex items-center border-t border-[var(--border)] bg-[var(--header-bg)] px-6 py-14 text-[var(--header-text)] md:border-l md:border-t-0 md:px-14">
        <ul className="w-full max-w-md">
          {INSIDE.map(([icon, title, body]) => (
            <li key={title} className="flex gap-4 border-b border-[var(--header-border)] py-5 last:border-b-0">
              <span className="text-[var(--header-accent)]">
                <Icon name={icon} size={24} />
              </span>
              <span>
                <span className="block font-display text-sm">{title}</span>
                <span className="mt-1 block text-sm text-[var(--header-text-dim)]">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
