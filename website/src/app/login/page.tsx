import { signIn } from "@/lib/auth";

// This route reads the callbackUrl search param (via the async
// LoginSearchParamsField below) to build the hidden form field that
// tells GitHub OAuth where to send the user back to after signing in -
// that's inherently per-request. No special route config is needed
// for that here: Cache Components is OFF (see next.config.ts), so
// Next 16 already renders every route dynamically by default unless
// it's explicitly cached. (An earlier version of this file set
// `export const instant = false` - that flag only exists when
// cacheComponents is on, and fails the build otherwise, which is why
// it's gone now.)

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  return (
    <main className="flex-1 flex items-center justify-center px-8">
      <form
        action={async (formData) => {
          "use server";
          const callbackUrl = (formData.get("callbackUrl") as string) || "/dashboard";
          await signIn("github", { redirectTo: callbackUrl });
        }}
        className="w-full max-w-sm rounded-sm border border-[var(--border)] p-8 text-center"
      >
        <h1 className="text-xl font-semibold">Sign in to BaseConsole</h1>
        <p className="mt-2 text-sm text-[var(--text-dim)]">
          Dev accounts authenticate with GitHub.
        </p>
        <LoginSearchParamsField searchParams={searchParams} />
        <button
          type="submit"
          className="mt-6 w-full rounded-sm bg-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
        >
          Continue with GitHub
        </button>
      </form>
    </main>
  );
}

async function LoginSearchParamsField({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;
  return <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/dashboard"} />;
}
