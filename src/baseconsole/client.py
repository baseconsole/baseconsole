"""BaseConsole Python SDK: a thin client over the control-plane HTTP API.

No third-party dependencies. This talks to a running baseconsole-server
(see cmd/server in this repo) and wraps its /v1/sandboxes endpoints.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any


class BaseConsoleError(Exception):
    """Raised when the control plane returns an error response."""


@dataclass
class ExecResult:
    stdout: str
    stderr: str
    exit_code: int
    duration_ns: int
    resource_limits_applied: bool = False
    resource_limits_note: str = ""

    @classmethod
    def _from_json(cls, data: dict[str, Any]) -> "ExecResult":
        return cls(
            stdout=data.get("Stdout", ""),
            stderr=data.get("Stderr", ""),
            exit_code=data.get("ExitCode", 0),
            duration_ns=data.get("Duration", 0),
            resource_limits_applied=data.get("resource_limits_applied", False),
            resource_limits_note=data.get("resource_limits_note", ""),
        )


def _seg(value: str) -> str:
    """Encode a value for use as one URL path segment, so a key or ID that
    contains "/", "?" or ".." cannot reach a different route."""
    if value in ("", ".", ".."):
        raise ValueError(f"not usable as a name or ID: {value!r}")
    return urllib.parse.quote(value, safe="")


@dataclass
class MemoryEntry:
    key: str
    version: int
    value: Any
    timestamp: str

    @classmethod
    def _from_json(cls, data: dict[str, Any]) -> "MemoryEntry":
        return cls(
            key=data["key"],
            version=data["version"],
            value=data["value"],
            timestamp=data["timestamp"],
        )


class Memory:
    """Versioned key-value memory for one namespace (usually one agent
    or one run). Every set() creates a new version; nothing is ever
    overwritten or deleted, including by rollback()."""

    def __init__(self, namespace: str, client: "BaseConsole"):
        self.namespace = namespace
        self._client = client

    def set(self, key: str, value: Any) -> MemoryEntry:
        data = self._client._request(
            "PUT", f"/v1/memory/{_seg(self.namespace)}/{_seg(key)}", {"value": value}
        )
        return MemoryEntry._from_json(data)

    def get(self, key: str) -> MemoryEntry:
        data = self._client._request("GET", f"/v1/memory/{_seg(self.namespace)}/{_seg(key)}", None)
        return MemoryEntry._from_json(data)

    def get_version(self, key: str, version: int) -> MemoryEntry:
        data = self._client._request(
            "GET", f"/v1/memory/{_seg(self.namespace)}/{_seg(key)}/versions/{version}", None
        )
        return MemoryEntry._from_json(data)

    def history(self, key: str) -> list[MemoryEntry]:
        data = self._client._request("GET", f"/v1/memory/{_seg(self.namespace)}/{_seg(key)}/history", None)
        return [MemoryEntry._from_json(e) for e in data]

    def rollback(self, key: str, version: int) -> MemoryEntry:
        data = self._client._request(
            "POST", f"/v1/memory/{_seg(self.namespace)}/{_seg(key)}/rollback/{version}", {}
        )
        return MemoryEntry._from_json(data)

    def keys(self) -> list[str]:
        return self._client._request("GET", f"/v1/memory/{_seg(self.namespace)}", None)


@dataclass
class BudgetStatus:
    sandbox_id: str
    limit_usd: float
    spent_usd: float
    tripped: bool
    updated_at: str

    @classmethod
    def _from_json(cls, data: dict[str, Any]) -> "BudgetStatus":
        return cls(
            sandbox_id=data["sandbox_id"],
            limit_usd=data["limit_usd"],
            spent_usd=data["spent_usd"],
            tripped=data["tripped"],
            updated_at=data["updated_at"],
        )


@dataclass
class Checkpoint:
    id: str
    sandbox_id: str
    memory_namespace: str
    memory_versions: dict[str, int]
    created_at: str
    _client: "BaseConsole" = field(repr=False, default=None)

    @classmethod
    def _from_json(cls, data: dict[str, Any], client: "BaseConsole" = None) -> "Checkpoint":
        return cls(
            id=data["id"],
            sandbox_id=data["sandbox_id"],
            memory_namespace=data["memory_namespace"],
            memory_versions=data["memory_versions"],
            created_at=data["created_at"],
            _client=client,
        )

    def fork(
        self,
        allow_network: bool = False,
        max_memory_mb: int = 0,
        max_cpu_percent: int = 0,
        max_budget_usd: float = 0.0,
    ) -> tuple[Sandbox, str]:
        """Create a brand new sandbox seeded from this checkpoint: its
        filesystem restored from the snapshot, and a new memory namespace
        seeded from the pinned key versions. Returns (sandbox, memory_namespace).
        The fork is fully independent from here on: nothing written to
        either side affects the other.
        """
        data = self._client._request(
            "POST",
            f"/v1/checkpoints/{_seg(self.id)}/fork",
            {
                "allow_network": allow_network,
                "max_memory_mb": max_memory_mb,
                "max_cpu_percent": max_cpu_percent,
                "max_budget_usd": max_budget_usd,
            },
        )
        sb = Sandbox(id=data["sandbox"]["ID"], _client=self._client)
        return sb, data["memory_namespace"]


@dataclass
class Sandbox:
    """A handle to a live sandbox. Created via BaseConsole.create_sandbox."""

    id: str
    _client: "BaseConsole" = field(repr=False)

    def exec(
        self,
        cmd: list[str],
        env: list[str] | None = None,
        timeout_sec: int | None = None,
    ) -> ExecResult:
        """Run a command inside this sandbox and return its result."""
        payload = {"cmd": cmd}
        if env:
            payload["env"] = env
        if timeout_sec:
            payload["timeout_sec"] = timeout_sec
        data = self._client._request(
            "POST", f"/v1/sandboxes/{_seg(self.id)}/exec", payload
        )
        return ExecResult._from_json(data)

    def destroy(self) -> None:
        """Tear down this sandbox and discard its state."""
        self._client._request("DELETE", f"/v1/sandboxes/{_seg(self.id)}", None)

    def record_spend(self, amount_usd: float, note: str = "") -> "BudgetStatus":
        """Report spend incurred by this sandbox (e.g. an LLM call it made).

        BaseConsole has no way to see external costs on its own; this is how
        the circuit breaker in create_sandbox(max_budget_usd=...) gets fed.
        Once reported spend meets the configured limit, exec() starts
        raising BaseConsoleError until the sandbox is reset.
        """
        data = self._client._request(
            "POST", f"/v1/sandboxes/{_seg(self.id)}/spend", {"amount_usd": amount_usd, "note": note}
        )
        return BudgetStatus._from_json(data)

    def budget(self) -> "BudgetStatus":
        """Current spend/limit/tripped state for this sandbox."""
        data = self._client._request("GET", f"/v1/sandboxes/{_seg(self.id)}/budget", None)
        return BudgetStatus._from_json(data)

    def reset_budget(self) -> "BudgetStatus":
        """Un-trip the circuit breaker. Spend history is kept, not cleared."""
        data = self._client._request("POST", f"/v1/sandboxes/{_seg(self.id)}/budget/reset", {})
        return BudgetStatus._from_json(data)

    def checkpoint(self, memory_namespace: str) -> "Checkpoint":
        """Snapshot this sandbox's filesystem plus the current version of
        every key in memory_namespace. fork() later recreates exactly this
        point, however much the original sandbox and namespace change after.
        """
        data = self._client._request(
            "POST", f"/v1/sandboxes/{_seg(self.id)}/checkpoints", {"memory_namespace": memory_namespace}
        )
        return Checkpoint._from_json(data, client=self._client)


class BaseConsole:
    """Client for a BaseConsole control-plane server.

    Example:
        bc = BaseConsole("http://localhost:8080")
        sb = bc.create_sandbox()
        result = sb.exec(["echo", "hello"])
        print(result.stdout)
        sb.destroy()
    """

    def __init__(
        self,
        base_url: str = "http://localhost:8080",
        timeout: float = 30.0,
        api_key: str | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.api_key = api_key

    def create_sandbox(
        self,
        allow_network: bool = False,
        max_memory_mb: int = 0,
        max_cpu_percent: int = 0,
        max_budget_usd: float = 0.0,
    ) -> Sandbox:
        """Create a new sandbox and return a handle to it."""
        payload = {
            "allow_network": allow_network,
            "max_memory_mb": max_memory_mb,
            "max_cpu_percent": max_cpu_percent,
            "max_budget_usd": max_budget_usd,
        }
        data = self._request("POST", "/v1/sandboxes", payload)
        return Sandbox(id=data["ID"], _client=self)

    def sandbox(self, sandbox_id: str) -> Sandbox:
        """Return a handle to an existing sandbox by ID, without creating one."""
        return Sandbox(id=sandbox_id, _client=self)

    def memory(self, namespace: str) -> Memory:
        """Return a handle to a versioned memory namespace."""
        return Memory(namespace=namespace, client=self)

    def checkpoint(self, checkpoint_id: str) -> Checkpoint:
        """Look up an existing checkpoint by ID (e.g. to fork() it later)."""
        data = self._request("GET", f"/v1/checkpoints/{_seg(checkpoint_id)}", None)
        return Checkpoint._from_json(data, client=self)

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/healthz", None)

    def _request(self, method: str, path: str, payload: dict | None) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        body = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(url, data=body, method=method)
        if body is not None:
            req.add_header("Content-Type", "application/json")
        if self.api_key:
            req.add_header("Authorization", f"Bearer {self.api_key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")
            raise BaseConsoleError(f"{method} {path} -> {e.code}: {detail}") from e
        except urllib.error.URLError as e:
            raise BaseConsoleError(f"{method} {path} -> connection failed: {e.reason}") from e
