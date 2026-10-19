-- 0102_user_documents_rls_auth_or_profile.sql
-- user_documents insert was failing with "new row violates row-level security
-- policy" when the app wrote profiles.id into user_id. RLS previously required
-- user_id = auth.uid() only. Accept either the auth user id OR the caller's
-- profiles.id (0001/0003 dual-shape), matching how other tables resolve ownership.

DROP POLICY IF EXISTS "user_documents_select" ON public.user_documents;
DROP POLICY IF EXISTS "user_documents_insert" ON public.user_documents;
DROP POLICY IF EXISTS "user_documents_update" ON public.user_documents;
DROP POLICY IF EXISTS "user_documents_delete" ON public.user_documents;

CREATE POLICY "user_documents_select" ON public.user_documents
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
    OR is_public = TRUE
  );

CREATE POLICY "user_documents_insert" ON public.user_documents
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR user_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
  );

CREATE POLICY "user_documents_update" ON public.user_documents
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
  );

CREATE POLICY "user_documents_delete" ON public.user_documents
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id IN (SELECT id FROM public.profiles WHERE user_id = auth.uid())
  );
