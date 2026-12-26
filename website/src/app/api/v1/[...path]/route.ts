// Used by `next dev`. In the deployed Worker, worker.ts answers /api/v1/
// before Next sees it.
import { cloud } from "@/lib/cloud";
import { handle } from "@/lib/hosted-api";

export const dynamic = "force-dynamic";

const route = async (req: Request) => handle(req, await cloud());

export { route as GET, route as PUT, route as POST, route as DELETE };
