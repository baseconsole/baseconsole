import Link from "next/link";
import { BarChart } from "@/components/console/bar-chart";
import { Heading, Panel, Stat, Table, when } from "@/components/console/ui";
import { dailyUsage, keyStatus, listEvents, listKeys, month } from "@/lib/console";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Overview() {
  const user = await requireUser();
  const [days, keys, events] = await Promise.all([dailyUsage(user.id, 30), listKeys(user.id), listEvents(user.id, 8)]);
  const requests = days.reduce((n, d) => n + d.requests, 0);
  const errors = days.reduce((n, d) => n + d.errors, 0);
  const live = keys.filter((k) => ["active", "expiring"].includes(keyStatus(k)));
  const expiring = keys.filter((k) => keyStatus(k) === "expiring").length;
  const spent = user.month === month() ? user.month_spent_micro : 0;

  return (
    <>
      <Heading title="Overview" note="The last 30 days of your hosted account. Times are UTC." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Credit balance" value={money(user.balance_micro)} />
        <Stat
          label="Spent this month"
          value={money(spent, true)}
          note={user.spend_limit_micro === null ? "No monthly limit" : `Limit ${money(user.spend_limit_micro)}`}
        />
        <Stat label="Requests" value={requests.toLocaleString("en-US")} note={errors ? `${errors} failed` : "None failed"} />
        <Stat label="Active keys" value={String(live.length)} note={expiring ? `${expiring} expiring soon` : undefined} />
      </div>

      {requests === 0 && (
        <Panel title="Make your first call">
          <ol className="list-decimal pl-5 text-sm space-y-1">
            <li>
              <Link href="/dashboard/api-keys" className="underline underline-offset-4">
                Create an API key
              </Link>
            </li>
            <li>Install the SDK: pip install baseconsole</li>
            <li>Store and read back a value:</li>
          </ol>
          <pre className="mt-3 overflow-x-auto rounded-sm bg-[var(--terminal-bg)] p-4 text-xs text-[var(--terminal-text)]">{`import os
from baseconsole import BaseConsole

bc = BaseConsole("https://app.baseconsole.dev/api", api_key=os.environ["BASECONSOLE_API_KEY"])
notes = bc.memory("my-agent")
notes.set("goal", "ship it")
print(notes.get("goal").value)`}</pre>
        </Panel>
      )}

      <Panel title="Requests per day">
        <BarChart label="Requests per day" data={days.map((d) => ({ day: d.day, value: d.requests, text: `${d.requests} requests` }))} />
      </Panel>

      <Panel title="Recent activity">
        <Table head={["When", "What happened"]} rows={events.map((e) => [when(e.at), e.detail])} empty="Nothing yet." />
      </Panel>
    </>
  );
}
