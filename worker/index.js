import { neonDraft } from './neon-draft.js'
import { ollamaChat } from './ollama.js'
import { neon } from '@neondatabase/serverless'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { backupValid, empty, gate } from '../src/model.js'

const keys = new Map()
const reply = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
export async function owner(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (
    !token ||
    !env.ACCESS_AUD ||
    !env.OWNER_EMAIL ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)
  )
    return null
  const issuer = env.ACCESS_ISSUER
  if (!keys.has(issuer))
    keys.set(
      issuer,
      createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)),
    )
  const { payload } = await jwtVerify(token, keys.get(issuer), {
    issuer,
    audience: env.ACCESS_AUD,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'sub', 'email'],
  })
  if (payload.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return null
  return payload.sub
}
export async function workspace(request, sql, user) {
  if (request.method === 'GET') {
    const [current] =
      await sql`SELECT version,data FROM crm.workspaces WHERE owner_id=${user}`
    return reply(current || { data: empty(), version: 0 })
  }
  if (request.method !== 'PUT') return reply({ error: 'method' }, 405)
  if (
    request.headers.get('Origin') !== new URL(request.url).origin ||
    request.headers.get('Content-Type') !== 'application/json'
  )
    return reply({ error: 'origin or format' }, 403)
  if (Number(request.headers.get('Content-Length')) > 4000000)
    return reply({ error: 'too large' }, 413)
  const raw = await request.text()
  if (new TextEncoder().encode(raw).length > 4000000)
    return reply({ error: 'too large' }, 413)
  let data, version
  try {
    ;({ data, version } = JSON.parse(raw))
    if (
      !Number.isSafeInteger(version) ||
      version < 0 ||
      !backupValid(data) ||
      data.records.some(
        (r) =>
          r.kind === 'Approvals' && r.status === 'Approved' && gate(data, r),
      )
    )
      throw Error()
  } catch {
    return reply({ error: 'invalid workspace' }, 400)
  }
  const json = JSON.stringify(data)
  const [saved] =
    version === 0
      ? await sql`INSERT INTO crm.workspaces(owner_id,version,data) VALUES (${user},1,${json}::jsonb) ON CONFLICT DO NOTHING RETURNING version`
      : await sql`UPDATE crm.workspaces SET version=version+1,updated_at=now(),data=${json}::jsonb WHERE owner_id=${user} AND version=${version} AND (${json}::jsonb->'blocked') @> (data->'blocked') RETURNING version`
  return saved ? reply(saved) : reply({ error: 'conflict' }, 409)
}
export default {
  async fetch(request, env) {
    const user = await owner(request, env).catch(() => null)
    if (!user) return reply({ error: 'owner sign-in required' }, 403)
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (path === '/api/neon-draft') return neonDraft(request, env)
    if (path === '/api/ollama') return ollamaChat(request, env)
    if (!env.DATABASE_URL) return reply({ database: 'not configured' }, 503)
    try {
      const sql = neon(env.DATABASE_URL)
      if (path === '/api/health') {
        await sql`SELECT 1 FROM crm.workspaces LIMIT 1`
        return reply({ database: 'reachable' })
      }
      if (path === '/api/workspace') return await workspace(request, sql, user)
      return reply({ error: 'not found' }, 404)
    } catch {
      return reply({ error: 'storage unavailable' }, 503)
    }
  },
}
