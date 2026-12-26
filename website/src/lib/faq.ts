// Shown on /faq and repeated in its structured data.
export const FAQ: { q: string; a: string }[] = [
  {
    "q": "What is BaseConsole?",
    "a": "BaseConsole is an open-source control plane for AI agents. It runs commands in isolated sandboxes, keeps versioned agent memory, enforces a spend ceiling per sandbox, and can checkpoint a sandbox and fork it. It is written in Go, with SDKs for Python, Go and TypeScript."
  },
  {
    "q": "Is there a hosted version?",
    "a": "Not yet. Today you run the server yourself on Linux. A hosted cloud is in development and you can join the waitlist on the pricing page."
  },
  {
    "q": "What does it cost?",
    "a": "The software is free under the Apache-2.0 licence; you pay for the servers you run it on. The hosted cloud is not on sale yet; its planned prices are $49 a month for Pro plus $0.035 per vCPU-hour and $0.011 per GiB-hour."
  },
  {
    "q": "How do I install it?",
    "a": "Run the server from a clone of the GitHub repository, built with Go. Install the Python SDK with pip install baseconsole, the Go SDK with go get, and build the TypeScript SDK from the repository. The TypeScript SDK is not yet on npm."
  },
  {
    "q": "Can I give each of my users their own API key?",
    "a": "Yes, on your own server. Set BASECONSOLE_API_KEY as the admin key, then issue a key for each user with POST /v1/admin/keys. Each sees only its own sandboxes, memory and checkpoints, within limits you can change. Disk use is not limited, and all sandboxes share one kernel."
  },
  {
    "q": "How strong is the isolation?",
    "a": "The default driver uses bubblewrap to give each command its own Linux namespaces, with no network unless requested. It shares the host kernel, so it is weaker than a microVM. Do not use it to run hostile code from strangers on a machine that holds anything sensitive."
  },
  {
    "q": "Does the budget breaker measure what my LLM calls cost?",
    "a": "No. Your agent or harness reports spend after each costly call, and BaseConsole enforces the ceiling against that ledger by refusing further commands once it is reached."
  },
  {
    "q": "How does it compare with E2B?",
    "a": "E2B offers hosted sandboxes on Firecracker microVMs, with an open-source runtime you can also self-host on hosts with KVM. BaseConsole is self-hosted only, uses namespace isolation that runs without root or KVM, and builds versioned memory, spend limits and fork into one API."
  }
];
