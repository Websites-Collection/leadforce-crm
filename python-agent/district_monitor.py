"""District Signal Monitor adapted for Supabase (`vmrywxbmthgvtuoxdnjh`) and America/Chicago.

Reads districts from `public.school_district_catalog` and active sources from `public.signal_sources`,
searches via Tavily or OpenAI web search, deduplicates against `public.signals` (by normalized source_url),
writes verified signals to Supabase, optionally triggers Crawl4AI (`--intent`), and logs to `public.workflow_runs`.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import logging
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from urllib.parse import urlparse, urlunparse
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client

from enrich import extract_domain, tavily_search

load_dotenv()
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("district_monitor")

CENTRAL = ZoneInfo("America/Chicago")
SUPABASE_URL = os.getenv("SUPABASE_URL", "https://vmrywxbmthgvtuoxdnjh.supabase.co")
MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
SEARCH_TOOL = os.getenv("OPENAI_SEARCH_TOOL", "web_search_preview")
MIN_SCORE = int(os.getenv("MIN_SCORE", "2"))
MAX_WORKERS = int(os.getenv("MAX_WORKERS", "4"))

SIGNAL_TYPES = [
    "Early Retirement Incentive",
    "PARS Retirement Incentive",
    "SERP Retirement Incentive",
    "Pension Rulemaking",
    "Leadership Retirement",
    "Budget / Staffing",
    "Board Agenda",
]

PROMPT = """You monitor California and US K-12 school districts for educator retirement and benefits signals.
District: {name} ({state}). Website: {website}
Search query: {query}
Find items published in the last {hours} hours. Use ONLY verified sources.
Return ONLY a JSON array (no prose, no code fences). Each item:
{{"title": str, "summary": "1-2 sentences", "source_url": str,
"published_at": "YYYY-MM-DD", "signal_type": one of {types},
"score": int 1-5 (5 = highly actionable), "suggested_action": str}}
Rules: every item must have a real https source_url and date from your search. Never invent facts."""


def normalize_url(u: str) -> str:
    p = urlparse(u.strip())
    return urlunparse((p.scheme.lower(), p.netloc.lower().removeprefix("www."), p.path.rstrip("/"), "", "", ""))


def make_hash(url: str, title: str) -> str:
    return hashlib.sha256(f"{normalize_url(url)}|{title.strip().lower()}".encode()).hexdigest()


def parse_json(text: str) -> list[dict]:
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    start, end = cleaned.find("["), cleaned.rfind("]")
    if start == -1 or end == -1:
        return []
    return json.loads(cleaned[start : end + 1])


def run_query(oai: OpenAI, district: dict, q_text: str, hours: int, retries: int = 3) -> list[dict]:
    name = district.get("district_name") or district.get("name") or ""
    state = district.get("state") or "CA"
    website = district.get("website_url") or district.get("website") or ""

    if os.getenv("SEARCH_PROVIDER", "tavily") == "tavily" and os.getenv("TAVILY_API_KEY"):
        results = tavily_search(f"{name} {q_text}", days=max(1, hours // 24), max_results=8)
        if not results:
            return []
        prompt = PROMPT.split("Search query:")[0] + (
            f"Candidate results (use only these, do not invent): {json.dumps(results)}\n"
            f"Return ONLY a JSON array with keys title, summary, source_url, published_at, "
            f"signal_type (one of {SIGNAL_TYPES}), score (1-5), suggested_action."
        )
        r = oai.responses.create(model=MODEL, input=prompt)
        return parse_json(r.output_text)

    prompt = PROMPT.format(name=name, state=state, website=website, query=q_text, hours=hours, types=SIGNAL_TYPES)
    for attempt in range(retries):
        try:
            r = oai.responses.create(model=MODEL, tools=[{"type": SEARCH_TOOL}], input=prompt)
            return parse_json(r.output_text)
        except Exception as e:
            wait = (2**attempt) * 3
            log.warning("%s attempt %d failed: %s (retry in %ds)", name, attempt + 1, e, wait)
            time.sleep(wait)
    raise RuntimeError(f"query for {name} failed after {retries} attempts")


def validate_item(item: dict, district: dict) -> dict | None:
    url = (item.get("source_url") or "").strip()
    title = (item.get("title") or "").strip()
    pub = (item.get("published_at") or "").strip()
    if not url.startswith("https://") or not title or not re.match(r"^\d{4}-\d{2}-\d{2}$", pub):
        return None
    try:
        score = int(item.get("score", 0))
    except (ValueError, TypeError):
        return None
    if score < MIN_SCORE:
        return None
    stype = item.get("signal_type", "Board Agenda")
    return {
        "district_id": district["id"],
        "source_url": url,
        "state": (district.get("state") or "CA")[:2].upper(),
        "county": district.get("county"),
        "institution_name": district.get("district_name") or district.get("name"),
        "signal_type": stype if stype in SIGNAL_TYPES else "Board Agenda",
        "headline": title[:500],
        "quote": (item.get("summary") or "")[:1000],
        "published_date": pub,
        "published_date_verified": True,
        "discovery_date": datetime.now(timezone.utc).isoformat(),
        "verification_status": "verified",
        "confidence_score": min(100, score * 20),
        "_hash": make_hash(url, title),
        "_score": score,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="District Retirement Signal Monitor")
    ap.add_argument("--date", help="YYYY-MM-DD label (default: today, America/Chicago)")
    ap.add_argument("--hours", type=int, default=48, help="lookback window in hours")
    ap.add_argument("--limit", type=int, default=10, help="max districts to process")
    ap.add_argument("--state", default="CALIFORNIA", help="target state filter in school_district_catalog")
    ap.add_argument("--intent", choices=["educator_retirement", "cybersecurity", "curriculum", "procurement", "facilities"])
    ap.add_argument("--dry-run", action="store_true", help="skip Supabase writes")
    args = ap.parse_args()

    date_str = args.date or datetime.now(CENTRAL).strftime("%Y-%m-%d")
    started = datetime.now(timezone.utc).isoformat()
    sb_key = os.environ["SUPABASE_SERVICE_KEY"]
    sb = create_client(SUPABASE_URL, sb_key)
    oai = OpenAI()

    districts = (
        sb.table("school_district_catalog")
        .select("id,district_name,state,city,county,website_url,directory_url,verification_status")
        .ilike("state", f"%{args.state}%")
        .not_.is_("website_url", "null")
        .order("updated_at", desc=False)
        .limit(args.limit)
        .execute()
        .data
    )
    log.info("Loaded %d districts for %s (date=%s)", len(districts), args.state, date_str)

    query_template = '"early retirement" OR "PARS" OR "SERP" OR "retirement incentive" OR "403(b)"'
    found: dict[str, dict] = {}
    errors: list[str] = []

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(run_query, oai, d, query_template, args.hours): d for d in districts}
        for fut in as_completed(futs):
            d = futs[fut]
            try:
                for raw_item in fut.result():
                    v = validate_item(raw_item, d)
                    if v:
                        found.setdefault(v["_hash"], v)
            except Exception as exc:
                msg = f"district {d['id']} ({d.get('district_name')}): {exc}"
                errors.append(msg)
                log.error(msg)

    signals = list(found.values())
    if signals:
        existing_urls = {
            normalize_url(r["source_url"])
            for r in (sb.table("signals").select("source_url").execute().data or [])
            if r.get("source_url")
        }
        signals = [s for s in signals if normalize_url(s["source_url"]) not in existing_urls]

    log.info("%d new verified signals after URL deduplication", len(signals))

    if args.dry_run:
        for s in signals[:10]:
            log.info("[DRY-RUN score=%s] %s | %s | %s", s["_score"], s["institution_name"], s["headline"], s["source_url"])
    else:
        if signals:
            db_rows = [
                {k: v for k, v in s.items() if not k.startswith("_") and k != "district_id"}
                for s in signals
            ]
            sb.table("signals").insert(db_rows).execute()

        if args.intent and signals:
            from crawler import crawl_all

            hot_ids = {s["district_id"] for s in signals if s["_score"] >= int(os.getenv("ENRICH_MIN_SCORE", "4"))}
            hot_districts = [d for d in districts if d["id"] in hot_ids]
            if hot_districts:
                leads = asyncio.run(crawl_all(hot_districts, args.intent))
                if leads:
                    raw_rows = [
                        {
                            "district_id": l["district_id"],
                            "district_name": next(
                                (d["district_name"] for d in hot_districts if d["id"] == l["district_id"]),
                                "",
                            ),
                            "domain": extract_domain(
                                next((d["website_url"] for d in hot_districts if d["id"] == l["district_id"]), "")
                            ),
                            "full_name": l.get("full_name"),
                            "title": l.get("title"),
                            "department": l.get("department"),
                            "email": l.get("email"),
                            "phone": l.get("phone"),
                            "source_url": l.get("source_url"),
                            "intent": l.get("intent"),
                            "status": "raw",
                        }
                        for l in leads
                    ]
                    sb.table("raw_leads").insert(raw_rows).execute()

        sb.table("workflow_runs").insert(
            {
                "workflow_name": "District Signal Monitor (Python)",
                "status": "completed" if not errors else "partial",
                "items_processed": len(districts),
                "items_succeeded": len(signals),
                "items_failed": len(errors),
                "error_summary": "\n".join(errors)[:2000] if errors else None,
                "started_at": started,
                "completed_at": datetime.now(timezone.utc).isoformat(),
                "details": {"date": date_str, "state": args.state, "signals_found": len(signals)},
            }
        ).execute()

    sys.exit(1 if errors and not signals else 0)


if __name__ == "__main__":
    main()
