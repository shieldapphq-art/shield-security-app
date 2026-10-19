import Link from "next/link";
import { accountReviewMessage } from "@/lib/accountReview";

/** Full-panel gate when an account is not founder-approved. */
export function AccountReviewGate({
  status,
  notes,
  roleLabel,
  allowedHref,
  allowedLabel,
}: {
  status: string | null | undefined;
  notes?: string | null;
  roleLabel: string;
  allowedHref?: string;
  allowedLabel?: string;
}) {
  const msg = accountReviewMessage(status, notes);
  const rejected = (status || "").toLowerCase() === "rejected";

  return (
    <div className="max-w-xl mx-auto mt-16 px-6">
      <div className="glass rounded-2xl p-8 border border-zinc-700/60">
        <p className="text-xs uppercase tracking-wider text-zinc-500 mb-2">{roleLabel}</p>
        <h1 className="text-2xl font-bold text-white mb-3">{msg.title}</h1>
        <p className="text-zinc-300 text-sm leading-relaxed mb-6">{msg.body}</p>
        <ul className="text-sm text-zinc-400 space-y-2 mb-6 list-disc list-inside">
          <li>You can still complete your profile and upload documents.</li>
          <li>
            {rejected
              ? "Operational features stay locked while declined."
              : "Booking, job posting, and shift claiming unlock after approval."}
          </li>
        </ul>
        {allowedHref && allowedLabel && (
          <Link
            href={allowedHref}
            className="inline-flex px-4 py-2 rounded-lg bg-shield-600/80 hover:bg-shield-500 text-white text-sm"
          >
            {allowedLabel}
          </Link>
        )}
        <p className="text-xs text-zinc-600 mt-6">
          Questions? Email{" "}
          <a className="text-zinc-400 underline" href="mailto:questions@shieldhq.co.uk">
            questions@shieldhq.co.uk
          </a>
        </p>
      </div>
    </div>
  );
}
