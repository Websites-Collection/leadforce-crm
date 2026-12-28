-- Migration 002: Signal-to-Meeting Pipeline tables (PRD v2-v4 / VBS Agent OS)
-- Safe, idempotent DDL with RLS enabled and proper indexes.

CREATE TABLE IF NOT EXISTS raw_leads (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  district_id BIGINT,
  district_name TEXT,
  domain TEXT,
  full_name TEXT,
  title TEXT,
  department TEXT,
  email TEXT,
  phone TEXT,
  source_url TEXT,
  intent TEXT,
  status TEXT NOT NULL DEFAULT 'raw', -- raw|enriched|qualified|rejected|pushed|cooldown|closed|archived
  email_status TEXT,
  safe_to_send TEXT,
  mx_ok BOOLEAN,
  icp_score INT,
  reject_reason TEXT,
  crm_id TEXT,
  outcome TEXT,
  outcome_at TIMESTAMPTZ,
  next_eligible_date DATE,
  sequences_run INT NOT NULL DEFAULT 0,
  last_signal_id TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_raw_leads_lower_email
  ON raw_leads (LOWER(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_raw_leads_status
  ON raw_leads (status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lead_person
  ON raw_leads (district_id, LOWER(full_name), LOWER(title))
  WHERE district_id IS NOT NULL AND full_name IS NOT NULL AND title IS NOT NULL;

CREATE TABLE IF NOT EXISTS lead_signals (
  lead_id BIGINT NOT NULL REFERENCES raw_leads(id) ON DELETE CASCADE,
  signal_id TEXT NOT NULL,
  title TEXT,
  summary TEXT,
  source_url TEXT,
  score INT,
  PRIMARY KEY (lead_id, signal_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  email TEXT PRIMARY KEY,
  booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT,
  booking_uid TEXT UNIQUE,
  lead_id BIGINT REFERENCES raw_leads(id) ON DELETE SET NULL,
  start_time TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'booked'
);

CREATE TABLE IF NOT EXISTS outreach (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id BIGINT NOT NULL REFERENCES raw_leads(id) ON DELETE CASCADE,
  sequence_no INT NOT NULL DEFAULT 1,
  step INT NOT NULL,
  channel TEXT NOT NULL,
  scheduled_for DATE NOT NULL,
  subject TEXT,
  body TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|review|ready|sent|skipped|paused|failed
  email_id TEXT,
  gmail_message_id TEXT,
  gmail_thread_id TEXT,
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lead_id, sequence_no, step)
);

CREATE INDEX IF NOT EXISTS idx_outreach_email_id ON outreach (email_id) WHERE email_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_outreach_thread ON outreach (gmail_thread_id) WHERE gmail_thread_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_outreach_due ON outreach (status, scheduled_for);

CREATE TABLE IF NOT EXISTS suppression (
  email TEXT PRIMARY KEY,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lead_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id BIGINT REFERENCES raw_leads(id) ON DELETE CASCADE,
  event TEXT NOT NULL, -- sequence_started|sequence_completed|outcome_set|reentered|reply_received|bounce|soft_bounce|booked|booking_cancelled
  outcome TEXT,
  signal_id TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_history_event_note
  ON lead_history (event, note) WHERE note IS NOT NULL;

CREATE TABLE IF NOT EXISTS processed_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crawl_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  district_id BIGINT,
  intent TEXT,
  status TEXT NOT NULL,
  leads_found INT NOT NULL DEFAULT 0,
  error TEXT,
  crawled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS usage_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service TEXT NOT NULL,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS icp_titles (
  keyword TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS icp_states (
  state TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS icp_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS content_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type TEXT NOT NULL, -- outreach_page|topic_page|blog|visual|video
  district_id BIGINT,
  signal_ids TEXT[],
  slug TEXT UNIQUE,
  title TEXT,
  noindex BOOLEAN NOT NULL DEFAULT FALSE,
  sources JSONB,
  status TEXT NOT NULL DEFAULT 'draft', -- draft|review|approved|published|rejected
  reject_reason TEXT,
  url TEXT,
  repo_branch TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS social_posts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  content_id BIGINT REFERENCES content_items(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  body TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft',
  posted_url TEXT,
  clicks INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS leadforce_activities (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id TEXT NOT NULL,
  activity_type TEXT NOT NULL, -- email|linkedin|call|note
  subject TEXT,
  body TEXT,
  send_requested BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'logged',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leadforce_activities_lead_id
  ON leadforce_activities (lead_id, created_at DESC);

-- Seed default ICP & pipeline settings (idempotent)
INSERT INTO icp_titles (keyword) VALUES
  ('superintendent'), ('technology'), ('cio'), ('cto'),
  ('curriculum'), ('purchasing'), ('business'), ('finance'),
  ('director'), ('human resources'), ('benefits'), ('payroll')
ON CONFLICT DO NOTHING;

INSERT INTO icp_config (key, value) VALUES
  ('min_enrollment', '1000'),
  ('pass_score', '60')
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings (key, value) VALUES
  ('client_intent', 'educator_retirement'),
  ('apollo_daily_cap', '100'),
  ('clearout_daily_cap', '300'),
  ('crm_enabled', 'false'),
  ('draft_review_required', 'true'),
  ('daily_cap', '10'),
  ('sending_paused', 'true'),
  ('bounce_alert_threshold', '3'),
  ('booking_link', 'https://cal.com/daily-retirement-solutions/intro'),
  ('sender_name', 'Ryan Cahill')
ON CONFLICT (key) DO NOTHING;

-- Enable Row Level Security on all new tables
ALTER TABLE raw_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppression ENABLE ROW LEVEL SECURITY;
ALTER TABLE lead_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE processed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE crawl_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE icp_titles ENABLE ROW LEVEL SECURITY;
ALTER TABLE icp_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE icp_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE leadforce_activities ENABLE ROW LEVEL SECURITY;
