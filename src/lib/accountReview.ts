/**
 * Account review (founder KYC hard gate).
 * Only review_status === 'approved' may operate (book, post, claim, check in).
 */

export type AccountReviewStatus = "pending" | "approved" | "rejected" | "flagged";
export type AccountReviewType = "agency" | "venue" | "personnel";

export const ACCOUNT_REVIEW_STATUSES: AccountReviewStatus[] = [
  "pending",
  "approved",
  "rejected",
  "flagged",
];

export function isAccountApproved(status: string | null | undefined): boolean {
  return (status || "").toLowerCase() === "approved";
}

export function isAccountBlocked(status: string | null | undefined): boolean {
  return !isAccountApproved(status);
}

export function accountReviewMessage(
  status: string | null | undefined,
  notes?: string | null,
): { title: string; body: string } {
  const s = (status || "pending").toLowerCase();
  if (s === "rejected") {
    return {
      title: "Application declined",
      body: notes?.trim()
        ? notes.trim()
        : "Your account was not approved. Contact support if you think this is a mistake.",
    };
  }
  if (s === "flagged") {
    return {
      title: "More information needed",
      body: notes?.trim()
        ? notes.trim()
        : "We're reviewing your account and may need more details. You can still update your profile and documents.",
    };
  }
  return {
    title: "Confirming your details",
    body: "We're verifying your account. We'll let you know once it's been approved — booking, jobs, and shift claiming unlock after that. You can still complete your profile and upload documents while you wait.",
  };
}

export const ACCOUNT_NOT_APPROVED_CODE = "account_not_approved";

export function accountNotApprovedError(
  status: string | null | undefined,
  notes?: string | null,
) {
  const msg = accountReviewMessage(status, notes);
  return {
    error: `${msg.title}. ${msg.body}`,
    code: ACCOUNT_NOT_APPROVED_CODE,
    review_status: status ?? "pending",
  };
}
