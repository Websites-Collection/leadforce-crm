# LeadForce CRM — Google Antigravity SDK Python Worker

Autonomous Python agent sidecar for **LeadForce CRM** built with `google-antigravity`.

## Capabilities
- Connects to LeadForce CRM's live Cloudflare Worker (`https://leadforce-crm.alfred-virtualsolutions.workers.dev`) or local server (`http://localhost:3000`) via custom tools (`get_crm_health`, `run_crm_briefing`, `score_crm_record`, `dispatch_crm_sync`).
- Chains stateful `previousInteractionId` turns across the Gemini Interactions API (`POST /api/agent/run`) and evaluates signals/contacts via the calibrated Gemini Decisions API (`POST /api/agent/score`).
- Automatically loads workspace Agent Skills from `../.agents/skills` (including the cloned Twenty skills: `create-app`, `develop-app`, `manage-app`, `publish-app`, `use-twenty-mcp`).
- Enforces structured `CrmOpsReport` Pydantic output, session `BudgetConfig` limits, and conservative tool safety policies (`run_command` denied).
- Supports **hosted Gemini** (`LocalAgentConfig`) as well as **keyless on-device models** via LiteRT (`--backend litert`) or Ollama / LM Studio (`--backend ollama`).

## Quickstart (Windows PowerShell)

```powershell
# 1. Preflight check (verifies SDK, skills discovery, and live CRM API health)
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode check

# 2. Run hosted autonomous briefing (requires GEMINI_API_KEY from https://aistudio.google.com/app/api-keys)
$env:GEMINI_API_KEY = "your-key"
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode briefing

# 3. Triage a buying signal with calibrated Decisions API scoring
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode triage --company "Aegis Security" --signal "Series B + hiring SDRs" --confidence 94

# 4. Keyless local inference via Ollama (e.g. gemma4:26b) or LiteRT
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode briefing --backend ollama --model gemma4:26b
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode briefing --backend litert --litert-model-path "$HOME\.litert-lm\models\gemma4-26b\model.litertlm"

# 5. Periodic health monitor trigger
.\python-agent\.venv\Scripts\python.exe python-agent\leadforce_agent.py --mode watch --interval 300
```

## Run Tests

```powershell
.\python-agent\.venv\Scripts\python.exe -m unittest discover -s python-agent -v
```
