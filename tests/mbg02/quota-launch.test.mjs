import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("capacity migration is additive, default null, and rejects unconfigured open events",()=>{
 const s=src("supabase/production/004_registration_quota.sql");
 assert.match(s,/add column quota integer check\(quota between 1 and 10000\)/);
 assert.match(s,/new.registration_status='OPEN' and new.quota is null/);
 assert.match(s,/QUOTA_BELOW_REGISTERED/);
 assert.match(s,/security invoker set search_path=''/);
 assert.match(s,/revoke all on function mbg_release_private.guard_registration_quota\(\) from public,anon,authenticated,service_role/);
});
test("capacity guard locks event and counts active registrations for both online and OTS",()=>{
 const s=src("supabase/production/004_registration_quota.sql");
 assert.match(s,/select \* into ev from public.events where id=new.event_id for update/);
 assert.match(s,/where event_id=ev.id and status='REGISTERED'/);
 assert.match(s,/if n>=ev.quota then raise exception 'QUOTA_FULL'/);
 assert.match(s,/before insert or update of status,event_id on public.registrations/);
});
test("admin capacity editing includes stale revision and production-only control",()=>{
 const s=src("supabase/production/004_registration_quota.sql");
 assert.match(s,/ev.ots_enabled,ev.quota\)::text/);
 assert.match(s,/quota=new_quota/);
 assert.match(src("components/mbg/admin-desk.tsx"),/!demo&&<label>Kuota peserta/);
});
test("capacity failures propagate to all registration clients and admin",()=>{
 for(const p of ["supabase/functions/mbg-registration-release/index.ts","app/api/mbg02-registration/route.ts","components/mbg/period02-home.tsx","supabase/functions/mbg-production-staff/index.ts","app/api/mbg02-staff/route.ts","components/mbg/staff-desk.tsx"])assert.match(src(p),/QUOTA_FULL/,p);
 for(const p of ["supabase/functions/mbg-production-admin/index.ts","app/api/mbg02-admin/route.ts","components/mbg/admin-desk.tsx"])assert.match(src(p),/QUOTA_BELOW_REGISTERED/,p);
});
