-- 0103_documents_storage_bucket.sql
-- Guard document uploads (First Aid, SIA scan, DBS, etc.) write to the
-- `documents` storage bucket then insert into public.user_documents.
-- The bucket was only documented in README — without INSERT policies, Storage
-- returns "new row violates row-level security policy" on upload.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documents',
  'documents',
  true,
  10485760, -- 10 MB
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, EXCLUDED.file_size_limit);

-- Own-folder policies: path must start with "{auth.uid()}/..."
DROP POLICY IF EXISTS "Users can upload their own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own documents" ON storage.objects;
DROP POLICY IF EXISTS "documents_insert_own" ON storage.objects;
DROP POLICY IF EXISTS "documents_select_own" ON storage.objects;
DROP POLICY IF EXISTS "documents_update_own" ON storage.objects;
DROP POLICY IF EXISTS "documents_delete_own" ON storage.objects;
DROP POLICY IF EXISTS "documents_public_read" ON storage.objects;

CREATE POLICY "documents_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "documents_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "documents_update_own" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "documents_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Public bucket: allow reading files by URL (app uses getPublicUrl).
CREATE POLICY "documents_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'documents');

-- Re-assert table RLS (in case 0102 was not applied yet).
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
