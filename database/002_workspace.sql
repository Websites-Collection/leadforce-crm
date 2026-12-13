-- Single-owner workspace snapshots. The earlier relational schema is independent.
CREATE SCHEMA IF NOT EXISTS crm;
CREATE TABLE IF NOT EXISTS crm.workspaces (
 owner_id text PRIMARY KEY,
 version integer NOT NULL CHECK (version > 0),
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON crm.workspaces FROM PUBLIC;
