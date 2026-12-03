-- SQLite schema designed for 200,000+ grant applications
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA temp_store = MEMORY;

CREATE TABLE IF NOT EXISTS applications (
  pk INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL DEFAULT '',
  username_lower TEXT NOT NULL DEFAULT '',
  password_salt TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL,
  contact_lower TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  email_lower TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  office_phone TEXT NOT NULL DEFAULT '',
  home_phone TEXT NOT NULL DEFAULT '',
  age_confirmed INTEGER NOT NULL DEFAULT 1,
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
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT
);

-- Indexes for fast O(log N) lookup and paginated filtering at 200,000+ rows
CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_ref_id
  ON applications(reference_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_username_lower
  ON applications(username_lower) WHERE username_lower != '';

CREATE INDEX IF NOT EXISTS idx_applications_contact_lower
  ON applications(contact_lower);

CREATE INDEX IF NOT EXISTS idx_applications_email_lower
  ON applications(email_lower);

CREATE INDEX IF NOT EXISTS idx_applications_phone
  ON applications(phone);

CREATE INDEX IF NOT EXISTS idx_applications_office_phone
  ON applications(office_phone);

CREATE INDEX IF NOT EXISTS idx_applications_home_phone
  ON applications(home_phone);

CREATE INDEX IF NOT EXISTS idx_applications_status_pk
  ON applications(status, pk DESC);

CREATE INDEX IF NOT EXISTS idx_applications_pk_desc
  ON applications(pk DESC);

-- Initial sample records (only inserted if table is empty)
INSERT OR IGNORE INTO applications (
  reference_id, name, location, country, contact, contact_lower, email, email_lower, phone,
  office_phone, home_phone, age_confirmed, applicant_type, category, amount_requested, statement, supporting_details,
  preferred_contact, status, admin_note, submitted_at, reviewed_at
) VALUES
  (
    'GR-2026-100001',
    'Grace Okafor',
    'Nigeria',
    'Nigeria',
    'grace.okafor@example.com',
    'grace.okafor@example.com',
    'grace.okafor@example.com',
    'grace.okafor@example.com',
    '+234 800 555 0101',
    '+234 800 555 0102',
    '+234 800 555 0103',
    1,
    'Individual',
    'Individual & Family Relief',
    '$450',
    'Seeking temporary household support while transitioning between roles.',
    'Community leader reference available on request.',
    'Email',
    'pending',
    '',
    '2026-12-01T10:15:00.000Z',
    NULL
  ),
  (
    'GR-2026-100002',
    'Hope Haven Trust',
    'Nigeria',
    'Nigeria',
    'contact@hopehaventrust.org',
    'contact@hopehaventrust.org',
    'contact@hopehaventrust.org',
    'contact@hopehaventrust.org',
    '+234 800 555 0144',
    '+234 800 555 0145',
    '',
    1,
    'Nonprofit / Charitable Organisation',
    'Community Organisation',
    '$1,200',
    'Funding weekend food and literacy outreach for 40 local families.',
    'Registered local charitable outreach project.',
    'Email',
    'accepted',
    'Approved for Cycle 2026-B community outreach support.',
    '2026-12-01T14:30:00.000Z',
    '2026-12-02T09:00:00.000Z'
  ),
  (
    'GR-2026-100003',
    'Daniel Mensah',
    'Ghana',
    'Ghana',
    '+233 20 555 0194',
    '+233 20 555 0194',
    'daniel.mensah@example.com',
    'daniel.mensah@example.com',
    '+233 20 555 0194',
    '+233 20 555 0195',
    '+233 20 555 0196',
    1,
    'Individual',
    'Opportunity & Livelihood',
    '$600',
    'Purchasing sewing equipment to expand small tailoring workshop.',
    'Local vocational guild member since 2023.',
    'Phone',
    'pending',
    '',
    '2026-12-02T08:45:00.000Z',
    NULL
  );
