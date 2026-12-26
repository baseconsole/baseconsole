// Model providers, prices, budgets and the sandbox server, as the console
// manages them. Every query is scoped by the signed-in user's id.
import { cloud } from "./cloud";
import { listKeys, month, now, record, type ApiKey } from "./console";
import { outboundUrl } from "./outbound";
import { LIMITS } from "./prices";
import { seal } from "./secretbox";

export type Provider = { id: string; slug: string; base_url: string; key_hint: string; created_at: string };
export type ModelPrice = { provider_id: string; slug: string; model: string; input_micro: number; output_micro: number };

export async function connectionsReady() {
  return Boolean((await cloud()).secret);
}

async function sealFor(plain: string, owner: string) {
  const { secret } = await cloud();
  if (!secret) throw new Error("Saving keys is not switched on for this service yet.");
  return seal(secret, plain, owner);
}

function cleanKey(key: string) {
  const value = key.trim();
  if (value.length < 8 || value.length > 400 || !/^[\x21-\x7e]+$/.test(value)) throw new Error("That does not look like an API key.");
  return value;
}

export async function listProviders(userId: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare("SELECT id, slug, base_url, key_hint, created_at FROM providers WHERE user_id = ? ORDER BY slug")
    .bind(userId)
    .all<Provider>();
  return results;
}

export async function addProvider(userId: string, slug: string, address: string, key: string) {
  const { db, insecure } = await cloud();
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(slug)) throw new Error("The short name takes lower-case letters, digits and dashes.");
  const base = outboundUrl(address, insecure);
  const value = cleanKey(key);
  const existing = await listProviders(userId);
  if (existing.length >= LIMITS.providers) throw new Error(`You can connect ${LIMITS.providers} providers.`);
  if (existing.some((p) => p.slug === slug)) throw new Error("You already have a provider with that short name.");
  const id = crypto.randomUUID();
  await db
    .prepare("INSERT INTO providers (id, user_id, slug, base_url, key_enc, key_hint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, userId, slug, base, await sealFor(value, `${userId}:${id}`), value.slice(-4), now())
    .run();
  await record(userId, "provider.added", `Connected provider "${slug}" (${new URL(base).host})`);
}

export async function removeProvider(userId: string, id: string) {
  const { db } = await cloud();
  const row = await db.prepare("DELETE FROM providers WHERE id = ? AND user_id = ? RETURNING slug").bind(id, userId).first<{ slug: string }>();
  if (!row) return;
  await db.prepare("DELETE FROM model_prices WHERE provider_id = ? AND user_id = ?").bind(id, userId).run();
  await record(userId, "provider.removed", `Removed provider "${row.slug}" and its stored key`);
}

export async function listPrices(userId: string) {
  const { db } = await cloud();
  const { results } = await db
    .prepare(
      "SELECT m.provider_id, p.slug, m.model, m.input_micro, m.output_micro FROM model_prices m JOIN providers p ON p.id = m.provider_id WHERE m.user_id = ? ORDER BY p.slug, m.model",
    )
    .bind(userId)
    .all<ModelPrice>();
  return results;
}

/** Prices are dollars per million tokens. An empty model name means "any". */
export async function setPrice(userId: string, providerId: string, model: string, input: number, output: number) {
  const { db } = await cloud();
  const name = model.trim() || "*";
  if (name.length > LIMITS.nameLength) throw new Error("Model name too long.");
  for (const n of [input, output]) if (!Number.isFinite(n) || n < 0 || n > 100_000) throw new Error("Enter both prices in dollars per million tokens.");
  const provider = await db.prepare("SELECT slug FROM providers WHERE id = ? AND user_id = ?").bind(providerId, userId).first<{ slug: string }>();
  if (!provider) throw new Error("Choose one of your providers.");
  const count = await db.prepare("SELECT COUNT(*) AS n FROM model_prices WHERE provider_id = ? AND model <> ?").bind(providerId, name).first<{ n: number }>();
  if ((count?.n ?? 0) >= LIMITS.pricesPerProvider) throw new Error("Too many prices for this provider.");
  await db
    .prepare(
      `INSERT INTO model_prices (user_id, provider_id, model, input_micro, output_micro) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (provider_id, model) DO UPDATE SET input_micro = excluded.input_micro, output_micro = excluded.output_micro`,
    )
    .bind(userId, providerId, name, Math.round(input * 1_000_000), Math.round(output * 1_000_000))
    .run();
  await record(userId, "price.changed", `Set the price of ${provider.slug}/${name}`);
}

export async function removePrice(userId: string, providerId: string, model: string) {
  const { db } = await cloud();
  await db.prepare("DELETE FROM model_prices WHERE provider_id = ? AND model = ? AND user_id = ?").bind(providerId, model, userId).run();
}

export type KeyBudget = ApiKey & {
  token_limit: number | null;
  cost_limit_micro: number | null;
  models: string;
  tokens_used: number;
  cost_used_micro: number;
  budgeted: boolean;
};

type BudgetRow = { key_id: string; token_limit: number | null; cost_limit_micro: number | null; models: string; month: string; tokens_used: number; cost_used_micro: number };

/** Live keys, each with its budget and what it has used this month. */
export async function listBudgets(userId: string): Promise<KeyBudget[]> {
  const { db } = await cloud();
  const keys = (await listKeys(userId)).filter((k) => !k.revoked_at && !(k.expires_at && k.expires_at <= now()));
  const { results } = await db
    .prepare(
      "SELECT k.id AS key_id, b.token_limit, b.cost_limit_micro, b.models, b.month, b.tokens_used, b.cost_used_micro FROM api_keys k JOIN budgets b ON b.id = k.budget_id AND b.user_id = k.user_id WHERE k.user_id = ?",
    )
    .bind(userId)
    .all<BudgetRow>();
  const byKey = new Map(results.map((r) => [r.key_id, r]));
  return keys.map((k) => {
    const b = byKey.get(k.id);
    const current = b?.month === month();
    return {
      ...k,
      budgeted: Boolean(b),
      token_limit: b?.token_limit ?? null,
      cost_limit_micro: b?.cost_limit_micro ?? null,
      models: b?.models ?? "",
      tokens_used: current ? b!.tokens_used : 0,
      cost_used_micro: current ? b!.cost_used_micro : 0,
    };
  });
}

/** Sets what a key may spend and which models it may call. All empty removes it. */
export async function setBudget(userId: string, keyId: string, tokens: number | null, dollars: number | null, models: string) {
  const { db } = await cloud();
  if (tokens !== null && (!Number.isInteger(tokens) || tokens < 0 || tokens > 1e12)) throw new Error("The token limit must be a whole number.");
  if (dollars !== null && (!Number.isFinite(dollars) || dollars < 0 || dollars > 1_000_000)) throw new Error("The dollar limit is not a valid amount.");
  const list = models
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 50)
    .join("\n")
    .slice(0, 4000);
  const key = await db
    .prepare("SELECT name, prefix, budget_id FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL")
    .bind(keyId, userId)
    .first<{ name: string; prefix: string; budget_id: string | null }>();
  if (!key) throw new Error("Choose one of your active keys.");
  const cost = dollars === null ? null : Math.round(dollars * 1_000_000);
  if (tokens === null && cost === null && !list) {
    // Unlinks every key sharing the budget (a key and its rotation).
    if (key.budget_id) {
      await db.batch([
        db.prepare("UPDATE api_keys SET budget_id = NULL WHERE budget_id = ? AND user_id = ?").bind(key.budget_id, userId),
        db.prepare("DELETE FROM budgets WHERE id = ? AND user_id = ?").bind(key.budget_id, userId),
      ]);
      await record(userId, "budget.removed", `Removed the budget on key "${key.name}" (${key.prefix}…)`);
    }
    return;
  }
  if (key.budget_id) {
    await db
      .prepare("UPDATE budgets SET token_limit = ?, cost_limit_micro = ?, models = ? WHERE id = ? AND user_id = ?")
      .bind(tokens, cost, list, key.budget_id, userId)
      .run();
  } else {
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare("INSERT INTO budgets (id, user_id, token_limit, cost_limit_micro, models) VALUES (?, ?, ?, ?, ?)").bind(id, userId, tokens, cost, list),
      db.prepare("UPDATE api_keys SET budget_id = ? WHERE id = ? AND user_id = ?").bind(id, keyId, userId),
    ]);
  }
  await record(userId, "budget.changed", `Set the budget on key "${key.name}" (${key.prefix}…)`);
}

export type Runner = { base_url: string; key_hint: string; created_at: string };

export async function getRunner(userId: string) {
  const { db } = await cloud();
  return db.prepare("SELECT base_url, key_hint, created_at FROM runners WHERE user_id = ?").bind(userId).first<Runner>();
}

export async function setRunner(userId: string, address: string, key: string) {
  const { db, insecure } = await cloud();
  const base = outboundUrl(address, insecure);
  const value = cleanKey(key);
  await db
    .prepare(
      `INSERT INTO runners (user_id, base_url, key_enc, key_hint, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET base_url = excluded.base_url, key_enc = excluded.key_enc, key_hint = excluded.key_hint, created_at = excluded.created_at`,
    )
    .bind(userId, base, await sealFor(value, `${userId}:runner`), value.slice(-4), now())
    .run();
  await record(userId, "server.connected", `Connected sandbox server ${new URL(base).host}`);
}

export async function removeRunner(userId: string) {
  const { db } = await cloud();
  const res = await db.prepare("DELETE FROM runners WHERE user_id = ?").bind(userId).run();
  if (res.meta.changes > 0) await record(userId, "server.removed", "Disconnected the sandbox server and removed its stored key");
}

export type ModelUsage = { label: string; requests: number; errors: number; input_tokens: number; output_tokens: number; cost_micro: number; estimated: number };

export async function modelUsage(userId: string, days: number) {
  const { db } = await cloud();
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const { results } = await db
    .prepare(
      "SELECT model AS label, SUM(requests) AS requests, SUM(errors) AS errors, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens, SUM(cost_micro) AS cost_micro, SUM(estimated) AS estimated FROM gateway_usage WHERE user_id = ? AND day >= ? GROUP BY model ORDER BY requests DESC LIMIT 100",
    )
    .bind(userId, since)
    .all<ModelUsage>();
  return results;
}

/** Every day's usage by key and operation or model, for download. */
export async function usageExport(userId: string, days: number) {
  const { db } = await cloud();
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const [calls, models] = await Promise.all([
    db
      .prepare(
        "SELECT u.day, k.name, k.prefix, u.op, u.requests, u.errors, u.cost_micro FROM usage_daily u LEFT JOIN api_keys k ON k.id = u.key_id WHERE u.user_id = ? AND u.day >= ? ORDER BY u.day, k.name, u.op LIMIT 20000",
      )
      .bind(userId, since)
      .all<{ day: string; name: string | null; prefix: string | null; op: string; requests: number; errors: number; cost_micro: number }>(),
    db
      .prepare(
        "SELECT u.day, k.name, k.prefix, u.model, u.requests, u.errors, u.input_tokens, u.output_tokens, u.cost_micro FROM gateway_usage u LEFT JOIN api_keys k ON k.id = u.key_id WHERE u.user_id = ? AND u.day >= ? ORDER BY u.day, k.name, u.model LIMIT 20000",
      )
      .bind(userId, since)
      .all<{ day: string; name: string | null; prefix: string | null; model: string; requests: number; errors: number; input_tokens: number; output_tokens: number; cost_micro: number }>(),
  ]);
  return { calls: calls.results, models: models.results };
}
