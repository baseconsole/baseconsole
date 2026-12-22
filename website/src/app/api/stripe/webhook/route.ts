// Stripe webhook receiver. Verifies the signature and, for now, only
// logs - it deliberately does NOT try to update anyone's session,
// because a webhook has no browser session to update and there is no
// database here to write "this user is now Pro" into instead (see the
// note at the top of src/lib/auth.ts). Treat this as the integration
// point to wire up once a data store decision is made: at minimum it
// should persist {stripeCustomerId, email, plan, subscriptionStatus}
// somewhere a later request can read (Cloudflare D1 is the natural
// fit alongside Pages), and this handler's job becomes writing that
// row on checkout.session.completed / customer.subscription.updated /
// customer.subscription.deleted.
//
// Until that exists, Pro access after payment is confirmed by the
// redirect-based flow in /dashboard (checkout?session_id=...) alone,
// which is good enough for a single-session upgrade but does NOT
// handle a subscription later being cancelled or a payment failing -
// this webhook is exactly where that gets fixed.
import Stripe from "stripe";

// Constructed lazily, inside the handler, rather than at module scope -
// see the matching comment in ../checkout/route.ts for why: a
// module-scope `new Stripe("")` with STRIPE_SECRET_KEY still blank
// fails Next's production build outright, even though this route is
// never invoked during that build step.
function getStripe() {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  return new Stripe(process.env.STRIPE_SECRET_KEY);
}

export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      sig!,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch (err) {
    console.error("stripe webhook signature check failed", err);
    return new Response("invalid signature", { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      // TODO once a data store exists: persist plan/subscription state
      // here, keyed by customer or email. Logged for now so the events
      // are at least visible while that decision is pending.
      console.log("stripe event (not yet persisted):", event.type, event.id);
      break;
    default:
      break;
  }

  return new Response("ok", { status: 200 });
}
