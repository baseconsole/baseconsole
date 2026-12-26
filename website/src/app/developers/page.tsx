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
    install: 'pip install "git+https://github.com/baseconsole/baseconsole.git"',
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
    install: `cd baseconsole/sdk/typescript && npm install && npm run build
# then, in your project:
npm install /path/to/baseconsole/sdk/typescript`,
    code: `import { BaseConsole } from "@baseconsole/sdk";

const bc = new BaseConsole("http://127.0.0.1:8080");
const sb = await bc.createSandbox();
console.log((await sb.exec(["echo", "hello"])).stdout);
await sb.destroy();`,
  },
];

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
          The packages are not on PyPI or npm yet, so install the SDKs from GitHub.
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
