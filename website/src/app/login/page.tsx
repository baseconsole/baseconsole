import { signIn } from "@/lib/auth";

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
        className="w-full max-w-sm rounded-lg border border-[#1F3A30] p-8 text-center"
      >
        <h1 className="text-xl font-semibold">Sign in to BaseConsole</h1>
        <p className="mt-2 text-sm text-[#9FE6C9]">
          Dev accounts authenticate with GitHub.
        </p>
        <LoginSearchParamsField searchParams={searchParams} />
        <button
          type="submit"
          className="mt-6 w-full rounded-md bg-[#2EE6A6] px-4 py-2 font-medium text-[#0D1512] hover:bg-[#67f0c0]"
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
