# MBG 0.2 — Staff Portal Security Hardening (staging only)

## Behavior
- Individual email/password via Supabase Auth. No anonymous demo_login or password rotation/provisioning through Edge; diagnostic shortcut removed. Old preview sessions revoked; old demo accounts retained for historical references but explicitly denied. New owner-managed allowlist public.staff_preview_individual maps each account to ONE TEST city; multiple individuals per city supported. Admin and staff accounts must be separate. Staging registrations/OTS remain synthetic.
- Vercel server verifies exact preview branch, project and OIDC; login request excludes city, city derived by SQL from allowlist and staff_event_access. Existing HttpOnly Secure SameSite Strict cookie, scope staff API. No raw passwords stored by app or returned. Auth access token validated on every call. Existing authorization for check-in/OTS kept; cross-city denied.
- Atomic fixed-window login limits: 5 attempts per normalized account hash and 30 per client IP hash per 15 minutes. Counts successful attempts too. Trusted Vercel forwarded IP validated by Node isIP; Edge uses domain-separated HMAC with server-only secret; no raw IP or email stored in limiter. Supabase Auth native rate limits also apply. Rate limit reset is fixed window, not sliding. No automatic cleanup scheduler; owner review and prune stale limiter buckets/old audit under retention policy. Limit helps brute force, not complete bot/WAF protection.
- Session: absolute max 6h or JWT expiry, whichever comes first; idle 15 min since last successful authenticated API activity, server enforced, UI countdown updated by successful operations. No refresh token issued to browser/app; six uninterrupted hours not guaranteed. Deliberate tradeoff to avoid extending JWT or enabling paid Auth plan. Local inactivity locks UI and clears displayed records; logout/admin disable revokes session. User may have to sign in again before 6h. No background heartbeat. Admin stays at existing 15 min. Production implementation remains existing candidate (15-min session), needs separate parity review before release.
- Audit: successful login/logout/search/confirm/OTS/roster with staff UUID, city for scoped operations, timestamp; failed credential/assignment attempt recorded generically with no email/password/search query. Rate-limited requests denied before Auth; not individually logged. Existing check-in and OTS transactional audit still applies. Admin roster lists individual accounts and can deactivate/revoke sessions per UUID. No real staff created during this task.

## Owner provisioning — staging only
1. In https://supabase.com/dashboard/project/hqvrpatdyvyjwxmwvhyo/auth/users create a dedicated petugas account with email + unique password. Do not reuse the admin account or legacy demo accounts; do not share passwords in chat/Git. Use staging-only account. Copy Auth UID.
2. SQL editor, replace UUID and display name and city code (DMK/MDN/SBY/TSK/SKB/BGR):
```sql
begin;
insert into public.staff_profiles(user_id,display_name,active) values ('STAFF_UID','Nama Petugas',true);
insert into public.staff_preview_individual(user_id,city_code) values ('STAFF_UID','DMK');
insert into public.staff_event_access(user_id,event_id)
select 'STAFF_UID'::uuid,id from public.events where edition_id='MBG-002-TEST' and city_code='DMK';
commit;
```
Use new UID for every petugas. Verify assignments in /admin > Petugas and login at /check-in. No city selector in staging login. Never insert MBG-002 event assignments here.
3. Disable in admin or set staff_profiles.active=false and revoke staff_preview_sessions for the UUID in SQL. Do not delete legacy records/audit. Owner can inspect security audit with SELECT user_id,city_code,action,created_at FROM public.staff_preview_security_log ORDER BY created_at DESC LIMIT 50.
4. Production accounts, database and flags are not changed. Before release, review parity for login limits, locked assignment, session length, MFA/password protection and E2E with real approved test accounts. Re-run tests with individual staging fixture; previous legacy demo-only auth diagnostic no longer valid.

## Verification
Rollback SQL: legacy denied, two distinct assigned users one city, cross-city denial, max 6h and shorter JWT cap, idle renewal and expiry, admin roster and per-user revoke, account 6th attempt denied, audit. No persistent fixture. Build and HTTP verification separate; real password login requires owner-created account. Existing legacy demo portal URLs cannot get a new session because the same staging Edge rejects demo_login.
