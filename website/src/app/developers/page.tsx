import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Quickstart: run a self-hosted agent sandbox",
  description:
    "Run the BaseConsole server on Linux and execute your first sandboxed command from Python, Go or TypeScript.",
  alternates: { canonical: "/developers" },
};

const SERVER = `sudo apt-get install bubblewrap      # or your distro's package
git clone https://github.com/baseconsole/baseconsole.git
cd baseconsole
go build -o baseconsole-server ./cmd/server
BASECONSOLE_ADDR=127.0.0.1:8080 ./baseconsole-server`;

const SNIPPETS: { name: string; install: string; code: string }[] = [
  {
    name: "Python",
    install: 'pip install baseconsole',
    code: `from baseconsole import BaseConsole

bc = BaseConsole("http://127.0.0.1:8080")
sb = bc.create_sandbox()
print(sb.exec(["echo", "hello"]).stdout)
sb.destroy()`,
  },
  {
    name: "Go",
    install: "go get github.com/baseconsole/baseconsole/sdk/go",
    code: `bc := baseconsole.New("http://127.0.0.1:8080", baseconsole.Options{})
sb, err := bc.CreateSandbox(baseconsole.CreateSandboxOptions{})
if err != nil {
    log.Fatal(err)
}
defer sb.Destroy()

res, err := sb.Exec([]string{"echo", "hello"}, baseconsole.ExecOptions{})
if err != nil {
    log.Fatal(err)
}
fmt.Print(res.Stdout)`,
  },
  {
    name: "TypeScript",
    install: "npm install @baseconsole/sdk",
    code: `import { BaseConsole } from "@baseconsole/sdk";

const bc = new BaseConsole("http://127.0.0.1:8080");
const sb = await bc.createSandbox();
console.log((await sb.exec(["echo", "hello"])).stdout);
await sb.destroy();`,
  },
];

const KEYS = `export BASECONSOLE_API_KEY=your-admin-key   # set this before starting the server

# issue a key for one customer; it is shown once
curl -X POST http://127.0.0.1:8080/v1/admin/keys \\
  -H "Authorization: Bearer $BASECONSOLE_API_KEY" \\
  -d '{"tenant": "acme", "name": "ci"}'

# change that customer's limits
curl -X PUT http://127.0.0.1:8080/v1/admin/tenants/acme/limits \\
  -H "Authorization: Bearer $BASECONSOLE_API_KEY" \\
  -d '{"max_sandboxes": 50, "requests_per_minute": 3000}'`;

const GATEWAY = `pip install openai

from openai import OpenAI

client = OpenAI(base_url="https://app.baseconsole.dev/api/v1", api_key=BASECONSOLE_API_KEY)
reply = client.chat.completions.create(
    model="PROVIDER/MODEL_ID",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`;

const PRE = "text-xs bg-[var(--terminal-bg)] text-[var(--terminal-text)] rounded-sm p-4 overflow-x-auto";
const CARD = "rounded-sm border border-[var(--border)] bg-[var(--bg-elev)] p-6";

export default function DevelopersPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1 max-w-4xl mx-auto w-full px-8 py-16">
        <h1 className="text-3xl font-semibold text-center">Quickstart</h1>
        <p className="mt-3 text-center text-[var(--text-dim)]">
          Run the server on your own Linux machine, then call it from Python, Go or TypeScript.
        </p>

        <div className={`mt-12 ${CARD}`}>
          <h2 className="font-medium">1. Start the server</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            Needs Linux, Go 1.22 or newer, and bubblewrap. No root and no KVM. Some distributions,
            including Ubuntu 24.04, may block unprivileged user namespaces until you allow them.
          </p>
          <pre className={`mt-4 ${PRE}`}><code>{SERVER}</code></pre>
          <p className="mt-3 text-sm text-[var(--text-dim)]">
            Before the server is reachable by anyone else, set BASECONSOLE_API_KEY. Without it every
            route is unauthenticated.
          </p>
        </div>

        <h2 className="mt-12 font-medium">2. Run a command in a sandbox</h2>
        <p className="mt-2 text-sm text-[var(--text-dim)]">
          The Python package is on PyPI and the TypeScript package is on npm. Go installs from GitHub.
        </p>
        <div className="mt-4 space-y-6">
          {SNIPPETS.map((s) => (
            <div key={s.name} className={CARD}>
              <h3 className="font-medium">{s.name}</h3>
              <pre className={`mt-4 ${PRE}`}><code>{s.install}</code></pre>
              <pre className={`mt-3 ${PRE}`}><code>{s.code}</code></pre>
            </div>
          ))}
        </div>

        <h2 id="keys" className="mt-12 font-medium scroll-mt-20">3. Give each customer their own key</h2>
        <p className="mt-2 text-sm text-[var(--text-dim)]">
          Each customer sees only their own sandboxes, memory and checkpoints, and starts with default
          limits on sandboxes, concurrent commands, requests, run time, checkpoints and stored memory.
          Disk use is not limited.
        </p>
        <div className={`mt-4 ${CARD}`}>
          <pre className={PRE}><code>{KEYS}</code></pre>
        </div>

        <div id="model-gateway" className={`mt-12 ${CARD} scroll-mt-20`}>
          <h2 className="font-medium">Call models through one API</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            In the hosted console, connect a model provider with your own key under Models and create an API key. Any OpenAI client then
            works. Name the model as your provider&apos;s short name, a slash and its model id. Set token or dollar budgets per key under
            Budgets.
          </p>
          <pre className={`mt-4 ${PRE}`}><code>{GATEWAY}</code></pre>
          <p className="mt-3 text-sm text-[var(--text-dim)]">
            Self-hosted servers offer the same routes from a providers file; see the README.
          </p>
        </div>

        <div id="api-reference" className={`mt-12 ${CARD} scroll-mt-20`}>
          <h2 className="font-medium">API reference</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            The OpenAPI 3.1 spec in the repository describes every route, request and response.
          </p>
          <a
            href="https://github.com/baseconsole/baseconsole/blob/main/docs/openapi.yaml"
            className="mt-4 inline-block text-[var(--accent)] hover:underline text-sm"
          >
            View docs/openapi.yaml on GitHub
          </a>
        </div>

        <div className={`mt-8 ${CARD}`}>
          <h2 className="font-medium">Isolation</h2>
          <p className="mt-2 text-sm text-[var(--text-dim)]">
            The bwrap driver uses Linux namespaces and shares the host kernel. It is not a virtual
            machine. A Firecracker driver is planned but not implemented; selecting it fails at startup.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
