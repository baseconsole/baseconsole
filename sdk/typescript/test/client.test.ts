// Integration tests for the TypeScript SDK against a live BaseConsole
// server. These use Node's built-in test runner (no extra devDep) and
// the real bwrap driver -- nothing here is mocked. See helpers.ts for
// how the server process is started and torn down.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { BaseConsole, BaseConsoleError } from "../src/index.js";
import { serverBinaryOrSkip, startServer, type StartedServer } from "./helpers.js";

const binary = serverBinaryOrSkip();

if (!binary) {
  test("integration tests skipped: no BASECONSOLE_SERVER_BIN", () => {});
} else {
  let server: StartedServer;
  let client: BaseConsole;

  before(async () => {
    server = await startServer(binary);
    client = new BaseConsole(server.baseUrl);
  });

  after(async () => {
    await server.stop();
  });

  test("sandbox exec/destroy lifecycle", async () => {
    const sb = await client.createSandbox();
    const result = await sb.exec(["echo", "hello"]);
    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout.trim(), "hello");
    await sb.destroy();

    await assert.rejects(() => sb.exec(["echo", "should not run"]), BaseConsoleError);
  });

  test("filesystem persists across exec calls", async () => {
    const sb = await client.createSandbox();
    try {
      await sb.exec(["sh", "-c", "echo persisted > /work/note.txt"]);
      const result = await sb.exec(["cat", "/work/note.txt"]);
      assert.equal(result.stdout.trim(), "persisted");
    } finally {
      await sb.destroy();
    }
  });

  test("network is blocked by default", async () => {
    const sb = await client.createSandbox();
    try {
      const result = await sb.exec(["sh", "-c", "cat /proc/net/route | wc -l"]);
      assert.equal(result.exitCode, 0);
      assert.ok(Number(result.stdout.trim()) <= 1);
    } finally {
      await sb.destroy();
    }
  });

  test("versioned memory: set/get/history/rollback", async () => {
    const ns = client.memory("integration-test-ts");
    await ns.set("key", "v1");
    await ns.set("key", "v2");
    await ns.set("key", "v3");

    const current = await ns.get<string>("key");
    assert.equal(current.value, "v3");

    const history = await ns.history<string>("key");
    assert.deepEqual(history.map((e) => e.value), ["v1", "v2", "v3"]);

    await ns.rollback("key", 1);
    const rolledBack = await ns.get<string>("key");
    assert.equal(rolledBack.value, "v1");

    const historyAfter = await ns.history<string>("key");
    assert.equal(historyAfter.length, 4);
  });

  test("budget circuit breaker trips and blocks exec", async () => {
    const sb = await client.createSandbox({ maxBudgetUsd: 1.0 });
    try {
      await sb.recordSpend(0.5);
      assert.equal((await sb.budget()).tripped, false);

      await sb.recordSpend(0.6);
      assert.equal((await sb.budget()).tripped, true);

      await assert.rejects(
        () => sb.exec(["echo", "should be blocked"]),
        BaseConsoleError,
      );

      await sb.resetBudget();
      const result = await sb.exec(["echo", "allowed again"]);
      assert.equal(result.stdout.trim(), "allowed again");
    } finally {
      await sb.destroy();
    }
  });

  test("checkpoint and fork diverge independently", async () => {
    const sb = await client.createSandbox();
    try {
      await sb.exec(["sh", "-c", "echo original > /work/state.txt"]);
      const checkpoint = await sb.checkpoint("before-fork-ts");

      const { sandbox: forked } = await client.forkCheckpoint(checkpoint.id);
      try {
        const initial = await forked.exec(["cat", "/work/state.txt"]);
        assert.equal(initial.stdout.trim(), "original");

        await sb.exec(["sh", "-c", "echo parent-changed > /work/state.txt"]);
        await forked.exec(["sh", "-c", "echo fork-changed > /work/state.txt"]);

        const parentNow = await sb.exec(["cat", "/work/state.txt"]);
        const forkNow = await forked.exec(["cat", "/work/state.txt"]);
        assert.equal(parentNow.stdout.trim(), "parent-changed");
        assert.equal(forkNow.stdout.trim(), "fork-changed");
      } finally {
        await forked.destroy();
      }
    } finally {
      await sb.destroy();
    }
  });

  test("resource limits are reported honestly", async () => {
    const sb = await client.createSandbox();
    try {
      const result = await sb.exec(["echo", "no limits requested"]);
      assert.equal(result.resourceLimitsApplied, false);
      assert.ok(!result.resourceLimitsNote);
    } finally {
      await sb.destroy();
    }

    const limited = await client.createSandbox({ maxMemoryMb: 64, maxCpuPercent: 50 });
    try {
      const result = await limited.exec(["echo", "limits requested"]);
      if (result.resourceLimitsApplied) {
        assert.ok(!result.resourceLimitsNote);
      } else {
        assert.ok(result.resourceLimitsNote);
      }
    } finally {
      await limited.destroy();
    }
  });

  test("API key required when configured", async () => {
    const withKeyServer = await startServer(binary, { apiKey: "test-key" });
    try {
      const unauth = new BaseConsole(withKeyServer.baseUrl);
      await assert.rejects(() => unauth.createSandbox(), BaseConsoleError);

      const wrongKey = new BaseConsole(withKeyServer.baseUrl, { apiKey: "not-the-key" });
      await assert.rejects(() => wrongKey.createSandbox(), BaseConsoleError);

      const authed = new BaseConsole(withKeyServer.baseUrl, { apiKey: "test-key" });
      const sb = await authed.createSandbox();
      await sb.destroy();

      const health = await fetch(`${withKeyServer.baseUrl}/healthz`);
      assert.equal(health.status, 200);
    } finally {
      await withKeyServer.stop();
    }
  });
}
