"use client";

import { useSearchParams } from "next/navigation";
import { InvoiceGenerator } from "@/components/agency/InvoiceGenerator";

export function InvoicesPageClient() {
  const searchParams = useSearchParams();
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <InvoiceGenerator initialQuoteId={searchParams.get("fromQuote")} />
    </div>
  );
}
