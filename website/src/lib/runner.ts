// Sandboxes on the account holder's own BaseConsole server. The hosted API
// checks the hosted key, then passes sandbox and checkpoint calls on with the
// server key the account holder saved. Admin routes are never forwarded.
import { logStatements, Problem, readBody, reply, type Api } from "./api-common";
import { open } from "./secretbox";

const BODY_LIMIT = 1024 * 1024;
const TIMEOUT = 300_000;

export async function runner(api: Api): Promise<Response> {
  const { req, parts, key, db } = api;
  const op = `${parts[0] === "checkpoints" ? "checkpoint" : "sandbox"}.${req.method.toLowerCase()}`;
  let status = 500;
  let logged = false;
  const log = () => {
    if (logged) return;
    logged = true;
    api.later(
      db
        .batch(logStatements(api, { op, target: parts[1] ?? null, status, cost: 0 }))
        .catch((err) => console.error("runner bookkeeping:", err)),
    );
  };
  try {
    if (!["GET", "POST", "DELETE"].includes(req.method)) throw new Problem(404, "not found");
    if (parts.length > 5 || parts.some((p) => !p || p === "." || p === ".." || p.length > 200)) throw new Problem(404, "not found");
    if (key.scope === "read" && req.method !== "GET") throw new Problem(403, "this key is read-only");
    const server = await db
      .prepare("SELECT base_url, key_enc FROM runners WHERE user_id = ?")
      .bind(key.user_id)
      .first<{ base_url: string; key_enc: string }>();
    if (!server) {
      throw new Problem(501, "Sandboxes run on your own BaseConsole server: connect one in the console under Compute.");
    }
    if (!api.secret) throw new Problem(503, "sandbox forwarding is not configured on this service yet");
    const serverKey = await open(api.secret, server.key_enc, `${key.user_id}:runner`);
    const body = req.method === "POST" ? await readBody(req, BODY_LIMIT) : undefined;
    let res: Response;
    try {
      res = await fetch(`${server.base_url}/v1/${parts.map(encodeURIComponent).join("/")}`, {
        method: req.method,
        headers: { authorization: `Bearer ${serverKey}`, "content-type": "application/json" },
        body: body || undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (err) {
      console.error("runner:", err instanceof Error ? err.message : err);
      throw new Problem(502, "could not reach your server");
    }
    if (res.status === 401) throw new Problem(502, "your server refused the saved key");
    if (res.status >= 300 && res.status < 400) throw new Problem(502, "your server redirected the call; save its final address");
    status = res.status;
    log();
    return new Response(res.status === 204 ? null : res.body, {
      status: res.status,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" },
    });
  } catch (err) {
    status = err instanceof Problem ? err.status : 500;
    if (!(err instanceof Problem)) console.error("runner:", err);
    log();
    return reply({ error: err instanceof Problem ? err.message : "internal error" }, status);
  }
}
