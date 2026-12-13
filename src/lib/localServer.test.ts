import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Failed to allocate ephemeral port')));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForServerReady(
  baseUrl: string,
  child: ChildProcess,
  getLogs: () => string,
  timeoutMs = 15000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Server exited prematurely with code ${child.exitCode}.\nLogs:\n${getLogs()}`,
      );
    }
    try {
      const res = await fetch(`${baseUrl}/api/integrations/health`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        return;
      }
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}.\nLogs:\n${getLogs()}`);
}

async function stopChildProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) {
    return;
  }
  child.kill('SIGTERM');
  await Promise.race([
    new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
    }),
    new Promise<void>((resolve) => setTimeout(resolve, 2500)),
  ]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
    await Promise.race([
      new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
}

test('LeadForce local server black-box acceptance checks', async (t) => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const hasProdBuild = fs.existsSync(path.join(ROOT_DIR, 'dist', 'index.html'));
  const tsxCli = path.join(ROOT_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(port),
    NODE_ENV: hasProdBuild ? 'production' : 'development',
    GEMINI_API_KEY: '',
    CLOUDFLARE_WORKER_URL: '',
    NEON_DATABASE_URL: '',
    SENDLY_API_URL: '',
    SUPABASE_URL: '',
  };

  const child = fs.existsSync(tsxCli)
    ? spawn(process.execPath, [tsxCli, 'server.ts'], {
        cwd: ROOT_DIR,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    : spawn('npx', ['tsx', 'server.ts'], {
        cwd: ROOT_DIR,
        env,
        shell: process.platform === 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });

  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    logs += chunk.toString();
  });

  t.after(async () => {
    await stopChildProcess(child);
  });

  await waitForServerReady(baseUrl, child, () => logs);

  await t.test('GET / returns 200 HTML containing <div id="root"></div>', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const contentType = res.headers.get('content-type') || '';
    assert.match(contentType, /text\/html/i);
    const html = await res.text();
    assert.ok(html.includes('<div id="root"></div>'), 'Expected <div id="root"></div> in HTML');
  });

  await t.test('GET /api/integrations/health returns 200 JSON with 5 items', async () => {
    const res = await fetch(`${baseUrl}/api/integrations/health`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      checkedAt: string;
      items: Array<{ id: string; name: string; role: string; configured: boolean; state: string }>;
    };
    assert.equal(typeof data.checkedAt, 'string');
    assert.ok(!Number.isNaN(Date.parse(data.checkedAt)), 'checkedAt should be valid ISO-8601');
    assert.ok(Array.isArray(data.items));
    assert.equal(data.items.length, 5);
    assert.deepEqual(
      data.items.map((item) => item.id),
      ['neon', 'local-agent', 'sendly', 'supabase', 'cloudflare'],
    );
  });

  await t.test('POST /api/agent/run supports all 4 modes, malformed context, and rejects invalid mode', async () => {
    const modePayloads: Array<{
      mode: 'briefing' | 'analyze-signal' | 'analyze-contact' | 'draft-reply';
      context: Record<string, unknown>;
    }> = [
      {
        mode: 'briefing',
        context: {
          clients: [{ name: 'Ryan Cahill', company: 'Northstar Ops', pipelineValue: 185000, replyRate: 14.2 }],
          openTasks: [{ title: 'Approve sequence copy', priority: 'High', status: 'Pending' }],
          newSignals: [{ company: 'Acme Cloud', title: 'VP Sales hired', confidence: 91 }],
          activeContacts: 12,
        },
      },
      {
        mode: 'analyze-signal',
        context: {
          company: 'Acme Cloud',
          title: 'Series B expansion',
          category: 'Funding',
          confidence: 88,
          district: 'North America Enterprise',
          summary: 'Expanding outbound SDR team.',
        },
      },
      {
        mode: 'analyze-contact',
        context: {
          name: 'Jordan Lee',
          title: 'VP Revenue',
          company: 'Acme Cloud',
          stage: 'Qualified',
          district: 'North America Enterprise',
          notes: 'Requested security brief before pilot.',
        },
      },
      {
        mode: 'draft-reply',
        context: {
          prospect: 'Jordan Lee',
          company: 'Acme Cloud',
          client: 'Ryan Cahill',
          subject: 'Outbound pilot timing',
          inboundMessage: 'Can you share timing for next week?',
        },
      },
    ];

    for (const payload of modePayloads) {
      const res = await fetch(`${baseUrl}/api/agent/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 200, `Expected 200 for mode ${payload.mode}`);
      const data = (await res.json()) as {
        mode: string;
        summary: string;
        recommendations: unknown[];
        generatedAt: string;
      };
      assert.equal(data.mode, payload.mode);
      assert.equal(typeof data.summary, 'string');
      assert.ok(data.summary.trim().length > 0, `Expected non-empty summary for ${payload.mode}`);
      assert.ok(Array.isArray(data.recommendations));
      assert.ok(data.recommendations.length > 0, `Expected recommendations for ${payload.mode}`);
      assert.equal(typeof data.generatedAt, 'string');
      assert.ok(!Number.isNaN(Date.parse(data.generatedAt)));
    }

    const malformedContexts: unknown[] = [
      ['array', 'context'],
      null,
      'string-context',
      {
        clients: [null, 'bad-item', { name: 42, pipelineValue: 'not-a-number', replyRate: null }],
        openTasks: 'not-an-array',
        newSignals: [123, { confidence: 'NaN', title: { nested: true } }],
        activeContacts: -10,
      },
    ];

    for (const badContext of malformedContexts) {
      const res = await fetch(`${baseUrl}/api/agent/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'briefing', context: badContext }),
      });
      assert.notEqual(res.status, 500, 'Malformed context must never return HTTP 500');
      assert.ok(res.status === 200 || res.status === 400);
    }

    const invalidModeRes = await fetch(`${baseUrl}/api/agent/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'invalid-mode', context: {} }),
    });
    assert.equal(invalidModeRes.status, 400);
    const invalidModeJson = (await invalidModeRes.json()) as { error?: string };
    assert.equal(typeof invalidModeJson.error, 'string');
  });

  await t.test('POST /api/agent/score returns calibrated Decisions API score and validates kind/method', async () => {
    const signalRes = await fetch(`${baseUrl}/api/agent/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'signal',
        context: {
          company: 'Acme Cloud',
          title: 'Series B expansion',
          category: 'Funding',
          confidence: 91,
        },
      }),
    });
    assert.equal(signalRes.status, 200);
    const signalScore = (await signalRes.json()) as {
      api: string;
      model: string;
      priority: string;
      pursueProbability: number;
      readinessScore: number;
      fallback?: boolean;
    };
    assert.equal(signalScore.api, 'decisions-v1beta');
    assert.equal(signalScore.model, 'gemini-decision-1');
    assert.equal(signalScore.fallback, true);
    assert.ok(signalScore.pursueProbability >= 0.01 && signalScore.pursueProbability <= 0.99);
    assert.ok(signalScore.readinessScore >= 0 && signalScore.readinessScore <= 3);

    const badKindRes = await fetch(`${baseUrl}/api/agent/score`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'unknown', context: {} }),
    });
    assert.equal(badKindRes.status, 400);

    const badMethodRes = await fetch(`${baseUrl}/api/agent/score`);
    assert.equal(badMethodRes.status, 405);
  });

  await t.test('POST /api/workers/sync returns 200 JSON and 400 on missing action/entity', async () => {
    const okRes = await fetch(`${baseUrl}/api/workers/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', entity: 'contact', summary: 'Acceptance test' }),
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as { forwarded: boolean; mode: string };
    assert.equal(okJson.forwarded, false);
    assert.equal(okJson.mode, 'firestore-primary');

    for (const badBody of [{ action: 'create' }, { entity: 'contact' }, {}]) {
      const badRes = await fetch(`${baseUrl}/api/workers/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(badBody),
      });
      assert.equal(badRes.status, 400);
    }
  });

  await t.test('GET built static asset referenced by / returns 200 with non-empty body', async () => {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    const assetMatch = html.match(/(?:src|href)="(\/assets\/[^"]+)"/);
    if (!assetMatch) {
      // Dev mode serves Vite module graph instead of /assets/*
      return;
    }
    const res = await fetch(`${baseUrl}${assetMatch[1]}`);
    assert.equal(res.status, 200);
    const buf = await res.arrayBuffer();
    assert.ok(buf.byteLength > 0);
  });
});
