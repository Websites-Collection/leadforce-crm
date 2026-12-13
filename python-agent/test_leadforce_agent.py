"""Unit tests for the LeadForce CRM Google Antigravity SDK Python worker."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import httpx
from google.antigravity import (
    LiteRTAgentConfig,
    LocalAgentConfig,
    LocalOpenAIAgentConfig,
)

import leadforce_agent as worker
import scraper_bridge
import twenty_sync


class FakeToolContext:
    def __init__(self) -> None:
        self._state: dict[str, object] = {}

    def get_state(self, key: str, default: object = None) -> object:
        return self._state.get(key, default)

    def set_state(self, key: str, value: object) -> None:
        self._state[key] = value


class LeadforceAntigravityWorkerTests(unittest.TestCase):
    def test_discovers_cloned_twenty_skills(self) -> None:
        skills = worker.discover_skill_names()
        for expected in (
            "create-app",
            "develop-app",
            "manage-app",
            "publish-app",
            "use-twenty-mcp",
        ):
            self.assertIn(expected, skills)

    def test_hosted_config_leaves_model_unset_by_default_and_attaches_skills(self) -> None:
        config = worker.build_agent_config(backend="hosted")
        self.assertIsInstance(config, LocalAgentConfig)
        self.assertEqual(len(config.tools), 6)
        self.assertEqual(len(config.mcp_servers), 1)
        self.assertEqual(
            config.mcp_servers[0].url,
            "https://twenty-crm-cloud.gentle-freedom.workers.dev/mcp",
        )
        self.assertTrue(config.skills_paths)
        self.assertEqual(Path(config.skills_paths[0]), worker.DEFAULT_SKILLS_DIR.resolve())
        schema = (
            json.loads(config.response_schema)
            if isinstance(config.response_schema, str)
            else config.response_schema
        )
        self.assertEqual(schema["title"], "CrmOpsReport")
        self.assertIn("priority_actions", schema["properties"])
        self.assertIsNotNone(config.budget_config)

    def test_local_model_configs_for_litert_and_ollama(self) -> None:
        litert_cfg = worker.build_agent_config(
            backend="litert",
            litert_model_path="C:/models/gemma4-26b/model.litertlm",
        )
        self.assertIsInstance(litert_cfg, LiteRTAgentConfig)
        self.assertEqual(litert_cfg.model_path, "C:/models/gemma4-26b/model.litertlm")

        ollama_cfg = worker.build_agent_config(
            backend="ollama",
            model="gemma4:26b",
            ollama_base_url="http://localhost:11434/v1",
        )
        self.assertIsInstance(ollama_cfg, LocalOpenAIAgentConfig)
        self.assertEqual(ollama_cfg.base_url, "http://localhost:11434/v1")

        hermes_cfg = worker.build_agent_config(
            backend="hermes",
            hermes_base_url="https://hermes.afterhourswellness.site",
        )
        self.assertIsInstance(hermes_cfg, LocalOpenAIAgentConfig)
        self.assertEqual(hermes_cfg.base_url, "https://hermes.afterhourswellness.site/v1")

    def test_custom_tools_call_crm_api_and_track_interaction_state(self) -> None:
        captured_requests: list[tuple[str, str, dict | None]] = []

        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content.decode("utf-8")) if request.content else None
            captured_requests.append((request.method, request.url.path, body))
            if request.url.path == "/api/integrations/health":
                return httpx.Response(
                    200,
                    json={
                        "checkedAt": "2026-12-12T00:00:00Z",
                        "items": [{"id": "local-agent", "state": "Standby"}],
                    },
                )
            if request.url.path == "/api/agent/run":
                return httpx.Response(
                    200,
                    json={
                        "mode": "briefing",
                        "api": "interactions-v1",
                        "interactionId": "int_worker_123",
                        "summary": "Prioritize Northstar Cloud Security.",
                        "recommendations": ["Review buying signals"],
                    },
                )
            if request.url.path == "/api/agent/score":
                return httpx.Response(
                    200,
                    json={
                        "kind": "signal",
                        "api": "decisions-v1beta",
                        "model": "gemini-decision-1",
                        "pursueProbability": 0.91,
                        "priority": "immediate",
                        "readinessScore": 2.7,
                    },
                )
            if request.url.path == "/api/workers/sync":
                return httpx.Response(200, json={"forwarded": False, "mode": "firestore-primary"})
            return httpx.Response(404, json={"error": "not found"})

        client = httpx.Client(transport=httpx.MockTransport(handler))
        tools = {fn.__name__: fn for fn in worker.create_crm_tools("https://crm.example", http_client=client)}
        ctx = FakeToolContext()

        health = json.loads(tools["get_crm_health"](ctx))
        self.assertEqual(health["items"][0]["id"], "local-agent")
        self.assertIsNotNone(ctx.get_state("last_health"))

        first_brief = json.loads(tools["run_crm_briefing"]("[]", "[]", "[]", "", ctx))
        self.assertEqual(first_brief["interactionId"], "int_worker_123")
        self.assertEqual(ctx.get_state("last_interaction_id"), "int_worker_123")

        # Second turn with follow-up chains previousInteractionId automatically
        tools["run_crm_briefing"]("[]", "[]", "[]", "Focus on EMEA accounts", ctx)
        self.assertEqual(captured_requests[2][2]["previousInteractionId"], "int_worker_123")
        self.assertEqual(captured_requests[2][2]["followUp"], "Focus on EMEA accounts")

        score = json.loads(
            tools["score_crm_record"]("signal", json.dumps({"company": "Acme", "confidence": 92}), ctx)
        )
        self.assertEqual(score["priority"], "immediate")
        self.assertEqual(len(ctx.get_state("scored_records", [])), 1)

        sync = json.loads(tools["dispatch_crm_sync"]("signal_triaged", "signal", "Triaged Acme"))
        self.assertEqual(sync["mode"], "firestore-primary")

    def test_preflight_check_reports_missing_key_guidance_cleanly(self) -> None:
        def handler(_request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={"checkedAt": "2026-12-12T00:00:00Z", "items": [{"id": "local-agent", "state": "Standby"}]},
            )

        client = httpx.Client(transport=httpx.MockTransport(handler))
        report = worker.run_preflight_check(
            api_base_url="https://crm.example",
            backend="hosted",
            http_client=client,
        )
        self.assertTrue(report["crm_health"]["reachable"])
        self.assertIn("create-app", report["discovered_skills"])
        if not report["gemini_api_key_configured"]:
            self.assertIn(worker.AI_STUDIO_KEYS_URL, report["auth_guidance"])

    def test_scraper_bridge_normalizes_and_posts_ingest_payload(self) -> None:
        raw = {
            "staff": [
                {"name": "Educator One", "email": "One@School.org"},
                {"name": "Missing Email Person"},
                {"email": "bad-email"},
            ]
        }
        records = scraper_bridge.extract_records_from_graph_result(raw)
        payload = scraper_bridge.normalize_extracted_leads(
            records,
            scraper_run_id="run_test_01",
            client_id="client_uuid_1",
            school_district="Azusa Unified School District",
            state="ca",
            source_url="https://school.org/staff",
        )
        self.assertEqual(payload["scraper_run_id"], "run_test_01")
        self.assertEqual(len(payload["leads"]), 1)
        self.assertEqual(payload["leads"][0]["lead_email"], "one@school.org")
        self.assertEqual(payload["leads"][0]["state"], "CA")
        self.assertEqual(payload["not_delivered"], {"manual_review": 1, "rejected": 1})

        captured: list[dict] = []

        def handler(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.url.path, "/api/leads/ingest")
            self.assertEqual(request.headers.get("authorization"), "Bearer tok_123")
            captured.append(json.loads(request.content.decode("utf-8")))
            return httpx.Response(200, json={"ok": True, "received": 1})

        client = httpx.Client(transport=httpx.MockTransport(handler))
        res = scraper_bridge.post_ingest_payload(
            payload,
            api_base_url="https://crm.example",
            ingest_api_key="tok_123",
            http_client=client,
        )
        self.assertTrue(res["ok"])
        self.assertEqual(len(captured), 1)

    def test_twenty_url_normalization_and_deduplicated_sync(self) -> None:
        self.assertEqual(
            twenty_sync.normalize_twenty_mcp_url("twenty-crm-cloud.gentle-freedom.workers.dev/"),
            "https://twenty-crm-cloud.gentle-freedom.workers.dev/mcp",
        )
        self.assertEqual(
            twenty_sync.normalize_twenty_mcp_url("https://twenty-crm-cloud.gentle-freedom.workers.dev/mcp/"),
            "https://twenty-crm-cloud.gentle-freedom.workers.dev/mcp",
        )
        self.assertEqual(
            twenty_sync.normalize_twenty_mcp_url("myworkspace.localhost:3001"),
            "http://myworkspace.localhost:3001/mcp",
        )
        self.assertEqual(
            twenty_sync.build_twenty_record_link(
                "https://twenty-crm-cloud.gentle-freedom.workers.dev/mcp",
                "person",
                "per_42",
            ),
            "https://twenty-crm-cloud.gentle-freedom.workers.dev/object/person/per_42",
        )

        leads = [
            {
                "id": "1",
                "name": "Existing Person",
                "email": "existing@district.edu",
                "employer": "Azusa Unified School District",
                "state": "CA",
                "job_title": "Teacher K-8",
            },
            {
                "id": "2",
                "name": "New Educator",
                "email": "new.educator@district.edu",
                "employer": "Azusa Unified School District",
                "state": "CA",
                "job_title": "Teacher - Math",
            },
        ]

        dry = twenty_sync.sync_leads_to_twenty(
            leads=leads,
            twenty_url="twenty-crm-cloud.gentle-freedom.workers.dev",
            dry_run=True,
        )
        self.assertEqual(dry["mode"], "dry-run")
        self.assertEqual(dry["planned_people_count"], 2)
        self.assertEqual(dry["planned_companies"], ["Azusa Unified School District"])

        def handler(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.headers.get("authorization"), "Bearer twenty_secret")
            self.assertEqual(request.headers.get("cf-access-client-id"), "cid_1")
            self.assertEqual(request.headers.get("cf-access-client-secret"), "csec_1")
            if request.method == "GET" and request.url.path == "/rest/companies":
                return httpx.Response(200, json={"data": {"companies": []}})
            if request.method == "GET" and request.url.path == "/rest/people":
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "people": [
                                {"id": "per_old", "emails": {"primaryEmail": "existing@district.edu"}}
                            ]
                        }
                    },
                )
            if request.method == "POST" and request.url.path == "/rest/companies":
                return httpx.Response(201, json={"data": {"createCompany": {"id": "comp_1"}}})
            if request.method == "POST" and request.url.path == "/rest/people":
                return httpx.Response(201, json={"data": {"createPerson": {"id": "per_new"}}})
            return httpx.Response(404, json={"error": "not found"})

        client = httpx.Client(transport=httpx.MockTransport(handler))
        live = twenty_sync.sync_leads_to_twenty(
            leads=leads,
            twenty_url="https://twenty-crm-cloud.gentle-freedom.workers.dev",
            api_key="twenty_secret",
            cf_access_client_id="cid_1",
            cf_access_client_secret="csec_1",
            dry_run=False,
            http_client=client,
        )
        self.assertEqual(live["companies_created"], 1)
        self.assertEqual(live["people_created"], 1)
        self.assertEqual(live["people_skipped_existing"], 1)
        self.assertEqual(
            live["created_links"][0]["url"],
            "https://twenty-crm-cloud.gentle-freedom.workers.dev/object/person/per_new",
        )


if __name__ == "__main__":
    unittest.main()
