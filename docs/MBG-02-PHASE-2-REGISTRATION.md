# Phase 2 — MBG 0.2 registration staging

Staging project hqvrpatdyvyjwxmwvhyo; Singapore; existing Free plan. Never point this branch at production. The real edition MBG-002 remains CLOSED, and all six counters remain zero. MBG-002-TEST contains six isolated OPEN synthetic events, with prefix MBG02TEST. The 20-write per-city test safety cap is NOT a real event quota. Fixed synthetic identity and null email/Instagram prevent collecting PII or sending emails. Outbox worker is NOT enabled.

## Access
- Vercel preview-only branch development-mbg-002. Three branch-scoped variables: MBG_STAGING_SUPABASE_URL, MBG_STAGING_PUBLISHABLE_KEY, MBG_STAGING_REGISTRATION_ENABLED. No service-role key in Vercel, code, browser, or logs.
- Edge Function mbg-preview-registration uses custom Vercel OIDC signature, issuer, audience, expiration, subject, project ID, owner ID, and preview environment checks. Built-in Supabase JWT check is disabled solely because custom OIDC authentication is required before any DB access. Vercel forwards workload token server-to-server; the Supabase privileged key stays inside Edge runtime. No CORS access granted. jose exact version pinned; Deno deployment tool resolves package, local deno.lock has not been generated.
- GET /api/mbg02-preview/registration performs bounded diagnostic, runs register/replay and checks outbox inside a rolled-back subtransaction. POST receives cityCode, requestId (v4 UUID), sajakAgreed=true, requires same origin, returns test reservation code. All old API/check-in routes remain blocked.
- Exact applied migration SQL is exported from supabase_migrations.schema_migrations, preserving recorded versions. Do not reapply them to staging.

## Test
On protected preview, open reservation, choose city, agree to sajak, submit. Expect MBG02TEST-<city>-001 (or later). Repeat POST with same UUID and body -> same code, replayed=true. Try invalid city, no agreement, cross-origin POST, missing OIDC, and legacy routes. Verify only test edition gains rows, real edition remains closed/zero. GET diagnostic should report success/registration/idempotency/outbox/rolled_back=true. No outbound email or sheets sync. Browser test and real HTTP POST verification must be tracked separately from SQL diagnostic. Production release requires separate real registration API, auth, rate limiting, email and sync workers, and explicit approval.
