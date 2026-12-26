// Sign-in links sent by email: one use, fifteen minutes.
import { cloud } from "./cloud";
import { sha256 } from "./console";
import { consoleOrigin } from "./sign-in-options";

const MINUTES = 15;
// A narrow character set: the address is put into the HTML of the message.
const EMAIL = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}$/;

export const normalise = (value: unknown) => {
  const email = String(value ?? "").trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
};

export async function sendLoginLink(email: string, callbackUrl: string): Promise<"sent" | "wait" | "failed"> {
  const { db } = await cloud();
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();

  await db.prepare("DELETE FROM login_tokens WHERE expires_at <= ?").bind(iso(now)).run();
  // At most three live links for one address, so nobody's inbox can be filled.
  const live = await db
    .prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ?")
    .bind(email)
    .first<{ n: number }>();
  if ((live?.n ?? 0) >= 3) return "wait";

  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256(token);
  await db
    .prepare("INSERT INTO login_tokens (hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(hash, email, iso(now), iso(now + MINUTES * 60_000))
    .run();

  const link = new URL("/login/email", consoleOrigin());
  link.searchParams.set("token", token);
  link.searchParams.set("callbackUrl", callbackUrl);

  const res = await fetch(`${process.env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "BaseConsole <signin@baseconsole.dev>",
      to: [email],
      subject: "Your BaseConsole sign-in link",
      text: `Sign in to BaseConsole:\n${link}\n\nThe link works once and for ${MINUTES} minutes. If you did not ask for it, ignore this message.`,
      html: `<p><a href="${link.toString().replace(/&/g, "&amp;")}">Sign in to BaseConsole</a></p><p>The link works once and for ${MINUTES} minutes. If you did not ask for it, ignore this message.</p>`,
    }),
  }).catch(() => null);

  if (!res?.ok) {
    console.error("sign-in email failed:", res?.status ?? "no response");
    // A link that never arrived should not count towards the limit.
    await db.prepare("DELETE FROM login_tokens WHERE hash = ?").bind(hash).run();
    return "failed";
  }
  return "sent";
}

/** Who a link is for, without using it up. Mail scanners open links, so
 * only the button on the next page signs anyone in. */
export async function peekLoginLink(token: string) {
  const { db } = await cloud();
  const row = await db
    .prepare("SELECT email FROM login_tokens WHERE hash = ? AND expires_at > ?")
    .bind(await sha256(token), new Date().toISOString())
    .first<{ email: string }>();
  return row?.email ?? null;
}

export async function consumeLoginLink(token: string) {
  const { db } = await cloud();
  // Deleting and reading in one statement means a link cannot be used twice.
  const row = await db
    .prepare("DELETE FROM login_tokens WHERE hash = ? AND expires_at > ? RETURNING email")
    .bind(await sha256(token), new Date().toISOString())
    .first<{ email: string }>();
  return row?.email ?? null;
}
