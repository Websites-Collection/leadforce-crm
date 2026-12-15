# Review hardening (remaining suggestions)

- [x] 1. Reject cross-origin / non-JSON mutating `/api` requests (worker + express) — shared helper `src/shared/requestGuards.ts`
- [x] 2. Cloudflare Access fails closed: enforced unless `REQUIRE_CLOUDFLARE_ACCESS` is explicitly false/0/off/no; dev server (loopback) keeps current default
- [x] 3. Gemini `store` is opt-in (UI opts in only for the briefing that supports follow-ups)
- [x] 4. Escape `%` `_` `\` in lead search ILIKE
- [x] 5. `?autostart=1` only honoured in dev builds
- [x] 6. Local workspace localStorage key scoped per user (legacy key kept for `local_operator`)
- [x] 7. Tests, lint, build, PR

## Results
- lint clean; `npm test` 50/50 (was 43); `npm run build` ok
- Live: Express dev server and `wrangler dev` both return 403 cross-origin, 415 for non-JSON bodies, 200 for same-origin / origin-less JSON
- Not browser-tested: localStorage per-user key and dev-only autostart (type-checked + built only)
- Deploy note: Access now defaults ON when the var is unset; wrangler.jsonc already sets it to "true"
- `.harnesskit/` logs are gitignored

# Move leadforce-crm to Gentle Freedom (d8213f05...)
- [x] wrangler.jsonc account_id -> Gentle Freedom; python-agent + .env.example default URL -> leadforce-crm.gentle-freedom.workers.dev
- [ ] (user, dashboard) Connect GitHub Workers Builds for leadforce-crm in Gentle Freedom, then merge this PR
- [ ] (user) Re-create secrets in the new account: NEON_DATABASE_URL, INGEST_API_KEY, GEMINI_API_KEY and any others set on the old Worker
- [ ] (user) Confirm the Access app / CF_ACCESS_AUD / team domain kukururu.cloudflareaccess.com cover the new hostname
- [ ] Re-point scrapers/callers at https://leadforce-crm.gentle-freedom.workers.dev; retire the old Worker last
