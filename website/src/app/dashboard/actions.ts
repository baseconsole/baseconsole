"use server";

import { revalidatePath } from "next/cache";
import { createKey, deleteNamespace, revokeKey, rotateKey, setSpendLimit } from "@/lib/console";
import { requireUser } from "@/lib/session";

// Every action finds the user from the session; ids from the form are only
// ever matched against that user's own rows.

export type KeyResult = { key?: string; error?: string };

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function createKeyAction(_: KeyResult, form: FormData): Promise<KeyResult> {
  const user = await requireUser();
  const name = field(form, "name").slice(0, 60);
  if (!name) return { error: "Give the key a name." };
  const scope = field(form, "scope") === "read" ? "read" : "full";
  const days = { "30": 30, "90": 90, "365": 365 }[field(form, "expiry")] ?? null;
  try {
    const key = await createKey(user.id, name, scope, days);
    revalidatePath("/dashboard", "layout");
    return { key };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not create the key." };
  }
}

export async function rotateKeyAction(_: KeyResult, form: FormData): Promise<KeyResult> {
  const user = await requireUser();
  try {
    const key = await rotateKey(user.id, field(form, "id"));
    revalidatePath("/dashboard", "layout");
    return { key };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not rotate the key." };
  }
}

export async function revokeKeyAction(form: FormData) {
  const user = await requireUser();
  await revokeKey(user.id, field(form, "id"));
  revalidatePath("/dashboard", "layout");
}

export async function setSpendLimitAction(form: FormData) {
  const user = await requireUser();
  const raw = field(form, "limit");
  const dollars = Number(raw);
  if (raw !== "" && (!Number.isFinite(dollars) || dollars < 0 || dollars > 1_000_000)) return;
  await setSpendLimit(user.id, raw === "" ? null : Math.round(dollars * 1_000_000));
  revalidatePath("/dashboard", "layout");
}

export async function deleteNamespaceAction(form: FormData) {
  const user = await requireUser();
  // Not trimmed: the name has to match exactly.
  await deleteNamespace(user.id, String(form.get("namespace") ?? ""));
  revalidatePath("/dashboard", "layout");
}
