# Batch 03 — Administrator staging

Separate /admin dashboard and /api/mbg02-preview/admin. Uses the existing staging-staff environment gate, exact preview branch, Vercel OIDC workload auth, Supabase Auth password login and owner-managed allowlist. No default admin, no demo-login shortcut, no staff account can be administrator. Host-only HttpOnly Secure SameSite Strict cookie scoped to admin API; no refresh token, 15-minute app session, logout revokes app session. Active allowlist checked on every RPC. Existing Auth getUser validates identity, but upstream global logout may not immediately invalidate a still-valid JWT; disable allowlist to revoke immediately. No personal attendee fields in dashboard/export. No direct browser access to service-role keys or admin tables; RPC is invoker and only executable by service_role.

## Owner provisioning (one-time, no passwords in chat)
1. Open **mbg-staging** Supabase Dashboard > Authentication > Users > Add user. Create a dedicated admin email/password, confirm email as appropriate. Do not use demo staff or production credentials.
2. In SQL Editor, grant only this specific UUID (copy from Auth Users, not password):
```sql
insert into public.mbg_preview_admins(user_id,display_name,active)
values ('ADMIN_AUTH_USER_UUID','Admin MBG',true);
```
3. Open /admin in the protected preview and sign in. To revoke access immediately set active=false for the user UUID and optionally revoke admin sessions in SQL; no credentials in Git/chat. Audit rows reference the admin, so deactivate rather than deleting account with audit history.

## Scope
Snapshot contains six city aggregates, synthetic participant codes, status, source and attendance, up to 120 rows, and last 25 admin audit entries. Venue name/address/maps/show time can be prepared in staging in MBG-002 and corresponding MBG-002-TEST; demo OPEN/CLOSED editable, actual edition cannot be opened. Optimistic revision prevents overwriting stale event edits. All mutations transactional with audit. Staff activate/deactivate only existing assigned synthetic accounts; revokes their app sessions; provisioning remains the existing demo login. No real account management, email triggers, Sheets triggers, production env, or main merge.

SQL rollback tests: staff access denial, no-session denial, six-event snapshot, venue update to both editions, TEST CLOSED with real edition CLOSED, stale update denial, staff disable/reactivate, session logout/revocation, audit rows and fixture rollback. Initial snapshot alias ambiguity corrected in a separate recorded migration. Interactive login and POST/browser verification pending owner provisioning; build and HTTP checks are separate. Production release requires actual role lifecycle, MFA/stronger session and rate-limit review, E2E tests, actual registration APIs and explicit approval. Do not promote as-is.
