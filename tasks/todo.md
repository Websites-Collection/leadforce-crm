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

# Account decision (Gentle Freedom move reverted)
- leadforce-crm stays on the Alfred account (200605aa...), where its Workers Build is connected.
- Gentle Freedom (d8213f05...) keeps its own Workers untouched, including twenty-crm-cloud (Twenty CRM proxy).
- The python-agent syncs LeadForce leads to the Twenty CRM at https://twenty-crm-cloud.gentle-freedom.workers.dev (kept as the default).
- Twenty still needs REDIS_URL (or ROUTING_MODE=vpc) and TWENTY_API_KEY before sync works (user, dashboard).
