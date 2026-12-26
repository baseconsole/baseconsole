import { CreateKeyForm, KeyActions } from "@/components/console/key-forms";
import { Badge, Heading, Panel, Table, when } from "@/components/console/ui";
import { keyStatus, listEvents, listKeys } from "@/lib/console";
import { requireUser } from "@/lib/session";

export default async function ApiKeys() {
  const user = await requireUser();
  const [keys, events] = await Promise.all([listKeys(user.id), listEvents(user.id, 100)]);
  return (
    <>
      <Heading title="API keys" note="Give each app or agent its own key, so you can see what it uses and switch it off alone." />
      <Panel title="Create a key">
        <CreateKeyForm />
      </Panel>
      <Panel title="Your keys">
        <Table
          head={["Name", "Status", "Access", "Created", "Last used", "Expires", ""]}
          empty="No keys yet."
          rows={keys.map((k) => {
            const status = keyStatus(k);
            return [
              <div key="name">
                {k.name}
                <div className="text-xs text-[var(--text-faint)]">{k.prefix}…</div>
              </div>,
              <Badge key="status" tone={status}>
                <span className="whitespace-nowrap">{status === "expiring" ? "expiring soon" : status}</span>
              </Badge>,
              <span key="scope" className="whitespace-nowrap">{k.scope === "read" ? "Read only" : "Read, write"}</span>,
              when(k.created_at),
              when(k.last_used_at),
              k.revoked_at ? <span key="end" className="whitespace-nowrap">Revoked</span> : when(k.expires_at),
              status === "active" || status === "expiring" ? <KeyActions key="actions" id={k.id} name={k.name} /> : "",
            ];
          })}
        />
      </Panel>
      <Panel title="Key history">
        <Table
          head={["When", "What happened"]}
          empty="No changes yet."
          rows={events.filter((e) => e.kind.startsWith("key.")).map((e) => [when(e.at), e.detail])}
        />
      </Panel>
    </>
  );
}
