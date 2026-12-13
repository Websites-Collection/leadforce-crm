import { generateDraft } from '../worker/neon-draft.js'

async function check() {
  const env = process.env
  if (!env.NEON_AI_GATEWAY_BASE_URL || !env.NEON_AI_GATEWAY_TOKEN) throw new Error('Missing gateway settings')
  const response = await fetch(new URL('/v1/models', env.NEON_AI_GATEWAY_BASE_URL), {
    headers: { Authorization: 'Bearer ' + env.NEON_AI_GATEWAY_TOKEN },
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw new Error('Catalog HTTP ' + response.status)
  const { data } = await response.json()
  const enabled = data.filter(m => m.enabled !== false).map(m => m.id)
  console.log('Available models:', enabled.join(', ') || 'none')
  const model = [env.NEON_AI_MODEL, 'claude-haiku-4-5', 'gemini-3-flash', 'gpt-5-mini'].find(id => enabled.includes(id)) ||
    enabled.find(id => /llama|haiku|flash|mini/.test(id) && !/embed|image/.test(id))
  if (!model) throw new Error('No enabled text model found')
  const text = await generateDraft(env, 'In one short sentence, what is a CRM?', model)
  console.log('Model:', model, '\nReply:', text)
}
check().catch(e => {
  console.error('Neon gateway check failed:', e.statusCode || (e.name === 'Error' && /^(Catalog HTTP|Missing gateway|No enabled)/.test(e.message) ? e.message : e.name))
  process.exitCode = 1
})
