import Stripe from "stripe";

let client: Stripe | null = null;

/**
 * Lazily-initialized Stripe client.
 * Throws if STRIPE_SECRET_KEY is not configured so callers can fail closed.
 */
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY not configured");
  }
  if (!client) {
    client = new Stripe(key);
  }
  return client;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);
}
