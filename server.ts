import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  handleAgentRun,
  handleAgentScore,
  handleIntegrationsHealth,
  handleWorkersSync,
  isPlainObject,
  type LeadforceApiEnv,
} from './src/shared/leadforceApi.ts';
import {
  handleActivityCreate,
  handleLeadCreate,
  handleLeadUpdateStatus,
  handleLeadsIngest,
  handleLeadsList,
  handleScraperCrawlTrigger,
} from './src/shared/leadsIngest.ts';
import { checkMutationRequest } from './src/shared/requestGuards.ts';
import {
  resolveAccessIdentity,
  shouldRequireCloudflareAccess,
} from './src/shared/cloudflareAccess.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envPaths = [
  path.resolve(__dirname, '.env.local'),
  path.resolve(__dirname, '.env'),
].filter((envPath) => fs.existsSync(envPath));
if (envPaths.length > 0) {
  dotenv.config({ path: envPaths, quiet: true });
}

function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

function getProcessApiEnv(): LeadforceApiEnv {
  return {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GEMINI_THINKING_LEVEL: process.env.GEMINI_THINKING_LEVEL,
    OLLAMA_API_KEY: process.env.OLLAMA_API_KEY,
    OLLAMA_MODEL: process.env.OLLAMA_MODEL,
    CLOUDFLARE_AI_MODEL: process.env.CLOUDFLARE_AI_MODEL,
    HERMES_AI_BASE_URL: process.env.HERMES_AI_BASE_URL,
    HERMES_AI_API_KEY: process.env.HERMES_AI_API_KEY,
    HERMES_AI_MODEL: process.env.HERMES_AI_MODEL,
    NEON_DATABASE_URL: process.env.NEON_DATABASE_URL,
    SENDLY_API_URL: process.env.SENDLY_API_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_DATABASE_URL: process.env.SUPABASE_DATABASE_URL,
    CLOUDFLARE_WORKER_URL: process.env.CLOUDFLARE_WORKER_URL,
    INGEST_API_KEY: process.env.INGEST_API_KEY,
    CRAWL_API_URL: process.env.CRAWL_API_URL,
    // Fails closed like the Worker; only the loopback dev server defaults to open.
    REQUIRE_CLOUDFLARE_ACCESS:
      process.env.REQUIRE_CLOUDFLARE_ACCESS ??
      (isLoopbackHost(process.env.HOST?.trim() || '127.0.0.1') ? 'false' : undefined),
    CF_ACCESS_AUD: process.env.CF_ACCESS_AUD,
    CF_ACCESS_TEAM_DOMAIN: process.env.CF_ACCESS_TEAM_DOMAIN,
  };
}

async function startServer() {
  const app = express();
  // Loopback by default so the server is not reachable from the network; containers and
  // hosted previews must set HOST=0.0.0.0.
  const host = process.env.HOST?.trim() || '127.0.0.1';
  app.use('/api', (req, res, next) => {
    const rejected = checkMutationRequest({
      method: req.method,
      origin: req.header('origin') ?? null,
      host: req.header('host') ?? '',
      contentType: req.header('content-type') ?? null,
      hasBody: Boolean(req.header('transfer-encoding')) || Number(req.header('content-length') ?? 0) > 0,
    });
    if (rejected) {
      res.status(rejected.status).json(rejected.body);
      return;
    }
    next();
  });
  app.use(express.json({ limit: '256kb', strict: false }));

  app.get('/api/auth/me', async (req, res) => {
    const apiEnv = getProcessApiEnv();
    const requireAccess = shouldRequireCloudflareAccess(apiEnv);
    const access = await resolveAccessIdentity(
      { headers: { get: (name) => req.header(name) ?? null } },
      undefined,
      apiEnv,
    );
    if (requireAccess && !access.authenticated) {
      res.status(403).json({
        authenticated: false,
        source: access.source,
        requireAccess: true,
        error: access.error || 'Please authenticate via Cloudflare Access.',
      });
      return;
    }
    res.json({
      authenticated: access.authenticated,
      source: access.source,
      requireAccess,
      ...(access.aud ? { aud: access.aud } : {}),
      ...(access.email ? { email: access.email } : {}),
      ...(access.name ? { name: access.name } : {}),
      ...(access.userUuid ? { userUuid: access.userUuid } : {}),
      ...(access.identityProvider ? { identityProvider: access.identityProvider } : {}),
    });
  });

  app.all('/api/auth/me', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.use('/api', async (req, res, next) => {
    const apiEnv = getProcessApiEnv();
    if (!shouldRequireCloudflareAccess(apiEnv)) {
      next();
      return;
    }
    const isCrmBearerRoute =
      (req.path === '/leads/ingest' && req.method === 'POST') ||
      (req.path === '/leads' && req.method === 'POST') ||
      (req.path === '/leads/status' && (req.method === 'POST' || req.method === 'PATCH')) ||
      (req.path.startsWith('/leads/') && req.method === 'PATCH') ||
      (req.path === '/activities' && req.method === 'POST');
    const allowBearerIngest =
      isCrmBearerRoute &&
      Boolean(apiEnv.INGEST_API_KEY?.trim()) &&
      Boolean(req.header('authorization'));
    if (allowBearerIngest) {
      next();
      return;
    }
    const access = await resolveAccessIdentity(
      { headers: { get: (name) => req.header(name) ?? null } },
      undefined,
      apiEnv,
    );
    if (!access.authenticated) {
      res.status(403).json({ error: access.error || 'Please authenticate via Cloudflare Access.' });
      return;
    }
    next();
  });

  app.get('/api/integrations/health', async (_req, res) => {
    const result = await handleIntegrationsHealth(getProcessApiEnv(), { runtime: 'express' });
    res.status(result.status).json(result.body);
  });

  app.all('/api/integrations/health', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/agent/run', async (req, res) => {
    const result = await handleAgentRun(req.body, getProcessApiEnv(), (reason) => {
      console.warn(`Local Agent falling back to deterministic generator (${reason})`);
    });
    res.status(result.status).json(result.body);
  });

  app.all('/api/agent/run', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/agent/score', async (req, res) => {
    const result = await handleAgentScore(req.body, getProcessApiEnv(), (reason) => {
      console.warn(`Decisions API falling back to calibrated heuristic (${reason})`);
    });
    res.status(result.status).json(result.body);
  });

  app.all('/api/agent/score', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.get('/api/leads', async (req, res) => {
    const result = await handleLeadsList(
      {
        limit: typeof req.query.limit === 'string' ? req.query.limit : null,
        district: typeof req.query.district === 'string' ? req.query.district : null,
        state: typeof req.query.state === 'string' ? req.query.state : null,
        search: typeof req.query.search === 'string' ? req.query.search : null,
      },
      getProcessApiEnv(),
    );
    res.status(result.status).json(result.body);
  });

  app.post('/api/leads', async (req, res) => {
    const result = await handleLeadCreate(
      req.body,
      getProcessApiEnv(),
      req.headers.authorization || null,
    );
    res.status(result.status).json(result.body);
  });

  app.all('/api/leads', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/leads/status', async (req, res) => {
    const result = await handleLeadUpdateStatus(
      null,
      req.body,
      getProcessApiEnv(),
      req.headers.authorization || null,
    );
    res.status(result.status).json(result.body);
  });

  app.patch('/api/leads/:id', async (req, res) => {
    const result = await handleLeadUpdateStatus(
      req.params.id,
      req.body,
      getProcessApiEnv(),
      req.headers.authorization || null,
    );
    res.status(result.status).json(result.body);
  });

  app.post('/api/activities', async (req, res) => {
    const result = await handleActivityCreate(
      req.body,
      getProcessApiEnv(),
      req.headers.authorization || null,
    );
    res.status(result.status).json(result.body);
  });

  app.all('/api/activities', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/leads/ingest', async (req, res) => {
    const result = await handleLeadsIngest(
      req.body,
      getProcessApiEnv(),
      req.headers.authorization || null,
    );
    res.status(result.status).json(result.body);
  });

  app.all('/api/leads/ingest', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/scraper/crawl', async (req, res) => {
    const result = await handleScraperCrawlTrigger(req.body, getProcessApiEnv());
    res.status(result.status).json(result.body);
  });

  app.all('/api/scraper/crawl', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.post('/api/workers/sync', async (req, res) => {
    const result = await handleWorkersSync(req.body, getProcessApiEnv());
    res.status(result.status).json(result.body);
  });

  app.all('/api/workers/sync', (_req, res) => {
    res.status(405).json({ error: 'Method not allowed' });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  app.all('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Vite's hot-reload socket is separate from Express and needs the same host.
        ...(process.env.DISABLE_HMR === 'true' ? {} : { hmr: { host } }),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }

      const errObj =
        isPlainObject(err) || err instanceof Error
          ? (err as { type?: unknown; status?: unknown; statusCode?: unknown })
          : {};

      if (errObj.type === 'entity.too.large' || errObj.status === 413 || errObj.statusCode === 413) {
        res.status(413).json({ error: 'Request payload exceeds 256kb limit.' });
        return;
      }

      if (
        errObj.type === 'entity.parse.failed' ||
        err instanceof SyntaxError ||
        errObj.status === 400 ||
        errObj.statusCode === 400
      ) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }

      if (req.path.startsWith('/api/') || req.path === '/api') {
        const message = err instanceof Error ? err.message : 'Internal server error';
        res.status(500).json({ error: message });
        return;
      }

      next(err);
    },
  );

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, host, () => {
    console.log(`LeadForce CRM server listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
