import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import { ollamaChat } from '../worker/ollama.js'

function request(origin = 'https://crm.example.org') {
  return new Request('https://crm.example.org/api/ollama', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Why is the sky blue?' }),
  })
}

test('Ollama route requires owner authentication', async () => {
  assert.equal((await worker.fetch(request(), {})).status, 403)
})

test('Ollama rejects cross-origin calls and blank credentials before calling the SDK', async () => {
  assert.equal(
    (await ollamaChat(request('https://other.example.org'), {})).status,
    403,
  )
  assert.equal(
    (await ollamaChat(request(), { OLLAMA_API_KEY: '  ' })).status,
    503,
  )
})
