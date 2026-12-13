import { ollamaChat } from '../worker/ollama.js'

// Exercise the same server handler without requiring a deployed Access session.
const origin = 'http://localhost'
const request = new Request(origin + '/api/ollama', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ prompt: 'Why is the sky blue?' }),
})
const response = await ollamaChat(request, process.env)
const result = await response.json()
if (response.ok) {
  console.log(result.content)
} else {
  console.error(response.status, result.error)
  process.exitCode = 1
}
