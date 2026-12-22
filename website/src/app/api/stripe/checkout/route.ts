// Creates a Stripe Checkout session for the Pro plan and redirects the
// signed-in user there. Requires STRIPE_SECRET_KEY and
// STRIPE_PRICE_ID_PRO (a Price object you create in the Stripe
// dashboard, not a Product - Checkout needs the Price ID).
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { auth } from "@/lib/auth";

// Constructed lazily, inside the handler, rather than at module scope.
// Next's production build (`next build`, which `opennextjs-cloudflare
// build` runs) statically evaluates every route module to collect page
// data - with STRIPE_SECRET_KEY blank (no Stripe account wired up yet),
// a module-scope `new Stripe("")` throws during that collection step
// and fails the entire build, even though this route is never called
// in that process. Lazy construction defers that failure to an actual
// request, where it belongs.
function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "sign in required" }, { status: 401 });
  }

  const origin = new URL(req.url).origin;
  const stripe = getStripe();
  const checkout = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: session.user.email ?? undefined,
    line_items: [{ price: process.env.STRIPE_PRICE_ID_PRO!, quantity: 1 }],
    // The dashboard page reads ?checkout=success and calls the
    // client-side session `update()` to flip session.user.plan - see
    // the note in src/lib/auth.ts on why that round trip exists
    // instead of the webhook alone handling it.
    success_url: `${origin}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing?checkout=cancelled`,
    metadata: { userId: session.user.email ?? "" },
  });

  return NextResponse.json({ url: checkout.url });
}
