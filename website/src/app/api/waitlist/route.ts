import { NextResponse } from "next/server";

// Signing in doesn't actually work yet (no GitHub OAuth App has been
// created - see website/README.md), so right now a waitlist is the only
// honest primary call-to-action the homepage can offer. This route takes
// an email, validates it loosely, stores it, and emails a notification.
//
// Storage:
//   - In production (deployed to Cloudflare Workers via OpenNext), it
//     writes to a Workers KV namespace bound as WAITLIST_KV. That
//     namespace does not exist yet - create it yourself and add the
//     binding to wrangler.toml (see the comment there) before this path
//     does anything in production.
//   - In local dev (`next dev`, no Cloudflare runtime), getCloudflareContext
//     throws, so this falls back to appending a line to waitlist-dev.jsonl
//     at the repo root - gitignored, local-only, good enough to confirm
//     the form round-trips before you touch Cloudflare at all.
//
// Email notification (to WAITLIST_NOTIFY_EMAIL, see below):
//   - Sent via Resend's plain HTTP API (one fetch call, no SDK dependency
//     needed - works identically on Cloudflare Workers and in local dev).
//   - Needs a RESEND_API_KEY (sign up at resend.com, free tier). Until
//     that's set, this step is skipped entirely and only logged - it
//     never blocks or fails the waitlist signup itself, since storing
//     the lead matters more than notifying about it.
//   - Sends from waitlist@baseconsole.dev, now that baseconsole.dev's
//     DKIM and SPF records are verified in Resend (see the domain's
//     DNS records in the Resend dashboard). A verified sending domain
//     can email any recipient, unlike the onboarding@resend.dev sandbox
//     sender this used before verification, which could only reach the
//     Resend account's own address.
//
// This is deliberately not wired to a real mailing list / CRM (Mailchimp,
// Resend audiences, etc.) - that's a product decision for you to make,
// not one to default silently. This is a single notification email per
// signup, nothing more.

// A narrow character set on purpose: the address is put into the HTML of
// the notification email, so no markup characters may get through.
const EMAIL_RE = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}$/i;
const NOTIFY_EMAIL = process.env.WAITLIST_NOTIFY_EMAIL || "baseconsole.dev@gmail.com";

async function notifyWaitlistSignup(entry: { email: string; at: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(
      `[waitlist] RESEND_API_KEY not set - skipping notification email for ${entry.email}`
    );
    return;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "BaseConsole Waitlist <waitlist@baseconsole.dev>",
        to: [NOTIFY_EMAIL],
        subject: `New waitlist signup: ${entry.email}`,
        html: `<p>New BaseConsole waitlist signup.</p>
<p><strong>Email:</strong> ${entry.email}<br>
<strong>Joined:</strong> ${entry.at}</p>`,
      }),
    });
    if (!res.ok) {
      console.error(`[waitlist] Resend API returned ${res.status}:`, await res.text());
    }
  } catch (err) {
    // Never let a notification-email failure fail the signup itself.
    console.error("[waitlist] Failed to send notification email:", err);
  }
}

// Cloudflare's per-address rate limit (see wrangler.toml). Absent in
// `next dev`, where nothing is limited.
async function overLimit(req: Request) {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const limiter = (env as Record<string, unknown> | undefined)?.WAITLIST_LIMIT as
      | { limit: (o: { key: string }) => Promise<{ success: boolean }> }
      | undefined;
    if (!limiter) return false;
    const { success } = await limiter.limit({
      key: req.headers.get("cf-connecting-ip") ?? "unknown",
    });
    return !success;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (await overLimit(req)) {
    return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429 });
  }

  let email: unknown;
  try {
    const body = await req.json();
    email = body?.email;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (typeof email !== "string" || email.length > 254 || !EMAIL_RE.test(email.trim())) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const normalized = email.trim().toLowerCase();
  const entry = { email: normalized, at: new Date().toISOString() };

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const kv = (env as Record<string, unknown> | undefined)?.WAITLIST_KV as
      | {
          get: (key: string) => Promise<string | null>;
          put: (key: string, value: string) => Promise<void>;
        }
      | undefined;

    if (!kv) {
      return NextResponse.json(
        { error: "Waitlist storage isn't configured yet (missing WAITLIST_KV binding)." },
        { status: 503 }
      );
    }

    // Already listed: say yes, but do not send another notification.
    if (await kv.get(`waitlist:${normalized}`)) return NextResponse.json({ ok: true });

    await kv.put(`waitlist:${normalized}`, JSON.stringify(entry));
    await notifyWaitlistSignup(entry);
    return NextResponse.json({ ok: true });
  } catch {
    // No Cloudflare runtime available - we're in `next dev`. Fall back to
    // a local, gitignored file so the form is still testable end to end.
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const file = path.join(process.cwd(), "waitlist-dev.jsonl");
    await fs.appendFile(file, JSON.stringify(entry) + "\n", "utf8");
    await notifyWaitlistSignup(entry);
    return NextResponse.json({ ok: true, dev: true });
  }
}
