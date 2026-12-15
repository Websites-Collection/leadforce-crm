"""Autonomous LeadForce CRM Operations Worker powered by Google Antigravity SDK.

Connects to either the deployed Cloudflare Worker or local Express LeadForce CRM
instance, loads workspace Agent Skills (including cloned Twenty skills under
`.agents/skills`), and supports hosted Gemini (`LocalAgentConfig`) as well as
keyless local inference via LiteRT (`LiteRTAgentConfig`) or Ollama/LM Studio
(`LocalOpenAIAgentConfig`).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
from pathlib import Path
from typing import Any, Literal

import httpx
import pydantic
from dotenv import load_dotenv
from google.antigravity import (
    Agent,
    LiteRTAgentConfig,
    LocalAgentConfig,
    LocalOpenAIAgentConfig,
    ToolContext,
    types,
)
from google.antigravity.hooks import policy
from google.antigravity.triggers import TriggerContext, every
import twenty_sync

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SKILLS_DIR = REPO_ROOT / ".agents" / "skills"
DEFAULT_API_URL = "https://leadforce-crm.alfred-virtualsolutions.workers.dev"
DEFAULT_TWENTY_URL = "https://twenty-crm-cloud.gentle-freedom.workers.dev"
AI_STUDIO_KEYS_URL = "https://aistudio.google.com/app/api-keys"

logger = logging.getLogger("leadforce_agent")


class PriorityAction(pydantic.BaseModel):
    account: str = pydantic.Field(description="Client or target account name.")
    action: str = pydantic.Field(description="Concrete next outbound or ops action.")
    priority: Literal["immediate", "high", "medium", "low"] = pydantic.Field(
        description="Urgency tier for today's work queue."
    )
    rationale: str = pydantic.Field(description="Short evidence-based reason.")


class CrmOpsReport(pydantic.BaseModel):
    summary: str = pydantic.Field(description="Concise 1-3 sentence executive operations briefing.")
    priority_actions: list[PriorityAction] = pydantic.Field(
        default_factory=list,
        description="Ordered concrete actions for today's outbound pipeline.",
    )
    integrations_healthy: bool = pydantic.Field(
        description="Whether LeadForce CRM API health checks succeeded."
    )
    active_backend: str = pydantic.Field(
        description="Inference backend used (hosted, litert, or ollama)."
    )


def load_workspace_env() -> None:
    """Load .env.local and .env from repo root and python-agent without clobbering existing vars."""
    for candidate in (
        REPO_ROOT / ".env.local",
        REPO_ROOT / ".env",
        Path(__file__).resolve().parent / ".env",
    ):
        if candidate.is_file():
            load_dotenv(candidate, override=False)


def discover_skill_names(skills_dir: Path = DEFAULT_SKILLS_DIR) -> list[str]:
    """Return sorted names of valid Agent Skills (`<name>/SKILL.md`) under skills_dir."""
    if not skills_dir.is_dir():
        return []
    found: list[str] = []
    for entry in sorted(skills_dir.iterdir()):
        if entry.is_dir() and (entry / "SKILL.md").is_file():
            found.append(entry.name)
    return found


def has_valid_gemini_key(env: dict[str, str] | None = None) -> bool:
    source = env if env is not None else os.environ
    key = (source.get("GEMINI_API_KEY") or "").strip()
    return bool(key and key != "MY_GEMINI_API_KEY")


def create_crm_tools(
    api_base_url: str,
    http_client: httpx.Client | None = None,
    twenty_url: str = DEFAULT_TWENTY_URL,
) -> list[Any]:
    """Build custom LeadForce CRM tools bound to `api_base_url`."""
    base_url = api_base_url.rstrip("/")

    def _request(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        url = f"{base_url}{path}"
        if http_client is not None:
            response = http_client.request(method, url, json=payload, timeout=15.0)
            response.raise_for_status()
            return response.json()
        with httpx.Client(timeout=15.0) as client:
            response = client.request(method, url, json=payload)
            response.raise_for_status()
            return response.json()

    def get_crm_health(ctx: ToolContext) -> str:
        """Fetch live integration health from LeadForce CRM (`GET /api/integrations/health`).

        Args:
            ctx: Injected Antigravity ToolContext for session state persistence.
        """
        data = _request("GET", "/api/integrations/health")
        ctx.set_state("last_health", data)
        return json.dumps(data)

    def run_crm_briefing(
        clients_json: str = "[]",
        open_tasks_json: str = "[]",
        new_signals_json: str = "[]",
        follow_up: str = "",
        ctx: ToolContext | None = None,
    ) -> str:
        """Run the LeadForce CRM Gemini Interactions briefing endpoint (`POST /api/agent/run`).

        Args:
            clients_json: JSON array of client summaries (`name`, `company`, `pipelineValue`, `replyRate`).
            open_tasks_json: JSON array of open work queue tasks (`title`, `priority`, `status`).
            new_signals_json: JSON array of buying signals (`company`, `title`, `confidence`).
            follow_up: Optional follow-up question chained onto the previous interaction ID.
            ctx: Injected Antigravity ToolContext used to chain `previousInteractionId`.
        """
        try:
            clients = json.loads(clients_json) if clients_json else []
            open_tasks = json.loads(open_tasks_json) if open_tasks_json else []
            new_signals = json.loads(new_signals_json) if new_signals_json else []
        except json.JSONDecodeError as exc:
            return json.dumps({"error": f"Invalid JSON argument: {exc}"})

        body: dict[str, Any] = {
            "mode": "briefing",
            "context": {
                "clients": clients,
                "openTasks": open_tasks,
                "newSignals": new_signals,
            },
        }
        if ctx is not None:
            prev_id = ctx.get_state("last_interaction_id")
            if prev_id and follow_up.strip():
                body["previousInteractionId"] = prev_id
                body["followUp"] = follow_up.strip()

        data = _request("POST", "/api/agent/run", body)
        if ctx is not None and isinstance(data.get("interactionId"), str):
            ctx.set_state("last_interaction_id", data["interactionId"])
        return json.dumps(data)

    def score_crm_record(kind: str, record_json: str, ctx: ToolContext) -> str:
        """Score a buying signal or contact via the Gemini Decisions API (`POST /api/agent/score`).

        Args:
            kind: Record type — must be `"signal"` or `"contact"`.
            record_json: JSON object containing the signal or contact attributes.
            ctx: Injected Antigravity ToolContext tracking scored records.
        """
        if kind not in ("signal", "contact"):
            return json.dumps({"error": 'kind must be "signal" or "contact"'})
        try:
            record = json.loads(record_json)
        except json.JSONDecodeError as exc:
            return json.dumps({"error": f"Invalid record_json: {exc}"})

        data = _request("POST", "/api/agent/score", {"kind": kind, "context": record})
        scores = ctx.get_state("scored_records", [])
        scores.append({"kind": kind, "result": data})
        ctx.set_state("scored_records", scores)
        return json.dumps(data)

    def dispatch_crm_sync(action: str, entity: str, summary: str) -> str:
        """Mirror a CRM operations event through `POST /api/workers/sync`.

        Args:
            action: Short event verb such as `"signal_triaged"` or `"briefing_logged"`.
            entity: Target entity type such as `"signal"`, `"contact"`, or `"workspace"`.
            summary: Concise human-readable description (up to 240 chars).
        """
        data = _request(
            "POST",
            "/api/workers/sync",
            {"action": action, "entity": entity, "summary": summary[:240]},
        )
        return json.dumps(data)

    def list_neon_leads(
        limit: int = 25,
        district: str = "",
        state: str = "",
        ctx: ToolContext | None = None,
    ) -> str:
        """Fetch live verified leads from LeadForce CRM's Neon database (`GET /api/leads`).

        Args:
            limit: Maximum number of leads to retrieve (1-500).
            district: Optional school district filter (e.g. "Azusa Unified School District").
            state: Optional 2-letter US state filter (e.g. "CA").
            ctx: Injected Antigravity ToolContext caching the latest fetched batch.
        """
        data = twenty_sync.fetch_neon_leads(
            leadforce_api_url=base_url,
            limit=limit,
            district=district or None,
            state=state or None,
            http_client=http_client,
        )
        if ctx is not None:
            ctx.set_state("last_neon_leads", data.get("leads", []))
        return json.dumps(data)

    def sync_neon_leads_to_twenty(
        limit: int = 25,
        district: str = "",
        state: str = "",
        dry_run: bool = True,
    ) -> str:
        """Sync verified Neon leads from LeadForce CRM into Twenty CRM (`companies` + `people`).

        Args:
            limit: Maximum number of Neon leads to sync in this batch.
            district: Optional district filter.
            state: Optional state filter.
            dry_run: When True (default), returns the sync plan without writing to Twenty.
        """
        neon_data = twenty_sync.fetch_neon_leads(
            leadforce_api_url=base_url,
            limit=limit,
            district=district or None,
            state=state or None,
            http_client=http_client,
        )
        result = twenty_sync.sync_leads_to_twenty(
            leads=neon_data.get("leads", []),
            twenty_url=twenty_url,
            api_key=os.environ.get("TWENTY_API_KEY"),
            cf_access_client_id=os.environ.get("CF_ACCESS_CLIENT_ID"),
            cf_access_client_secret=os.environ.get("CF_ACCESS_CLIENT_SECRET"),
            dry_run=dry_run,
            http_client=http_client,
        )
        return json.dumps(result)

    return [
        get_crm_health,
        run_crm_briefing,
        score_crm_record,
        dispatch_crm_sync,
        list_neon_leads,
        sync_neon_leads_to_twenty,
    ]


def build_twenty_mcp_server(
    twenty_url: str = DEFAULT_TWENTY_URL,
    *,
    api_key: str | None = None,
    cf_access_client_id: str | None = None,
    cf_access_client_secret: str | None = None,
) -> types.McpStreamableHttpServer:
    """Build an Antigravity SDK Streamable HTTP MCP server entry for Twenty CRM."""
    mcp_url = twenty_sync.normalize_twenty_mcp_url(twenty_url)
    headers: dict[str, str] = {}
    if api_key and api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"
    if (
        cf_access_client_id
        and cf_access_client_id.strip()
        and cf_access_client_secret
        and cf_access_client_secret.strip()
    ):
        headers["CF-Access-Client-Id"] = cf_access_client_id.strip()
        headers["CF-Access-Client-Secret"] = cf_access_client_secret.strip()

    kwargs: dict[str, Any] = {"name": "twenty_crm_cloud", "url": mcp_url}
    if headers:
        kwargs["headers"] = headers
    return types.McpStreamableHttpServer(**kwargs)


def build_agent_config(
    *,
    backend: Literal["hosted", "litert", "ollama", "hermes"] = "hosted",
    api_base_url: str = DEFAULT_API_URL,
    twenty_url: str | None = DEFAULT_TWENTY_URL,
    attach_twenty_mcp: bool = True,
    model: str | None = None,
    litert_model_path: str | None = None,
    ollama_base_url: str = "http://localhost:11434/v1",
    hermes_base_url: str = "https://hermes.afterhourswellness.site/v1",
    skills_dir: Path = DEFAULT_SKILLS_DIR,
    interactive: bool = False,
    structured: bool = True,
    watch_interval_seconds: int | None = None,
    http_client: httpx.Client | None = None,
) -> LocalAgentConfig | LiteRTAgentConfig | LocalOpenAIAgentConfig:
    """Construct a Google Antigravity SDK config for LeadForce CRM + Twenty MCP."""
    resolved_twenty = (twenty_url or "").strip() or DEFAULT_TWENTY_URL
    tools = create_crm_tools(
        api_base_url=api_base_url,
        http_client=http_client,
        twenty_url=resolved_twenty,
    )
    skills_paths = [str(skills_dir.resolve())] if skills_dir.is_dir() else []
    mcp_servers: list[Any] = []
    if attach_twenty_mcp and resolved_twenty:
        mcp_servers.append(
            build_twenty_mcp_server(
                resolved_twenty,
                api_key=os.environ.get("TWENTY_API_KEY"),
                cf_access_client_id=os.environ.get("CF_ACCESS_CLIENT_ID"),
                cf_access_client_secret=os.environ.get("CF_ACCESS_CLIENT_SECRET"),
            )
        )

    system_instructions = (
        "You are the autonomous LeadForce CRM Operations Worker built with the Google "
        "Antigravity SDK. Inspect live CRM integration health, read verified Neon leads "
        "via list_neon_leads, sync them to Twenty CRM via sync_neon_leads_to_twenty or "
        "the twenty_crm_cloud MCP server (following the `use-twenty-mcp` skill and linking "
        "records back to the Twenty workspace origin), and score signals/contacts with the "
        "Decisions API tool. Never fabricate CRM metrics; cite tool output."
    )

    behavior = (
        types.AgentBehavior.INTERACTIVE if interactive else types.AgentBehavior.AUTONOMOUS
    )
    capabilities = types.CapabilitiesConfig(agent_behavior=behavior)
    budget = types.BudgetConfig(
        max_model_calls=12,
        max_tool_calls=24,
        max_total_tokens=120_000,
    )
    policies = [
        policy.deny("run_command"),
        policy.allow("*"),
    ]

    triggers: list[Any] = []
    if watch_interval_seconds and watch_interval_seconds > 0:
        async def poll_crm_health(ctx: TriggerContext) -> None:
            logger.info("Periodic CRM health trigger firing for %s", api_base_url)
            await ctx.send(
                "Run get_crm_health and report whether any integration transitioned out of Connected/Standby."
            )

        triggers.append(every(watch_interval_seconds, poll_crm_health))

    common_kwargs: dict[str, Any] = {
        "system_instructions": system_instructions,
        "tools": tools,
        "mcp_servers": mcp_servers,
        "skills_paths": skills_paths,
        "capabilities": capabilities,
        "budget_config": budget,
        "policies": policies,
        "triggers": triggers,
    }
    if structured:
        common_kwargs["response_schema"] = CrmOpsReport

    if backend == "litert":
        resolved_path = os.path.expanduser(
            litert_model_path or "~/.litert-lm/models/gemma4-26b/model.litertlm"
        )
        return LiteRTAgentConfig(model_path=resolved_path, **common_kwargs)

    if backend == "ollama":
        cfg = LocalOpenAIAgentConfig(
            model=model or "gemma4:26b",
            base_url=ollama_base_url,
            **common_kwargs,
        )
        return cfg.lightweight()

    if backend == "hermes":
        normalized_hermes = hermes_base_url.rstrip("/")
        if not normalized_hermes.endswith("/v1"):
            normalized_hermes = f"{normalized_hermes}/v1"
        cfg = LocalOpenAIAgentConfig(
            model=model or "hermes",
            base_url=normalized_hermes,
            **common_kwargs,
        )
        return cfg.lightweight()

    # Hosted Gemini (default): intentionally omit `model` unless explicitly specified
    # so the SDK default model is used without assuming identifiers.
    if model and model.strip():
        common_kwargs["model"] = model.strip()
    return LocalAgentConfig(**common_kwargs)


def run_preflight_check(
    api_base_url: str,
    backend: Literal["hosted", "litert", "ollama", "hermes"],
    skills_dir: Path = DEFAULT_SKILLS_DIR,
    twenty_url: str = DEFAULT_TWENTY_URL,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Check SDK readiness, workspace skills, Gemini auth, Twenty MCP, and CRM API reachability."""
    skills = discover_skill_names(skills_dir)
    key_present = has_valid_gemini_key()
    twenty_probe = twenty_sync.probe_twenty_workspace(
        twenty_url=twenty_url,
        api_key=os.environ.get("TWENTY_API_KEY"),
        cf_access_client_id=os.environ.get("CF_ACCESS_CLIENT_ID"),
        cf_access_client_secret=os.environ.get("CF_ACCESS_CLIENT_SECRET"),
        http_client=http_client,
    )

    health_status: dict[str, Any]
    try:
        url = f"{api_base_url.rstrip('/')}/api/integrations/health"
        if http_client is not None:
            resp = http_client.get(url, timeout=10.0)
        else:
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url)
        resp.raise_for_status()
        payload = resp.json()
        health_status = {
            "reachable": True,
            "http_status": resp.status_code,
            "integrations": [
                {"id": item.get("id"), "state": item.get("state")}
                for item in payload.get("items", [])
            ],
        }
    except Exception as exc:  # noqa: BLE001
        health_status = {"reachable": False, "error": str(exc)}

    auth_guidance = None
    if backend == "hosted" and not key_present:
        auth_guidance = (
            f"GEMINI_API_KEY is not set. Create a key at {AI_STUDIO_KEYS_URL} and add it to "
            ".env.local (or export GEMINI_API_KEY), or run keyless with --backend ollama or --backend litert."
        )

    return {
        "sdk": "google-antigravity",
        "backend": backend,
        "api_base_url": api_base_url,
        "gemini_api_key_configured": key_present,
        "auth_guidance": auth_guidance,
        "skills_dir": str(skills_dir.resolve()),
        "discovered_skills": skills,
        "twenty_mcp": twenty_probe,
        "crm_health": health_status,
    }


async def run_agent_task(args: argparse.Namespace) -> int:
    if args.mode == "check":
        report = run_preflight_check(
            api_base_url=args.api_url,
            backend=args.backend,
            skills_dir=Path(args.skills_dir),
            twenty_url=args.twenty_url,
        )
        print(json.dumps(report, indent=2))
        return 0

    if args.mode == "sync-twenty":
        neon_data = twenty_sync.fetch_neon_leads(
            leadforce_api_url=args.api_url,
            limit=args.limit,
            district=args.district or None,
            state=args.state or None,
        )
        result = twenty_sync.sync_leads_to_twenty(
            leads=neon_data.get("leads", []),
            twenty_url=args.twenty_url,
            api_key=os.environ.get("TWENTY_API_KEY"),
            cf_access_client_id=os.environ.get("CF_ACCESS_CLIENT_ID"),
            cf_access_client_secret=os.environ.get("CF_ACCESS_CLIENT_SECRET"),
            dry_run=args.dry_run,
        )
        print(json.dumps(result, indent=2))
        return 0

    if args.backend == "hosted" and not has_valid_gemini_key():
        print(
            f"GEMINI_API_KEY is required for --backend hosted.\n"
            f"1. Create an API key at: {AI_STUDIO_KEYS_URL}\n"
            f"2. Set $env:GEMINI_API_KEY='...' (or add it to .env.local)\n"
            f"Or run keyless with a local model: --backend ollama or --backend litert"
        )
        return 2

    interactive = args.mode == "interactive"
    structured = args.mode in ("briefing", "triage")
    config = build_agent_config(
        backend=args.backend,
        api_base_url=args.api_url,
        twenty_url=args.twenty_url,
        model=args.model,
        litert_model_path=args.litert_model_path,
        ollama_base_url=args.ollama_base_url,
        hermes_base_url=args.hermes_base_url,
        skills_dir=Path(args.skills_dir),
        interactive=interactive,
        structured=structured,
        watch_interval_seconds=args.interval if args.mode == "watch" else None,
    )

    async with Agent(config=config) as agent:
        if args.mode == "briefing":
            context_payload: dict[str, Any] = {}
            if args.context_file:
                context_payload = json.loads(Path(args.context_file).read_text(encoding="utf-8"))
            clients_arg = json.dumps(context_payload.get("clients", []))
            tasks_arg = json.dumps(context_payload.get("openTasks", []))
            signals_arg = json.dumps(context_payload.get("newSignals", []))
            prompt = (
                "Check LeadForce CRM health with get_crm_health, then run run_crm_briefing with "
                f"clients_json={json.dumps(clients_arg)}, open_tasks_json={json.dumps(tasks_arg)}, "
                f"new_signals_json={json.dumps(signals_arg)}, and return a structured CrmOpsReport "
                "grounded strictly in the returned tool output."
            )
            response = await agent.chat(prompt)
            structured_data = await response.structured_output()
            if structured_data is not None:
                print(json.dumps(structured_data, indent=2))
            else:
                print(await response.text())
            return 0

        if args.mode == "triage":
            if not args.company.strip() or not args.signal.strip():
                print("--company and --signal are required for --mode triage.")
                return 2
            record = {
                "company": args.company.strip(),
                "title": args.signal.strip(),
                "category": args.category.strip(),
                "confidence": args.confidence,
                "district": args.district.strip(),
            }
            prompt = (
                f"Use score_crm_record with kind='signal' and record_json={json.dumps(json.dumps(record))} "
                f"to obtain a calibrated Gemini Decisions score, check get_crm_health, and return a "
                f"structured CrmOpsReport prioritizing outbound follow-up for {args.company}."
            )
            response = await agent.chat(prompt)
            structured_data = await response.structured_output()
            if structured_data is not None:
                print(json.dumps(structured_data, indent=2))
            else:
                print(await response.text())
            return 0

        if args.mode == "watch":
            print(
                f"LeadForce Antigravity watch worker running every {args.interval}s "
                f"against {args.api_url}. Press Ctrl+C to stop."
            )
            try:
                while True:
                    await asyncio.sleep(args.interval)
            except (KeyboardInterrupt, asyncio.CancelledError):
                return 0

        # Interactive mode
        print(f"LeadForce Antigravity interactive session ({args.backend}). Type 'exit' to quit.")
        while True:
            try:
                user_msg = input("\nleadforce> ").strip()
            except EOFError:
                break
            if not user_msg or user_msg.lower() in ("exit", "quit"):
                break
            response = await agent.chat(user_msg)
            async for chunk in response:
                print(chunk, end="", flush=True)
            print()
        return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="LeadForce CRM autonomous worker built on Google Antigravity SDK."
    )
    parser.add_argument(
        "--mode",
        choices=("check", "briefing", "triage", "watch", "interactive", "sync-twenty"),
        default="check",
        help="Execution mode (default: check).",
    )
    parser.add_argument(
        "--backend",
        choices=("hosted", "litert", "ollama", "hermes"),
        default="hosted",
        help="Model backend: hosted Gemini, Hermes gateway, on-device LiteRT, or local Ollama/LM Studio.",
    )
    parser.add_argument(
        "--api-url",
        default=os.environ.get("LEADFORCE_API_URL", DEFAULT_API_URL),
        help="Target LeadForce CRM base URL (Cloudflare Worker or http://localhost:3000).",
    )
    parser.add_argument(
        "--twenty-url",
        default=os.environ.get("TWENTY_CRM_URL", DEFAULT_TWENTY_URL),
        help="Target Twenty CRM workspace URL (normalized to .../mcp for MCP).",
    )
    parser.add_argument("--limit", type=int, default=25, help="Max Neon leads for --mode sync-twenty.")
    parser.add_argument("--state", default="", help="Optional state filter for --mode sync-twenty.")
    parser.add_argument("--dry-run", action="store_true", help="Preview --mode sync-twenty without writing.")
    parser.add_argument(
        "--model",
        default=os.environ.get("ANTIGRAVITY_MODEL") or None,
        help="Optional explicit model identifier (left unset on hosted to use SDK default).",
    )
    parser.add_argument(
        "--litert-model-path",
        default=os.environ.get("LITERT_MODEL_PATH") or None,
        help="Path to .litertlm checkpoint when using --backend litert.",
    )
    parser.add_argument(
        "--ollama-base-url",
        default=os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434/v1"),
        help="OpenAI-compatible base URL when using --backend ollama.",
    )
    parser.add_argument(
        "--hermes-base-url",
        default=os.environ.get("HERMES_AI_BASE_URL", "https://hermes.afterhourswellness.site/v1"),
        help="Hermes OpenAI-compatible base URL when using --backend hermes.",
    )
    parser.add_argument(
        "--skills-dir",
        default=str(DEFAULT_SKILLS_DIR),
        help="Directory containing Agent Skill folders (each with SKILL.md).",
    )
    parser.add_argument(
        "--context-file",
        default="",
        help="Optional path to a JSON workspace snapshot for --mode briefing.",
    )
    parser.add_argument("--interval", type=int, default=300, help="Watch trigger interval in seconds.")
    parser.add_argument("--company", default="", help="Target company name for --mode triage.")
    parser.add_argument("--signal", default="", help="Buying signal headline for --mode triage.")
    parser.add_argument("--category", default="General", help="Signal category for --mode triage.")
    parser.add_argument("--confidence", type=int, default=80, help="Signal confidence (0-100).")
    parser.add_argument("--district", default="", help="Territory / district for --mode triage.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    load_workspace_env()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    args = parse_args(argv)
    return asyncio.run(run_agent_task(args))


if __name__ == "__main__":
    raise SystemExit(main())
