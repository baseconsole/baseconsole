// The hosted API: the same memory routes as a self-hosted baseconsole
// server, so the Python, TypeScript and Go SDKs work unchanged.
//
// Each call is: find the key, apply the rate limit, take the price from the
// balance in one statement, do the work, give the money back if it failed,
// then write the log line.
import { cloud, type Database } from "./cloud";
import { month, now, sha256 } from "./console";
import { LIMITS, PRICE } from "./prices";

type Op = "memory.set" | "memory.get" | "memory.version" | "memory.history" | "memory.rollback" | "memory.list";
type Call = { op: Op; namespace: string; key?: string; version?: number };

class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function route(method: string, parts: string[]): Call {
  if (parts[0] === "sandboxes" || parts[0] === "checkpoints") {
    throw new Problem(501, "Hosted sandboxes are not available yet. Run your own baseconsole server for sandboxes.");
  }
  if (parts[0] !== "memory" || parts.length < 2) throw new Problem(404, "not found");
  const [, namespace, key, action, version] = parts;
  for (const name of [namespace, key]) {
    if (name !== undefined && (name.length === 0 || name.length > LIMITS.nameLength || name.includes("\0"))) {
      throw new Problem(400, `names must be 1 to ${LIMITS.nameLength} characters`);
    }
  }
  const number = () => {
    if (!/^[1-9]\d{0,8}$/.test(version ?? "")) throw new Problem(400, "version must be a positive number");
    return Number(version);
  };
  const n = parts.length;
  if (method === "GET" && n === 2) return { op: "memory.list", namespace };
  if (method === "PUT" && n === 3) return { op: "memory.set", namespace, key };
  if (method === "GET" && n === 3) return { op: "memory.get", namespace, key };
  if (method === "GET" && n === 4 && action === "history") return { op: "memory.history", namespace, key };
  if (method === "GET" && n === 5 && action === "versions") return { op: "memory.version", namespace, key, version: number() };
  if (method === "POST" && n === 5 && action === "rollback") return { op: "memory.rollback", namespace, key, version: number() };
  throw new Problem(404, "not found");
}

const isWrite = (op: Op) => op === "memory.set" || op === "memory.rollback";

type Row = { key: string; version: number; value: string; created_at: string };
const entry = (r: Row) => ({ key: r.key, version: r.version, value: JSON.parse(r.value), timestamp: r.created_at });

async function store(db: Database, userId: string, namespace: string, key: string, value: string) {
  const encoder = new TextEncoder();
  // The fixed 128 stands for indexing, so many tiny writes are not free.
  const bytes = encoder.encode(key).length + encoder.encode(value).length + 128;
  const room = await db
    .prepare("UPDATE users SET stored_bytes = stored_bytes + ?1 WHERE id = ?2 AND stored_bytes + ?1 <= ?3 RETURNING id")
    .bind(bytes, userId, LIMITS.storedBytes)
    .first();
  if (!room) throw new Problem(413, "storage limit reached; delete a namespace in the console");
  const row = await db
    .prepare(
      `INSERT INTO memory (user_id, namespace, key, version, value, bytes, created_at)
       SELECT ?1, ?2, ?3, COALESCE(MAX(version), 0) + 1, ?4, ?5, ?6 FROM memory WHERE user_id = ?1 AND namespace = ?2 AND key = ?3
       RETURNING key, version, value, created_at`,
    )
    .bind(userId, namespace, key, value, bytes, now())
    .first<Row>();
  return entry(row!);
}

async function find(db: Database, userId: string, c: Call) {
  const row = await db
    .prepare(
      "SELECT key, version, value, created_at FROM memory WHERE user_id = ?1 AND namespace = ?2 AND key = ?3 AND (?4 = 0 OR version = ?4) ORDER BY version DESC LIMIT 1",
    )
    .bind(userId, c.namespace, c.key, c.version ?? 0)
    .first<Row>();
  if (!row) throw new Problem(404, "memory: not found");
  return row;
}

async function readValue(req: Request) {
  const limit = LIMITS.valueBytes + 1024;
  if (Number(req.headers.get("content-length") ?? 0) > limit) throw new Problem(413, "value too large");
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Problem(413, "value too large");
    }
    chunks.push(value);
  }
  let body: unknown;
  try {
    body = JSON.parse(await new Blob(chunks as BlobPart[]).text());
  } catch {
    throw new Problem(400, "body must be JSON");
  }
  if (typeof body !== "object" || body === null || !("value" in body)) throw new Problem(400, 'body must be {"value": ...}');
  const json = JSON.stringify((body as { value: unknown }).value);
  if (new TextEncoder().encode(json).length > LIMITS.valueBytes) throw new Problem(413, "value too large");
  return json;
}

async function perform(db: Database, userId: string, c: Call, req: Request) {
  switch (c.op) {
    case "memory.set":
      return store(db, userId, c.namespace, c.key!, await readValue(req));
    case "memory.rollback": {
      const old = await find(db, userId, c);
      return store(db, userId, c.namespace, c.key!, old.value);
    }
    case "memory.get":
    case "memory.version":
      return entry(await find(db, userId, c));
    case "memory.history": {
      const { results } = await db
        .prepare("SELECT key, version, value, created_at FROM memory WHERE user_id = ? AND namespace = ? AND key = ? ORDER BY version LIMIT 500")
        .bind(userId, c.namespace, c.key)
        .all<Row>();
      if (results.length === 0) throw new Problem(404, "memory: not found");
      return results.map(entry);
    }
    case "memory.list": {
      const { results } = await db
        .prepare("SELECT DISTINCT key FROM memory WHERE user_id = ? AND namespace = ? ORDER BY key LIMIT 1000")
        .bind(userId, c.namespace)
        .all<{ key: string }>();
      return results.map((r) => r.key);
    }
  }
}

type Key = { id: string; user_id: string; scope: "full" | "read"; expires_at: string | null; revoked_at: string | null };

export async function handle(req: Request): Promise<Response> {
  const started = Date.now();
  const { db, limiter, later } = await cloud();

  const token = /^Bearer (bc_live_[0-9a-f]{48})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return reply({ error: "missing or malformed API key (Authorization: Bearer bc_live_...)" }, 401);
  const key = await db
    .prepare("SELECT id, user_id, scope, expires_at, revoked_at FROM api_keys WHERE hash = ?")
    .bind(await sha256(token))
    .first<Key>();
  if (!key || key.revoked_at || (key.expires_at && key.expires_at <= now())) {
    return reply({ error: "this API key is unknown, revoked or expired" }, 401);
  }

  // Refused before any bookkeeping, so a flood cannot run up database writes.
  if (limiter && !(await limiter.limit({ key: key.user_id })).success) {
    return reply({ error: `rate limit: ${LIMITS.requestsPerMinute} requests a minute per account` }, 429);
  }

  let call: Call | undefined;
  let cost = 0;
  let status = 200;
  let body: unknown;
  try {
    // The raw path, split before decoding, so "%2F" stays inside its name.
    let parts: string[];
    try {
      parts = new URL(req.url).pathname.replace(/^\/api\/v1\//, "").split("/").map(decodeURIComponent);
    } catch {
      throw new Problem(400, "malformed path");
    }
    call = route(req.method, parts);
    if (key.scope === "read" && isWrite(call.op)) throw new Problem(403, "this key is read-only");

    const price = isWrite(call.op) ? PRICE.write : PRICE.read;
    const paid = await db
      .prepare(
        `UPDATE users SET balance_micro = balance_micro - ?1,
           month_spent_micro = CASE WHEN month = ?2 THEN month_spent_micro ELSE 0 END + ?1,
           month = ?2
         WHERE id = ?3 AND balance_micro >= ?1
           AND (spend_limit_micro IS NULL OR CASE WHEN month = ?2 THEN month_spent_micro ELSE 0 END + ?1 <= spend_limit_micro)
         RETURNING id`,
      )
      .bind(price, month(), key.user_id)
      .first();
    if (!paid) {
      const u = await db.prepare("SELECT balance_micro FROM users WHERE id = ?").bind(key.user_id).first<{ balance_micro: number }>();
      if ((u?.balance_micro ?? 0) < price) throw new Problem(402, "out of credit");
      throw new Problem(429, "monthly spend limit reached; raise it in the console under Limits");
    }
    cost = price;
    body = await perform(db, key.user_id, call, req);
  } catch (err) {
    if (err instanceof Problem) {
      status = err.status;
      body = { error: err.message };
    } else {
      console.error("hosted api:", err);
      status = 500;
      body = { error: "internal error" };
    }
  }

  const op = call?.op ?? "other";
  const at = now();
  const book = async () => {
    const statements = [];
    // A failed call costs nothing.
    if (status >= 400 && cost > 0) {
      statements.push(
        db
          .prepare("UPDATE users SET balance_micro = balance_micro + ?1, month_spent_micro = MAX(0, month_spent_micro - ?1) WHERE id = ?2")
          .bind(cost, key.user_id),
      );
    }
    const charged = status >= 400 ? 0 : cost;
    statements.push(
      db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(at, key.id),
      db
        .prepare(
          `INSERT INTO usage_daily (user_id, day, key_id, op, requests, errors, cost_micro) VALUES (?, ?, ?, ?, 1, ?, ?)
           ON CONFLICT (user_id, day, key_id, op) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors, cost_micro = cost_micro + excluded.cost_micro`,
        )
        .bind(key.user_id, at.slice(0, 10), key.id, op, status >= 400 ? 1 : 0, charged),
    );
    statements.push(
      db
        .prepare("INSERT INTO request_log (user_id, key_id, at, method, op, namespace, status, ms, cost_micro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(key.user_id, key.id, at, req.method, op, call?.namespace ?? null, status, Date.now() - started, charged),
    );
    // Keep 30 days of log lines.
    if (Math.random() < 0.01) {
      statements.push(db.prepare("DELETE FROM request_log WHERE at < ?").bind(new Date(Date.now() - 30 * 86_400_000).toISOString()));
    }
    await db.batch(statements);
  };
  later(book().catch((err) => console.error("hosted api bookkeeping:", err)));

  return reply(body, status);
}
