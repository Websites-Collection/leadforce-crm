"""Twenty CRM Cloud MCP + REST connector and Neon-to-Twenty lead sync worker.

Connects LeadForce CRM's live Neon PostgreSQL lead feed (`GET /api/leads`) to a
running Twenty CRM workspace (default: `https://twenty-crm-cloud.gentle-freedom.workers.dev`),
following the `use-twenty-mcp` URL normalization & record-link conventions and
Cloudflare Access Service Token guardrails.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_LEADFORCE_API_URL = "https://leadforce-crm.alfred-virtualsolutions.workers.dev"
DEFAULT_TWENTY_URL = "https://twenty-crm-cloud.gentle-freedom.workers.dev"


def load_env() -> None:
    for candidate in (
        REPO_ROOT / ".env.local",
        REPO_ROOT / ".env",
        Path(__file__).resolve().parent / ".env",
    ):
        if candidate.is_file():
            load_dotenv(candidate, override=False)


def normalize_twenty_origin(raw_url: str) -> str:
    """Normalize any Twenty workspace host/URL to its bare origin (no trailing slash or `/mcp`)."""
    cleaned = raw_url.strip()
    if not cleaned:
        raise ValueError("Twenty workspace URL is required.")
    if not cleaned.startswith(("http://", "https://")):
        host_part = cleaned.split("/", 1)[0].lower()
        is_local = (
            host_part == "localhost"
            or host_part.startswith(("localhost:", "127.", "[::1]"))
            or host_part.endswith(".localhost")
            or ".localhost:" in host_part
        )
        cleaned = f"{'http' if is_local else 'https'}://{cleaned}"

    cleaned = cleaned.rstrip("/")
    if cleaned.endswith("/mcp"):
        cleaned = cleaned[:-4].rstrip("/")

    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Invalid Twenty workspace URL: {raw_url}")
    return f"{parsed.scheme}://{parsed.netloc}"


def normalize_twenty_mcp_url(raw_url: str, mode: str | None = None) -> str:
    """Normalize a Twenty workspace URL to its Streamable HTTP MCP URL (`.../mcp`)."""
    origin = normalize_twenty_origin(raw_url)
    base = f"{origin}/mcp"
    if mode in ("direct", "meta"):
        return f"{base}?mode={mode}"
    return base


def build_twenty_record_link(workspace_origin: str, object_singular: str, record_id: str) -> str:
    """Build a direct Twenty UI link per the `use-twenty-mcp` output contract."""
    origin = normalize_twenty_origin(workspace_origin)
    return f"{origin}/object/{object_singular}/{record_id}"


def build_twenty_headers(
    *,
    api_key: str | None = None,
    cf_access_client_id: str | None = None,
    cf_access_client_secret: str | None = None,
) -> dict[str, str]:
    """Build auth headers for Twenty REST/MCP without logging or exposing secrets."""
    headers: dict[str, str] = {"Content-Type": "application/json"}
    if api_key and api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"
    if cf_access_client_id and cf_access_client_id.strip() and cf_access_client_secret and cf_access_client_secret.strip():
        headers["CF-Access-Client-Id"] = cf_access_client_id.strip()
        headers["CF-Access-Client-Secret"] = cf_access_client_secret.strip()
    return headers


def split_person_name(full_name: str, fallback_email: str) -> tuple[str, str]:
    parts = [p for p in (full_name or "").strip().split() if p]
    if len(parts) >= 2:
        return parts[0], " ".join(parts[1:])
    if len(parts) == 1:
        return parts[0], ""
    local = (fallback_email.split("@", 1)[0] if "@" in fallback_email else "Contact").replace(".", " ")
    fallback_parts = [p.capitalize() for p in local.split() if p]
    if len(fallback_parts) >= 2:
        return fallback_parts[0], " ".join(fallback_parts[1:])
    return (fallback_parts[0] if fallback_parts else "Contact"), ""


def fetch_neon_leads(
    *,
    leadforce_api_url: str,
    limit: int = 50,
    district: str | None = None,
    state: str | None = None,
    search: str | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Fetch live verified leads from LeadForce CRM (`GET /api/leads`)."""
    params: dict[str, Any] = {"limit": max(1, min(500, limit))}
    if district:
        params["district"] = district
    if state:
        params["state"] = state
    if search:
        params["search"] = search

    url = f"{leadforce_api_url.rstrip('/')}/api/leads"
    if http_client is not None:
        resp = http_client.get(url, params=params, timeout=20.0)
        resp.raise_for_status()
        return resp.json()

    with httpx.Client(timeout=20.0) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        return resp.json()


def _extract_twenty_records(payload: Any, list_key: str) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    if isinstance(data, dict) and isinstance(data.get(list_key), list):
        return [r for r in data[list_key] if isinstance(r, dict)]
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(payload.get(list_key), list):
        return [r for r in payload[list_key] if isinstance(r, dict)]
    return []


def _extract_created_id(payload: Any, singular_key: str) -> str | None:
    if not isinstance(payload, dict):
        return None
    if isinstance(payload.get("id"), str):
        return payload["id"]
    data = payload.get("data")
    if isinstance(data, dict):
        if isinstance(data.get("id"), str):
            return data["id"]
        for key in (singular_key, f"create{singular_key.capitalize()}"):
            nested = data.get(key)
            if isinstance(nested, dict) and isinstance(nested.get("id"), str):
                return nested["id"]
    return None


def probe_twenty_workspace(
    *,
    twenty_url: str,
    api_key: str | None = None,
    cf_access_client_id: str | None = None,
    cf_access_client_secret: str | None = None,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Check Twenty MCP reachability and REST API authentication status."""
    origin = normalize_twenty_origin(twenty_url)
    mcp_url = normalize_twenty_mcp_url(origin)
    headers = build_twenty_headers(
        api_key=api_key,
        cf_access_client_id=cf_access_client_id,
        cf_access_client_secret=cf_access_client_secret,
    )

    def _run(client: httpx.Client) -> dict[str, Any]:
        # follow_redirects=False guarantees Access credentials are never forwarded cross-origin
        mcp_resp = client.head(mcp_url, headers=headers, follow_redirects=False, timeout=12.0)
        rest_status: int | None = None
        rest_ok = False
        if api_key and api_key.strip():
            rest_resp = client.get(
                f"{origin}/rest/people",
                params={"limit": 1},
                headers=headers,
                follow_redirects=False,
                timeout=12.0,
            )
            rest_status = rest_resp.status_code
            rest_ok = rest_resp.status_code == 200
        return {
            "workspace_origin": origin,
            "mcp_url": mcp_url,
            "mcp_http_status": mcp_resp.status_code,
            "mcp_reachable": mcp_resp.status_code < 500,
            "api_key_configured": bool(api_key and api_key.strip()),
            "cf_access_service_token_configured": bool(
                cf_access_client_id and cf_access_client_secret
            ),
            "rest_http_status": rest_status,
            "rest_authenticated": rest_ok,
        }

    try:
        if http_client is not None:
            return _run(http_client)
        with httpx.Client() as client:
            return _run(client)
    except Exception as exc:  # noqa: BLE001
        return {
            "workspace_origin": origin,
            "mcp_url": mcp_url,
            "mcp_reachable": False,
            "error": str(exc),
        }


def sync_leads_to_twenty(
    *,
    leads: list[dict[str, Any]],
    twenty_url: str,
    api_key: str | None = None,
    cf_access_client_id: str | None = None,
    cf_access_client_secret: str | None = None,
    dry_run: bool = False,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Idempotently sync LeadForce Neon leads into Twenty CRM (`companies` + `people`)."""
    origin = normalize_twenty_origin(twenty_url)

    normalized_plan: list[dict[str, Any]] = []
    districts_seen: set[str] = set()
    for lead in leads:
        email = str(lead.get("email") or "").strip().lower()
        if not email or "@" not in email:
            continue
        first_name, last_name = split_person_name(str(lead.get("name") or ""), email)
        district = str(lead.get("employer") or "Unassigned District").strip()
        state = str(lead.get("state") or "").strip().upper()
        job_title = str(lead.get("job_title") or lead.get("audience") or "Educator").strip()
        districts_seen.add(district)
        normalized_plan.append(
            {
                "neon_id": str(lead.get("id") or ""),
                "firstName": first_name,
                "lastName": last_name,
                "email": email,
                "companyName": district,
                "state": state,
                "jobTitle": job_title,
            }
        )

    if dry_run:
        return {
            "mode": "dry-run",
            "workspace_origin": origin,
            "mcp_url": normalize_twenty_mcp_url(origin),
            "planned_companies": sorted(districts_seen),
            "planned_people_count": len(normalized_plan),
            "sample_people": normalized_plan[:5],
        }

    if not api_key or not api_key.strip():
        raise ValueError(
            "TWENTY_API_KEY is required for live writes to Twenty CRM. "
            f"Create an API key in {origin}/settings/developers and set TWENTY_API_KEY in .env.local."
        )

    headers = build_twenty_headers(
        api_key=api_key,
        cf_access_client_id=cf_access_client_id,
        cf_access_client_secret=cf_access_client_secret,
    )

    def _execute(client: httpx.Client) -> dict[str, Any]:
        company_cache: dict[str, str] = {}
        companies_created = 0
        people_created = 0
        people_skipped = 0
        created_links: list[dict[str, str]] = []
        errors: list[str] = []

        # Load existing companies to avoid duplicates
        existing_comp_resp = client.get(
            f"{origin}/rest/companies",
            params={"limit": 200},
            headers=headers,
            follow_redirects=False,
            timeout=20.0,
        )
        if existing_comp_resp.status_code == 200:
            for comp in _extract_twenty_records(existing_comp_resp.json(), "companies"):
                cname = str(comp.get("name") or "").strip().lower()
                cid = comp.get("id")
                if cname and isinstance(cid, str):
                    company_cache[cname] = cid

        # Load existing people emails to avoid duplicates
        existing_emails: set[str] = set()
        existing_people_resp = client.get(
            f"{origin}/rest/people",
            params={"limit": 200},
            headers=headers,
            follow_redirects=False,
            timeout=20.0,
        )
        if existing_people_resp.status_code == 200:
            for person in _extract_twenty_records(existing_people_resp.json(), "people"):
                emails_obj = person.get("emails")
                if isinstance(emails_obj, dict):
                    primary = str(emails_obj.get("primaryEmail") or "").strip().lower()
                    if primary:
                        existing_emails.add(primary)

        for item in normalized_plan:
            if item["email"] in existing_emails:
                people_skipped += 1
                continue

            comp_key = item["companyName"].lower()
            company_id = company_cache.get(comp_key)
            if not company_id:
                comp_resp = client.post(
                    f"{origin}/rest/companies",
                    headers=headers,
                    json={
                        "name": item["companyName"],
                        "address": {"addressState": item["state"]} if item["state"] else {},
                    },
                    follow_redirects=False,
                    timeout=20.0,
                )
                if comp_resp.status_code in (200, 201):
                    company_id = _extract_created_id(comp_resp.json(), "company")
                    if company_id:
                        company_cache[comp_key] = company_id
                        companies_created += 1
                else:
                    errors.append(
                        f"Company '{item['companyName']}' failed (HTTP {comp_resp.status_code})"
                    )

            person_body: dict[str, Any] = {
                "name": {"firstName": item["firstName"], "lastName": item["lastName"]},
                "emails": {"primaryEmail": item["email"]},
                "jobTitle": item["jobTitle"],
                "city": item["state"],
            }
            if company_id:
                person_body["companyId"] = company_id

            person_resp = client.post(
                f"{origin}/rest/people",
                headers=headers,
                json=person_body,
                follow_redirects=False,
                timeout=20.0,
            )
            if person_resp.status_code in (200, 201):
                people_created += 1
                existing_emails.add(item["email"])
                pid = _extract_created_id(person_resp.json(), "person")
                if pid:
                    created_links.append(
                        {
                            "name": f"{item['firstName']} {item['lastName']}".strip(),
                            "email": item["email"],
                            "url": build_twenty_record_link(origin, "person", pid),
                        }
                    )
            else:
                errors.append(f"Person '{item['email']}' failed (HTTP {person_resp.status_code})")

        return {
            "mode": "live",
            "workspace_origin": origin,
            "companies_created": companies_created,
            "people_created": people_created,
            "people_skipped_existing": people_skipped,
            "created_links": created_links[:25],
            "errors": errors[:20],
        }

    if http_client is not None:
        return _execute(http_client)
    with httpx.Client() as client:
        return _execute(client)


def main(argv: list[str] | None = None) -> int:
    load_env()
    parser = argparse.ArgumentParser(
        description="Sync live LeadForce Neon leads into Twenty CRM Cloud."
    )
    parser.add_argument(
        "--mode",
        choices=("check", "sync"),
        default="check",
        help="check = inspect Twenty MCP/REST + Neon lead count; sync = push Neon leads to Twenty.",
    )
    parser.add_argument(
        "--leadforce-url",
        default=os.environ.get("LEADFORCE_API_URL", DEFAULT_LEADFORCE_API_URL),
    )
    parser.add_argument(
        "--twenty-url",
        default=os.environ.get("TWENTY_CRM_URL", DEFAULT_TWENTY_URL),
    )
    parser.add_argument("--limit", type=int, default=25, help="Max Neon leads to sync per run.")
    parser.add_argument("--district", default="", help="Optional school district filter.")
    parser.add_argument("--state", default="", help="Optional 2-letter state filter (e.g. CA).")
    parser.add_argument("--dry-run", action="store_true", help="Preview sync without writing to Twenty.")
    args = parser.parse_args(argv)

    api_key = os.environ.get("TWENTY_API_KEY")
    cf_id = os.environ.get("CF_ACCESS_CLIENT_ID")
    cf_secret = os.environ.get("CF_ACCESS_CLIENT_SECRET")

    if args.mode == "check":
        twenty_probe = probe_twenty_workspace(
            twenty_url=args.twenty_url,
            api_key=api_key,
            cf_access_client_id=cf_id,
            cf_access_client_secret=cf_secret,
        )
        neon_data = fetch_neon_leads(
            leadforce_api_url=args.leadforce_url,
            limit=5,
            district=args.district or None,
            state=args.state or None,
        )
        print(
            json.dumps(
                {
                    "twenty": twenty_probe,
                    "neon_feed": {
                        "total_leads": neon_data.get("totalLeads", 0),
                        "verified_leads": neon_data.get("verifiedLeads", 0),
                        "districts": neon_data.get("districts", []),
                    },
                },
                indent=2,
            )
        )
        return 0

    neon_data = fetch_neon_leads(
        leadforce_api_url=args.leadforce_url,
        limit=args.limit,
        district=args.district or None,
        state=args.state or None,
    )
    result = sync_leads_to_twenty(
        leads=neon_data.get("leads", []),
        twenty_url=args.twenty_url,
        api_key=api_key,
        cf_access_client_id=cf_id,
        cf_access_client_secret=cf_secret,
        dry_run=args.dry_run,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
