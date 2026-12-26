// The model gateway: OpenAI-compatible routes that forward to a provider the
// account holder connected with their own key.
//
//   GET  /api/v1/models
//   POST /api/v1/chat/completions   (streaming or not)
//   POST /api/v1/embeddings
//
// A model is named "provider/model". Each call on a budgeted key first sets
// aside its largest possible size in one statement, so calls running side by
// side cannot all slip under the limit, and settles to the real figure when
// the provider reports it. Prompts and replies are never stored.
import { logStatements, Problem, readBody, reply, type Api } from "./api-common";
import { month, now } from "./console";
import { LIMITS } from "./prices";
import { open } from "./secretbox";

type Provider = { id: string; slug: string; base_url: string; key_enc: string };
type Price = { input_micro: number; output_micro: number };
type Budget = { id: string; token_limit: number | null; cost_limit_micro: number | null; models: string };
type Usage = { prompt_tokens?: number; completion_tokens?: number };
type Tokens = { input: number; output: number; estimated: boolean };

const HEADER_TIMEOUT = 120_000;

export const costOf = (price: Price | null, input: number, output: number) =>
  price ? Math.ceil((input * price.input_micro + output * price.output_micro) / 1_000_000) : 0;

export const modelAllowed = (list: string, model: string) => {
  const rules = list.split("\n").map((r) => r.trim()).filter(Boolean);
  return rules.length === 0 || rules.some((r) => (r.endsWith("*") ? model.startsWith(r.slice(0, -1)) : r === model));
};

/** About four characters to a token. Used only until the provider reports. */
const roughTokens = (chars: number) => Math.ceil(chars / 4);

/** Text length of a request, counting an inline image as a flat 1,000 tokens. */
function inputChars(value: unknown): number {
  if (typeof value === "string") return value.startsWith("data:") ? 4000 : value.length;
  if (Array.isArray(value)) return value.reduce<number>((n, v) => n + inputChars(v), 0);
  if (value && typeof value === "object") return Object.values(value).reduce<number>((n, v) => n + inputChars(v), 0);
  return 1;
}

const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null);

async function providers(api: Api) {
  const { results } = await api.db
    .prepare("SELECT id, slug, base_url, key_enc FROM providers WHERE user_id = ? ORDER BY slug")
    .bind(api.key.user_id)
    .all<Provider>();
  return results;
}

async function upstreamKey(api: Api, p: Provider) {
  if (!api.secret) throw new Problem(503, "the model gateway is not configured on this service yet");
  return open(api.secret, p.key_enc, `${api.key.user_id}:${p.id}`);
}

async function listModels(api: Api) {
  const budget = await budgetFor(api);
  const lists = await Promise.all(
    (await providers(api)).map(async (p) => {
      try {
        const res = await fetch(`${p.base_url}/models`, {
          headers: { authorization: `Bearer ${await upstreamKey(api, p)}` },
          redirect: "manual",
          signal: AbortSignal.timeout(10_000),
        });
        const body = (await res.json()) as { data?: { id?: unknown }[] };
        return (body.data ?? [])
          .filter((m) => typeof m.id === "string")
          .slice(0, 1000)
          .map((m) => ({ id: `${p.slug}/${m.id as string}`, object: "model", owned_by: p.slug }));
      } catch (err) {
        console.error("gateway models:", p.slug, err instanceof Error ? err.message : err);
        return [];
      }
    }),
  );
  return reply({ object: "list", data: lists.flat().filter((m) => !budget || modelAllowed(budget.models, m.id)) });
}

async function budgetFor(api: Api) {
  if (!api.key.budget_id) return null;
  return api.db
    .prepare("SELECT id, token_limit, cost_limit_micro, models FROM budgets WHERE id = ? AND user_id = ?")
    .bind(api.key.budget_id, api.key.user_id)
    .first<Budget>();
}

/** Takes the reservation if it fits under both limits this month. */
async function reserve(api: Api, b: Budget, tokens: number, cost: number) {
  const row = await api.db
    .prepare(
      `UPDATE budgets SET
         tokens_used = CASE WHEN month = ?1 THEN tokens_used ELSE 0 END + ?2,
         cost_used_micro = CASE WHEN month = ?1 THEN cost_used_micro ELSE 0 END + ?3,
         month = ?1
       WHERE id = ?4
         AND (token_limit IS NULL OR CASE WHEN month = ?1 THEN tokens_used ELSE 0 END + ?2 <= token_limit)
         AND (cost_limit_micro IS NULL OR CASE WHEN month = ?1 THEN cost_used_micro ELSE 0 END + ?3 <= cost_limit_micro)
       RETURNING id`,
    )
    .bind(month(), tokens, cost, b.id)
    .first();
  if (!row) throw new Problem(402, "this key's monthly budget does not cover the call; raise it in the console under Budgets");
}

/** Replaces the reservation with what was used (nothing, for a failed call). */
function settle(api: Api, b: Budget, reserved: { month: string; tokens: number; cost: number }, tokens: number, cost: number) {
  return api.db
    .prepare("UPDATE budgets SET tokens_used = MAX(0, tokens_used + ?1), cost_used_micro = MAX(0, cost_used_micro + ?2) WHERE id = ?3 AND month = ?4")
    .bind(tokens - reserved.tokens, cost - reserved.cost, b.id, reserved.month);
}

/** What a refused call leaves behind, so it can still be seen in the logs. */
type Trace = { model: string | null; logged: boolean };

async function forward(api: Api, op: "chat" | "embeddings", trace: Trace) {
  if (api.key.scope === "read") throw new Problem(403, "this key is read-only");

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(await readBody(api.req, LIMITS.gatewayBodyBytes));
  } catch (err) {
    if (err instanceof Problem) throw err;
    throw new Problem(400, "body must be JSON");
  }
  if (typeof body !== "object" || body === null || typeof body.model !== "string") throw new Problem(400, 'body must name a "model"');
  const name = body.model;
  if (name.length > LIMITS.nameLength) throw new Problem(400, "model name too long");
  trace.model = name;
  const slash = name.indexOf("/");
  const slug = name.slice(0, Math.max(0, slash));
  const model = name.slice(slash + 1);
  const provider = slash > 0 && model ? (await providers(api)).find((p) => p.slug === slug) : undefined;
  if (!provider) throw new Problem(404, 'unknown provider: name the model as "provider/model", using a provider added in the console');

  const [budget, price] = await Promise.all([
    budgetFor(api),
    api.db
      .prepare("SELECT input_micro, output_micro FROM model_prices WHERE provider_id = ?1 AND model IN (?2, '*') ORDER BY model = '*' LIMIT 1")
      .bind(provider.id, model)
      .first<Price>(),
  ]);
  // A key pointing at a budget that no longer exists is refused, not freed.
  if (api.key.budget_id && !budget) throw new Problem(402, "this key's budget is missing; set it again in the console under Budgets");
  if (budget && !modelAllowed(budget.models, name)) throw new Problem(403, "this key may not use that model");
  if (budget?.cost_limit_micro != null && !price) {
    throw new Problem(403, "this key has a dollar budget and the model has no price; add one in the console under Providers");
  }

  const upstream: Record<string, unknown> = { ...body, model };
  const streaming = op === "chat" && body.stream === true;
  const wantsUsage = (body.stream_options as { include_usage?: unknown } | undefined)?.include_usage === true;
  if (streaming) upstream.stream_options = { ...(body.stream_options as object | undefined), include_usage: true };

  const estimatedInput = roughTokens(inputChars(op === "chat" ? [body.messages, body.tools ?? []] : body.input));
  let reserved: { month: string; tokens: number; cost: number } | null = null;
  if (budget && (budget.token_limit !== null || budget.cost_limit_micro !== null)) {
    let maxOutput = 0;
    if (op === "chat") {
      const asked = whole(body.max_completion_tokens) ?? whole(body.max_tokens);
      if (asked === null) upstream.max_completion_tokens = LIMITS.defaultMaxOutput;
      maxOutput = (asked ?? LIMITS.defaultMaxOutput) * (whole(body.n) ?? 1);
    }
    reserved = { month: month(), tokens: estimatedInput + maxOutput, cost: costOf(price, estimatedInput, maxOutput) };
    await reserve(api, budget, reserved.tokens, reserved.cost);
  }

  /** Writes the usage, settles the budget and logs the call, once. */
  let done = false;
  const finish = (status: number, t: Tokens | null) => {
    if (done) return Promise.resolve();
    done = true;
    trace.logged = true;
    const input = t?.input ?? 0;
    const output = t?.output ?? 0;
    const cost = costOf(price, input, output);
    const statements = logStatements(api, { op, target: name, status, cost: 0, inputTokens: input, outputTokens: output });
    statements.push(
      api.db
        .prepare(
          `INSERT INTO gateway_usage (user_id, day, key_id, model, requests, errors, input_tokens, output_tokens, cost_micro, estimated)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, day, key_id, model) DO UPDATE SET requests = requests + 1, errors = errors + excluded.errors,
             input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens,
             cost_micro = cost_micro + excluded.cost_micro, estimated = estimated + excluded.estimated`,
        )
        .bind(api.key.user_id, now().slice(0, 10), api.key.id, name, status >= 400 ? 1 : 0, input, output, cost, t?.estimated ? 1 : 0),
    );
    if (budget && reserved) statements.push(settle(api, budget, reserved, input + output, cost));
    return api.db.batch(statements).then(
      () => undefined,
      (err) => console.error("gateway bookkeeping:", err),
    );
  };

  let res: Response;
  try {
    const secretKey = await upstreamKey(api, provider);
    // Gives up if the provider sends no response; a long stream is not cut off.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), HEADER_TIMEOUT);
    try {
      // The caller going away also stops the provider.
      res = await fetch(`${provider.base_url}/${op === "chat" ? "chat/completions" : "embeddings"}`, {
        method: "POST",
        headers: { authorization: `Bearer ${secretKey}`, "content-type": "application/json" },
        body: JSON.stringify(upstream),
        redirect: "manual",
        signal: AbortSignal.any([abort.signal, api.req.signal]),
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const text = (await res.text()).slice(0, 500).replaceAll(secretKey, "[key]");
      // 401 from here would look like a bad BaseConsole key.
      const status = res.status === 401 || res.status === 403 || res.status < 400 ? 502 : res.status;
      api.later(finish(status, null));
      return reply({ error: `provider "${slug}" answered ${res.status}`, detail: text }, status);
    }
  } catch (err) {
    console.error("gateway upstream:", slug, err instanceof Error ? err.message : err);
    const status = err instanceof Problem ? err.status : 502;
    api.later(finish(status, null));
    throw err instanceof Problem ? err : new Problem(502, `could not reach provider "${slug}"`);
  }

  const measured = (usage: Usage | null | undefined, outputChars: number): Tokens =>
    usage && typeof usage.prompt_tokens === "number"
      ? { input: whole(usage.prompt_tokens) ?? 0, output: whole(usage.completion_tokens) ?? 0, estimated: false }
      : { input: estimatedInput, output: roughTokens(outputChars), estimated: true };

  const type = res.headers.get("content-type") ?? "application/json";
  if (!streaming || !res.body || !type.includes("text/event-stream")) {
    const text = await res.text();
    let usage: Usage | undefined;
    try {
      usage = (JSON.parse(text) as { usage?: Usage }).usage;
    } catch {
      // Not JSON: passed on as it is, and counted by size.
    }
    api.later(finish(200, measured(usage, text.length)));
    return new Response(text, { status: 200, headers: { "content-type": type, "cache-control": "no-store" } });
  }

  // Streaming: pass lines on as they arrive, reading usage on the way.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let chars = 0;
  let usage: Usage | null = null;
  let cancelled = false;
  let settled: () => void = () => {};
  api.later(new Promise<void>((resolve) => (settled = resolve)));
  const close = (status: number) => finish(status, measured(usage, chars)).finally(settled);

  /** Returns false for a line the caller should not see. */
  const inspect = (line: string) => {
    if (!line.startsWith("data:")) return true;
    try {
      const chunk = JSON.parse(line.slice(5)) as { usage?: Usage; choices?: { delta?: Record<string, unknown> }[] };
      if (chunk.usage) usage = chunk.usage;
      for (const choice of chunk.choices ?? []) {
        const d = choice.delta ?? {};
        for (const field of [d.content, d.reasoning_content, d.tool_calls]) {
          if (field) chars += typeof field === "string" ? field.length : JSON.stringify(field).length;
        }
      }
      // We asked for the usage chunk; hide it if the caller did not.
      return !(chunk.usage && !wantsUsage && (chunk.choices?.length ?? 0) === 0);
    } catch {
      return true; // "[DONE]" and anything else
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        for (;;) {
          const { done: ended, value } = await reader.read();
          if (cancelled) return;
          buffer += ended ? decoder.decode() : decoder.decode(value, { stream: true });
          if (buffer.length > 1_000_000) throw new Error("line too long");
          const lines = buffer.split("\n");
          buffer = ended ? "" : lines.pop()!;
          const out = lines.filter(inspect).join("\n") + (!ended && lines.length ? "\n" : "");
          if (out) controller.enqueue(encoder.encode(out));
          if (ended) {
            controller.close();
            await close(200);
          }
          if (ended || out) return;
        }
      } catch (err) {
        if (cancelled) return;
        console.error("gateway stream:", slug, err instanceof Error ? err.message : err);
        controller.error(err);
        await close(502);
      }
    },
    async cancel() {
      // The caller hung up: stop the provider and count what was produced.
      cancelled = true;
      await reader.cancel().catch(() => {});
      await close(499);
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": type, "cache-control": "no-store" } });
}

export async function gateway(api: Api): Promise<Response> {
  const path = api.parts.join("/");
  const op = path === "chat/completions" ? "chat" : path === "embeddings" ? "embeddings" : null;
  const trace: Trace = { model: null, logged: false };
  try {
    if (api.req.method === "GET" && path === "models") return await listModels(api);
    if (api.req.method === "POST" && op) return await forward(api, op, trace);
    return reply({ error: "not found" }, 404);
  } catch (err) {
    const status = err instanceof Problem ? err.status : 500;
    if (!(err instanceof Problem)) console.error("gateway:", err);
    // A call refused here (budget, model, size) shows up in the logs too.
    if (op && !trace.logged) {
      api.later(
        api.db
          .batch(logStatements(api, { op, target: trace.model, status, cost: 0 }))
          .catch((e) => console.error("gateway bookkeeping:", e)),
      );
    }
    return reply({ error: err instanceof Problem ? err.message : "internal error" }, status);
  }
}
