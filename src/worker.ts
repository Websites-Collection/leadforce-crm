import { territoryApproved } from './shared/reviewTerritory.ts';
import {
  handleAgentRun,
  handleAgentScore,
  handleIntegrationsHealth,
  handleWorkersSync,
  type LeadforceApiEnv,
  type WorkersAiBindingLike,
} from './shared/leadforceApi.ts';
import {
  handleActivityCreate,
  handleLeadCreate,
  handleLeadUpdateStatus,
  handleLeadsIngest,
  handleLeadsList,
  handleScraperCrawlTrigger,
} from './shared/leadsIngest.ts';
import { checkMutationRequest } from './shared/requestGuards.ts';
import {
  resolveAccessIdentity,
  shouldRequireCloudflareAccess,
} from './shared/cloudflareAccess.ts';

const MAX_BODY_BYTES = 256 * 1024; // 262144 bytes
const MAX_DRAIN_BYTES = 4 * 1024 * 1024; // 4 MiB safety cap when draining oversized streams

type BoundedBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413; error: string };

async function drainOversizedBody(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  initialBytes: number,
): Promise<void> {
  let drained = initialBytes;
  try {
    while (drained < MAX_DRAIN_BYTES) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      if (value) {
        drained += value.byteLength;
      }
    }
    await reader.cancel();
  } catch {
    // Ignore stream termination errors while discarding oversized payloads
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Lock may already be released after cancel
    }
  }
}

async function readBoundedJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES,
): Promise<BoundedBodyResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      if (request.body) {
        await drainOversizedBody(request.body.getReader(), 0);
      }
      return {
        ok: false,
        status: 413,
        error: 'Request payload exceeds 256kb limit.',
      };
    }
  }

  if (!request.body) {
    return { ok: true, value: {} };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        chunks.length = 0;
        await drainOversizedBody(reader, totalBytes);
        return {
          ok: false,
          status: 413,
          error: 'Request payload exceeds 256kb limit.',
        };
      }
      chunks.push(value);
    }
  }

  reader.releaseLock();

  if (totalBytes === 0) {
    return { ok: true, value: {} };
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder().decode(combined);
  if (text.trim().length === 0) {
    return { ok: true, value: {} };
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Invalid JSON request body.',
    };
  }
}

function extractApiEnv(env: Env): LeadforceApiEnv {
  const runtimeEnv = env as Env & Partial<Record<keyof LeadforceApiEnv, unknown>>;
  const readStr = (key: keyof LeadforceApiEnv): string | undefined => {
    const value = runtimeEnv[key];
    return typeof value === 'string' ? value : undefined;
  };
  const aiBinding =
    env.AI && typeof (env.AI as unknown as WorkersAiBindingLike).run === 'function'
      ? (env.AI as unknown as WorkersAiBindingLike)
      : undefined;

  return {
    AI: aiBinding,
    GEMINI_API_KEY: readStr('GEMINI_API_KEY'),
    GEMINI_MODEL: readStr('GEMINI_MODEL'),
    GEMINI_THINKING_LEVEL: readStr('GEMINI_THINKING_LEVEL'),
    OLLAMA_API_KEY: readStr('OLLAMA_API_KEY'),
    OLLAMA_MODEL: readStr('OLLAMA_MODEL'),
    CLOUDFLARE_AI_MODEL: readStr('CLOUDFLARE_AI_MODEL'),
    HERMES_AI_BASE_URL: readStr('HERMES_AI_BASE_URL'),
    HERMES_AI_API_KEY: readStr('HERMES_AI_API_KEY'),
    HERMES_AI_MODEL: readStr('HERMES_AI_MODEL'),
    NEON_DATABASE_URL: readStr('NEON_DATABASE_URL'),
    SENDLY_API_URL: readStr('SENDLY_API_URL'),
    SUPABASE_URL: readStr('SUPABASE_URL'),
    SUPABASE_DATABASE_URL: readStr('SUPABASE_DATABASE_URL'),
    CLOUDFLARE_WORKER_URL: readStr('CLOUDFLARE_WORKER_URL'),
    INGEST_API_KEY: readStr('INGEST_API_KEY'),
    CRAWL_API_URL: readStr('CRAWL_API_URL'),
    REQUIRE_CLOUDFLARE_ACCESS: readStr('REQUIRE_CLOUDFLARE_ACCESS'),
    CF_ACCESS_AUD: readStr('CF_ACCESS_AUD'),
    CF_ACCESS_TEAM_DOMAIN: readStr('CF_ACCESS_TEAM_DOMAIN'),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const apiEnv = extractApiEnv(env);
    const requireAccess = shouldRequireCloudflareAccess(apiEnv);
    const access = await resolveAccessIdentity(request, ctx.access, apiEnv);

    console.log(
      JSON.stringify({
        level: 'info',
        event: 'worker_request',
        method: request.method,
        path: url.pathname,
        access_source: access.source,
        access_authenticated: access.authenticated,
      }),
    );

    try {
      if (url.pathname.startsWith('/api/')) {
        const rejected = checkMutationRequest({
          method: request.method,
          origin: request.headers.get('origin'),
          host: url.host,
          contentType: request.headers.get('content-type'),
          hasBody: request.body !== null,
        });
        if (rejected) {
          return jsonResponse(rejected.body, rejected.status);
        }
      }

      if (url.pathname === '/api/auth/me') {
        if (request.method !== 'GET') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        if (requireAccess && !access.authenticated) {
          return jsonResponse(
            {
              authenticated: false,
              source: access.source,
              requireAccess: true,
              error: access.error || 'Please authenticate via Cloudflare Access.',
            },
            403,
          );
        }
        return jsonResponse({
          authenticated: access.authenticated,
          source: access.source,
          requireAccess,
          ...(access.aud ? { aud: access.aud } : {}),
          ...(access.email ? { email: access.email } : {}),
          ...(access.name ? { name: access.name } : {}),
          ...(access.userUuid ? { userUuid: access.userUuid } : {}),
          ...(access.identityProvider ? { identityProvider: access.identityProvider } : {}),
          ...(access.groups ? { groups: access.groups } : {}),
        });
      }

      if (requireAccess && !access.authenticated) {
        const isCrmBearerRoute =
          (url.pathname === '/api/leads/ingest' && request.method === 'POST') ||
          (url.pathname === '/api/leads' && request.method === 'POST') ||
          (url.pathname === '/api/leads/status' &&
            (request.method === 'POST' || request.method === 'PATCH')) ||
          (url.pathname.startsWith('/api/leads/') &&
            url.pathname !== '/api/leads/ingest' &&
            request.method === 'PATCH') ||
          (url.pathname === '/api/activities' && request.method === 'POST');
        const allowBearerIngest =
          isCrmBearerRoute &&
          Boolean(apiEnv.INGEST_API_KEY?.trim()) &&
          Boolean(request.headers.get('authorization'));
        if (!allowBearerIngest) {
          if (url.pathname.startsWith('/api/')) {
            return jsonResponse(
              { error: access.error || 'Please authenticate via Cloudflare Access.' },
              403,
            );
          }
          return new Response('Please authenticate', { status: 403 });
        }
      }

      if (url.pathname === '/api/review/territory') {
        if (!access.authenticated) return jsonResponse({error:'Sign in required'},403);
        if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
        const parsed = await readBoundedJsonBody(request, 2048);
        if (!parsed.ok) return jsonResponse({error:parsed.error},parsed.status);
        return jsonResponse({matched:territoryApproved(parsed.value)});
      }

      if (url.pathname === '/api/integrations/health') {
        if (request.method !== 'GET') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const result = await handleIntegrationsHealth(apiEnv);
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/agent/run') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleAgentRun(parsed.value, apiEnv, (reason) => {
          console.log(
            JSON.stringify({
              level: 'warn',
              event: 'agent_fallback',
              reason,
            }),
          );
        });
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/agent/score') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleAgentScore(parsed.value, apiEnv, (reason) => {
          console.log(
            JSON.stringify({
              level: 'warn',
              event: 'agent_score_fallback',
              reason,
            }),
          );
        });
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/leads') {
        if (request.method === 'GET') {
          const result = await handleLeadsList(
            {
              limit: url.searchParams.get('limit'),
              district: url.searchParams.get('district'),
              state: url.searchParams.get('state'),
              search: url.searchParams.get('search'),
            },
            apiEnv,
          );
          return jsonResponse(result.body, result.status);
        }
        if (request.method === 'POST') {
          const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
          if (!parsed.ok) {
            return jsonResponse({ error: parsed.error }, parsed.status);
          }
          const result = await handleLeadCreate(
            parsed.value,
            apiEnv,
            request.headers.get('authorization'),
          );
          return jsonResponse(result.body, result.status);
        }
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }

      if (url.pathname === '/api/leads/status') {
        if (request.method !== 'POST' && request.method !== 'PATCH') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleLeadUpdateStatus(
          null,
          parsed.value,
          apiEnv,
          request.headers.get('authorization'),
        );
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname.startsWith('/api/leads/') && url.pathname !== '/api/leads/ingest') {
        if (request.method !== 'PATCH') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const leadId = url.pathname.slice('/api/leads/'.length).split('/')[0] || null;
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleLeadUpdateStatus(
          leadId,
          parsed.value,
          apiEnv,
          request.headers.get('authorization'),
        );
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/activities') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleActivityCreate(
          parsed.value,
          apiEnv,
          request.headers.get('authorization'),
        );
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/leads/ingest') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleLeadsIngest(
          parsed.value,
          apiEnv,
          request.headers.get('authorization'),
        );
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/scraper/crawl') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleScraperCrawlTrigger(parsed.value, apiEnv);
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname === '/api/workers/sync') {
        if (request.method !== 'POST') {
          return jsonResponse({ error: 'Method not allowed' }, 405);
        }
        const parsed = await readBoundedJsonBody(request, MAX_BODY_BYTES);
        if (!parsed.ok) {
          return jsonResponse({ error: parsed.error }, parsed.status);
        }
        const result = await handleWorkersSync(parsed.value, apiEnv);
        return jsonResponse(result.body, result.status);
      }

      if (url.pathname.startsWith('/api/')) {
        return jsonResponse({ error: 'API route not found' }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'worker_unhandled_error',
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
