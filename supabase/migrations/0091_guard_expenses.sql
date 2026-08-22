-- =====================================================
-- Guard self-employed expenses tracker
-- =====================================================
-- Most guards on the platform are self-employed and file a Self Assessment tax
-- return. Allowable business expenses (SIA licence, travel/mileage, uniform,
-- equipment, insurance, phone, training, etc.) reduce their taxable profit, but
-- most guards never track them and overpay tax. This table lets a guard log
-- every expense from their phone so the numbers are ready at year end.
--
-- Amounts are stored in pence to match the rest of the platform's money columns.
-- The row is owned by the auth user (mirrors insurance_records / user_documents),
-- so RLS is a simple auth.uid() = user_id ownership check.

CREATE TABLE IF NOT EXISTS public.guard_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'other' CHECK (category IN (
    'mileage',
    'travel',
    'sia_licence',
    'training',
    'uniform',
    'equipment',
    'insurance',
    'phone',
    'parking',
    'meals',
    'accommodation',
    'other'
  )),
  description TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,      -- pence
  miles NUMERIC(8, 1),                    -- optional, for HMRC mileage claims
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  receipt_url TEXT,                       -- optional uploaded receipt
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guard_expenses_user ON public.guard_expenses (user_id);
CREATE INDEX IF NOT EXISTS idx_guard_expenses_date ON public.guard_expenses (expense_date);
CREATE INDEX IF NOT EXISTS idx_guard_expenses_category ON public.guard_expenses (category);

-- Keep updated_at fresh. Self-contained function so this migration has no
-- ordering dependency on any shared trigger helper.
CREATE OR REPLACE FUNCTION public.set_guard_expenses_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_expenses_updated_at ON public.guard_expenses;
CREATE TRIGGER trg_guard_expenses_updated_at
  BEFORE UPDATE ON public.guard_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_guard_expenses_updated_at();

-- =====================================================
-- Row Level Security — a guard only ever sees their own expenses
-- =====================================================

ALTER TABLE public.guard_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "guard_expenses_select" ON public.guard_expenses;
CREATE POLICY "guard_expenses_select" ON public.guard_expenses
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "guard_expenses_insert" ON public.guard_expenses;
CREATE POLICY "guard_expenses_insert" ON public.guard_expenses
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "guard_expenses_update" ON public.guard_expenses;
CREATE POLICY "guard_expenses_update" ON public.guard_expenses
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "guard_expenses_delete" ON public.guard_expenses;
CREATE POLICY "guard_expenses_delete" ON public.guard_expenses
  FOR DELETE TO authenticated USING (user_id = auth.uid());
