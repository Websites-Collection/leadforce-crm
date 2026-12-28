# 00_CONTEXT.md — Master System Architecture

- **Orchestrator:** Activepieces (`F1`–`F12`) + Python Pipeline (`python-agent/district_monitor.py`, `pipeline.py`, `crawler.py`, `enrich.py`, `worker.py`).
- **Production Agents (`A1`–`A6`):**
  - `A1`: Campaign Watcher (4x/day CST + health/keepalive)
  - `A2`: Send-Safety & Compliance Gate ("Prime")
  - `A3`: Appointment Ledger & Client Reporter
  - `A4`: Reply Triage & Booking Agent
  - `A5`: Lead Factory (Tavily/Exa + Crawl4AI + Apollo + Clearout + MX)
  - `A6`: VBS Growth Agent (SEC IAPD `IA_INDVL` feed)
- **Secondary Agents (`A7`–`A10`):** Drive Librarian (`A7`), Content/Media (`A8`–`A10`).
- **4 Primary Workflows:** `W1_campaign_watcher.json`, `W2_compliance_gate.json`, `W3_appointment_ledger.json`, `W4_reply_triage_booking.json`.
