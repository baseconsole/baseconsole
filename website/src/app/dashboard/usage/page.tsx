import Link from "next/link";
import { BarChart } from "@/components/console/bar-chart";
import { Heading, Panel, QUIET, Table } from "@/components/console/ui";
import { modelUsage } from "@/lib/connections";
import { dailyUsage, usageBy } from "@/lib/console";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Usage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireUser();
  const asked = Number((await searchParams).days);
  const range = [7, 30, 90].includes(asked) ? asked : 30;
  const [days, byKey, byOp, models] = await Promise.all([
    dailyUsage(user.id, range),
    usageBy(user.id, range, "key"),
    usageBy(user.id, range, "op"),
    modelUsage(user.id, range),
  ]);
  const rows = (list: typeof byKey) => list.map((r) => [r.label, r.requests, r.errors, money(r.cost_micro, true)]);

  return (
    <>
      <Heading title="Usage" note="Failed calls are counted but cost nothing.">
        <div className="flex gap-2">
          {[7, 30, 90].map((n) => (
            <Link key={n} href={`/dashboard/usage?days=${n}`} className={`${QUIET} ${n === range ? "bg-[var(--bg-elev-2)] font-medium" : ""}`}>
              {n} days
            </Link>
          ))}
        </div>
      </Heading>
      <Panel title="Requests per day">
        <BarChart label="Requests per day" data={days.map((d) => ({ day: d.day, value: d.requests, text: `${d.requests} requests` }))} />
      </Panel>
      <Panel title="BaseConsole credit spent per day">
        <BarChart label="Credit spent per day" data={days.map((d) => ({ day: d.day, value: d.cost_micro, text: money(d.cost_micro, true) }))} />
      </Panel>
      <Panel title="By API key">
        <Table head={["Key", "Requests", "Failed", "Cost"]} rows={rows(byKey)} empty="No calls in this period." />
      </Panel>
      <Panel title="By operation">
        <Table head={["Operation", "Requests", "Failed", "Cost"]} rows={rows(byOp)} empty="No calls in this period." />
      </Panel>
      <Panel title="Model tokens">
        <p className="mb-3 text-xs text-[var(--text-faint)]">
          Estimated spend is what your provider may charge, from the prices you entered. BaseConsole does not charge for it.
        </p>
        <Table
          head={["Model", "Calls", "Failed", "Input tokens", "Output tokens", "Estimated spend"]}
          empty="No model calls in this period."
          rows={models.map((m) => [
            m.label,
            m.requests,
            m.errors,
            m.input_tokens.toLocaleString("en-US"),
            `${m.output_tokens.toLocaleString("en-US")}${m.estimated ? " (partly estimated)" : ""}`,
            money(m.cost_micro, true),
          ])}
        />
      </Panel>
      <Panel title="Download">
        <p className="text-sm">
          The last 90 days as CSV:{" "}
          <a className="underline underline-offset-4" href="/api/export/usage">
            calls
          </a>
          {" and "}
          <a className="underline underline-offset-4" href="/api/export/usage?kind=models">
            model tokens
          </a>
          .
        </p>
      </Panel>
    </>
  );
}
