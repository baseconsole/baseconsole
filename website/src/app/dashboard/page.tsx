import { auth } from "@/lib/auth";
import { CheckoutButton } from "./checkout-button";

// This route reads the signed-in user's session on every request
// (plan, name, email) and is already gated behind middleware.ts's
// sign-in check - it's never meant to be statically prerendered or
// shared across users. No special route config is needed for that
// here: Cache Components is OFF (see next.config.ts), so Next 16
// already defaults every route to dynamic rendering unless it's
// explicitly cached, which is what this route wants anyway. (An
// earlier version of this file set `export const instant = false` -
// that flag only exists when cacheComponents is on, and fails the
// build otherwise, which is why it's gone now.)

export default async function DashboardPage() {
  const session = await auth();
  const plan = session?.user.plan ?? "free";

  return (
    <main className="flex-1 max-w-3xl mx-auto w-full px-8 py-16">
      <h1 className="text-2xl font-semibold">
        Welcome, {session?.user.name ?? session?.user.email}
      </h1>
      <p className="mt-2 text-[#9FE6C9]">
        Current plan: <span className="text-[#2EE6A6] font-medium">{plan}</span>
      </p>

      <div className="mt-8 rounded-sm border border-[#1F3A30] p-6">
        <h2 className="font-medium">API access</h2>
        <p className="mt-2 text-sm text-[#9FE6C9]">
          Per-user API key issuance against the control-plane server is not
          wired up yet - this is the next real integration point once the
          plan/subscription data store decision is made (see the webhook
          handler&apos;s comments). For now this panel is a placeholder showing
          where that key will be issued and rotated.
        </p>
      </div>

      {plan === "free" && (
        <div className="mt-6 rounded-sm border border-[#2EE6A6] p-6">
          <h2 className="font-medium text-[#2EE6A6]">Upgrade to Pro</h2>
          <p className="mt-2 text-sm text-[#9FE6C9]">
            Higher sandbox limits, longer checkpoint retention, priority
            support.
          </p>
          <CheckoutButton />
        </div>
      )}
    </main>
  );
}
