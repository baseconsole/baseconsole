# BaseConsole Python SDK

Python client for [BaseConsole](https://baseconsole.dev), an open-source,
self-hosted control plane for AI agents: sandboxed code execution,
versioned memory, budget limits and checkpoint/fork.

The SDK has no third-party dependencies. It talks to a BaseConsole server
that you run yourself on Linux; see the
[quickstart](https://baseconsole.dev/developers).

```bash
pip install baseconsole
```

```python
from baseconsole import BaseConsole

bc = BaseConsole("http://localhost:8080", api_key=None)  # your key, if the server has one

sb = bc.create_sandbox(max_budget_usd=5.0)
print(sb.exec(["echo", "hello"]).stdout)

memory = bc.memory("agent-1")
memory.set("plan", {"step": 1})
print(memory.get("plan").value)

checkpoint = sb.checkpoint("agent-1")
fork, fork_namespace = checkpoint.fork()

sb.destroy()
fork.destroy()
```

Sandboxes are Linux namespaces (bubblewrap) on a shared kernel, not
virtual machines. Do not use them for hostile code from strangers.

[Source and documentation](https://github.com/baseconsole/baseconsole) ·
Apache-2.0
