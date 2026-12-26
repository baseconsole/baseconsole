// Everything the console reads and changes. Every query is scoped by the
// signed-in user's id, which comes from the session and never from a form.
import { cloud } from "./cloud";
import { LIMITS, WELCOME_CREDIT } from "./prices";

export type User = {
  id: string;
  email: string | null;
  name: string | null;
  balance_micro: number;
  month: string;
  month_spent_micro: number;
  spend_limit_micro: number | null;
  stored_bytes: number;
};

export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  scope: "full" | "read";
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
};

export const now = () => new Date().toISOString();
export const month = (at = now()) => at.slice(0, 7);

export function keyStatus(k: ApiKey, at = now()) {
  if (k.revoked_at) return "revoked";
  if (k.expires_at && k.expires_at <= at) return "expired";
  // Within seven days of expiring.
  if (k.expires_at && Date.parse(k.expires_at) - Date.parse(at) < 7 * 86_400_000) return "expiring";
  return "active";
}

export async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Returns the user's row, creating it with the welcome credit the first time. */
export async function ensureUser(id: string, email: string | null, name: string | null): Promise<User> {
  const { db } = await cloud();
  const find = () => db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<User>();
  const existing = await find();
  if (existing) return existing;
  const at = now();
  await db.batch([
    db
      .prepare("INSERT OR IGNORE INTO users (id, email, name, created_at, balance_micro) VALUES (?, ?, ?, ?, ?)")
      .bind(id, email, name, at, WELCOME_CREDIT),
    db
      .prepare(
        "INSERT OR IGNORE INTO ledger (id, user_id, created_at, amount_micro, kind, note, ref) VALUES (?, ?, ?, ?, 'grant', 'Welcome credit', ?)",
      )
      .bind(crypto.randomUUID(), id, at, WELCOME_CREDIT, `welcome:${id}`),
    // Two first page loads can run this at once, so only the first one records it.
    db
      .prepare(
        "INSERT INTO events (user_id, at, kind, detail) SELECT ?1, ?2, 'account', 'Account opened' WHERE NOT EXISTS (SELECT 1 FROM events WHERE user_id = ?1 AND kind = 'account')",
      )
      .bind(id, at),
  ]);
  return (await find())!;
}

export async function listKeys(userId: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare(
      "SELECT id, name, prefix, scope, created_at, expires_at, last_used_at, revoked_at FROM api_keys WHERE user_id = ? ORDER BY created_at DESC LIMIT 200",
    )
    .bind(userId)
    .all<ApiKey>();
  return results;
}

export async function record(userId: string, kind: string, detail: string) {
  const { db } = await cloud();
  await db.prepare("INSERT INTO events (user_id, at, kind, detail) VALUES (?, ?, ?, ?)").bind(userId, now(), kind, detail).run();
}

export async function listEvents(userId: string, limit = 20) {
  const { db } = await cloud();
  const { results } = await db
    .prepare("SELECT id, at, kind, detail FROM events WHERE user_id = ? ORDER BY id DESC LIMIT ?")
    .bind(userId, limit)
    .all<{ id: number; at: string; kind: string; detail: string }>();
  return results;
}

export async function createKey(userId: string, name: string, scope: "full" | "read", days: number | null, budgetId: string | null = null) {
  const { db } = await cloud();
  const active = await db
    .prepare("SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)")
    .bind(userId, now())
    .first<{ n: number }>();
  if ((active?.n ?? 0) >= LIMITS.activeKeys) throw new Error(`You can have ${LIMITS.activeKeys} active keys. Revoke one first.`);

  const random = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const key = `bc_live_${random}`;
  const prefix = key.slice(0, 16);
  const expires = days ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
  await db
    .prepare("INSERT INTO api_keys (id, user_id, name, prefix, hash, scope, created_at, expires_at, budget_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), userId, name, prefix, await sha256(key), scope, now(), expires, budgetId)
    .run();
  await record(userId, "key.created", `Created key "${name}" (${prefix}…)`);
  return key;
}

export async function revokeKey(userId: string, id: string) {
  const { db } = await cloud();
  const row = await db
    .prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL RETURNING name, prefix")
    .bind(now(), id, userId)
    .first<{ name: string; prefix: string }>();
  if (row) await record(userId, "key.revoked", `Revoked key "${row.name}" (${row.prefix}…)`);
}

/** Issues a replacement and gives the old key 24 more hours. */
export async function rotateKey(userId: string, id: string) {
  const { db } = await cloud();
  const old = await db
    .prepare("SELECT name, prefix, scope, expires_at, budget_id FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL")
    .bind(id, userId)
    .first<{ name: string; prefix: string; scope: "full" | "read"; expires_at: string | null; budget_id: string | null }>();
  if (!old || (old.expires_at && old.expires_at <= now())) throw new Error("That key is no longer active.");
  const days = old.expires_at ? Math.max(1, Math.round((Date.parse(old.expires_at) - Date.now()) / 86_400_000)) : null;
  const key = await createKey(userId, old.name, old.scope, days, old.budget_id);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
  await db
    .prepare("UPDATE api_keys SET expires_at = CASE WHEN expires_at IS NULL OR expires_at > ?1 THEN ?1 ELSE expires_at END WHERE id = ?2 AND user_id = ?3")
    .bind(tomorrow, id, userId)
    .run();
  await record(userId, "key.rotated", `Rotated key "${old.name}"; ${old.prefix}… stops working within 24 hours`);
  return key;
}

export async function setSpendLimit(userId: string, micro: number | null) {
  const { db } = await cloud();
  await db.prepare("UPDATE users SET spend_limit_micro = ? WHERE id = ?").bind(micro, userId).run();
  await record(userId, "limit.changed", micro === null ? "Removed the monthly spend limit" : `Set the monthly spend limit to $${(micro / 1e6).toFixed(2)}`);
}

export type Day = { day: string; requests: number; errors: number; cost_micro: number };

/** One entry per day for the last `days` days, including empty ones. */
export async function dailyUsage(userId: string, days: number): Promise<Day[]> {
  const { db } = await cloud();
  const dates = Array.from({ length: days }, (_, i) => new Date(Date.now() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  const { results } = await db
    .prepare(
      "SELECT day, SUM(requests) AS requests, SUM(errors) AS errors, SUM(cost_micro) AS cost_micro FROM usage_daily WHERE user_id = ? AND day >= ? GROUP BY day",
    )
    .bind(userId, dates[0])
    .all<Day>();
  const byDay = new Map(results.map((r) => [r.day, r]));
  return dates.map((day) => byDay.get(day) ?? { day, requests: 0, errors: 0, cost_micro: 0 });
}

export async function usageBy(userId: string, days: number, group: "key" | "op") {
  const { db } = await cloud();
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  // Fixed statements: nothing from the request is put into the SQL text.
  const sql =
    group === "key"
      ? "SELECT COALESCE(k.name || ' (' || k.prefix || '…)', u.key_id) AS label, SUM(u.requests) AS requests, SUM(u.errors) AS errors, SUM(u.cost_micro) AS cost_micro FROM usage_daily u LEFT JOIN api_keys k ON k.id = u.key_id WHERE u.user_id = ? AND u.day >= ? GROUP BY u.key_id ORDER BY requests DESC"
      : "SELECT op AS label, SUM(requests) AS requests, SUM(errors) AS errors, SUM(cost_micro) AS cost_micro FROM usage_daily WHERE user_id = ? AND day >= ? GROUP BY op ORDER BY requests DESC";
  const { results } = await db.prepare(sql).bind(userId, since).all<{ label: string; requests: number; errors: number; cost_micro: number }>();
  return results;
}

export type LogRow = {
  input_tokens: number | null;
  output_tokens: number | null;
  id: number;
  at: string;
  method: string;
  op: string;
  namespace: string | null;
  status: number;
  ms: number;
  cost_micro: number;
  prefix: string | null;
};

export async function requestLog(userId: string, filter: { errors?: boolean; keyId?: string }) {
  const { db } = await cloud();
  const { results } = await db
    .prepare(
      "SELECT l.id, l.at, l.method, l.op, l.namespace, l.status, l.ms, l.cost_micro, l.input_tokens, l.output_tokens, k.prefix FROM request_log l LEFT JOIN api_keys k ON k.id = l.key_id WHERE l.user_id = ?1 AND (?2 = 0 OR l.status >= 400) AND (?3 = '' OR l.key_id = ?3) ORDER BY l.id DESC LIMIT 100",
    )
    .bind(userId, filter.errors ? 1 : 0, filter.keyId ?? "")
    .all<LogRow>();
  return results;
}

export async function ledger(userId: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare("SELECT id, created_at, amount_micro, kind, note FROM ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
    .bind(userId)
    .all<{ id: string; created_at: string; amount_micro: number; kind: string; note: string }>();
  return results;
}

/** Adds bought credit once, however often Stripe delivers the event. */
export async function addTopUp(userId: string, micro: number, ref: string) {
  const { db } = await cloud();
  const at = now();
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO ledger (id, user_id, created_at, amount_micro, kind, note, ref) SELECT ?, id, ?, ?, 'topup', 'Card top-up', ? FROM users WHERE id = ?",
      )
      .bind(crypto.randomUUID(), at, micro, ref, userId),
    db.prepare("UPDATE users SET balance_micro = balance_micro + ? WHERE id = ? AND changes() > 0").bind(micro, userId),
  ]);
}

export async function namespaces(userId: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare(
      "SELECT namespace, COUNT(DISTINCT key) AS keys, COUNT(*) AS versions, SUM(bytes) AS bytes, MAX(created_at) AS updated FROM memory WHERE user_id = ? GROUP BY namespace ORDER BY updated DESC LIMIT 200",
    )
    .bind(userId)
    .all<{ namespace: string; keys: number; versions: number; bytes: number; updated: string }>();
  return results;
}

export async function namespaceKeys(userId: string, namespace: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare(
      "SELECT key, MAX(version) AS version, MAX(created_at) AS updated FROM memory WHERE user_id = ? AND namespace = ? GROUP BY key ORDER BY updated DESC LIMIT 500",
    )
    .bind(userId, namespace)
    .all<{ key: string; version: number; updated: string }>();
  return results;
}

export async function keyVersions(userId: string, namespace: string, key: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare("SELECT version, value, created_at FROM memory WHERE user_id = ? AND namespace = ? AND key = ? ORDER BY version DESC LIMIT 50")
    .bind(userId, namespace, key)
    .all<{ version: number; value: string; created_at: string }>();
  return results;
}

export async function deleteNamespace(userId: string, namespace: string) {
  const { db } = await cloud();
  const res = await db.batch([
    db
      .prepare(
        "UPDATE users SET stored_bytes = MAX(0, stored_bytes - (SELECT COALESCE(SUM(bytes), 0) FROM memory WHERE user_id = ?1 AND namespace = ?2)) WHERE id = ?1",
      )
      .bind(userId, namespace),
    db.prepare("DELETE FROM memory WHERE user_id = ? AND namespace = ?").bind(userId, namespace),
  ]);
  if (res[1].meta.changes > 0) await record(userId, "memory.deleted", `Deleted namespace "${namespace}"`);
}
