import { auth } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { CheckoutButton } from "./checkout-button";

// This route reads the signed-in user's session on every request
// (plan, name, email) and is already gated behind middleware.ts's
// sign-in check - it's never meant to be statically prerendered or
// shared across users. No special route config is needed for that
// here: Cache Components is OFF (see next.config.ts), so Next 16
// already defaults every route to dynamic rendering unless it's
// explicitly cached, which is what this route wants anyway.
export default async function DashboardPage() {
  const session = await auth();
  const plan = session?.user.plan ?? "free";
  const email = session?.user.email ?? session?.user.name ?? "signed in";

  return (
    <AppShell crumb="Overview" email={email} plan={plan}>
      <h1 className="font-display text-lg">
        Welcome, {session?.user.name ?? email}
      </h1>

      <div className="mt-8 rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-6">
        <h2 className="font-display text-sm">API access</h2>
        <p className="mt-2 text-sm text-[var(--text-dim)] leading-relaxed">
          Per-user API key issuance against the control-plane server is not
          wired up yet - this is the next real integration point once the
          plan/subscription data store decision is made (see the webhook
          handler&apos;s comments). For now this panel is a placeholder showing
          where that key will be issued and rotated.
        </p>
      </div>

      {plan === "free" && (
        <div className="mt-6 rounded-sm border border-[var(--accent)] bg-[var(--bg-elev)] p-6">
          <h2 className="font-display text-sm text-[var(--accent)]">Upgrade to Pro</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            Higher sandbox limits, longer checkpoint retention, priority
            support.
          </p>
          <CheckoutButton />
        </div>
      )}
    </AppShell>
  );
}
