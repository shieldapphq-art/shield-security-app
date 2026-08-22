/**
 * Venue Bacs Direct Debit mandate setup.
 *
 * GET  → current billing_method + dd_mandate_status for the caller's venue.
 * POST → ensure the venue has a Stripe Customer, create a Bacs Direct Debit
 *        SetupIntent, mark the mandate 'pending', and return the client_secret
 *        for the front-end to collect + confirm the mandate.
 *
 * The mandate is activated by the Stripe webhook (setup_intent.succeeded), which
 * sets dd_mandate_status = 'active' and stores it as the customer's default
 * payment method so the weekly invoice cron can charge off-session.
 *
 * Collecting a mandate does NOT switch a venue onto invoice billing. Flipping
 * billing_method to 'invoice_dd' is a separate, deliberate step (admin/ops).
 */

import { NextRequest, NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getStripe } from "@/lib/stripe";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function getAuthenticatedUser(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (user && !error) return user;
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.delete({ name, ...options });
        },
      },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

async function getCallerVenue(userId: string) {
  const { data } = await supabaseAdmin
    .from("venues")
    .select("id, name, email, billing_method, dd_mandate_status, stripe_customer_id")
    .eq("user_id", userId)
    .maybeSingle();
  return data as
    | {
        id: string;
        name: string | null;
        email: string | null;
        billing_method: string | null;
        dd_mandate_status: string | null;
        stripe_customer_id: string | null;
      }
    | null;
}

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const venue = await getCallerVenue(user.id);
  if (!venue) return NextResponse.json({ error: "Venue not found" }, { status: 404 });

  return NextResponse.json({
    billing_method: venue.billing_method ?? "card_capture",
    dd_mandate_status: venue.dd_mandate_status ?? "none",
    has_customer: !!venue.stripe_customer_id,
  });
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const venue = await getCallerVenue(user.id);
    if (!venue) return NextResponse.json({ error: "Venue not found" }, { status: 404 });

    const stripe = await getStripe();

    // Ensure a Stripe Customer exists for this venue.
    let customerId = venue.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: venue.email ?? user.email ?? undefined,
        name: venue.name ?? undefined,
        metadata: { venue_id: venue.id, user_id: user.id },
      });
      customerId = customer.id;
      await supabaseAdmin
        .from("venues")
        .update({ stripe_customer_id: customerId })
        .eq("id", venue.id);
    }

    // Collect the Bacs mandate on a Stripe-hosted Checkout page (setup mode).
    // Creating Bacs mandates inline via SetupIntents in our own UI requires a
    // special Stripe grant ("account isn't configured to directly use
    // SetupIntents to create Mandates for Bacs Direct Debits"); hosted Checkout
    // does not, so this works as soon as Bacs is activated on the account.
    let origin = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    try {
      const body = await request.json().catch(() => null);
      if (body?.origin && typeof body.origin === "string") origin = body.origin;
    } catch {
      // no body — use default origin
    }

    const session = await stripe.checkout.sessions.create({
      mode: "setup",
      customer: customerId,
      payment_method_types: ["bacs_debit"],
      success_url: `${origin}/d/venue/settings?dd=success`,
      cancel_url: `${origin}/d/venue/settings?dd=cancel`,
      metadata: { venue_id: venue.id, user_id: user.id },
      setup_intent_data: {
        metadata: { venue_id: venue.id, user_id: user.id },
      },
    });

    await supabaseAdmin
      .from("venues")
      .update({ dd_mandate_status: "pending" })
      .eq("id", venue.id);

    return NextResponse.json({
      url: session.url,
      customer_id: customerId,
    });
  } catch (error: any) {
    console.error("[VENUE-DD] setup error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
