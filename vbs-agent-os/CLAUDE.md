# VBS Agent OS — Operating Instructions

- **System of Record:** Supabase project `vmrywxbmthgvtuoxdnjh` (`leadforce-financial-advisor`).
- **CRM Layer:** LeadForce CRM (`/api/leads`, `/api/leads/status`, `/api/activities`).
- **Outreach Safety:** Keep `outreach_control.paused = true` and `settings.sending_paused = 'true'` until human review is complete. Never send cold outreach through Resend; restrict Resend to transactional notifications and approved client reports.
- **Timezone:** All schedules run on `America/Chicago` (US Central).
- **Security:** Never commit `.env` files or plain-text API keys. Exclude `node_modules/`, `__pycache__/`, `.venv/`, `.env`, and `.git/` from desktop sync.
