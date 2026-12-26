// What every hosted API route shares: the caller's key, errors and the log.
import type { Database } from "./cloud";
import { now } from "./console";

export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export type Key = {
  id: string;
  user_id: string;
  scope: "full" | "read";
  expires_at: string | null;
  revoked_at: string | null;
  budget_id: string | null;
};

export type Api = {
  req: Request;
  /** Path after /api/v1/, split before decoding. */
  parts: string[];
  key: Key;
  db: Database;
  secret: string | undefined;
  insecure: boolean;
  later: (work: Promise<unknown>) => void;
  started: number;
};

export async function readBody(req: Request, limit: number) {
  if (Number(req.headers.get("content-length") ?? 0) > limit) throw new Problem(413, "request too large");
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Problem(413, "request too large");
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[]).text();
}

export type Entry = {
  op: string;
  target: string | null;
  status: number;
  /** BaseConsole credits charged, not what a provider charges. */
  cost: number;
  inputTokens?: number;
  outputTokens?: number;
};

/** The statements that record one call: last use, daily totals and the log. */
export function logStatements({ db, key, req, started }: Api, e: Entry) {
  const at = now();
  const statements = [
    db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(at, key.id),
    db
      .prepare(
        `INSERT INTO usage_daily (user_id, day, key_id, op, requests, errors, cost_micro) VALUES (?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT (user_id, day, key_id, op) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors, cost_micro = cost_micro + excluded.cost_micro`,
      )
      .bind(key.user_id, at.slice(0, 10), key.id, e.op, e.status >= 400 ? 1 : 0, e.cost),
    db
      .prepare(
        "INSERT INTO request_log (user_id, key_id, at, method, op, namespace, status, ms, cost_micro, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(key.user_id, key.id, at, req.method, e.op, e.target, e.status, Date.now() - started, e.cost, e.inputTokens ?? null, e.outputTokens ?? null),
  ];
  // Keep 30 days of log lines.
  if (Math.random() < 0.01) {
    statements.push(db.prepare("DELETE FROM request_log WHERE at < ?").bind(new Date(Date.now() - 30 * 86_400_000).toISOString()));
  }
  return statements;
}
