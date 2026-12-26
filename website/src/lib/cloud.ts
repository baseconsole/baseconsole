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

export type Env = {
  DB?: Database;
  GATEWAY_KEY?: string;
  ALLOW_INSECURE_UPSTREAMS?: string;
  API_LIMIT?: { limit: (o: { key: string }) => Promise<{ success: boolean }> };
};

export function fromEnv(env: unknown, later: (work: Promise<unknown>) => void) {
  const e = env as Env;
  if (!e.DB) throw new Error("The DB binding is missing (see wrangler.toml)");
  return {
    db: e.DB,
    limiter: e.API_LIMIT,
    // Encrypts stored provider and server keys. Features that need it say so
    // plainly when it is missing.
    secret: e.GATEWAY_KEY,
    insecure: e.ALLOW_INSECURE_UPSTREAMS === "1",
    // Finishes bookkeeping after the response has been sent.
    later,
  };
}

export type Cloud = ReturnType<typeof fromEnv>;

/** The bindings, from inside Next (pages, actions and route handlers). */
export async function cloud() {
  const { env, ctx } = await getCloudflareContext({ async: true });
  return fromEnv(env, (work) => ctx.waitUntil(work));
}
