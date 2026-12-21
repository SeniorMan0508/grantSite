-- Cloud PostgreSQL / Supabase schema for 200,000+ public grant applicants
-- Run this in Supabase SQL Editor if hosting online for global multi-device submissions.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS public.applications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL DEFAULT '',
  username_lower TEXT GENERATED ALWAYS AS (LOWER(TRIM(username))) STORED,
  password_salt TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL,
  contact_lower TEXT GENERATED ALWAYS AS (LOWER(TRIM(contact))) STORED,
  email TEXT NOT NULL DEFAULT '',
  email_lower TEXT GENERATED ALWAYS AS (LOWER(TRIM(email))) STORED,
  phone TEXT NOT NULL DEFAULT '',
  SSN_Number TEXT NOT NULL DEFAULT '',
  ID_Number TEXT NOT NULL DEFAULT '',
  age_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  applicant_type TEXT NOT NULL DEFAULT 'Individual',
  category TEXT NOT NULL,
  amount_requested TEXT NOT NULL DEFAULT '',
  statement TEXT NOT NULL DEFAULT '',
  supporting_details TEXT NOT NULL DEFAULT '',
  preferred_contact TEXT NOT NULL DEFAULT 'Email',
  photo_name TEXT NOT NULL DEFAULT '',
  photo_mime TEXT NOT NULL DEFAULT '',
  photo_data TEXT NOT NULL DEFAULT '',
  why_applying TEXT NOT NULL DEFAULT '',
  improve_situation TEXT NOT NULL DEFAULT '',
  estimated_amount TEXT NOT NULL DEFAULT '',
  received_assistance_before TEXT NOT NULL DEFAULT 'No',
  how_money_used TEXT NOT NULL DEFAULT '',
  supporting_doc_name TEXT NOT NULL DEFAULT '',
  supporting_doc_mime TEXT NOT NULL DEFAULT '',
  supporting_doc_data TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  admin_note TEXT NOT NULL DEFAULT '',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- Indexes for 200,000+ rows (fast status counts, pagination, and search)
CREATE INDEX IF NOT EXISTS idx_pg_applications_status_id
  ON public.applications (status, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pg_applications_username_lower
  ON public.applications (username_lower) WHERE username_lower <> '';

CREATE INDEX IF NOT EXISTS idx_pg_applications_contact_lower
  ON public.applications (contact_lower);

CREATE INDEX IF NOT EXISTS idx_pg_applications_email_lower
  ON public.applications (email_lower);

CREATE INDEX IF NOT EXISTS idx_pg_applications_phone
  ON public.applications (phone);

CREATE INDEX IF NOT EXISTS idx_pg_applications_office_phone
  ON public.applications (SSN_Number);

CREATE INDEX IF NOT EXISTS idx_pg_applications_home_phone
  ON public.applications (ID_Number);

CREATE INDEX IF NOT EXISTS idx_pg_applications_search_trgm
  ON public.applications USING GIN ((name || ' ' || username || ' ' || country || ' ' || reference_id || ' ' || email || ' ' || phone || ' ' || SSN_Number || ' ' || ID_Number) gin_trgm_ops);

-- Enforce that public inserts ALWAYS start as 'pending'
CREATE OR REPLACE FUNCTION public.force_pending_on_insert()
RETURNS TRIGGER AS $$
BEGIN
  NEW.status := 'pending';
  NEW.admin_note := '';
  NEW.reviewed_at := NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_force_pending_on_insert ON public.applications;
CREATE TRIGGER trg_force_pending_on_insert
  BEFORE INSERT ON public.applications
  FOR EACH ROW
  EXECUTE FUNCTION public.force_pending_on_insert();

-- Row Level Security: locked down from direct browser/anon access.
-- All reads and writes go through Netlify Functions (netlify/functions/api.mjs) using SUPABASE_SERVICE_ROLE_KEY.
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;

-- Key-value store for admin settings (e.g., officer passcode override hash)
CREATE TABLE IF NOT EXISTS public.admin_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public.admin_settings TO service_role;
