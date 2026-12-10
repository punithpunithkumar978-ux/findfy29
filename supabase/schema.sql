-- FINDLY AI — Supabase Persistence Schema
-- Run this SQL once in your Supabase Dashboard -> SQL Editor before starting the server
-- with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY configured.

CREATE TABLE IF NOT EXISTS public.findly_records (
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection, id)
);

CREATE INDEX IF NOT EXISTS idx_findly_records_collection
  ON public.findly_records (collection);

-- Lock down direct client/anon access: FINDLY AI reads and writes via the backend
-- using SUPABASE_SERVICE_ROLE_KEY (service_role / sb_secret_...), never from the browser.
ALTER TABLE public.findly_records ENABLE ROW LEVEL SECURITY;
