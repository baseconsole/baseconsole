// Access to the Cloudflare bindings declared in wrangler.toml, typed with
// only the parts of D1 and rate limiting that this app uses.
import { getCloudflareContext } from "@opennextjs/cloudflare";

export type Statement = {
  bind: (...values: unknown[]) => Statement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
};

export type Database = {
  prepare: (sql: string) => Statement;
  batch: (statements: Statement[]) => Promise<{ meta: { changes: number } }[]>;
};

type Env = {
  DB?: Database;
  API_LIMIT?: { limit: (o: { key: string }) => Promise<{ success: boolean }> };
};

export async function cloud() {
  const { env, ctx } = await getCloudflareContext({ async: true });
  const e = env as unknown as Env;
  if (!e.DB) throw new Error("The DB binding is missing (see wrangler.toml)");
  return {
    db: e.DB,
    limiter: e.API_LIMIT,
    // Finishes bookkeeping after the response has been sent.
    later: (work: Promise<unknown>) => ctx.waitUntil(work),
  };
}
