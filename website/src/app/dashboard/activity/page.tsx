import { Heading, Panel, Table, when } from "@/components/console/ui";
import { listEvents } from "@/lib/console";
import { requireUser } from "@/lib/session";

export default async function Activity() {
  const user = await requireUser();
  const events = await listEvents(user.id, 200);
  return (
    <>
      <Heading title="Activity" note="Changes to your account: keys, providers, budgets, limits, servers and credit. The last 200, times in UTC." />
      <Panel>
        <Table head={["When", "Kind", "What happened"]} empty="Nothing yet." rows={events.map((e) => [when(e.at), e.kind, e.detail])} />
      </Panel>
    </>
  );
}
