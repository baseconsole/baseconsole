import { BudgetForm } from "@/components/console/connection-forms";
import { Heading, Panel, Table } from "@/components/console/ui";
import { listBudgets } from "@/lib/connections";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

const count = (n: number) => n.toLocaleString("en-US");

export default async function Budgets() {
  const user = await requireUser();
  const keys = await listBudgets(user.id);
  return (
    <>
      <Heading title="Budgets" note="Cap what each key can use on the model gateway in a calendar month (UTC), and which models it may call." />
      <Panel title="Set a budget">
        {keys.length ? (
          <>
            <BudgetForm keys={keys.map((k) => ({ id: k.id, label: `${k.name} (${k.prefix}…)` }))} />
            <p className="mt-3 text-xs text-[var(--text-faint)]">
              Each call first sets aside its input estimate and largest possible reply, then settles to what the provider reports, so calls
              running side by side cannot overshoot together. A call that does not fit is refused with status 402. Saving with all three
              fields empty removes the budget. A rotated key keeps the same budget.
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--text-dim)]">Create an API key first.</p>
        )}
      </Panel>
      <Panel title="This month">
        <Table
          head={["Key", "Tokens", "Estimated spend", "Allowed models"]}
          empty="No active keys."
          rows={keys.map((k) => [
            <div key="k">
              {k.name}
              <div className="text-xs text-[var(--text-faint)]">{k.prefix}…</div>
            </div>,
            !k.budgeted ? "No budget" : `${count(k.tokens_used)}${k.token_limit === null ? "" : ` of ${count(k.token_limit)}`}`,
            !k.budgeted
              ? ""
              : `${money(k.cost_used_micro, true)}${k.cost_limit_micro === null ? "" : ` of ${money(k.cost_limit_micro)}`}`,
            <span key="m" className="whitespace-pre-line break-all">{k.models || "Any"}</span>,
          ])}
        />
      </Panel>
    </>
  );
}
