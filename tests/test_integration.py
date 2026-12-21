"""
End-to-end tests for the Python SDK against a live BaseConsole server.
See conftest.py for how the server is started; these tests assume a
real bwrap-isolated sandbox, not a mock.
"""

from __future__ import annotations

import urllib.error
import urllib.request

import pytest

from baseconsole import BaseConsole, BaseConsoleError


def test_sandbox_exec_destroy_lifecycle(client: BaseConsole):
    sb = client.create_sandbox()
    try:
        result = sb.exec(["echo", "hello"])
        assert result.exit_code == 0
        assert result.stdout.strip() == "hello"
    finally:
        sb.destroy()

    # The sandbox is gone: using it again should fail, not silently
    # succeed against state that no longer exists.
    with pytest.raises(BaseConsoleError):
        sb.exec(["echo", "should not run"])


def test_filesystem_persists_across_exec_calls(client: BaseConsole):
    sb = client.create_sandbox()
    try:
        sb.exec(["sh", "-c", "echo persisted > /work/note.txt"])
        result = sb.exec(["cat", "/work/note.txt"])
        assert result.stdout.strip() == "persisted"
    finally:
        sb.destroy()


def test_network_blocked_by_default(client: BaseConsole):
    sb = client.create_sandbox()
    try:
        # No network tooling is guaranteed to exist in the minimal
        # image, so this checks isolation the same way the Go test
        # does: there is no loopback-reachable address to the outside
        # world inside the sandbox's own network namespace.
        result = sb.exec(["sh", "-c", "cat /proc/net/route | wc -l"])
        assert result.exit_code == 0
        # An unshared, unconfigured network namespace has no routes
        # beyond the header line.
        assert int(result.stdout.strip()) <= 1
    finally:
        sb.destroy()


def test_versioned_memory_set_get_history_rollback(client: BaseConsole):
    ns = client.memory("integration-test")
    ns.set("key", "v1")
    ns.set("key", "v2")
    ns.set("key", "v3")

    assert ns.get("key").value == "v3"

    history = ns.history("key")
    assert [entry.value for entry in history] == ["v1", "v2", "v3"]

    ns.rollback("key", version=1)
    assert ns.get("key").value == "v1"

    # Rollback must not delete history: the full set of versions,
    # including the one the rollback just wrote, should still be
    # there.
    assert len(ns.history("key")) == 4


def test_budget_circuit_breaker_trips_and_blocks(client: BaseConsole):
    sb = client.create_sandbox(max_budget_usd=1.0)
    try:
        sb.record_spend(0.5)
        status = sb.budget()
        assert status.tripped is False

        sb.record_spend(0.6)
        status = sb.budget()
        assert status.tripped is True

        with pytest.raises(BaseConsoleError):
            sb.exec(["echo", "should be blocked by the budget breaker"])

        sb.reset_budget()
        result = sb.exec(["echo", "allowed again"])
        assert result.stdout.strip() == "allowed again"
    finally:
        sb.destroy()


def test_checkpoint_and_fork_diverge(client: BaseConsole):
    sb = client.create_sandbox()
    try:
        sb.exec(["sh", "-c", "echo original > /work/state.txt"])
        checkpoint = sb.checkpoint("before-fork")

        forked, _fork_namespace = checkpoint.fork()
        try:
            # The fork starts as a copy of the checkpointed state...
            result = forked.exec(["cat", "/work/state.txt"])
            assert result.stdout.strip() == "original"

            # ...but changes in each sandbox after the fork point are
            # independent of each other.
            sb.exec(["sh", "-c", "echo parent-changed > /work/state.txt"])
            forked.exec(["sh", "-c", "echo fork-changed > /work/state.txt"])

            assert sb.exec(["cat", "/work/state.txt"]).stdout.strip() == "parent-changed"
            assert (
                forked.exec(["cat", "/work/state.txt"]).stdout.strip()
                == "fork-changed"
            )
        finally:
            forked.destroy()
    finally:
        sb.destroy()


def test_resource_limits_are_reported_honestly(client: BaseConsole):
    # No limits requested: never claim a limit was applied, and don't
    # clutter the result with an irrelevant note either.
    sb = client.create_sandbox()
    try:
        result = sb.exec(["echo", "no limits requested"])
        assert result.resource_limits_applied is False
        assert result.resource_limits_note == ""
    finally:
        sb.destroy()

    # Limits requested: whatever the host can actually do, the result
    # must say so truthfully -- either applied with no note, or not
    # applied with an explanation, never a silent false claim.
    limited = client.create_sandbox(max_memory_mb=64, max_cpu_percent=50)
    try:
        result = limited.exec(["echo", "limits requested"])
        if result.resource_limits_applied:
            assert result.resource_limits_note == ""
        else:
            assert result.resource_limits_note != ""
    finally:
        limited.destroy()


def test_api_key_required_when_configured(server_with_key: str):
    unauth = BaseConsole(server_with_key)
    with pytest.raises(BaseConsoleError):
        unauth.create_sandbox()

    wrong_key = BaseConsole(server_with_key, api_key="not-the-key")
    with pytest.raises(BaseConsoleError):
        wrong_key.create_sandbox()

    authed = BaseConsole(server_with_key, api_key="test-key")
    sb = authed.create_sandbox()
    sb.destroy()

    # /healthz must stay reachable with no key at all, even once one
    # is configured, so health checks and load balancers keep working.
    with urllib.request.urlopen(f"{server_with_key}/healthz", timeout=2) as resp:
        assert resp.status == 200
