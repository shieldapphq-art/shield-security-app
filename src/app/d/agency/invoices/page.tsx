import { Suspense } from "react";
import { InvoicesPageClient } from "./InvoicesPageClient";

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="p-4 sm:p-6 lg:p-8 text-zinc-400">Loading invoices…</div>}>
      <InvoicesPageClient />
    </Suspense>
  );
}
