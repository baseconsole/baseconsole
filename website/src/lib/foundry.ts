// Foundry is a separate app with its own keys. A signed-in account can make
// one Foundry organisation here. The admin token that allows it stays on the
// server, and the new key goes to the person once and is not kept.
import { cloud } from "./cloud";
import { now, record } from "./console";

const API = () => process.env.FOUNDRY_API_URL || "https://foundry-control-api.fly.dev";
const STALE_MS = 2 * 60_000;

export const foundryOpen = () => Boolean(process.env.FOUNDRY_ADMIN_TOKEN);

export async function foundryOrg(userId: string) {
  const { db } = await cloud();
  return db
    .prepare("SELECT org_id, created_at FROM foundry_orgs WHERE user_id = ? AND org_id IS NOT NULL")
    .bind(userId)
    .first<{ org_id: string; created_at: string }>();
}

/** Makes the account's organisation and returns its first key, an admin key. */
export async function createFoundryOrg(userId: string) {
  const token = process.env.FOUNDRY_ADMIN_TOKEN;
  if (!token) throw new Error("Foundry keys are not open for self-service yet.");
  const { db } = await cloud();

  // Claim the account first, so that two clicks cannot make two organisations.
  // A claim left behind by a request that never finished is cleared.
  await db
    .prepare("DELETE FROM foundry_orgs WHERE user_id = ? AND org_id IS NULL AND created_at < ?")
    .bind(userId, new Date(Date.now() - STALE_MS).toISOString())
    .run();
  const claim = await db
    .prepare("INSERT OR IGNORE INTO foundry_orgs (user_id, created_at) VALUES (?, ?)")
    .bind(userId, now())
    .run();
  if (claim.meta.changes !== 1) throw new Error("This account already has a Foundry organisation.");

  let made: { org_id?: string; api_key?: string };
  try {
    const res = await fetch(`${API()}/v1/admin/orgs/bootstrap`, {
      method: "POST",
      headers: { "X-Admin-Token": token },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Foundry answered ${res.status}`);
    made = await res.json();
    if (!made.org_id || !made.api_key) throw new Error("Foundry sent no key");
  } catch (err) {
    console.error("foundry bootstrap:", err);
    await db.prepare("DELETE FROM foundry_orgs WHERE user_id = ? AND org_id IS NULL").bind(userId).run();
    throw new Error("Foundry could not make your key just now. Try again in a few minutes.");
  }

  await db.prepare("UPDATE foundry_orgs SET org_id = ? WHERE user_id = ?").bind(made.org_id, userId).run();
  await record(userId, "foundry.org", "Foundry organisation created");
  return made.api_key;
}
