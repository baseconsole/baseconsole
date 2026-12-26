import { BUTTON, Heading, INPUT, Panel, Table, when } from "@/components/console/ui";
import { listKeys, requestLog } from "@/lib/console";
import { money } from "@/lib/prices";
import { requireUser } from "@/lib/session";

export default async function Logs({ searchParams }: { searchParams: Promise<{ show?: string; key?: string }> }) {
  const user = await requireUser();
  const query = await searchParams;
  const errors = query.show === "errors";
  const [keys, log] = await Promise.all([listKeys(user.id), requestLog(user.id, { errors, keyId: query.key })]);

  return (
    <>
      <Heading title="Logs" note="Your last 100 matching requests, kept for 30 days. Stored values, prompts and replies are never written to the log." />
      <form className="flex flex-wrap gap-3">
        <select name="show" defaultValue={errors ? "errors" : "all"} className={INPUT} aria-label="Status">
          <option value="all">All requests</option>
          <option value="errors">Failed only</option>
        </select>
        <select name="key" defaultValue={query.key ?? ""} className={INPUT} aria-label="API key">
          <option value="">Every key</option>
          {keys.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name} ({k.prefix}…)
            </option>
          ))}
        </select>
        <button type="submit" className={BUTTON}>
          Filter
        </button>
      </form>
      <Panel>
        <Table
          head={["Time", "Status", "Operation", "Target", "Key", "Tokens in / out", "Took", "Cost"]}
          empty="No requests match."
          rows={log.map((r) => [
            <span key="t" className="whitespace-nowrap">{`${when(r.at)}:${r.at.slice(17, 19)}`}</span>,
            <span key="s" className={r.status >= 400 ? "text-[var(--danger)]" : "text-[var(--success)]"}>
              {r.status}
            </span>,
            r.op,
            r.namespace ?? "",
            r.prefix ? `${r.prefix}…` : "",
            r.input_tokens === null ? "" : `${r.input_tokens} / ${r.output_tokens}`,
            `${r.ms} ms`,
            money(r.cost_micro, true),
          ])}
        />
      </Panel>
    </>
  );
}
