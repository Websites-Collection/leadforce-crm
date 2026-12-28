"""FastAPI worker wrapping Crawl4AI (`crawler.py`) for asynchronous Activepieces F2a/F2b dispatch."""

from __future__ import annotations

import os
from typing import Any

import requests
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException

from crawler import crawl_all

app = FastAPI(title="LeadForce District Crawler Worker", version="1.0.0")


async def run_crawl_job(job: dict[str, Any]) -> None:
    d = job["district"]
    website = d.get("website_url") or d.get("website") or ""
    domain = website.replace("https://", "").replace("http://", "").split("/")[0].removeprefix("www.")
    payload: dict[str, Any] = {
        "district_id": int(d["id"]),
        "leads": [],
        "error": None,
    }
    try:
        leads = await crawl_all(
            [{"id": int(d["id"]), "district_name": d.get("name") or d.get("district_name"), "website_url": website}],
            intent=job.get("intent", "educator_retirement"),
        )
        for lead in leads:
            lead.update(
                {
                    "district_name": d.get("name") or d.get("district_name"),
                    "domain": domain,
                }
            )
        payload["leads"] = leads
    except Exception as exc:
        payload["error"] = str(exc)[:500]

    requests.post(
        job["callback_url"],
        json=payload,
        timeout=30,
        headers={"Authorization": f"Bearer {job['callback_token']}"},
    )


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/jobs", status_code=202)
async def jobs(job: dict[str, Any], bg: BackgroundTasks, x_api_key: str = Header(default="")) -> dict[str, bool]:
    expected = os.environ.get("WORKER_API_KEY", "")
    if not expected or x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid X-API-Key")
    bg.add_task(run_crawl_job, job)
    return {"accepted": True}
