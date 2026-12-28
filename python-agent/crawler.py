"""Crawl4AI multi-crawler for school district staff directories (adapted for Educator Retirement & K-12 intents)."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from typing import Any, List, Optional
from urllib import robotparser
from urllib.parse import urljoin, urlparse

from pydantic import BaseModel, Field

log = logging.getLogger("crawler")
UA = os.getenv("CRAWLER_USER_AGENT", "DistrictSignalBot/1.0 (+contact: ops@dailyretirementsolutions.com)")

INTENTS: dict[str, dict[str, list[str]]] = {
    "educator_retirement": {
        "titles": [
            "superintendent",
            "human resources",
            "hr",
            "benefits",
            "payroll",
            "business",
            "finance",
            "fiscal",
            "chief",
            "director",
        ],
        "keywords": [
            "human-resources",
            "benefits",
            "payroll",
            "business-services",
            "fiscal",
            "retirement",
            "staff",
            "directory",
        ],
    },
    "cybersecurity": {
        "titles": ["technology", "information", "cio", "cto", "network", "security"],
        "keywords": ["technology", "it-", "information-systems", "staff", "directory"],
    },
    "curriculum": {
        "titles": ["curriculum", "instruction", "academic", "assistant superintendent"],
        "keywords": ["curriculum", "instruction", "academics", "staff", "directory"],
    },
    "procurement": {
        "titles": ["purchasing", "business", "finance", "cfo", "procurement"],
        "keywords": ["purchasing", "business-services", "finance", "bids", "staff"],
    },
    "facilities": {
        "titles": ["facilities", "operations", "maintenance", "transportation"],
        "keywords": ["facilities", "operations", "maintenance", "staff", "directory"],
    },
}

DIR_HINTS = ["staff-directory", "directory", "staff", "administration", "leadership", "human-resources", "benefits"]

_robots: dict[str, robotparser.RobotFileParser | None] = {}


class Person(BaseModel):
    full_name: str
    title: str
    department: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None


class People(BaseModel):
    people: List[Person] = Field(default_factory=list)


def allowed(url: str) -> bool:
    parsed = urlparse(url)
    root = f"{parsed.scheme}://{parsed.netloc}"
    if root not in _robots:
        rp = robotparser.RobotFileParser(root + "/robots.txt")
        try:
            rp.read()
        except Exception:
            rp = None
        _robots[root] = rp
    rp = _robots[root]
    return True if rp is None else rp.can_fetch(UA, url)


def rank_links(links: list[dict[str, Any]], base: str, intent: str, top: int = 6) -> list[str]:
    cfg = INTENTS.get(intent, INTENTS["educator_retirement"])
    kws = cfg["keywords"] + DIR_HINTS
    host = urlparse(base).netloc.removeprefix("www.")
    scored: dict[str, int] = {}
    for link in links:
        href = urljoin(base, link.get("href", ""))
        parsed = urlparse(href)
        if parsed.netloc.removeprefix("www.") != host or href.lower().endswith((".pdf", ".jpg", ".png", ".docx")):
            continue
        text = (href + " " + (link.get("text") or "")).lower()
        score = sum(2 if k in href.lower() else 1 for k in kws if k in text)
        if score:
            clean_href = href.split("#")[0]
            scored[clean_href] = max(score, scored.get(clean_href, 0))
    return [u for u, _ in sorted(scored.items(), key=lambda x: -x[1])[:top]]


def title_match(title: str | None, intent: str) -> bool:
    t = (title or "").lower()
    cfg = INTENTS.get(intent, INTENTS["educator_retirement"])
    return any(k in t for k in cfg["titles"])


async def crawl_district(
    crawler: Any,
    district: dict[str, Any],
    intent: str,
    llm_cfg: Any,
    sem: asyncio.Semaphore,
) -> list[dict[str, Any]]:
    from crawl4ai import CacheMode, CrawlerRunConfig
    from crawl4ai.extraction_strategy import LLMExtractionStrategy

    base = district.get("website_url") or district.get("website")
    if not base or not allowed(base):
        return []
    async with sem:
        home = await crawler.arun(url=base, config=CrawlerRunConfig(cache_mode=CacheMode.BYPASS))
    if not home.success:
        log.warning("homepage failed %s: %s", base, home.error_message)
        return []

    targets = rank_links(home.links.get("internal", []), base, intent)
    strategy = LLMExtractionStrategy(
        llm_config=llm_cfg,
        schema=People.model_json_schema(),
        extraction_type="schema",
        instruction=(
            "Extract every staff member listed on this page with full name, title, department, "
            "email and phone. Only use text on the page. NEVER construct or guess emails."
        ),
        input_format="markdown",
        chunk_token_threshold=3000,
        overlap_rate=0.05,
    )
    cfg = CrawlerRunConfig(extraction_strategy=strategy, cache_mode=CacheMode.BYPASS)
    leads: list[dict[str, Any]] = []

    for url in targets:
        if not allowed(url):
            continue
        async with sem:
            res = await crawler.arun(url=url, config=cfg)
            await asyncio.sleep(1.5)
        if not res.success or not res.extracted_content:
            continue
        try:
            blocks = json.loads(res.extracted_content)
        except ValueError:
            continue
        if isinstance(blocks, dict):
            blocks = [blocks]
        for b in blocks:
            for p in (b.get("people") or []):
                if p.get("full_name") and title_match(p.get("title"), intent):
                    em = (p.get("email") or "").strip().lower()
                    valid_em = em if re.match(r"^[^@\s]+@[^@\s]+\.\w+$", em) else None
                    leads.append(
                        {
                            **p,
                            "email": valid_em,
                            "district_id": district["id"],
                            "source_url": url,
                            "intent": intent,
                        }
                    )

    seen: set[tuple[str, str]] = set()
    uniq: list[dict[str, Any]] = []
    for lead in leads:
        k = (lead["full_name"].lower(), lead["title"].lower())
        if k not in seen:
            seen.add(k)
            uniq.append(lead)
    return uniq


async def crawl_all(districts: list[dict[str, Any]], intent: str = "educator_retirement", concurrency: int = 3) -> list[dict[str, Any]]:
    from crawl4ai import AsyncWebCrawler, BrowserConfig, LLMConfig

    llm_cfg = LLMConfig(
        provider=f"openai/{os.getenv('CRAWL_LLM', 'gpt-4o-mini')}",
        api_token=os.getenv("OPENAI_API_KEY"),
    )
    browser = BrowserConfig(headless=True, user_agent=UA)
    sem = asyncio.Semaphore(concurrency)
    async with AsyncWebCrawler(config=browser) as crawler:
        tasks = [crawl_district(crawler, d, intent, llm_cfg, sem) for d in districts]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    out: list[dict[str, Any]] = []
    for d, r in zip(districts, results):
        if isinstance(r, Exception):
            log.error("%s failed: %s", d.get("district_name") or d.get("name"), r)
        else:
            out.extend(r)
    return out
