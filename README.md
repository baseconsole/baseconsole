# baseconsole

Infrastructure for the next generation of autonomous AI agents.

BaseConsole is a control plane for running AI agent workloads with real
isolation, versioned memory and enforceable spend limits. This repo is a
monorepo: the Go control-plane server, SDKs and the dashboard all live here.

## What's here right now

- `cmd/server`, `internal/` - the control-plane API (Go). Creates
  sandboxes, runs commands inside them, tears them down. The isolation is
  real: every exec runs inside its own Linux user, mount, pid, uts and ipc
  namespace via [bubblewrap](https://github.com/containers/bubblewrap), with
  no network access unless a sandbox explicitly asks for it.
- `pyproject.toml`, `src/baseconsole/` - a placeholder Python package that
  reserves the `baseconsole` name on PyPI. Not the real SDK yet.
- `.github/workflows/publish.yml` - the trusted-publisher workflow for the
  PyPI placeholder release.

## Running the server

```
go build -o baseconsole-server ./cmd/server
BASECONSOLE_ADDR=:8080 BASECONSOLE_STATE_DIR=/tmp/baseconsole-sandboxes ./baseconsole-server
```

Requires `bwrap` (bubblewrap) on PATH. It ships by default on most modern
Linux distros, or install it with your package manager, for example
`apt-get install bubblewrap`.

### API

| Method | Path | Does |
|---|---|---|
| GET | `/healthz` | reports status and which sandbox driver is active |
| POST | `/v1/sandboxes` | creates a sandbox, returns its ID |
| GET | `/v1/sandboxes/{id}` | inspects a sandbox |
| DELETE | `/v1/sandboxes/{id}` | destroys a sandbox and its state |
| POST | `/v1/sandboxes/{id}/exec` | runs a command inside the sandbox, returns stdout/stderr/exit code |

Example:

```
curl -X POST localhost:8080/v1/sandboxes -d '{}'
curl -X POST localhost:8080/v1/sandboxes/<id>/exec -d '{"cmd":["echo","hello"]}'
curl -X DELETE localhost:8080/v1/sandboxes/<id>
```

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
falling back to no isolation.

Not implemented yet: per-sandbox CPU/memory limits via cgroups (needs a
host where the process's own cgroup is delegated, which not every dev
environment allows), budget/spend enforcement (the "Guard" layer),
versioned memory, and time-travel/replay. Those are next.
