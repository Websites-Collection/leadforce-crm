import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { neonConfig } from '@neondatabase/serverless'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { chromium } from 'playwright-core'
import worker from '../worker/index.js'

// Stand in for the two hosted services. The browser uses the built cloud UI,
// the actual Worker (including JWT verification), and the real migration/SQL.
test('owner signs in, saves and finds a contact after refresh', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(await readFile('database/002_workspace.sql', 'utf8'))
  const issuer = 'https://workflow-test.cloudflareaccess.com'
  const email = 'owner@example.test'
  const audience = 'workflow-test'
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const key = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256' }
  async function token(identity, aud = audience) {
    return new SignJWT({ email: identity }).setProtectedHeader({ alg: 'RS256', kid: key.kid })
      .setIssuer(issuer).setAudience(aud).setSubject(identity)
      .setExpirationTime('5m').sign(privateKey)
  }
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), issuer + '/cdn-cgi/access/certs')
    return Response.json({ keys: [key] })
  })
  const previous = neonConfig.fetchFunction
  neonConfig.fetchFunction = async (_, options) => {
    const { query, params } = JSON.parse(options.body)
    const result = await db.query(query, params, { rowMode: 'array' })
    const rows = result.rows.map(row => row.map(value =>
      typeof value === 'object' ? JSON.stringify(value) : String(value)))
    return Response.json({ fields: result.fields, rows })
  }
  t.after(() => { neonConfig.fetchFunction = previous })
  const assets = new Map()
  for (const file of ['index.html', ...await readdir('dist/assets').then(files => files.map(f => 'assets/' + f))]) {
    assets.set('/' + file, await readFile('dist/' + file))
  }
  const env = {
    ACCESS_ISSUER: issuer, ACCESS_AUD: audience, OWNER_EMAIL: email,
    DATABASE_URL: 'postgresql://test:test@db.example.test/test',
    ASSETS: { fetch(request) {
      const path = new URL(request.url).pathname
      const body = assets.get(path === '/' ? '/index.html' : path)
      const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('woff2') ? 'font/woff2' : 'text/html'
      return new Response(body, { status: body ? 200 : 404, headers: { 'content-type': type } })
    } },
  }
  const server = createServer(async (req, res) => {
    try {
      const headers = new Headers(req.headers)
      headers.delete('cf-access-jwt-assertion')
      if (req.headers.cookie?.startsWith('fixture=')) headers.set('Cf-Access-Jwt-Assertion', req.headers.cookie.slice(8))
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const response = await worker.fetch(new Request(origin + req.url, {
        method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined,
      }), env)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (error) { res.writeHead(500).end(String(error)) }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  t.after(() => server.close())
  const executablePath = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
  const browser = await chromium.launch({ executablePath })
  t.after(() => browser.close())
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const signIn = value => context.addCookies([{ name: 'fixture', value, url: origin, httpOnly: true }])
  for (const identity of [null, await token('other@example.test'), await token(email, 'other-app')]) {
    if (identity) await signIn(identity)
    assert.equal((await page.goto(origin)).status(), 403)
    assert.equal((await context.request.get(origin + '/api/workspace')).status(), 403)
  }
  await signIn(await token(email))
  assert.equal((await page.goto(origin)).status(), 200)
  await page.getByRole('button', { name: 'Contacts', exact: true }).click()
  await page.getByRole('button', { name: 'Add contact', exact: true }).click()
  await page.getByLabel('Full name').fill('Casey Workflow')
  await page.getByLabel('Email', { exact: true }).fill('casey@example.test')
  await context.clearCookies()
  await page.getByRole('button', { name: 'Save contact' }).click()
  await page.getByText('Open the CRM in a new tab and sign in, then return here and save again.').waitFor()
  assert.equal(await page.getByLabel('Full name').inputValue(), 'Casey Workflow')
  assert.equal((await db.query('SELECT count(*) AS total FROM crm.workspaces')).rows[0].total, 0)
  await signIn(await token(email))
  await page.getByRole('button', { name: 'Save contact' }).click()
  await page.getByLabel('Full name').waitFor({ state: 'hidden' })
  await page.getByText('Casey Workflow', { exact: true }).first().waitFor()
  const result = await db.query('SELECT version,data FROM crm.workspaces WHERE owner_id=$1', [email])
  assert.equal(result.rows[0].version, 1)
  assert.equal(result.rows[0].data.records[0].email, 'casey@example.test')
  const persisted = result.rows[0].data
  const put = (data, version) => context.request.put(origin + '/api/workspace', { headers: { Origin: origin }, data: { data, version } })
  assert.equal((await put(persisted, 0)).status(), 409)
  const invalid = structuredClone(persisted)
  invalid.records[0].email = 'invalid'
  assert.equal((await put(invalid, 1)).status(), 400)
  const duplicate = structuredClone(persisted)
  duplicate.records.push({ ...duplicate.records[0], id: 'second', email: 'CASEY@example.test' })
  assert.equal((await put(duplicate, 1)).status(), 400)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByPlaceholder('Search contacts…').fill('casey@example.test')
  await page.getByText('Casey Workflow', { exact: true }).first().waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByPlaceholder('Search contacts…').fill('missing contact')
  await page.getByText('0 results').waitFor()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  const backup = await (await downloaded).path()
  // Only the disposable database is reset to simulate a fresh restore target.
  await db.query('DELETE FROM crm.workspaces WHERE owner_id=$1', [email])
  await page.goto(origin)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Restore a LeadForce backup').setInputFiles(backup)
  await page.getByText('Replace all 0 records with 1 records?').waitFor()
  await page.getByRole('button', { name: 'Confirm replacement' }).click()
  await page.getByText('Backup restored', { exact: true }).waitFor()
  await page.reload()
  await page.getByRole('button', { name: 'Contacts', exact: true }).click()
  await page.getByPlaceholder('Search contacts…').fill('casey@example.test')
  await page.getByText('Casey Workflow', { exact: true }).first().waitFor()
  const restored = await db.query('SELECT data FROM crm.workspaces WHERE owner_id=$1', [email])
  assert.deepEqual(restored.rows[0].data.records, persisted.records)
  assert.deepEqual(errors, [])
})
