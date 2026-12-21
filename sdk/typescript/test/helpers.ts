// Shared harness for the TypeScript SDK's integration tests. These
// run against a real, already-built server binary (no mocking of the
// sandbox driver), so BASECONSOLE_SERVER_BIN must point at one or the
// whole suite skips -- mirroring the Python SDK's conftest.py.

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as net from "node:net";

export function serverBinaryOrSkip(): string | null {
  const bin = process.env.BASECONSOLE_SERVER_BIN;
  if (!bin) {
    console.log(
      "SKIP: BASECONSOLE_SERVER_BIN not set to a built server binary; " +
        "build one with `go build -o <path> ./cmd/server` and export " +
        "BASECONSOLE_SERVER_BIN=<path> to run these integration tests."
    );
    return null;
  }
  return bin;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("could not allocate a free port")));
      }
    });
  });
}

async function waitHealthy(baseUrl: string, timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/healthz`);
      if (res.ok) return;
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server never became healthy: ${lastErr}`);
}

export interface StartedServer {
  baseUrl: string;
  proc: ChildProcess;
  stop: () => Promise<void>;
}

export async function startServer(
  binary: string,
  opts: { apiKey?: string } = {}
): Promise<StartedServer> {
  const port = await freePort();
  const stateDir = mkdtempSync(join(tmpdir(), "baseconsole-ts-test-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    BASECONSOLE_ADDR: `:${port}`,
    BASECONSOLE_STATE_DIR: stateDir,
  };
  if (opts.apiKey) env.BASECONSOLE_API_KEY = opts.apiKey;

  const proc = spawn(binary, [], { env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  proc.stdout?.on("data", (d) => (output += d.toString()));
  proc.stderr?.on("data", (d) => (output += d.toString()));

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitHealthy(baseUrl);
  } catch (e) {
    proc.kill();
    throw new Error(`server failed to start: ${e}\n${output}`);
  }

  const stop = async () => {
    proc.kill();
    await new Promise<void>((resolve) => {
      proc.once("exit", () => resolve());
      setTimeout(resolve, 2000);
    });
  };

  return { baseUrl, proc, stop };
}
