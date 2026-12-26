import Link from "next/link";
import { deleteNamespaceAction } from "@/app/dashboard/actions";
import { DeleteNamespace } from "@/components/console/delete-namespace";
import { Heading, Panel, Table, when } from "@/components/console/ui";
import { keyVersions, namespaceKeys, namespaces } from "@/lib/console";
import { size } from "@/lib/prices";
import { requireUser } from "@/lib/session";

const link = (ns: string, key?: string) =>
  `/dashboard/memory?ns=${encodeURIComponent(ns)}${key === undefined ? "" : `&key=${encodeURIComponent(key)}`}`;

export default async function Memory({ searchParams }: { searchParams: Promise<{ ns?: string; key?: string }> }) {
  const user = await requireUser();
  const { ns, key } = await searchParams;

  if (ns !== undefined && key !== undefined) {
    const versions = await keyVersions(user.id, ns, key);
    return (
      <>
        <Heading title={key} note={<Link href={link(ns)} className="underline underline-offset-4">Back to {ns}</Link>} />
        <Panel title="Versions, newest first">
          <Table
            head={["Version", "Written", "Value"]}
            empty="No such key."
            rows={versions.map((v) => [
              v.version,
              <span key="w" className="whitespace-nowrap">{when(v.created_at)}</span>,
              <pre key="v" className="max-w-xl whitespace-pre-wrap break-all text-xs">
                {v.value.length > 2000 ? `${v.value.slice(0, 2000)}…` : v.value}
              </pre>,
            ])}
          />
        </Panel>
      </>
    );
  }

  if (ns !== undefined) {
    const keys = await namespaceKeys(user.id, ns);
    return (
      <>
        <Heading title={ns} note={<Link href="/dashboard/memory" className="underline underline-offset-4">All namespaces</Link>} />
        <Panel title="Keys">
          <Table
            head={["Key", "Latest version", "Updated"]}
            empty="No keys in this namespace."
            rows={keys.map((k) => [
              <Link key="k" href={link(ns, k.key)} className="underline underline-offset-4 break-all">{k.key}</Link>,
              k.version,
              when(k.updated),
            ])}
          />
        </Panel>
      </>
    );
  }

  const list = await namespaces(user.id);
  return (
    <>
      <Heading title="Memory" note="What your agents have stored. Every write is kept as a version." />
      <Panel>
        <Table
          head={["Namespace", "Keys", "Versions", "Size", "Updated", ""]}
          empty="Nothing stored yet."
          rows={list.map((n) => [
            <Link key="n" href={link(n.namespace)} className="underline underline-offset-4 break-all">{n.namespace}</Link>,
            n.keys,
            n.versions,
            size(n.bytes),
            when(n.updated),
            <DeleteNamespace key="d" namespace={n.namespace} action={deleteNamespaceAction} />,
          ])}
        />
      </Panel>
    </>
  );
}
