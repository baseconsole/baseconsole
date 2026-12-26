// The signed-in user's usage as CSV.
import { auth } from "@/lib/auth";
import { usageExport } from "@/lib/connections";
import { csv } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: "sign in first" }, { status: 401 });
  const kind = new URL(req.url).searchParams.get("kind") === "models" ? "models" : "calls";
  const data = await usageExport(userId, 90);
  const body =
    kind === "models"
      ? csv(
          ["day", "key_name", "key_prefix", "model", "requests", "errors", "input_tokens", "output_tokens", "estimated_provider_cost_usd"],
          data.models.map((r) => [r.day, r.name, r.prefix, r.model, r.requests, r.errors, r.input_tokens, r.output_tokens, r.cost_micro / 1e6]),
        )
      : csv(
          ["day", "key_name", "key_prefix", "operation", "requests", "errors", "charged_usd"],
          data.calls.map((r) => [r.day, r.name, r.prefix, r.op, r.requests, r.errors, r.cost_micro / 1e6]),
        );
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="baseconsole-${kind}.csv"`,
      "cache-control": "no-store",
    },
  });
}
