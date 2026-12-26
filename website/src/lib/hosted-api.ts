// The hosted API. Memory uses the same routes as a self-hosted baseconsole
// server, so the Python, TypeScript and Go SDKs work unchanged. Model calls
// are in gateway.ts and sandbox calls go to the caller's own server
// (runner.ts).
//
// Each memory call is: find the key, apply the rate limit, take the price from the
// balance in one statement, do the work, give the money back if it failed,
// then write the log line.
import { logStatements, Problem, readBody, reply, type Api, type Key } from "./api-common";
import type { Cloud, Database } from "./cloud";
import { month, now, sha256 } from "./console";
import { gateway } from "./gateway";
import { LIMITS, PRICE } from "./prices";
import { runner } from "./runner";

type Op = "memory.set" | "memory.get" | "memory.version" | "memory.history" | "memory.rollback" | "memory.list";
type Call = { op: Op; namespace: string; key?: string; version?: number };

function route(method: string, parts: string[]): Call {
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
  const text = await readBody(req, LIMITS.valueBytes + 1024);
  let body: unknown;
  try {
    body = JSON.parse(text);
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

export async function handle(req: Request, { db, limiter, later, secret, insecure }: Cloud): Promise<Response> {
  const started = Date.now();

  const token = /^Bearer (bc_live_[0-9a-f]{48})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return reply({ error: "missing or malformed API key (Authorization: Bearer bc_live_...)" }, 401);
  const key = await db
    .prepare("SELECT id, user_id, scope, expires_at, revoked_at, budget_id FROM api_keys WHERE hash = ?")
    .bind(await sha256(token))
    .first<Key>();
  if (!key || key.revoked_at || (key.expires_at && key.expires_at <= now())) {
    return reply({ error: "this API key is unknown, revoked or expired" }, 401);
  }

  // Refused before any bookkeeping, so a flood cannot run up database writes.
  if (limiter && !(await limiter.limit({ key: key.user_id })).success) {
    return reply({ error: `rate limit: ${LIMITS.requestsPerMinute} requests a minute per account` }, 429);
  }

  // The raw path, split before decoding, so "%2F" stays inside its name.
  let parts: string[];
  try {
    parts = new URL(req.url).pathname.replace(/^\/api\/v1\//, "").split("/").map(decodeURIComponent);
  } catch {
    return reply({ error: "malformed path" }, 400);
  }

  const api: Api = { req, parts, key, db, secret, insecure, later, started };
  if (parts[0] === "chat" || parts[0] === "embeddings" || parts[0] === "models") return gateway(api);
  if (parts[0] === "sandboxes" || parts[0] === "checkpoints") return runner(api);
  return memory(api);
}

async function memory(api: Api): Promise<Response> {
  const { req, parts, key, db, later } = api;
  let call: Call | undefined;
  let cost = 0;
  let status = 200;
  let body: unknown;
  try {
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
    statements.push(...logStatements(api, { op: call?.op ?? "other", target: call?.namespace ?? null, status, cost: charged }));
    await db.batch(statements);
  };
  later(book().catch((err) => console.error("hosted api bookkeeping:", err)));

  return reply(body, status);
}
