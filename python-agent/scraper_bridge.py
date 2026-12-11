"""LeadForce CRM Scraper Bridge for `scrapegraph_sensenova` and `service.crawl_api`.

Normalizes extracted educator / staff directories into the LeadForce CRM webhook
contract and delivers them to `POST /api/leads/ingest` (persisted in Neon Postgres):

{
  "scraper_run_id": "run_001",
  "client_id": "CLIENT_UUID",
  "leads": [
    {
      "lead_id": 12345,
      "lead_name": "...",
      "lead_email": "...",
      "school_district": "...",
      "state": "CA",
      "source_url": "https://...",
      "qualification_status": "verified"
    }
  ],
  "not_delivered": {"manual_review": 0, "rejected": 0}
}
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_API_URL = "https://leadforce-crm.alfred-virtualsolutions.workers.dev"
DEFAULT_CRAWL_API_URL = "http://127.0.0.1:8787"


def load_env() -> None:
    for candidate in (REPO_ROOT / ".env.local", REPO_ROOT / ".env"):
        if candidate.is_file():
            load_dotenv(candidate, override=False)


def normalize_extracted_leads(
    raw_items: list[dict[str, Any]],
    *,
    scraper_run_id: str,
    client_id: str,
    school_district: str,
    state: str,
    source_url: str,
    qualification_status: str = "verified",
) -> dict[str, Any]:
    """Convert raw extracted staff dicts into the exact LeadForce CRM ingest payload."""
    leads: list[dict[str, Any]] = []
    manual_review = 0
    rejected = 0

    for idx, item in enumerate(raw_items, start=1):
        if not isinstance(item, dict):
            rejected += 1
            continue
        name = str(item.get("lead_name") or item.get("name") or item.get("full_name") or "").strip()
        email = str(item.get("lead_email") or item.get("email") or "").strip().lower()
        if not email or "@" not in email:
            if name:
                manual_review += 1
            else:
                rejected += 1
            continue
        if not name:
            name = email.split("@")[0].replace(".", " ").title()

        raw_id = item.get("lead_id") or item.get("id")
        if raw_id is None or str(raw_id).strip() == "":
            digest = hashlib.sha256(f"{email}:{source_url}".encode("utf-8")).hexdigest()[:10]
            raw_id = int(digest, 16) % 10_000_000

        leads.append(
            {
                "lead_id": raw_id,
                "lead_name": name,
                "lead_email": email,
                "school_district": str(item.get("school_district") or school_district).strip()
                or "Unassigned District",
                "state": str(item.get("state") or state).strip().upper(),
                "source_url": str(item.get("source_url") or source_url).strip(),
                "qualification_status": str(
                    item.get("qualification_status") or qualification_status
                ).strip().lower(),
            }
        )

    return {
        "scraper_run_id": scraper_run_id,
        "client_id": client_id,
        "leads": leads,
        "not_delivered": {
            "manual_review": manual_review,
            "rejected": rejected,
        },
    }


def extract_records_from_graph_result(result: Any) -> list[dict[str, Any]]:
    """Unwrap common ScrapeGraph / SenseNova output containers into a list of dicts."""
    if isinstance(result, list):
        return [x for x in result if isinstance(x, dict)]
    if isinstance(result, dict):
        for key in ("leads", "staff", "contacts", "people", "results", "items", "data"):
            val = result.get(key)
            if isinstance(val, list):
                return [x for x in val if isinstance(x, dict)]
        if "email" in result or "lead_email" in result:
            return [result]
    return []


def post_ingest_payload(
    payload: dict[str, Any],
    *,
    api_base_url: str,
    ingest_api_key: str | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Deliver a normalized scraper payload to `POST /api/leads/ingest`."""
    url = f"{api_base_url.rstrip('/')}/api/leads/ingest"
    headers = {"Content-Type": "application/json"}
    if ingest_api_key and ingest_api_key.strip():
        headers["Authorization"] = f"Bearer {ingest_api_key.strip()}"

    if http_client is not None:
        resp = http_client.post(url, json=payload, headers=headers, timeout=30.0)
        resp.raise_for_status()
        return resp.json()

    with httpx.Client(timeout=30.0) as client:
        resp = client.post(url, json=payload, headers=headers)
        resp.raise_for_status()
        return resp.json()


def run_sensenova_scrape(
    *,
    prompt: str,
    urls: list[str],
    search_query: str | None = None,
) -> Any:
    """Run SmartScraperGraph, SmartScraperMultiGraph, or SearchGraph via scrapegraph_sensenova."""
    try:
        from scrapegraph_sensenova import (  # type: ignore[import-not-found]
            SearchGraph,
            SenseNovaClient,
            SmartScraperGraph,
            SmartScraperMultiGraph,
        )
    except ImportError as exc:
        raise RuntimeError(
            "scrapegraph_sensenova is not installed in this Python environment. "
            "Install it in python-agent/.venv and set SENSENOVA_API_KEY."
        ) from exc

    llm = SenseNovaClient()
    if search_query:
        return SearchGraph(prompt=prompt, llm=llm).run()
    if len(urls) > 1:
        return SmartScraperMultiGraph(prompt=prompt, source=urls, llm=llm).run()
    return SmartScraperGraph(prompt, urls[0], llm).run()


def run_crawl_api_scrape(
    *,
    crawl_api_url: str,
    target_url: str,
    prompt: str,
    client_id: str,
) -> Any:
    """Call local `python -m service.crawl_api --host 0.0.0.0 --port 8787`."""
    endpoint = f"{crawl_api_url.rstrip('/')}/crawl"
    with httpx.Client(timeout=60.0) as client:
        resp = client.post(
            endpoint,
            json={"url": target_url, "prompt": prompt, "client_id": client_id},
        )
        resp.raise_for_status()
        return resp.json()


def main(argv: list[str] | None = None) -> int:
    load_env()
    parser = argparse.ArgumentParser(description="LeadForce CRM scraper ingestion bridge.")
    parser.add_argument(
        "--mode",
        choices=("sensenova", "crawl-api", "deliver-json"),
        required=True,
    )
    parser.add_argument("--api-url", default=os.environ.get("LEADFORCE_API_URL", DEFAULT_API_URL))
    parser.add_argument("--ingest-key", default=os.environ.get("INGEST_API_KEY", ""))
    parser.add_argument("--crawl-api-url", default=os.environ.get("CRAWL_API_URL", DEFAULT_CRAWL_API_URL))
    parser.add_argument("--run-id", default=f"run_{int(time.time())}")
    parser.add_argument("--client-id", default="")
    parser.add_argument("--district", default="")
    parser.add_argument("--state", default="CA")
    parser.add_argument("--prompt", default="List all staff names and emails")
    parser.add_argument("--url", action="append", default=[], help="Target directory URL (repeatable).")
    parser.add_argument("--file", default="", help="JSON payload file for --mode deliver-json.")
    parser.add_argument("--dry-run", action="store_true", help="Print payload without posting.")
    args = parser.parse_args(argv)

    if args.mode == "deliver-json":
        if not args.file:
            print("--file is required for --mode deliver-json")
            return 2
        payload = json.loads(Path(args.file).read_text(encoding="utf-8"))
    else:
        if not args.client_id or not args.url:
            print("--client-id and at least one --url are required.")
            return 2
        if args.mode == "sensenova":
            raw = run_sensenova_scrape(prompt=args.prompt, urls=args.url)
        else:
            raw = run_crawl_api_scrape(
                crawl_api_url=args.crawl_api_url,
                target_url=args.url[0],
                prompt=args.prompt,
                client_id=args.client_id,
            )
        records = extract_records_from_graph_result(raw)
        payload = normalize_extracted_leads(
            records,
            scraper_run_id=args.run_id,
            client_id=args.client_id,
            school_district=args.district,
            state=args.state,
            source_url=args.url[0],
        )

    if args.dry_run:
        print(json.dumps(payload, indent=2))
        return 0

    result = post_ingest_payload(
        payload,
        api_base_url=args.api_url,
        ingest_api_key=args.ingest_key,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
