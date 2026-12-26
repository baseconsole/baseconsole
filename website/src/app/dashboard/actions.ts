"use server";

import { revalidatePath } from "next/cache";
import { addProvider, removePrice, removeProvider, removeRunner, setBudget, setPrice, setRunner } from "@/lib/connections";
import { createKey, deleteNamespace, listKeys, namespaces, revokeKey, rotateKey, setSpendLimit } from "@/lib/console";
import { listProviders } from "@/lib/connections";
import { createFoundryOrg } from "@/lib/foundry";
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

export async function createFoundryKeyAction(): Promise<KeyResult> {
  const user = await requireUser();
  try {
    const key = await createFoundryOrg(user.id);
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

export type FormResult = { error?: string; done?: string };

/** Runs a change and reports its plain-language error to the form. */
async function attempt(done: string, work: (userId: string) => Promise<unknown>): Promise<FormResult> {
  const user = await requireUser();
  try {
    await work(user.id);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "That did not work." };
  }
  revalidatePath("/dashboard", "layout");
  return { done };
}

const amount = (form: FormData, name: string) => {
  const raw = field(form, name);
  return raw === "" ? null : Number(raw);
};

export async function addProviderAction(_: FormResult, form: FormData) {
  return attempt("Provider connected.", (id) =>
    addProvider(id, field(form, "slug").toLowerCase(), field(form, "url"), field(form, "key")),
  );
}

export async function removeProviderAction(form: FormData) {
  const user = await requireUser();
  await removeProvider(user.id, field(form, "id"));
  revalidatePath("/dashboard", "layout");
}

export async function setPriceAction(_: FormResult, form: FormData) {
  return attempt("Price saved.", (id) =>
    setPrice(id, field(form, "provider"), field(form, "model"), amount(form, "input") ?? NaN, amount(form, "output") ?? NaN),
  );
}

export async function removePriceAction(form: FormData) {
  const user = await requireUser();
  await removePrice(user.id, field(form, "provider"), field(form, "model"));
  revalidatePath("/dashboard", "layout");
}

export async function setBudgetAction(_: FormResult, form: FormData) {
  return attempt("Budget saved.", (id) =>
    setBudget(id, field(form, "key"), amount(form, "tokens"), amount(form, "dollars"), field(form, "models")),
  );
}

export async function setRunnerAction(_: FormResult, form: FormData) {
  return attempt("Server connected.", (id) => setRunner(id, field(form, "url"), field(form, "key")));
}

export async function removeRunnerAction() {
  const user = await requireUser();
  await removeRunner(user.id);
  revalidatePath("/dashboard", "layout");
}

/** The signed-in user's own things, so that search can find them by name. */
export async function accountCommands() {
  const user = await requireUser();
  const [keys, providers, spaces] = await Promise.all([listKeys(user.id), listProviders(user.id), namespaces(user.id)]);
  return [
    ...keys.filter((k) => !k.revoked_at).map((k) => ({ label: k.name, group: "Your API key", href: "/dashboard/api-keys", words: k.prefix })),
    ...providers.map((p) => ({ label: p.slug, group: "Your provider", href: "/dashboard/providers", words: p.base_url })),
    ...spaces.map((n) => ({
      label: n.namespace,
      group: "Your memory",
      href: `/dashboard/memory?ns=${encodeURIComponent(n.namespace)}`,
    })),
  ];
}
