"use client";

import { NewBookingFlow } from "@/components/bookings/NewBookingFlow";

/**
 * Agencies use the same booking flow as venues to post jobs to the public
 * board (for guards outside their own roster), but without the Stripe
 * payment step — guard pay runs through agency payroll, not platform escrow.
 */
export default function AgencyNewBookingPage() {
  return <NewBookingFlow ownerType="agency" />;
}
