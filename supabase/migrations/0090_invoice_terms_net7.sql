-- =====================================================
-- Phase 1 payments: default venue invoice terms to NET-7
-- =====================================================
-- SMB-first billing: new invoice_dd venues get 7-day terms by default instead of
-- 14. Shorter terms halve both the guard's wait for pay and our uncollected-debt
-- exposure window. Enterprise venues that need longer credit can be set per-venue
-- (e.g. 14 or 30) by ops/admin.
--
-- Only changes the column DEFAULT for future venues; existing rows are left as-is
-- so any deliberately-set term is preserved.

ALTER TABLE public.venues
  ALTER COLUMN invoice_terms_days SET DEFAULT 7;
