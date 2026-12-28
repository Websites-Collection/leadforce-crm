# 03_DATABASE_SCHEMA.md — Supabase ("District Bible") Schema

See `db/migrations/002_signal_to_meeting_pipeline.sql` for full DDL deployed to Supabase (`vmrywxbmthgvtuoxdnjh`):

- **Core District & Signal Tables:** `school_district_catalog`, `signal_sources`, `signals`, `clients`, `workflow_runs`, `outreach_control`
- **Signal-to-Meeting Pipeline Tables:** `raw_leads`, `lead_signals`, `bookings`, `outreach`, `suppression`, `lead_history`, `processed_events`, `crawl_log`, `usage_log`
- **ICP & Config Tables:** `icp_titles`, `icp_states`, `icp_config`, `settings`
- **Content Engine & CRM Tables:** `content_items`, `social_posts`, `leadforce_activities`
