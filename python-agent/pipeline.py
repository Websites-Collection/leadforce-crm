"""Signal-to-Meeting Pipeline (`pipeline.py`) wired to Supabase (`vmrywxbmthgvtuoxdnjh`) & LeadForce CRM.

Stages:
  ingest   -> import JSON leads into raw_leads
  enrich   -> Apollo email match + Clearout verify + MX check
  qualify  -> ICP scoring against icp_titles / icp_states / icp_config
  push     -> POST /api/leads to LeadForce CRM + build 5-step drip schedule
  drip     -> Respects outreach_control.paused & settings.sending_paused; logs /api/activities
  finalize -> Closes finished sequences (booked, opted_out, bounced, no_response + 90d cooldown)
  reenter  -> Re-enters cooldown leads when a new signal >= 4 arrives after outcome_at
  all      -> Runs enrich -> qualify -> push -> drip -> finalize -> reenter
"""

from __future__ import annotations

import argparse
import json
import logging
import os
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import psycopg
import requests
from dotenv import load_dotenv
from openai import OpenAI
from psycopg.rows import dict_row

from enrich import apollo_enrich, apollo_find_contacts, clearout_verify, mx_check

load_dotenv()
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("pipeline")

CENTRAL = ZoneInfo("America/Chicago")
COOLDOWN_DAYS = 90
MAX_SEQUENCES_12M = 2

MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
BOOKING_LINK = os.getenv("BOOKING_LINK", "https://cal.com/daily-retirement-solutions/intro")
CRM_BASE = os.getenv("LEADFORCE_BASE_URL", "https://leadforce-crm.alfred-virtualsolutions.workers.dev").rstrip("/")
CRM_KEY = os.getenv("INGEST_API_KEY", os.getenv("LEADFORCE_API_KEY", ""))

DRIP = [
    (0, "email", "personal opener citing the verified retirement/district signal"),
    (1, "linkedin", "connection note referencing the signal"),
    (2, "email", "short follow-up with one educational CalSTRS/403(b) insight"),
    (3, "call", "call task with talking points"),
    (4, "email", "closing note stating this is the last message unless something changes"),
]


def db() -> psycopg.Connection[dict[str, Any]]:
    dsn = os.environ.get("SUPABASE_DATABASE_URL") or os.environ["DATABASE_URL"]
    return psycopg.connect(dsn, row_factory=dict_row)


def crm_call(path: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not CRM_KEY:
        raise RuntimeError("INGEST_API_KEY / LEADFORCE_API_KEY is not set")
    headers = {"Authorization": f"Bearer {CRM_KEY}", "Content-Type": "application/json"}
    r = requests.post(f"{CRM_BASE}/api{path}", headers=headers, json=payload, timeout=60)
    r.raise_for_status()
    return r.json()


def is_sending_paused(cur: psycopg.Cursor[dict[str, Any]]) -> bool:
    cur.execute("SELECT paused, delivery_mode FROM outreach_control LIMIT 1")
    ctrl = cur.fetchone()
    if ctrl and (ctrl["paused"] or ctrl["delivery_mode"] == "disabled"):
        return True
    cur.execute("SELECT value FROM settings WHERE key = 'sending_paused'")
    s = cur.fetchone()
    return bool(s and str(s["value"]).lower() == "true")


def ingest(path: str) -> None:
    with open(path, encoding="utf-8") as f:
        rows = json.load(f)
    with db() as conn, conn.cursor() as cur:
        for r in rows:
            cur.execute(
                """INSERT INTO raw_leads (district_id, district_name, domain, full_name, title, department, email, phone, source_url, intent)
                   VALUES (%(district_id)s, %(district_name)s, %(domain)s, %(full_name)s, %(title)s, %(department)s, %(email)s, %(phone)s, %(source_url)s, %(intent)s)
                   ON CONFLICT DO NOTHING""",
                {
                    k: r.get(k)
                    for k in (
                        "district_id",
                        "district_name",
                        "domain",
                        "full_name",
                        "title",
                        "department",
                        "email",
                        "phone",
                        "source_url",
                        "intent",
                    )
                },
            )
    log.info("Ingested %d raw lead rows", len(rows))


def enrich_batch(size: int = 50) -> None:
    with db() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM raw_leads WHERE status = 'raw' ORDER BY id LIMIT %s", (size,))
        for lead in cur.fetchall():
            try:
                email = lead["email"]
                if not email and lead["domain"]:
                    for p in apollo_find_contacts(lead["domain"], 5):
                        if (p.get("name") or "").lower() == (lead["full_name"] or "").lower():
                            email = apollo_enrich(p).get("email")
                            break
                if not email:
                    cur.execute(
                        "UPDATE raw_leads SET status='rejected', reject_reason='no_email', updated_at=now() WHERE id=%s",
                        (lead["id"],),
                    )
                    continue
                v = clearout_verify(email)
                mx = mx_check(email.split("@")[1])
                cur.execute(
                    """UPDATE raw_leads
                       SET email=%s, email_status=%s, safe_to_send=%s, mx_ok=%s, status='enriched', updated_at=now()
                       WHERE id=%s""",
                    (email.lower(), v["email_status"], v["safe_to_send"], mx["mx_ok"], lead["id"]),
                )
            except Exception as exc:
                log.error("enrich %s failed: %s", lead["id"], exc)


def qualify() -> None:
    with db() as conn, conn.cursor() as cur:
        cur.execute("SELECT keyword FROM icp_titles")
        titles = [r["keyword"].lower() for r in cur.fetchall()]
        cur.execute("SELECT state FROM icp_states")
        states = {r["state"].upper() for r in cur.fetchall()}
        cur.execute("SELECT key, value FROM icp_config")
        cfg = {r["key"]: int(r["value"]) for r in cur.fetchall()}
        min_enr = cfg.get("min_enrollment", 1000)
        pass_score = cfg.get("pass_score", 60)

        cur.execute(
            """SELECT l.*, d.employee_count AS enrollment, d.state AS district_state
               FROM raw_leads l
               LEFT JOIN school_district_catalog d ON d.id = l.district_id
               WHERE l.status = 'enriched'"""
        )
        for lead in cur.fetchall():
            blocked = lead["safe_to_send"] != "yes" or not lead["mx_ok"]
            cur.execute("SELECT 1 FROM suppression WHERE email = lower(%s)", (lead["email"],))
            suppressed = cur.fetchone() is not None

            score = 0
            t = (lead["title"] or "").lower()
            if any(k in t for k in titles):
                score += 40
            if lead["safe_to_send"] == "yes":
                score += 30
            if lead["mx_ok"]:
                score += 15
            if (lead.get("enrollment") or 0) >= min_enr:
                score += 15
            d_state = (lead.get("district_state") or "").upper()
            if states and d_state and d_state not in states:
                score -= 30

            if blocked or suppressed or score < pass_score:
                reason = "suppressed" if suppressed else ("email_not_safe" if blocked else "icp_below_threshold")
                cur.execute(
                    "UPDATE raw_leads SET status='rejected', icp_score=%s, reject_reason=%s, updated_at=now() WHERE id=%s",
                    (score, reason, lead["id"]),
                )
            else:
                cur.execute(
                    "UPDATE raw_leads SET status='qualified', icp_score=%s, updated_at=now() WHERE id=%s",
                    (score, lead["id"]),
                )


def write_message(oai: OpenAI, lead: dict[str, Any], signal: dict[str, Any], purpose: str, channel: str) -> dict[str, str]:
    prompt = (
        f"Write a {channel} message for a California K-12 educator/district prospect.\n"
        f"Name: {lead['full_name']} ({lead['title']}) at {lead['district_name']}.\n"
        f"Purpose: {purpose}.\n"
        f"Recent signal (factual, cite naturally, do not exaggerate): {signal['title']} - {signal['summary']} ({signal['source_url']})\n"
        f"Rules: under 90 words, no hype, no fake familiarity, never infer personal retirement intent, "
        f"one clear ask, booking link: {BOOKING_LINK}.\n"
        'Return JSON {"subject": str, "body": str}.'
    )
    r = oai.responses.create(model=MODEL, input=prompt)
    txt = r.output_text.strip().strip("`").removeprefix("json").strip()
    return json.loads(txt)


def push_to_crm(limit: int = 25) -> None:
    with db() as conn, conn.cursor() as cur:
        cur.execute("SELECT value FROM settings WHERE key = 'crm_enabled'")
        row = cur.fetchone()
        crm_enabled = bool(row and str(row["value"]).lower() == "true")

        cur.execute(
            """SELECT l.*, s.id::text AS sig_id, s.headline AS st, s.quote AS ss, s.source_url AS su
               FROM raw_leads l
               JOIN LATERAL (
                 SELECT id, headline, quote, source_url
                 FROM signals
                 WHERE institution_name ILIKE l.district_name
                 ORDER BY confidence_score DESC NULLS LAST, created_at DESC
                 LIMIT 1
               ) s ON TRUE
               WHERE l.status = 'qualified'
               ORDER BY l.icp_score DESC NULLS LAST
               LIMIT %s""",
            (limit,),
        )
        today_ct = datetime.now(CENTRAL).date()
        for lead in cur.fetchall():
            try:
                crm_id = lead.get("crm_id")
                if crm_enabled:
                    res = crm_call(
                        "/leads",
                        {
                            "name": lead["full_name"],
                            "email": lead["email"],
                            "phone": lead["phone"],
                            "company": lead["district_name"],
                            "job_title": lead["title"],
                            "source": "district-signal-bot",
                            "notes": f"Signal: {lead['st']} ({lead['su']})",
                        },
                    )
                    crm_id = str(res.get("crm_id") or res.get("id") or "")

                cur.execute(
                    "UPDATE raw_leads SET status='pushed', crm_id=%s, last_signal_id=%s, updated_at=now() WHERE id=%s",
                    (crm_id, lead["sig_id"], lead["id"]),
                )
                cur.execute("SELECT COALESCE(MAX(sequence_no), 0) + 1 AS seq FROM outreach WHERE lead_id=%s", (lead["id"],))
                seq = cur.fetchone()["seq"]
                for step, (off, ch, _purpose) in enumerate(DRIP, start=1):
                    cur.execute(
                        """INSERT INTO outreach (lead_id, sequence_no, step, channel, scheduled_for, status)
                           VALUES (%s, %s, %s, %s, %s, 'review')
                           ON CONFLICT (lead_id, sequence_no, step) DO NOTHING""",
                        (lead["id"], seq, step, ch, today_ct + timedelta(days=off)),
                    )
            except Exception as exc:
                log.error("push_to_crm %s failed: %s", lead["id"], exc)


def run_drip() -> None:
    oai = OpenAI()
    with db() as conn, conn.cursor() as cur:
        if is_sending_paused(cur):
            log.info("Sending is PAUSED (outreach_control.paused=true or settings.sending_paused=true). Skipping drip.")
            return

        cur.execute("SELECT value FROM settings WHERE key = 'crm_enabled'")
        row = cur.fetchone()
        crm_enabled = bool(row and str(row["value"]).lower() == "true")

        cur.execute(
            """SELECT o.id AS oid, o.step, o.channel, l.*, s.headline AS st, s.quote AS ss, s.source_url AS su
               FROM outreach o
               JOIN raw_leads l ON l.id = o.lead_id
               LEFT JOIN LATERAL (
                 SELECT headline, quote, source_url FROM signals WHERE id::text = l.last_signal_id LIMIT 1
               ) s ON TRUE
               WHERE o.status = 'ready' AND o.scheduled_for <= (now() AT TIME ZONE 'America/Chicago')::date"""
        )
        for r in cur.fetchall():
            cur.execute(
                "SELECT 1 FROM bookings WHERE email = lower(%s) UNION SELECT 1 FROM suppression WHERE email = lower(%s)",
                (r["email"], r["email"]),
            )
            if cur.fetchone():
                cur.execute("UPDATE outreach SET status='skipped', updated_at=now() WHERE lead_id=%s AND status IN ('pending','ready','review','paused')", (r["id"],))
                continue
            try:
                purpose = DRIP[r["step"] - 1][2]
                msg = write_message(
                    oai,
                    r,
                    {"title": r.get("st") or "", "summary": r.get("ss") or "", "source_url": r.get("su") or ""},
                    purpose,
                    r["channel"],
                )
                if crm_enabled and r.get("crm_id"):
                    crm_call(
                        "/activities",
                        {
                            "lead_id": r["crm_id"],
                            "type": r["channel"],
                            "subject": msg.get("subject", ""),
                            "body": msg["body"],
                            "send": False,
                        },
                    )
                cur.execute(
                    "UPDATE outreach SET status='sent', subject=%s, body=%s, sent_at=now(), updated_at=now() WHERE id=%s",
                    (msg.get("subject"), msg["body"], r["oid"]),
                )
            except Exception as exc:
                log.error("drip %s failed: %s", r["oid"], exc)
                cur.execute("UPDATE outreach SET status='failed', last_error=%s, updated_at=now() WHERE id=%s", (str(exc)[:400], r["oid"]))


def finalize_drip() -> None:
    with db() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT l.id, l.email, l.crm_id, l.sequences_run
               FROM raw_leads l
               WHERE l.status = 'pushed' AND l.outcome IS NULL
                 AND NOT EXISTS (
                   SELECT 1 FROM outreach o WHERE o.lead_id = l.id AND o.status IN ('pending','ready','review','paused')
                 )"""
        )
        for lead in cur.fetchall():
            cur.execute("SELECT 1 FROM bookings WHERE email = lower(%s)", (lead["email"],))
            booked = cur.fetchone() is not None
            cur.execute("SELECT reason FROM suppression WHERE email = lower(%s)", (lead["email"],))
            sup = cur.fetchone()
            if booked:
                outcome, nxt = "booked", None
            elif sup:
                outcome, nxt = ("bounced" if sup["reason"] == "bounce" else "opted_out"), None
            else:
                outcome, nxt = "no_response", date.today() + timedelta(days=COOLDOWN_DAYS)
            status = "closed" if outcome in ("booked", "opted_out", "bounced") else "cooldown"
            cur.execute(
                """UPDATE raw_leads
                   SET outcome=%s, outcome_at=now(), next_eligible_date=%s,
                       sequences_run=COALESCE(sequences_run, 0) + 1, status=%s, updated_at=now()
                   WHERE id=%s""",
                (outcome, nxt, status, lead["id"]),
            )
            cur.execute(
                "INSERT INTO lead_history (lead_id, event, outcome) VALUES (%s, 'sequence_completed', %s)",
                (lead["id"], outcome),
            )


def reenter() -> None:
    with db() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT l.id, s.id::text AS sid
               FROM raw_leads l
               JOIN LATERAL (
                 SELECT id FROM signals
                 WHERE institution_name ILIKE l.district_name
                   AND confidence_score >= 80
                   AND created_at > l.outcome_at
                   AND id::text IS DISTINCT FROM l.last_signal_id
                 ORDER BY confidence_score DESC, created_at DESC
                 LIMIT 1
               ) s ON TRUE
               WHERE l.status = 'cooldown'
                 AND l.next_eligible_date <= (now() AT TIME ZONE 'America/Chicago')::date
                 AND l.sequences_run < %s""",
            (MAX_SEQUENCES_12M,),
        )
        for lead in cur.fetchall():
            cur.execute(
                "UPDATE raw_leads SET status='qualified', outcome=NULL, last_signal_id=%s, updated_at=now() WHERE id=%s",
                (lead["sid"], lead["id"]),
            )
            cur.execute(
                "INSERT INTO lead_history (lead_id, event, signal_id) VALUES (%s, 'reentered', %s)",
                (lead["id"], lead["sid"]),
            )
        cur.execute(
            "UPDATE raw_leads SET status='archived', updated_at=now() WHERE status='cooldown' AND sequences_run >= %s",
            (MAX_SEQUENCES_12M,),
        )


def main() -> None:
    ap = argparse.ArgumentParser(description="LeadForce Signal-to-Meeting Pipeline")
    ap.add_argument("stage", choices=["ingest", "enrich", "qualify", "push", "drip", "finalize", "reenter", "all"])
    ap.add_argument("--file", help="Path to JSON file for ingest stage")
    args = ap.parse_args()

    if args.stage == "ingest":
        if not args.file:
            ap.error("--file is required for ingest")
        ingest(args.file)
    if args.stage in ("enrich", "all"):
        enrich_batch()
    if args.stage in ("qualify", "all"):
        qualify()
    if args.stage in ("push", "all"):
        push_to_crm()
    if args.stage in ("drip", "all"):
        run_drip()
    if args.stage in ("finalize", "all"):
        finalize_drip()
    if args.stage in ("reenter", "all"):
        reenter()


if __name__ == "__main__":
    main()
