"use client";

import { use } from "react";
import Link from "next/link";

// The old per-booking "pay a guard directly" flow has been retired in favour of
// upfront platform payment at booking time. This page now just points the venue
// back to the booking, where payment is handled during posting.
export default function VenuePaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-xl font-semibold text-white">Payment handled at booking</h1>
      <p className="mt-3 text-sm text-zinc-400">
        Shifts are now paid upfront to Shield when you post the job, and released
        to guards automatically after the shift is confirmed. There is nothing to
        pay here.
      </p>
      <Link
        href={`/d/venue/bookings/${id}`}
        className="mt-6 inline-block rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600"
      >
        Back to booking
      </Link>
    </div>
  );
}
