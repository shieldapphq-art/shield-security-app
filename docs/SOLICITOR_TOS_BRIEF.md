# Shield — Solicitor Brief: Terms of Business (Phase 1 Payments)

This brief lists the clauses a solicitor must draft/review before Shield flips any
venue onto invoice + Direct Debit (`billing_method = 'invoice_dd'`). Card-paid
venues (`card_hold` / `card_capture`) can launch on the current Terms with the fee
and deemed-approval wording already reflected in `/terms`.

## Parties and model

- Shield operates a **marketplace**. The contract for security services is
  between the **venue** and the **independent guard**. Shield is **not** the
  employer of guards and **not** a security agency for board jobs.
- Agency-posted jobs are **self-managed**: the agency contracts with its client
  and runs its own payroll. Shield neither escrows nor pays those guards.

## Clauses required

1. **Invoicing Authority.** Guards appoint Shield to raise and collect invoices
   on their behalf as self-employed contractors, and to remit earnings net of the
   platform fee. Include self-billing/assignment wording so Shield can invoice the
   venue and pay the guard.

2. **48-hour deemed timesheet approval.** Hours are captured from GPS check-in /
   check-out. After checkout the venue may confirm or dispute. If no dispute is
   raised within 48 hours, the timesheet is **deemed approved** and payable.
   GPS-suspicious shifts are held for manual review rather than auto-approved.

3. **Direct Debit mandate + terms.** Bacs DD authorisation wording, 14-day
   payment terms, statutory late-payment interest, and the right to **suspend new
   job posting** when an account is more than 14 days overdue.

4. **Fee disclosure.** 10% platform fee deducted from the **guard's** earnings on
   board jobs; **venues pay no platform fee**. Remove any legacy "venues also pay
   5%" contradiction. State venue money-in options (card at post vs weekly
   invoice/DD).

5. **Marketplace / non-employer language.** Reaffirm Shield is not the employer;
   the service contract is venue ↔ guard; Shield provides matching, payments, and
   support only.

## Ops / Stripe (parallel, not legal)

- Enable **Bacs Direct Debit** on the platform Stripe account (Stripe review can
  take days/weeks). Feature flag: `INVOICE_DD_ENABLED`.
- Set platform Stripe **balance alerts** so weekly guard transfers don't fail.
- Confirm **VAT treatment** of the 10% fee with the accountant.
- GoCardless is a **fallback only** if Stripe Bacs is not approved in time.

## Rollout gate

Default all venues to `card_hold` / `card_capture` at launch. Flip an individual
venue to `invoice_dd` only after: (a) the Terms of Business above are signed, and
(b) the venue's DD mandate status is `active`.
