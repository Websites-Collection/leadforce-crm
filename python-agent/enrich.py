"""Enrichment and email validation module for LeadForce CRM / VBS Agent OS.

Supports:
- Tavily web search for district signals
- Apollo people search & match enrichment
- Clearout instant email verification (safe_to_send == "yes" only)
- MXToolbox REST API with local DNS fallback
"""

from __future__ import annotations

import logging
import os
import time
from typing import Any

import dns.resolver
import requests

log = logging.getLogger("enrich")

DEFAULT_TITLES = [
    "Superintendent",
    "Assistant Superintendent",
    "Chief Business Official",
    "Director of Human Resources",
    "Benefits",
    "Payroll",
    "Director of Finance",
]


def _get_titles() -> list[str]:
    raw = os.getenv("TARGET_TITLES", "")
    if not raw.strip():
        return DEFAULT_TITLES
    return [t.strip() for t in raw.split(",") if t.strip()]


def _post(url: str, headers: dict[str, str], payload: dict[str, Any], retries: int = 3) -> dict[str, Any]:
    for i in range(retries):
        r = requests.post(url, headers=headers, json=payload, timeout=60)
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep((2**i) * 3)
            continue
        r.raise_for_status()
        return r.json()
    raise RuntimeError(f"{url} failed after {retries} tries")


def tavily_search(query: str, days: int = 2, max_results: int = 8) -> list[dict[str, Any]]:
    from tavily import TavilyClient

    c = TavilyClient(api_key=os.environ["TAVILY_API_KEY"])
    res = c.search(query, topic="news", days=days, max_results=max_results)
    return [
        {
            "title": x.get("title", ""),
            "source_url": x.get("url", ""),
            "content": x.get("content", ""),
            "published_at": x.get("published_date"),
        }
        for x in res.get("results", [])
    ]


def apollo_find_contacts(domain: str, limit: int = 3) -> list[dict[str, Any]]:
    api_key = os.getenv("APOLLO_API_KEY", "").strip()
    if not api_key:
        return []
    headers = {"x-api-key": api_key, "Content-Type": "application/json"}
    data = _post(
        "https://api.apollo.io/api/v1/mixed_people/api_search",
        headers,
        {
            "q_organization_domains_list": [domain],
            "person_titles": _get_titles(),
            "per_page": limit,
        },
    )
    return data.get("people", [])


def apollo_enrich(person: dict[str, Any]) -> dict[str, Any]:
    api_key = os.getenv("APOLLO_API_KEY", "").strip()
    if not api_key:
        return {}
    headers = {"x-api-key": api_key, "Content-Type": "application/json"}
    data = _post(
        "https://api.apollo.io/api/v1/people/match",
        headers,
        {
            "id": person.get("id"),
            "first_name": person.get("first_name"),
            "last_name": person.get("last_name"),
            "organization_name": (person.get("organization") or {}).get("name"),
            "reveal_personal_emails": False,
        },
    )
    p = data.get("person") or {}
    return {
        "full_name": p.get("name"),
        "title": p.get("title"),
        "email": p.get("email"),
        "linkedin_url": p.get("linkedin_url"),
        "apollo_id": p.get("id"),
    }


def clearout_verify(email: str) -> dict[str, Any]:
    api_key = os.getenv("CLEAROUT_API_KEY", "").strip()
    if not api_key:
        return {"email_status": "unknown", "safe_to_send": "no"}
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    data = _post("https://api.clearout.io/v2/email_verify/instant", headers, {"email": email})
    d = data.get("data") or {}
    status = str(d.get("status") or "unknown").lower()
    safe = str(d.get("safe_to_send") or "").lower()
    if not safe:
        safe = "yes" if status == "valid" else "no"
    return {"email_status": status, "safe_to_send": safe}


def mx_check(domain: str) -> dict[str, Any]:
    key = os.getenv("MXTOOLBOX_API_KEY", "").strip()
    if key:
        try:
            r = requests.get(
                "https://api.mxtoolbox.com/api/v1/Lookup/mx/",
                params={"argument": domain},
                headers={"Authorization": key},
                timeout=15,
            )
            if r.ok:
                return {"mx_ok": not r.json().get("Failed"), "mx_source": "mxtoolbox"}
        except requests.RequestException as e:
            log.warning("mxtoolbox failed, using local DNS: %s", e)

    try:
        ans = dns.resolver.resolve(domain, "MX", lifetime=10)
        return {"mx_ok": len(ans) > 0, "mx_source": "dns"}
    except Exception:
        return {"mx_ok": False, "mx_source": "dns"}


def extract_domain(url_or_domain: str) -> str:
    val = (url_or_domain or "").strip().lower()
    if not val:
        return ""
    if "://" in val:
        val = val.split("://", 1)[1]
    val = val.split("/", 1)[0].split(":", 1)[0]
    if val.startswith("www."):
        val = val[4:]
    return val


def enrich_district(district: dict[str, Any], cache: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    domain = extract_domain(district.get("domain") or district.get("website_url") or district.get("website") or "")
    if not domain:
        return []
    if domain in cache:
        return cache[domain]
    mx = mx_check(domain)
    out: list[dict[str, Any]] = []
    if mx["mx_ok"]:
        for person in apollo_find_contacts(domain):
            c = apollo_enrich(person)
            if not c.get("email"):
                continue
            c.update(clearout_verify(c["email"]))
            c.update({"district_id": district["id"], "domain": domain, **mx})
            out.append(c)
    cache[domain] = out
    return out
