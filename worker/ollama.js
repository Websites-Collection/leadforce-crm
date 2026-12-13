// Use the SDK's fetch-only entry on the Worker to avoid Node filesystem imports.
import { Ollama } from 'ollama/browser'

const errors = {
  401: 'Ollama rejected the API key. Check OLLAMA_API_KEY.',
  402: 'Ollama requires additional usage credits.',
  404: 'Ollama could not find glm-5.3-flash.',
  429: 'Ollama usage limit reached.',
}

export async function ollamaChat(request, env) {
  const respond = (status, body) =>
    Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
  if (request.method !== 'POST')
    return respond(405, { error: 'POST required.' })
  if (
    request.headers.get('Origin') !== new URL(request.url).origin ||
    request.headers.get('Content-Type') !== 'application/json'
  )
    return respond(403, { error: 'Same-origin JSON required.' })

  const key = env.OLLAMA_API_KEY?.trim()
  if (!key) return respond(503, { error: 'Set OLLAMA_API_KEY on the server.' })
  const body = await request.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 4000)
    return respond(400, { error: 'Enter a prompt of 1 to 4,000 characters.' })

  const client = new Ollama({
    host: 'https://ollama.com',
    headers: { Authorization: 'Bearer ' + key },
  })
  try {
    const result = await client.chat({
      model: 'glm-5.3-flash',
      messages: [{ role: 'user', content: prompt }],
      stream: false,
    })
    const content = result.message?.content
    if (!content?.trim())
      return respond(502, { error: 'Ollama returned no text.' })
    return respond(200, { content })
  } catch (error) {
    // Never forward raw SDK errors or request headers.
    const status = error.status_code
    if (!status) console.warn("Ollama connection failure", error.cause?.code || error.name)
    if (errors[status]) return respond(status, { error: errors[status] })
    return respond(502, {
      error: status
        ? `Ollama returned HTTP ${status}.`
        : 'Could not connect to Ollama.',
    })
  }
}
