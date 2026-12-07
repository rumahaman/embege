# Phase 4 — Venue desk (development only)
Audience Flow: online registration or OTS via website with staff guidance; one desk validates email OR screenshot (one suffices), or searches participant records if evidence absent; collects sajak (paper and pens at venue); then stamps hand; only then admits participant. A digital check-in is a staff attestation of physical steps, not automatic proof of their completion. Merchandise is separate/optional. No real event quota.

Changes: dashboard registered/checked-in/pending/online/OTS/cancelled + attendance %; scoped search by code/name/exact normalized email/normalized WhatsApp; up to 20 results, exact count/truncation; select participant and verify one proof method, then record sajak and stamp, confirm once. Existing Phase 3 direct-confirm RPC rejects missing desk steps. Evidence timestamps recorded atomically with check-in and mirror job. OTS test only: fixed synthetic identity, null email/IG, source OTS, stable request UUID on retry, separate audit log. Real OTS remains website registration with venue guidance; this assisted dummy action is not production design. The shared 20 writes per city cap is only sandbox abuse control. Mirror and email workers remain disabled.

Staff: six synthetic event assignments, two pre-existing dummy accounts; remaining lazy-provisioned. Staff tab shows self and verifies assignment. Management reserved for authorized Supabase SQL Editor, NOT ordinary staff or demo account. Inspect roster:
```sql
select e.city_code,e.city_name,s.display_name,s.active
from public.events e left join public.staff_preview_accounts a on a.city_code=e.city_code
left join public.staff_profiles s on s.user_id=a.user_id
where e.edition_id='MBG-002-TEST' order by e.event_date;
```
Owner-only function `select public.mbg_preview_manage_staff('DMK',false);` disables existing dummy staff and revokes all app sessions; true re-enables and revokes old sessions. Audit records action and event. No new admin web role granted; production account provisioning and actual staff assignment UI are separate release gates. RLS remains deny-by-default. No secrets or tokens committed. Real edition MBG-002 remains closed.

SQL rollback tests: OTS + replay, code/name/email/normalized phone (+62/0), incomplete steps and legacy confirm blocked, cross-city UUID blocked, check-in + replay, proof/sajak/stamp persisted within transaction, summary, audit/outbox, disable/reactivate/session revocation. First phone fixture was one digit short; corrected fixture passed. No retained participant data from tests. Browser POST/cookie interaction and actual mobile rendering still require testing. No paid services enabled. No production changes. Edge V3 source and migration copied exactly from Supabase.
