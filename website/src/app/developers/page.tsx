import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const SNIPPETS: { name: string; install: string; code: string }[] = [
  {
    name: "Python",
    install: "pip install baseconsole",
    code: `from baseconsole import Client

client = Client(base_url="http://localhost:8080")
sandbox = client.sandboxes.create()
result = client.sandboxes.exec(sandbox.id, "echo hello")
print(result.stdout)`,
  },
  {
    name: "Go",
    install: "go get github.com/baseconsole/baseconsole-go",
    code: `client := baseconsole.New("http://localhost:8080")
sb, _ := client.Sandboxes.Create(ctx)
res, _ := client.Sandboxes.Exec(ctx, sb.ID, "echo hello")
fmt.Println(res.Stdout)`,
  },
  {
    name: "TypeScript",
    install: "npm install @baseconsole/sdk",
    code: `import { Client } from "@baseconsole/sdk";

const client = new Client({ baseUrl: "http://localhost:8080" });
const sandbox = await client.sandboxes.create();
const result = await client.sandboxes.exec(sandbox.id, "echo hello");
console.log(result.stdout);`,
  },
];

export default function DevelopersPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Developers</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          A plain HTTP API underneath, with official SDKs over it.
        </p>

        <div className="mt-12 space-y-8">
          {SNIPPETS.map((s) => (
            <div key={s.name} className="rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">{s.name}</h2>
                <code className="text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text-dim)] rounded px-2 py-1">{s.install}</code>
              </div>
              <pre className="mt-4 text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text)] rounded-sm p-4 overflow-x-auto">
                <code>{s.code}</code>
              </pre>
            </div>
          ))}
        </div>

        <div id="api-reference" className="mt-12 rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8 scroll-mt-20">
          <h2 className="font-medium">API reference</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            BaseConsole doesn&apos;t have a hosted docs site yet - the complete,
            validated OpenAPI 3.1 spec lives in the repo and is the source of
            truth for every route, request and response shape.
          </p>
          <a
            href="https://github.com/baseconsole/baseconsole/blob/main/docs/openapi.yaml"
            className="mt-4 inline-block text-[var(--accent)] hover:underline text-sm"
          >
            View docs/openapi.yaml on GitHub →
          </a>
        </div>

        <div className="mt-8 rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-8">
          <h2 className="font-medium">Self-hosting</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            The control-plane server picks its sandbox driver from the{" "}
            <code className="text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text-dim)] rounded px-1 py-0.5">BASECONSOLE_DRIVER</code>{" "}
            environment variable - <code className="text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text-dim)] rounded px-1 py-0.5">bwrap</code>{" "}
            (the default) or <code className="text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text-dim)] rounded px-1 py-0.5">firecracker</code>{" "}
            for stronger isolation on hosts with KVM.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
