"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { normalise, sendLoginLink } from "@/lib/login-links";
import { signInOptions } from "@/lib/sign-in-options";

/** Only ever send people back to a page on this site. */
function local(value: unknown) {
  const path = String(value ?? "");
  return /^\/(?![/\\])/.test(path) ? path : "/dashboard";
}

export async function providerSignIn(formData: FormData) {
  const provider = formData.get("provider") === "google" && signInOptions().google ? "google" : "github";
  await signIn(provider, { redirectTo: local(formData.get("callbackUrl")) });
}

async function tooMany() {
  const { env } = await getCloudflareContext({ async: true });
  const limiter = (env as { WAITLIST_LIMIT?: { limit: (o: { key: string }) => Promise<{ success: boolean }> } })
    .WAITLIST_LIMIT;
  if (!limiter) return false;
  const ip = (await headers()).get("cf-connecting-ip") ?? "unknown";
  return !(await limiter.limit({ key: `signin:${ip}` })).success;
}

export async function emailSignIn(formData: FormData) {
  const callbackUrl = local(formData.get("callbackUrl"));
  const back = (status: string) => `/login?${new URLSearchParams({ status, callbackUrl })}`;
  if (!signInOptions().email) redirect("/login");
  const email = normalise(formData.get("email"));
  if (!email) redirect(back("address"));
  if (await tooMany()) redirect(back("wait"));
  redirect(back(await sendLoginLink(email, callbackUrl)));
}

export async function confirmEmail(formData: FormData) {
  try {
    await signIn("email", { token: String(formData.get("token") ?? ""), redirectTo: local(formData.get("callbackUrl")) });
  } catch (err) {
    // A used or expired link. Anything else, including the redirect after
    // success, is passed on.
    if (err instanceof AuthError) redirect("/login?status=expired");
    throw err;
  }
}
