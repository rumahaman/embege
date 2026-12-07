-- Production-only indexes and explicit RPC privileges.
create index if not exists mbg_release_admin_audit_actor_idx on mbg_release_private.admin_audit(actor);
create index if not exists mbg_release_admin_sessions_user_idx on mbg_release_private.admin_sessions(user_id);
revoke all on function public.mbg_release_health() from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_health() to service_role;
