import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import {
  resolveAccessIdentity,
  shouldRequireCloudflareAccess,
  type AccessContextLike,
} from '../shared/cloudflareAccess';

function makeHeaders(map: Record<string, string> = {}) {
  const lower = new Map(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    headers: {
      get(name: string) {
        return lower.get(name.toLowerCase()) ?? null;
      },
    },
  };
}

test('shouldRequireCloudflareAccess fails closed unless explicitly switched off', () => {
  assert.equal(shouldRequireCloudflareAccess({}), true);
  assert.equal(shouldRequireCloudflareAccess({ REQUIRE_CLOUDFLARE_ACCESS: '' }), true);
  assert.equal(shouldRequireCloudflareAccess({ REQUIRE_CLOUDFLARE_ACCESS: 'tru' }), true);
  assert.equal(shouldRequireCloudflareAccess({ REQUIRE_CLOUDFLARE_ACCESS: 'true' }), true);
  assert.equal(shouldRequireCloudflareAccess({ REQUIRE_CLOUDFLARE_ACCESS: ' TRUE ' }), true);
  for (const off of ['false', 'FALSE', ' 0 ', 'off', 'no']) {
    assert.equal(shouldRequireCloudflareAccess({ REQUIRE_CLOUDFLARE_ACCESS: off }), false, off);
  }
});

test('resolveAccessIdentity resolves native ctx.access and enforces optional CF_ACCESS_AUD', async () => {
  const ctxAccess: AccessContextLike = {
    aud: 'aud_leadforce_123',
    async getIdentity() {
      return {
        email: 'operator@company.com',
        name: 'Agency Operator',
        user_uuid: 'usr_abc',
        idp: { id: 'idp_1', type: 'google' },
        groups: [{ name: 'ops-admins' }],
      };
    },
  };

  const ok = await resolveAccessIdentity(makeHeaders(), ctxAccess, {});
  assert.equal(ok.authenticated, true);
  assert.equal(ok.source, 'ctx.access');
  assert.equal(ok.aud, 'aud_leadforce_123');
  assert.equal(ok.email, 'operator@company.com');
  assert.deepEqual(ok.groups, ['ops-admins']);

  const mismatch = await resolveAccessIdentity(makeHeaders(), ctxAccess, {
    CF_ACCESS_AUD: 'different_aud',
  });
  assert.equal(mismatch.authenticated, false);
  assert.match(mismatch.error || '', /AUD mismatch/i);
});

test('resolveAccessIdentity verifies signed CF-Access-Jwt-Assertion header and CF_Authorization cookie with jose', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = 'test-key-1';
  publicJwk.alg = 'RS256';
  const localJwks = createLocalJWKSet({ keys: [publicJwk] });

  const aud = 'e3539469281616d044964bf84589c110f906dde93626225042a6d686e2166d87';
  const teamDomain = 'royal-lab-41e3.cloudflareaccess.com';

  const validJwt = await new SignJWT({
    email: 'operator@company.com',
    name: 'Operator',
    idp: { id: 'google-idp', type: 'google' },
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
    .setIssuer(`https://${teamDomain}`)
    .setAudience(aud)
    .setSubject('sub_user_1')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);

  const env = { CF_ACCESS_AUD: aud, CF_ACCESS_TEAM_DOMAIN: teamDomain };

  const headerResult = await resolveAccessIdentity(
    makeHeaders({ 'CF-Access-Jwt-Assertion': validJwt }),
    undefined,
    env,
    localJwks,
  );
  assert.equal(headerResult.authenticated, true);
  assert.equal(headerResult.source, 'jwt');
  assert.equal(headerResult.email, 'operator@company.com');
  assert.equal(headerResult.userUuid, 'sub_user_1');

  const cookieResult = await resolveAccessIdentity(
    makeHeaders({ Cookie: `other=1; CF_Authorization=${validJwt}` }),
    undefined,
    env,
    localJwks,
  );
  assert.equal(cookieResult.authenticated, true);
  assert.equal(cookieResult.source, 'jwt');

  const wrongAud = await resolveAccessIdentity(
    makeHeaders({ 'CF-Access-Jwt-Assertion': validJwt }),
    undefined,
    { CF_ACCESS_AUD: 'wrong_aud', CF_ACCESS_TEAM_DOMAIN: teamDomain },
    localJwks,
  );
  assert.equal(wrongAud.authenticated, false);

  const missing = await resolveAccessIdentity(makeHeaders(), undefined, env, localJwks);
  assert.equal(missing.authenticated, false);
  assert.equal(missing.source, 'none');
});
