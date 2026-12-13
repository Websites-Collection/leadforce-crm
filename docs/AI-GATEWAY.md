# Neon AI Gateway verification

The cloud CRM's Approvals editor offers Neon under **Draft with AI**. The owner enters the prompt and reviews the reply before inserting it. The Worker reads NEON_AI_GATEWAY_BASE_URL and NEON_AI_GATEWAY_TOKEN as server-only bindings. NEON_AI_MODEL optionally overrides the default claude-haiku-4-5. The local CLI env file and deployed Cloudflare bindings are configured separately.

Run `npm run test:neon` to read the branch catalog and make one short generation request through the same function used by the Worker. It prints enabled model IDs and the reply. A generation request uses the organization's AI credits.

## Production branch verification

Project wispy-queen-84527246, branch production. The gateway catalog returned the following available IDs during the live test. Availability can change.

```text
claude-opus-4-8
claude-opus-4-7
claude-opus-4-6
claude-opus-4-5
claude-opus-5
claude-opus-5-5
claude-opus-4-1
claude-fable-5
claude-fable-5-1
claude-fable-5-2
claude-sonnet-5
claude-sonnet-5-5
claude-sonnet-4-6
claude-sonnet-4-5
claude-haiku-4-5
claude-haiku-5-5
amazon-ergo-1-0
gemini-3-1-flash-lite
gemini-3-1-flash-image
gemini-nano-banana-2-1
gemini-3-1-pro
gemini-3-pro-image
gemini-4-argon
gemini-4-carbon
gemini-4-hydrogen
gemini-4-neon
gemini-3-5-flash
gemini-3-flash
gemini-3-6-flash
gemini-3-7-flash
gemini-3-8-flash
gemini-3-5-flash-lite
gemma-3-12b
gpt-5
gpt-5-1
gpt-5-2
gpt-5-3-codex
gpt-5-4
gpt-5-4-mini
gpt-5-4-nano
gpt-5-mini
gpt-5-5
gpt-5-5-pro
gpt-5-6-sol
gpt-5-6-terra
gpt-5-6-luna
gpt-6-astra
gpt-6-2-astra
gpt-6-sol
gpt-6-1-sol
gpt-6-2-sol
gpt-6-1-terra
gpt-6-luna
gpt-oss-120b
gpt-oss-20b
llama-4-maverick
meta-llama-3-1-8b-instruct
meta-llama-3-3-70b-instruct
qwen3-embedding-0-6b
gte-large-en
bge-large-en
qwen3-next-80b-a3b-instruct
qwen35-122b-a10b
kimi-k3
kimi-k3-1-pro
kimi-k3-1-pro-fast
grok-4-6
grok-4-7
glm-5-2
glm-5-3-flash
glm-5-3
glm-5-4
deepseek-v4-1-flash-1017
openjev-qwen35-4b
typesafeai-jev-1-14-0
```
