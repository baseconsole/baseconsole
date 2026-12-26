import { CheckoutButton } from "@/app/dashboard/checkout-button";
import { Heading, Panel, Stat, Table, when } from "@/components/console/ui";
import { ledger } from "@/lib/console";
import { money, PRICE, TOPUP_AMOUNTS } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Credits({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const user = await requireUser();
  const [entries, query] = await Promise.all([ledger(user.id), searchParams]);
  // Offered only when both halves of Stripe are set up: taking a payment
  // and hearing that it succeeded.
  const open = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

  return (
    <>
      <Heading title="Credits" note="Each call takes its price from this balance. When it reaches zero, calls are refused." />
      {query.checkout === "success" && (
        <p className="mb-4 text-sm">Payment received by Stripe. The credit appears here once Stripe confirms it, usually within a minute.</p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Balance" value={money(user.balance_micro, true)} />
        <Stat label="Per million writes" value={money(PRICE.write * 1_000_000)} note="Set and rollback" />
        <Stat label="Per million reads" value={money(PRICE.read * 1_000_000)} note="Get, list and history" />
      </div>
      <Panel title="Add credit">
        {open ? (
          <div className="flex flex-wrap gap-2">
            {TOPUP_AMOUNTS.map((amount) => (
              <CheckoutButton key={amount} amount={amount} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-dim)]">Top-ups are not open yet. During the preview, nothing can be charged.</p>
        )}
      </Panel>
      <Panel title="Credit history">
        <Table
          head={["When", "What", "Amount"]}
          empty="No credits yet."
          rows={entries.map((e) => [when(e.created_at), e.note, money(e.amount_micro)])}
        />
      </Panel>
    </>
  );
}
