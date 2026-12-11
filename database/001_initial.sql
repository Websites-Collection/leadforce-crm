-- Review and run on a dedicated Neon branch before deployment.
BEGIN;
CREATE SCHEMA IF NOT EXISTS crm;
CREATE TABLE crm.clients (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE crm.organizations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, state text, website text);
CREATE TABLE crm.contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid REFERENCES crm.organizations(id), name text NOT NULL, email text, role text, verification_status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX contacts_email_unique ON crm.contacts(lower(trim(email))) WHERE email IS NOT NULL AND trim(email)<>'';
CREATE TABLE crm.signals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid REFERENCES crm.organizations(id), title text NOT NULL, source_url text NOT NULL CHECK(source_url ~ '^https?://'), publication_date date, effective_date date, discovered_at timestamptz NOT NULL DEFAULT now(), verification_status text NOT NULL DEFAULT 'pending');
CREATE TABLE crm.leads (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid NOT NULL REFERENCES crm.clients(id), contact_id uuid NOT NULL REFERENCES crm.contacts(id), signal_id uuid REFERENCES crm.signals(id), stage text NOT NULL DEFAULT 'discovered', UNIQUE(contact_id));
CREATE TABLE crm.suppressions (email_normalized text PRIMARY KEY CHECK(email_normalized=lower(trim(email_normalized))), reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE crm.tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), client_id uuid REFERENCES crm.clients(id), title text NOT NULL, status text NOT NULL DEFAULT 'open', due_at timestamptz);
COMMIT;
