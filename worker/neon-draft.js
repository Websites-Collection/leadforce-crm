import { createNeon } from '@neon/ai-sdk-provider'
import { generateText } from 'ai'

export async function generateDraft(env, prompt, model = env.NEON_AI_MODEL || 'claude-haiku-4-5') {
  const provider = createNeon({
    apiKey: env.NEON_AI_GATEWAY_TOKEN,
    baseURL: env.NEON_AI_GATEWAY_BASE_URL,
  })
  const result = await generateText({
    model: provider(model), prompt, maxRetries: 0,
    maxOutputTokens: 256, abortSignal: AbortSignal.timeout(45000),
  })
  if (!result.text.trim()) throw new Error('Empty reply')
  return result.text.trim()
}

export async function neonDraft(request, env) {
  const reply = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  if (request.method !== 'POST') return reply(405, { error: 'POST required.' })
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') return reply(403, { error: 'Same-origin JSON required.' })
  if (!env.NEON_AI_GATEWAY_TOKEN || !env.NEON_AI_GATEWAY_BASE_URL) return reply(503, { error: 'Neon drafting is not configured.' })
  const body = await request.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 4000) return reply(400, { error: 'Enter a prompt of 1 to 4,000 characters.' })
  try {
    return reply(200, { content: await generateDraft(env, prompt) })
  } catch {
    return reply(502, { error: 'Neon could not complete this draft. Check model access and gateway credits.' })
  }
}
