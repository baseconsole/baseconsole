/** The anchor each question has on /faq, so search can link to it. */
export const slug = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Shown on /faq and repeated in its structured data.
export const FAQ: { q: string; a: string }[] = [
  {
    "q": "What is BaseConsole?",
    "a": "BaseConsole is an open-source control plane for AI agents. It runs commands in isolated sandboxes, keeps versioned agent memory, enforces a spend ceiling per sandbox, and can checkpoint a sandbox and fork it. It is written in Go, with SDKs for Python, Go and TypeScript."
  },
  {
    "q": "Is there a hosted version?",
    "a": "A preview: sign in with GitHub to use hosted versioned memory and a model gateway that calls your own model providers, with budgets per key. New accounts get $5 of credit; card top-ups are not open yet. Sandboxes run on your own server."
  },
  {
    "q": "What does it cost?",
    "a": "The software is free under the Apache-2.0 licence; you pay for the servers you run it on. The hosted preview gives new accounts $5 of credit, charges nothing for model gateway calls and does not take payment yet. Planned paid prices are $49 a month for Pro plus $0.035 per vCPU-hour and $0.011 per GiB-hour for hosted sandboxes."
  },
  {
    "q": "How do I install it?",
    "a": "Run the server from a clone of the GitHub repository, built with Go. Install the Python SDK with pip install baseconsole, the TypeScript SDK with npm install @baseconsole/sdk, and the Go SDK with go get."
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
    "a": "For sandboxes, no: your agent reports spend and BaseConsole enforces the ceiling. For calls through the model gateway, yes: it counts the tokens your provider reports and enforces token budgets per key, and dollar budgets from the prices you enter."
  },
  {
    "q": "How does it compare with E2B, Daytona and Modal?",
    "a": "E2B, Daytona and Modal sell hosted sandboxes today. E2B also has an open-source runtime for hosts with KVM, and Modal adds GPUs and model APIs. BaseConsole sandboxes run on your own servers, use namespace isolation that runs without root or KVM, and share one API with versioned memory, spend limits and fork."
  }
];
