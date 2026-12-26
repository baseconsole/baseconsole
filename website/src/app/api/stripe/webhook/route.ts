// Stripe calls this after a payment. Only a correctly signed event adds
// credit, and each checkout session adds it once.
import Stripe from "stripe";
import { addTopUp } from "@/lib/console";

export async function POST(req: Request) {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
    return new Response("payments are not configured", { status: 503 });
  }
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { httpClient: Stripe.createFetchHttpClient() });
  let event: Stripe.Event;
  try {
    // The async form: Workers only has Web Crypto.
    event = await stripe.webhooks.constructEventAsync(
      await req.text(),
      req.headers.get("stripe-signature") ?? "",
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.error("stripe webhook signature check failed", err);
    return new Response("invalid signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const checkout = event.data.object;
    const micro = Number(checkout.metadata?.creditMicro);
    if (checkout.payment_status === "paid" && checkout.metadata?.userId && Number.isSafeInteger(micro) && micro > 0) {
      await addTopUp(checkout.metadata.userId, micro, checkout.id);
    }
  }
  return new Response("ok", { status: 200 });
}
