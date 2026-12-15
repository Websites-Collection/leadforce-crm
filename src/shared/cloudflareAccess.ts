import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { LeadforceApiEnv } from './leadforceApi.ts';

export interface AccessContextLike {
  readonly aud: string;
  getIdentity(): Promise<{
    email?: string;
    name?: string;
    user_uuid?: string;
    idp?: { id?: string; type?: string };
    groups?: Array<{ id?: string; name?: string; email?: string }>;
  } | undefined>;
}

export interface ResolvedAccessIdentity {
  authenticated: boolean;
  source: 'ctx.access' | 'jwt' | 'none';
  aud?: string;
  email?: string;
  name?: string;
  userUuid?: string;
  identityProvider?: unknown;
  groups?: string[];
  error?: string;
}

export type JwksResolver = ReturnType<typeof createRemoteJWKSet>;

const jwksCache = new Map<string, JwksResolver>();

function normalizeTeamDomain(rawDomain?: string): string | null {
  const trimmed = rawDomain?.trim();
  if (!trimmed) return null;
  const withoutProtocol = trimmed.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!withoutProtocol || /[\s/\\]/.test(withoutProtocol)) {
    return null;
  }
  return withoutProtocol;
}

function getJwksForTeamDomain(teamDomain: string): JwksResolver {
  const certsUrl = `https://${teamDomain}/cdn-cgi/access/certs`;
  const existing = jwksCache.get(certsUrl);
  if (existing) return existing;
  const created = createRemoteJWKSet(new URL(certsUrl));
  jwksCache.set(certsUrl, created);
  return created;
}

function extractCookieToken(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const value = part.slice(idx + 1).trim();
      return value || null;
    }
  }
  return null;
}

const ACCESS_DISABLED_VALUES = new Set(['false', '0', 'off', 'no']);

/**
 * Fails closed: Access is required unless REQUIRE_CLOUDFLARE_ACCESS is explicitly switched off
 * (false/0/off/no), so a missing or mistyped variable can never leave the API open.
 */
export function shouldRequireCloudflareAccess(env: LeadforceApiEnv): boolean {
  const value = env.REQUIRE_CLOUDFLARE_ACCESS?.trim().toLowerCase();
  return !value || !ACCESS_DISABLED_VALUES.has(value);
}

export async function resolveAccessIdentity(
  request: { headers: { get(name: string): string | null } },
  ctxAccess: AccessContextLike | undefined,
  env: LeadforceApiEnv,
  jwksOverride?: Parameters<typeof jwtVerify>[1],
): Promise<ResolvedAccessIdentity> {
  const configuredAud = env.CF_ACCESS_AUD?.trim() || '';

  // 1. Native Cloudflare Workers `ctx.access` (preferred — no JWT parsing needed)
  if (ctxAccess) {
    if (configuredAud && ctxAccess.aud !== configuredAud) {
      return {
        authenticated: false,
        source: 'none',
        error: 'Cloudflare Access AUD mismatch.',
      };
    }
    try {
      const identity = await ctxAccess.getIdentity();
      const email = typeof identity?.email === 'string' ? identity.email.trim() : undefined;
      const name = typeof identity?.name === 'string' ? identity.name.trim() : undefined;
      const userUuid = typeof identity?.user_uuid === 'string' ? identity.user_uuid.trim() : undefined;
      const groups = Array.isArray(identity?.groups)
        ? identity.groups
            .map((g) => (typeof g?.name === 'string' ? g.name.trim() : ''))
            .filter(Boolean)
        : undefined;

      return {
        authenticated: true,
        source: 'ctx.access',
        aud: ctxAccess.aud,
        ...(email ? { email } : {}),
        ...(name ? { name } : {}),
        ...(userUuid ? { userUuid } : {}),
        ...(identity?.idp ? { identityProvider: identity.idp } : {}),
        ...(groups && groups.length > 0 ? { groups } : {}),
      };
    } catch (err) {
      return {
        authenticated: false,
        source: 'none',
        error: err instanceof Error ? err.message : 'Failed to load ctx.access identity.',
      };
    }
  }

  // 2. Fallback: verify `CF-Access-Jwt-Assertion` header (or `CF_Authorization` cookie) with `jose`
  const token =
    request.headers.get('cf-access-jwt-assertion')?.trim() ||
    extractCookieToken(request.headers.get('cookie'), 'CF_Authorization');

  if (!token) {
    return { authenticated: false, source: 'none' };
  }

  const teamDomain = normalizeTeamDomain(env.CF_ACCESS_TEAM_DOMAIN);
  if (!configuredAud || (!teamDomain && !jwksOverride)) {
    return {
      authenticated: false,
      source: 'none',
      error: 'CF_ACCESS_AUD and CF_ACCESS_TEAM_DOMAIN must be configured to verify Access JWTs.',
    };
  }

  try {
    const keySource = jwksOverride ?? getJwksForTeamDomain(teamDomain!);
    const verifyOptions: Parameters<typeof jwtVerify>[2] = {
      audience: configuredAud,
      ...(teamDomain ? { issuer: `https://${teamDomain}` } : {}),
    };
    const { payload } = await jwtVerify(token, keySource, verifyOptions);
    const email = typeof payload.email === 'string' ? payload.email.trim() : undefined;
    const name = typeof payload.name === 'string' ? payload.name.trim() : undefined;
    const userUuid = typeof payload.sub === 'string' ? payload.sub.trim() : undefined;

    return {
      authenticated: true,
      source: 'jwt',
      aud: configuredAud,
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
      ...(userUuid ? { userUuid } : {}),
      ...(payload.idp !== undefined ? { identityProvider: payload.idp } : {}),
    };
  } catch (err) {
    return {
      authenticated: false,
      source: 'none',
      error: err instanceof Error ? err.message : 'Invalid Cloudflare Access JWT.',
    };
  }
}
