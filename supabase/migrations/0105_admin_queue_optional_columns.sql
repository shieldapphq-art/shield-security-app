-- 0105_admin_queue_optional_columns.sql
-- Columns the founder admin queues expect. Safe to re-run.

ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS companies_house_number text NULL;

COMMENT ON COLUMN public.venues.companies_house_number IS
  'Optional UK Companies House registration number captured at venue signup.';

-- KYC overall status on personnel (enum from 0006). Only add if missing.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'personnel'
      AND column_name = 'verification_status'
  ) THEN
    IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'verification_status') THEN
      ALTER TABLE public.personnel
        ADD COLUMN verification_status public.verification_status DEFAULT 'pending';
    ELSE
      ALTER TABLE public.personnel
        ADD COLUMN verification_status text DEFAULT 'pending';
    END IF;
  END IF;
END $$;
