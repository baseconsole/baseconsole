import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmail } from "../actions";
import { peekLoginLink } from "@/lib/login-links";

export const metadata: Metadata = { title: "Finish signing in", robots: { index: false } };

export default async function EmailSignIn({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; callbackUrl?: string }>;
}) {
  const { token = "", callbackUrl = "/dashboard" } = await searchParams;
  const email = token ? await peekLoginLink(token) : null;

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8">
        {email ? (
          <form action={confirmEmail}>
            <h1 className="text-xl font-semibold">Finish signing in</h1>
            <p className="mt-2 break-all text-sm text-[var(--text-dim)]">
              You will be signed in as <strong>{email}</strong>. If that is not your address, close this page.
            </p>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <button
              type="submit"
              className="mt-6 w-full bg-[var(--accent)] px-4 py-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Sign in
            </button>
          </form>
        ) : (
          <>
            <h1 className="text-xl font-semibold">This link no longer works</h1>
            <p className="mt-2 text-sm text-[var(--text-dim)]">It has expired or was already used.</p>
            <p className="mt-4 text-sm">
              <Link href="/login" className="underline underline-offset-4">
                Ask for a new one
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
