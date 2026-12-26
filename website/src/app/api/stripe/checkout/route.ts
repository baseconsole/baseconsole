// Starts a one-off Stripe Checkout payment that buys account credit. The
// credit is added by the webhook, never by the redirect back.
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { auth } from "@/lib/auth";
import { TOPUP_AMOUNTS } from "@/lib/prices";

// Built inside the handler: a module-level client with a blank key would
// fail `next build`.
function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  return new Stripe(process.env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  // Another site must not be able to start a payment in this browser.
  if (req.headers.get("origin") !== new URL(req.url).origin) {
    return NextResponse.json({ error: "cross-site request refused" }, { status: 403 });
  }
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Top-ups are not open yet." }, { status: 503 });
  }
  const { amount } = (await req.json().catch(() => ({}))) as { amount?: unknown };
  if (typeof amount !== "number" || !TOPUP_AMOUNTS.includes(amount)) {
    return NextResponse.json({ error: "unknown amount" }, { status: 400 });
  }

  const origin = new URL(req.url).origin;
  const checkout = await getStripe().checkout.sessions.create({
    mode: "payment",
    customer_email: session.user.email ?? undefined,
    line_items: [
      { quantity: 1, price_data: { currency: "usd", unit_amount: amount * 100, product_data: { name: "BaseConsole credit" } } },
    ],
    success_url: `${origin}/dashboard/credits?checkout=success`,
    cancel_url: `${origin}/dashboard/credits`,
    metadata: { userId: session.user.id, creditMicro: String(amount * 1_000_000) },
  });
  return NextResponse.json({ url: checkout.url });
}
