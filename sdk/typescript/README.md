# @baseconsole/sdk

TypeScript client for [BaseConsole](https://baseconsole.dev), an
open-source, self-hosted control plane for AI agents: sandboxed code
execution, versioned memory, budget limits and checkpoint/fork.

It uses the global `fetch` (Node 18 or later) and talks to a BaseConsole
server that you run yourself on Linux; see the
[quickstart](https://baseconsole.dev/developers).

```bash
npm install @baseconsole/sdk
```

```ts
import { BaseConsole } from "@baseconsole/sdk";

const bc = new BaseConsole("http://localhost:8080"); // { apiKey } if the server has one

const sb = await bc.createSandbox();
console.log((await sb.exec(["echo", "hello"])).stdout);

const memory = bc.memory("agent-1");
await memory.set("plan", { step: 1 });
console.log((await memory.get("plan")).value);

const checkpoint = await sb.checkpoint("agent-1");
const { sandbox: fork } = await bc.forkCheckpoint(checkpoint.id);

await sb.destroy();
await fork.destroy();
```

Sandboxes are Linux namespaces (bubblewrap) on a shared kernel, not
virtual machines. Do not use them for hostile code from strangers.

[Source and documentation](https://github.com/baseconsole/baseconsole) ·
Apache-2.0
