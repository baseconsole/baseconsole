import { setSpendLimitAction } from "@/app/dashboard/actions";
import { BUTTON, Heading, INPUT, Panel, Table } from "@/components/console/ui";
import { month } from "@/lib/console";
import { LIMITS, money, size } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Limits() {
  const user = await requireUser();
  const spent = user.month === month() ? user.month_spent_micro : 0;
  return (
    <>
      <Heading title="Limits" note="Stop a runaway agent before it spends your balance." />
      <Panel title="Monthly spend limit">
        <p className="mb-3 text-sm text-[var(--text-dim)]">
          {money(spent, true)} spent this month.{" "}
          {user.spend_limit_micro === null ? "There is no limit." : `Calls are refused at ${money(user.spend_limit_micro)}.`}
        </p>
        <form action={setSpendLimitAction} className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-[var(--text-dim)]">
            Limit in dollars, or empty for none
            <input
              name="limit"
              type="number"
              min="0"
              step="0.01"
              defaultValue={user.spend_limit_micro === null ? "" : user.spend_limit_micro / 1_000_000}
              className={`${INPUT} mt-1 block`}
            />
          </label>
          <button type="submit" className={BUTTON}>
            Save limit
          </button>
        </form>
      </Panel>
      <Panel title="Service limits">
        <Table
          head={["What", "Limit"]}
          empty=""
          rows={[
            ["Requests per account", `About ${LIMITS.requestsPerMinute} a minute`],
            ["One stored value", size(LIMITS.valueBytes)],
            ["Stored data", `${size(user.stored_bytes)} of ${size(LIMITS.storedBytes)} used`],
            ["Active API keys", String(LIMITS.activeKeys)],
            ["Request logs", "Kept for 30 days"],
          ]}
        />
      </Panel>
    </>
  );
}
