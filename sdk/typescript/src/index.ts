/**
 * BaseConsole TypeScript SDK: a thin client over the control-plane HTTP
 * API. No dependencies beyond the global `fetch`, available in Node 18+
 * and every modern browser. Talks to a running baseconsole-server (see
 * cmd/server in this repo).
 */

export class BaseConsoleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BaseConsoleError";
  }
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationNs: number;
  /** True only if a requested maxMemoryMb/maxCpuPercent was actually
   * enforced via cgroups for this exec. False (with resourceLimitsNote
   * explaining why) if the host doesn't support it. */
  resourceLimitsApplied: boolean;
  resourceLimitsNote?: string;
}

export interface CreateSandboxOptions {
  allowNetwork?: boolean;
  maxMemoryMb?: number;
  maxCpuPercent?: number;
  /** 0 (the default) means no circuit breaker: spend is still tracked if reported, but exec() is never refused on its account. */
  maxBudgetUsd?: number;
}

export interface ExecOptions {
  env?: string[];
  timeoutSec?: number;
}

interface RawExecResult {
  Stdout: string;
  Stderr: string;
  ExitCode: number;
  Duration: number;
  resource_limits_applied: boolean;
  resource_limits_note?: string;
}

interface RawSandbox {
  ID: string;
}

export interface MemoryEntry<T = unknown> {
  key: string;
  version: number;
  value: T;
  timestamp: string;
}

/**
 * Encode a value for use as one URL path segment, so a key or ID that
 * contains "/", "?" or ".." cannot reach a different route.
 */
function seg(value: string): string {
  if (value === "" || value === "." || value === "..") {
    throw new Error(`not usable as a name or ID: ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}

/**
 * Versioned key-value memory for one namespace (usually one agent or
 * one run). Every set() creates a new version; nothing is ever
 * overwritten or deleted, including by rollback().
 */
export class Memory {
  readonly namespace: string;
  private client: BaseConsole;

  constructor(namespace: string, client: BaseConsole) {
    this.namespace = namespace;
    this.client = client;
  }

  async set<T = unknown>(key: string, value: T): Promise<MemoryEntry<T>> {
    return this.client.request<MemoryEntry<T>>(
      "PUT",
      `/v1/memory/${seg(this.namespace)}/${seg(key)}`,
      { value },
    );
  }

  async get<T = unknown>(key: string): Promise<MemoryEntry<T>> {
    return this.client.request<MemoryEntry<T>>(
      "GET",
      `/v1/memory/${seg(this.namespace)}/${seg(key)}`,
    );
  }

  async getVersion<T = unknown>(key: string, version: number): Promise<MemoryEntry<T>> {
    return this.client.request<MemoryEntry<T>>(
      "GET",
      `/v1/memory/${seg(this.namespace)}/${seg(key)}/versions/${version}`,
    );
  }

  async history<T = unknown>(key: string): Promise<MemoryEntry<T>[]> {
    return this.client.request<MemoryEntry<T>[]>(
      "GET",
      `/v1/memory/${seg(this.namespace)}/${seg(key)}/history`,
    );
  }

  async rollback<T = unknown>(key: string, version: number): Promise<MemoryEntry<T>> {
    return this.client.request<MemoryEntry<T>>(
      "POST",
      `/v1/memory/${seg(this.namespace)}/${seg(key)}/rollback/${version}`,
      {},
    );
  }

  async keys(): Promise<string[]> {
    return this.client.request<string[]>("GET", `/v1/memory/${seg(this.namespace)}`);
  }
}

export interface BudgetStatus {
  sandboxId: string;
  limitUsd: number;
  spentUsd: number;
  tripped: boolean;
  updatedAt: string;
}

interface RawBudgetStatus {
  sandbox_id: string;
  limit_usd: number;
  spent_usd: number;
  tripped: boolean;
  updated_at: string;
}

function fromRawBudget(raw: RawBudgetStatus): BudgetStatus {
  return {
    sandboxId: raw.sandbox_id,
    limitUsd: raw.limit_usd,
    spentUsd: raw.spent_usd,
    tripped: raw.tripped,
    updatedAt: raw.updated_at,
  };
}

export interface Checkpoint {
  id: string;
  sandboxId: string;
  memoryNamespace: string;
  memoryVersions: Record<string, number>;
  createdAt: string;
}

interface RawCheckpoint {
  id: string;
  sandbox_id: string;
  memory_namespace: string;
  memory_versions: Record<string, number>;
  created_at: string;
}

function fromRawCheckpoint(raw: RawCheckpoint): Checkpoint {
  return {
    id: raw.id,
    sandboxId: raw.sandbox_id,
    memoryNamespace: raw.memory_namespace,
    memoryVersions: raw.memory_versions,
    createdAt: raw.created_at,
  };
}

export interface ForkResult {
  sandbox: Sandbox;
  memoryNamespace: string;
}

export class Sandbox {
  readonly id: string;
  private client: BaseConsole;

  constructor(id: string, client: BaseConsole) {
    this.id = id;
    this.client = client;
  }

  /** Run a command inside this sandbox and return its result. */
  async exec(cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
    const raw = await this.client.request<RawExecResult>(
      "POST",
      `/v1/sandboxes/${seg(this.id)}/exec`,
      {
        cmd,
        env: opts.env,
        timeout_sec: opts.timeoutSec,
      },
    );
    return {
      stdout: raw.Stdout,
      stderr: raw.Stderr,
      exitCode: raw.ExitCode,
      durationNs: raw.Duration,
      resourceLimitsApplied: raw.resource_limits_applied,
      resourceLimitsNote: raw.resource_limits_note,
    };
  }

  /** Tear down this sandbox and discard its state. */
  async destroy(): Promise<void> {
    await this.client.request("DELETE", `/v1/sandboxes/${seg(this.id)}`);
  }

  /**
   * Report spend incurred by this sandbox (e.g. an LLM call it made).
   * BaseConsole cannot see external costs on its own; this is how the
   * circuit breaker set via createSandbox({ maxBudgetUsd }) gets fed.
   * Once reported spend meets the configured limit, exec() starts
   * throwing until the sandbox is reset.
   */
  async recordSpend(amountUsd: number, note = ""): Promise<BudgetStatus> {
    const raw = await this.client.request<RawBudgetStatus>(
      "POST",
      `/v1/sandboxes/${seg(this.id)}/spend`,
      { amount_usd: amountUsd, note },
    );
    return fromRawBudget(raw);
  }

  /** Current spend/limit/tripped state for this sandbox. */
  async budget(): Promise<BudgetStatus> {
    const raw = await this.client.request<RawBudgetStatus>(
      "GET",
      `/v1/sandboxes/${seg(this.id)}/budget`,
    );
    return fromRawBudget(raw);
  }

  /** Un-trip the circuit breaker. Spend history is kept, not cleared. */
  async resetBudget(): Promise<BudgetStatus> {
    const raw = await this.client.request<RawBudgetStatus>(
      "POST",
      `/v1/sandboxes/${seg(this.id)}/budget/reset`,
      {},
    );
    return fromRawBudget(raw);
  }

  /**
   * Snapshot this sandbox's filesystem plus the current version of every
   * key in memoryNamespace. fork() on the result later recreates exactly
   * this point, however much the original sandbox and namespace change
   * after.
   */
  async checkpoint(memoryNamespace: string): Promise<Checkpoint> {
    const raw = await this.client.request<RawCheckpoint>(
      "POST",
      `/v1/sandboxes/${seg(this.id)}/checkpoints`,
      { memory_namespace: memoryNamespace },
    );
    return fromRawCheckpoint(raw);
  }
}

export interface BaseConsoleOptions {
  apiKey?: string;
}

export class BaseConsole {
  private baseUrl: string;
  private apiKey?: string;

  constructor(baseUrl = "http://localhost:8080", opts: BaseConsoleOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.apiKey = opts.apiKey;
  }

  async health(): Promise<{ status: string; driver: string }> {
    return this.request("GET", "/healthz");
  }

  /** Create a new sandbox and return a handle to it. */
  async createSandbox(opts: CreateSandboxOptions = {}): Promise<Sandbox> {
    const raw = await this.request<RawSandbox>("POST", "/v1/sandboxes", {
      allow_network: opts.allowNetwork ?? false,
      max_memory_mb: opts.maxMemoryMb ?? 0,
      max_cpu_percent: opts.maxCpuPercent ?? 0,
      max_budget_usd: opts.maxBudgetUsd ?? 0,
    });
    return new Sandbox(raw.ID, this);
  }

  /** Return a handle to an existing sandbox by ID, without creating one. */
  sandbox(id: string): Sandbox {
    return new Sandbox(id, this);
  }

  /** Return a handle to a versioned memory namespace. */
  memory(namespace: string): Memory {
    return new Memory(namespace, this);
  }

  /** Look up an existing checkpoint by ID. */
  async getCheckpoint(id: string): Promise<Checkpoint> {
    const raw = await this.request<RawCheckpoint>("GET", `/v1/checkpoints/${seg(id)}`);
    return fromRawCheckpoint(raw);
  }

  /**
   * Create a brand new sandbox seeded from a checkpoint: its filesystem
   * restored from the snapshot, and a new memory namespace seeded from
   * the pinned key versions. The fork is fully independent from here on.
   */
  async forkCheckpoint(checkpointId: string, opts: CreateSandboxOptions = {}): Promise<ForkResult> {
    const raw = await this.request<{ sandbox: RawSandbox; memory_namespace: string }>(
      "POST",
      `/v1/checkpoints/${seg(checkpointId)}/fork`,
      {
        allow_network: opts.allowNetwork ?? false,
        max_memory_mb: opts.maxMemoryMb ?? 0,
        max_cpu_percent: opts.maxCpuPercent ?? 0,
        max_budget_usd: opts.maxBudgetUsd ?? 0,
      },
    );
    return {
      sandbox: new Sandbox(raw.sandbox.ID, this),
      memoryNamespace: raw.memory_namespace,
    };
  }

  async request<T = unknown>(
    method: string,
    path: string,
    payload?: unknown,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    if (this.apiKey) headers["Authorization"] = `Bearer ${this.apiKey}`;

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: Object.keys(headers).length ? headers : undefined,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new BaseConsoleError(`${method} ${path} -> ${res.status}: ${text}`);
    }
    return text ? (JSON.parse(text) as T) : ({} as T);
  }
}
