import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ensureUser } from "@/lib/console";

/** The signed-in user's row. Every dashboard page and action starts here. */
export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return ensureUser(session.user.id, session.user.email ?? null, session.user.name ?? null);
}
