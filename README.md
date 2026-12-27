<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/baseconsole/baseconsole/main/docs/brand/logo.svg">
    <img src="https://raw.githubusercontent.com/baseconsole/baseconsole/main/docs/brand/logo-on-light.svg" alt="BaseConsole" height="48">
  </picture>
</p>

# baseconsole

An open-source, self-hosted control plane for AI agents: sandboxed code
execution, versioned memory, budget limits and checkpoint/fork.

[Website](https://baseconsole.dev) · [Quickstart](https://baseconsole.dev/developers) · [vs E2B](https://baseconsole.dev/compare) · [Questions](https://baseconsole.dev/faq)

## Quickstart

```bash
sudo apt-get install bubblewrap
git clone https://github.com/baseconsole/baseconsole.git && cd baseconsole
go build -o baseconsole-server ./cmd/server
BASECONSOLE_ADDR=127.0.0.1:8080 ./baseconsole-server
```

In another terminal (the SDK is not on PyPI yet, so install from GitHub):

```bash
pip install "git+https://github.com/baseconsole/baseconsole.git"
python -c 'from baseconsole import BaseConsole; sb = BaseConsole().create_sandbox(); print(sb.exec(["echo","hello"]).stdout); sb.destroy()'
```

BaseConsole is a control plane for running AI agent workloads with real
isolation, versioned memory and enforceable spend limits. This repo is a
monorepo: the Go control-plane server, SDKs and the dashboard all live here.

## What's here right now

- `cmd/server`, `internal/` - the control-plane API (Go). Creates
  sandboxes, runs commands inside them, tears them down. The isolation is
  real: every exec runs inside its own Linux user, mount, pid, uts and ipc
  namespace via [bubblewrap](https://github.com/containers/bubblewrap), with
  no network access unless a sandbox explicitly asks for it.
- `internal/gateway` - an OpenAI-compatible gateway to your model providers
  or GPU servers, with monthly token budgets per customer. See "Model
  gateway" below.
- `web/dashboard` - a small dependency-free dashboard (plain HTML/CSS/JS),
  embedded into the server binary and served at `/`. Create sandboxes, run
  commands in them, see output, destroy them, from a browser.
- `src/baseconsole` - the Python SDK (`pip install baseconsole`, once
  published). A thin, dependency-free client over the HTTP API.
- `sdk/typescript` - the TypeScript SDK (`npm install @baseconsole/sdk`,
  once published). Same shape as the Python client, uses the global
  `fetch`.
- `sdk/go` - the Go SDK (`go get github.com/baseconsole/baseconsole/sdk/go`).
  Its own Go module (separate `go.mod`), since Go's internal-package rule
  would otherwise block an external importer from using anything under
  `internal/`. Same shape as the other two, dependency-free (`net/http` +
  `encoding/json`). No separate publish step needed: Go modules are
  resolved straight from git tags, so a tagged release here is all that's
  required once the project is ready to version one.
- `.github/workflows/` - release pipelines for PyPI, npm and GHCR (Docker),
  all `workflow_dispatch` (manual trigger), none have been run as a real
  publish yet beyond the PyPI placeholder.
- `website` - the product site (Next.js): landing page, pricing, GitHub
  sign-in, gated dashboard. A separate stack and deploy pipeline
  (Cloudflare Workers via the OpenNext adapter) from everything else
  here - see `website/README.md` before touching it, especially the
  "Local development" notes on running `npm install` yourself in a
  normal terminal rather than through an AI device bridge.

## Running the server

```
go build -o baseconsole-server ./cmd/server
export BASECONSOLE_API_KEY="$(openssl rand -hex 32)"   # the admin key; keep it
BASECONSOLE_ADDR=127.0.0.1:8080 BASECONSOLE_STATE_DIR="$HOME/.baseconsole" ./baseconsole-server
```

`BASECONSOLE_DRIVER` picks the sandbox backend: `bwrap` (the default,
also used if the variable is unset) or `firecracker`. Firecracker is
not implemented yet - selecting it fails fast at startup with an
honest "not supported on this host" error rather than silently
falling back to no isolation, since it needs a host with `/dev/kvm`
exposed (bare metal, or a cloud VM with nested virtualization on),
which this driver cannot detect as present on its own. An unrecognized
value is also rejected at startup, rather than silently defaulting.

Then open `http://localhost:8080` for the dashboard, or use the API
directly. Requires `bwrap` (bubblewrap) on PATH; it ships by default on
most modern Linux distros, or install it with your package manager, e.g.
`apt-get install bubblewrap`.

### With Docker

```
export BASECONSOLE_API_KEY="$(openssl rand -hex 32)"   # the admin key; keep it
docker run -d --name baseconsole -p 127.0.0.1:8080:8080 \
  -e BASECONSOLE_API_KEY="$BASECONSOLE_API_KEY" \
  --pids-limit 512 --memory 2g \
  -v baseconsole-data:/var/lib/baseconsole \
  --security-opt seccomp=unconfined \
  --security-opt apparmor=unconfined \
  --security-opt systempaths=unconfined \
  ghcr.io/baseconsole/server:latest
```

The three `--security-opt` flags are needed: with Docker's default
settings the server starts, but every `exec` fails because bubblewrap
cannot create its namespaces. They also switch off much of the
protection Docker puts around the container, so a command that escapes
its sandbox has an easier route to the host. Run only code you trust
this way, preferably on a machine that holds nothing else of value.

The server in the image runs as user 10001. If you have a data volume
from image 0.1.0, which ran as root, hand it over once:

```
docker run --rm -v baseconsole-data:/data debian:bookworm-slim chown -R 10001:10001 /data
```
Some hosts, including Ubuntu 24.04, may also block unprivileged user
namespaces until you allow them.

### API

| Method | Path | Does |
|---|---|---|
| GET | `/healthz` | reports status and which sandbox driver is active |
| POST | `/v1/sandboxes` | creates a sandbox, returns its ID |
| GET | `/v1/sandboxes` | lists all live sandboxes |
| GET | `/v1/sandboxes/{id}` | inspects a sandbox |
| DELETE | `/v1/sandboxes/{id}` | destroys a sandbox and its state |
| POST | `/v1/sandboxes/{id}/exec` | runs a command inside the sandbox, returns stdout/stderr/exit code |

Budget, memory and checkpoint/fork routes are documented in their own
sections below. The full API, every route and response field included,
is specified in [`docs/openapi.yaml`](docs/openapi.yaml) (OpenAPI 3.1) -
generated from the actual handlers and checked field-by-field against a
live server, not written from a design doc. It also flags one wart worth
knowing if you're calling the API directly instead of through an SDK:
sandbox/exec responses use Go's default capitalized field names (`ID`,
`Stdout`, `ExitCode`, ...) while budget/memory/checkpoint responses use
explicit `snake_case` tags (`sandbox_id`, `memory_namespace`, ...). All
three SDKs already handle this; a raw HTTP client needs to know it.

### Using the SDKs

Python:

```python
from baseconsole import BaseConsole

bc = BaseConsole("http://localhost:8080")
sb = bc.create_sandbox()
print(sb.exec(["echo", "hello"]).stdout)
sb.destroy()
```

TypeScript:

```ts
import { BaseConsole } from "@baseconsole/sdk";

const bc = new BaseConsole("http://localhost:8080");
const sb = await bc.createSandbox();
console.log((await sb.exec(["echo", "hello"])).stdout);
await sb.destroy();
```

Go:

```go
import baseconsole "github.com/baseconsole/baseconsole/sdk/go"

bc := baseconsole.New("http://localhost:8080", baseconsole.Options{})
sb, _ := bc.CreateSandbox(baseconsole.CreateSandboxOptions{})
result, _ := sb.Exec([]string{"echo", "hello"}, baseconsole.ExecOptions{})
fmt.Println(result.Stdout)
sb.Destroy()
```

All three are verified against a running server, not just written against
the API shape on paper.

## API keys

`BASECONSOLE_API_KEY` is the admin key. With it you can issue a separate
key for each customer, team or agent fleet:

```
curl -X POST http://localhost:8080/v1/admin/keys \
  -H "Authorization: Bearer $BASECONSOLE_API_KEY" \
  -d '{"tenant": "acme", "name": "ci"}'
```

The response contains the key once; the server stores only its hash, in
`keys.json` inside the state directory. Pass it to any SDK as the API
key. `GET /v1/admin/keys` lists keys, and
`DELETE /v1/admin/keys/{id}` revokes one immediately.

- Each tenant sees only its own sandboxes, memory namespaces and
  checkpoints. Another tenant's IDs answer 404.
- The admin key works in its own `default` tenant, which is also where
  data created before keys existed lives.
- Issued keys cannot give a sandbox network access unless they were
  created with `"allow_network": true`.
- Keep `BASECONSOLE_STATE_DIR` somewhere durable and private. The
  default is under `/tmp`, which many hosts clear on reboot.
- With no admin key and no key ever issued, the server runs without
  authentication and listens on this machine only (127.0.0.1 and ::1).
  It refuses another address unless you set
  `BASECONSOLE_ALLOW_UNAUTHENTICATED=1`. Once a key exists,
  authentication stays on even if the admin key is unset.

### Limits

Every issued key's tenant is limited. These are the defaults:

| Limit | Default |
|---|---|
| `max_sandboxes` | 10 |
| `max_concurrent_execs` | 5 |
| `requests_per_minute` | 600 |
| `max_exec_seconds` | 300 |
| `max_sandbox_memory_mb` | 1024 |
| `max_sandbox_cpu_percent` | 100 |
| `max_checkpoints` | 20 |
| `max_stored_memory_bytes` | 64 MiB |
| `max_monthly_tokens` (model gateway) | no cap |

Change them for one tenant with the admin key. Send only the fields you
want to differ from the default; each call replaces the earlier ones.

```
curl -X PUT http://localhost:8080/v1/admin/tenants/acme/limits \
  -H "Authorization: Bearer $BASECONSOLE_API_KEY" \
  -d '{"max_sandboxes": 50, "requests_per_minute": 3000}'
```

`GET` on the same path returns the limits in force and current usage.
The admin key is not limited. For every caller, a request body is capped
at 1 MiB (4 MiB for model calls) and each of stdout and stderr at 4 MiB.

**Not covered:** disk used inside a sandbox or by checkpoint snapshots is
not limited, so put the state directory on its own volume. Memory and CPU
caps need a delegated cgroup; each exec reports whether they applied.
All sandboxes share the host kernel. Do not treat this as enough to host
mutually untrusted strangers.

## Model gateway

Name your providers in a file and the server answers OpenAI-compatible
calls in front of them, using the same API keys as everything else. A
provider can be a vendor or a model server on your own hardware (vLLM,
for example). Keys are read from the environment, not from the file.

```
cat > providers.json <<'JSON'
{"providers": [
  {"name": "local", "base_url": "http://127.0.0.1:8000/v1"},
  {"name": "vendor", "base_url": "https://api.example.com/v1", "api_key_env": "VENDOR_API_KEY"}
]}
JSON
BASECONSOLE_PROVIDERS_FILE=providers.json ./baseconsole-server
```

Then point any OpenAI client at `http://localhost:8080/v1` with a
BaseConsole key, and name models as `provider/model`, for example
`local/llama-3.1-8b`. Served: `GET /v1/models`,
`POST /v1/chat/completions` (streaming too) and `POST /v1/embeddings`.

- Cap a customer's tokens per calendar month (UTC) with
  `max_monthly_tokens` in their limits (see "Limits"). There is no cap
  until you set one. A capped call first sets aside its input estimate and
  largest possible reply (4096 output tokens if it names none), so calls
  running side by side cannot overshoot together. A call that does not fit
  answers 402.
- `GET /v1/usage?month=2026-12` returns the caller's requests and tokens by
  model; the admin key gets everyone's from `GET /v1/admin/usage`. Totals
  are kept in `usage.json` in the state directory.
- Prompts and replies are passed through and not stored.
- Run one server per state directory: budgets are counted in one process.

## Isolation: what's real and what isn't yet

The default driver (`bwrap`) is genuine namespace isolation: no shared
filesystem, no shared process table, no network by default. It runs
anywhere, needs no root and no `/dev/kvm`. It is not as strong as hardware
virtualization, because it shares the host kernel: a kernel exploit from
inside the sandbox is a narrow but real risk that a microVM avoids.

A `FirecrackerDriver` exists as a stub (`internal/sandbox/firecracker.go`)
for exactly that upgrade, but it needs a host with `/dev/kvm` exposed
(bare metal or a cloud VM with nested virtualization on). It deliberately
returns a clear "not supported on this host" error rather than silently
falling back to no isolation. It is reachable today via
`BASECONSOLE_DRIVER=firecracker` (see "Running the server" above) so
the fail-fast path is exercised by config, not just by reading the
source; actually running sandboxes on it still needs the
implementation itself, which has not been written.

A sandbox created with `allow_network` shares the host's network. It can
reach services on the host's loopback address, the local network and, on
a cloud machine, the metadata service. Do not allow it for code you do
not trust unless the machine itself is fenced off.

Versioned memory, budget circuit breakers, time-travel fork/replay, and
best-effort CPU/memory limits are all built (see below).

## Versioned memory

`internal/memory` is a key-value store where every write creates a new
version instead of overwriting the last one. Nothing is deleted by a
normal write, including `rollback`, which creates a new version carrying
an old one's value rather than discarding what came after it. It is
durable across restarts: every write is appended to a per-namespace log
file on disk before it is acknowledged, and replayed back into memory on
startup. Verified: set two versions, read history, roll back, confirmed
the full history survives a server restart untouched.

```
PUT  /v1/memory/{namespace}/{key}                body: {"value": ...}
GET  /v1/memory/{namespace}/{key}                 latest version
GET  /v1/memory/{namespace}/{key}/history
GET  /v1/memory/{namespace}/{key}/versions/{n}
POST /v1/memory/{namespace}/{key}/rollback/{n}
GET  /v1/memory/{namespace}                       list keys
```

Both SDKs have a `Memory`/`memory()` client (`bc.memory("agent-1").set(...)`),
and the dashboard has a minimal panel for it.

## Budget circuit breakers

`internal/guard` is a hard spend ceiling per sandbox. Set `max_budget_usd`
when creating a sandbox; once reported spend meets that limit, every
subsequent `exec` is refused with `402 Payment Required` until the
breaker is explicitly reset. Spend history is never cleared by a reset,
only the tripped flag is.

**Honest limitation, stated plainly**: BaseConsole cannot see what an
LLM call or any other external API call actually cost unless it is told.
This is not metered from cloud billing; it is a self-reported ledger
(the agent or its harness calls `record_spend` after a costly call) with
a hard ceiling enforced against that ledger. The enforcement is real and
verified (tripped sandboxes are genuinely frozen, untripped ones are
not); the cost figures feeding it are only as trustworthy as whatever
reports them. A production version would want a trusted reporting path
(a metered proxy in front of LLM calls, or a provider billing webhook)
instead of self-reported spend, which an adversarial or buggy agent
could simply fail to report. That integration is not built yet.

```
GET  /v1/sandboxes/{id}/budget          current limit/spent/tripped state
POST /v1/sandboxes/{id}/spend           body: {"amount_usd": 0.02, "note": "..."}
GET  /v1/sandboxes/{id}/spend           full spend ledger
POST /v1/sandboxes/{id}/budget/reset    un-trips the breaker, keeps history
```

## Resource limits (CPU/memory)

`max_memory_mb` and `max_cpu_percent` on sandbox creation are enforced via
cgroup v2, applied to the `bwrap` process (and everything it launches,
since cgroup membership is inherited) for the duration of each `exec`.

**This needs the host to actually delegate a cgroup to the server's own
process** (writable `cgroup.subtree_control`), which plain containers,
most CI runners, and this driver's own original dev environment do not
grant by default, root or a properly configured systemd slice usually do.
Rather than silently ignore a requested limit on a host that can't
enforce it, every `exec` result says the truth: `resource_limits_applied`
is only `true` if the limit was actually wired up for that run, and
`resource_limits_note` explains why not when it wasn't. Verified both
ways: unit tests exercise the actual file-writing logic (`memory.max`,
`cpu.max`, `pids.max`, `cgroup.procs`) against a fake delegated cgroup,
and a test against this real host locks in that the honest-failure path
fires (not a silent success) where delegation is genuinely unavailable,
which is the case on this project's own dev machine.

## Time travel: checkpoint and fork

`internal/timetravel` lets you snapshot a sandbox's state and later fork
a brand new, fully independent sandbox from exactly that point, however
much the original has changed since. A checkpoint captures two things:
a copy of the sandbox's working directory, and the current version
number of every key in a memory namespace you name. Forking copies that
filesystem snapshot into a new sandbox and seeds a brand new memory
namespace from the pinned key versions; from that moment the fork and
the original evolve completely independently.

This is "copy at checkpoint/fork time", not literal copy-on-write at the
block or page level the term usually implies. For the small, mostly-text
working directories agent tool calls produce, plain copying is simple,
correct, and fast enough; it will not scale the way a real COW block
device would for large binary state, and only regular files and
directories are handled (no symlinks or special files).

Only the `bwrap` driver supports this right now, since it needs a
host-visible working directory to copy; a future `FirecrackerDriver`
would need its own VM-level snapshot mechanism instead.

Verified end to end: wrote a file and a memory key, checkpointed,
advanced the original sandbox past the checkpoint, forked, and confirmed
the fork saw only the pre-checkpoint state while the original kept its
later state, then diverged the fork further and confirmed the original
was untouched by that too.

```
POST /v1/sandboxes/{id}/checkpoints     body: {"memory_namespace": "agent-1"}
GET  /v1/checkpoints/{id}
POST /v1/checkpoints/{id}/fork           body: sandbox options (network, budget, ...)
```

All three SDKs: `sandbox.checkpoint(namespace)` returns a `Checkpoint` with
`.fork(...)` (Python) / `bc.forkCheckpoint(id, opts)` (TypeScript) /
`checkpoint.Fork(opts)` (Go).

## Testing

```
go test ./...
```

29 tests across `internal/memory`, `internal/guard`, `internal/sandbox` and
`internal/timetravel`, plus HTTP-level integration tests in `internal/api`
(spins up the real server with `httptest`, exercises sandbox lifecycle, the
budget circuit breaker, checkpoint/fork, and API key auth, all over real
HTTP). The sandbox and API tests need `bwrap` on the host and skip cleanly
if it's missing, rather than failing.

All three SDKs have their own integration suites that run against a real,
already-built server binary -- no mocking of the driver, memory store,
budget breaker, or checkpoints:

```
# build a server binary once
go build -o /tmp/baseconsole-server ./cmd/server

# Python SDK
pip install -e ".[test]"
BASECONSOLE_SERVER_BIN=/tmp/baseconsole-server python -m pytest -v

# TypeScript SDK
cd sdk/typescript && npm install && npm run build
BASECONSOLE_SERVER_BIN=/tmp/baseconsole-server npm run pretest:integration && npm run test:integration

# Go SDK
cd sdk/go && BASECONSOLE_SERVER_BIN=/tmp/baseconsole-server go test ./... -v
```

Each suite skips cleanly (rather than failing) if `BASECONSOLE_SERVER_BIN`
isn't set to a built binary, so `go test`/`npm test` alone still works with
no Go toolchain around (and, for the Go SDK specifically, `go test ./...`
from its own directory always works standalone since it's a separate
module from the server).

`.github/workflows/ci.yml` runs the Go server suite, a TypeScript build, a
Python syntax/build check, a Go SDK compile/vet check, and a dedicated
`sdk-integration` job that builds one server binary and runs all three
SDKs' integration suites against live instances of it, on every push and
pull request to `main`.

## Releasing

Three manual (`workflow_dispatch`) pipelines publish from `main` only.

- **PyPI** (`.github/workflows/publish.yml`) - trusted publisher (OIDC), no
  stored secret.
- **npm** (`.github/workflows/npm-publish.yml`) - trusted publisher (OIDC),
  no stored secret. Set it under the package's Settings on npmjs.com.
- **Docker / GHCR** (`.github/workflows/docker-publish.yml`) - needs no
  extra secret; uses the workflow's own `GITHUB_TOKEN` to push to
  `ghcr.io/baseconsole/server`.
