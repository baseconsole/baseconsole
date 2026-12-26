import { RemoveRunner, RunnerForm } from "@/components/console/connection-forms";
import { Heading, Panel, Table, when } from "@/components/console/ui";
import { connectionsReady, getRunner } from "@/lib/connections";
import { requireUser } from "@/lib/session";

export default async function Compute() {
  const user = await requireUser();
  const [server, ready] = await Promise.all([getRunner(user.id), connectionsReady()]);
  return (
    <>
      <Heading
        title="Compute"
        note="Sandboxes run on your own hardware with the open-source BaseConsole server. Connect it here and reach it with your hosted API keys. BaseConsole does not host sandboxes yet."
      />
      <Panel title="Your sandbox server">
        {server ? (
          <Table
            head={["Address", "Key", "Saved", ""]}
            empty=""
            rows={[[<span key="u" className="break-all">{server.base_url}</span>, `…${server.key_hint}`, when(server.created_at), <RemoveRunner key="r" />]]}
          />
        ) : (
          <p className="text-sm text-[var(--text-dim)]">No server connected.</p>
        )}
      </Panel>
      <Panel title={server ? "Replace it" : "Connect a server"}>
        {ready ? (
          <>
            <RunnerForm />
            <p className="mt-3 text-xs text-[var(--text-faint)]">
              The server needs a public HTTPS address. Save a tenant key that the server issued, not its admin key: admin routes are never
              forwarded, and a tenant key keeps that limit even if it leaks. Sandbox code, commands and output pass through BaseConsole and
              are not stored.
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--text-dim)]">Saving server keys is not switched on for this service yet.</p>
        )}
      </Panel>
      <Panel title="Start a server">
        <pre className="overflow-x-auto rounded-sm bg-[var(--terminal-bg)] p-4 text-xs text-[var(--terminal-text)]">{`git clone https://github.com/baseconsole/baseconsole.git
cd baseconsole && docker compose up -d`}</pre>
        <p className="mt-2 text-xs text-[var(--text-faint)]">The README covers TLS, issuing tenant keys and the limits to set.</p>
      </Panel>
    </>
  );
}
