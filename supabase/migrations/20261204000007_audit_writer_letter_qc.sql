-- Audit writer callable inside a signed-in user's transaction, and QC results stored with each letter.

-- Records an action by the signed-in user in the same transaction as the change it describes.
-- The actor is always auth.uid(); a caller cannot write an event in someone else's name.
-- meta must never contain PII (enforced in src/server/audit.ts; masked identifiers only).
create function app.audit(p_tenant uuid, p_action text, p_subject text, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'audit_no_actor: a signed-in user is required' using errcode = 'P0001';
  end if;
  if p_tenant is not null and not exists (select 1 from memberships m where m.tenant_id = p_tenant
        and m.user_id = auth.uid() and m.revoked_at is null)
     and not exists (select 1 from consumers c where c.tenant_id = p_tenant and c.user_id = auth.uid()) then
    raise exception 'audit_forbidden: actor has no relationship to tenant' using errcode = 'P0001';
  end if;
  insert into audit_events (tenant_id, actor_id, actor_kind, action, subject, meta)
  values (p_tenant, auth.uid(), 'user', p_action, p_subject, coalesce(p_meta, '{}'::jsonb));
end $$;
revoke execute on function app.audit(uuid, text, text, jsonb) from public;
grant execute on function app.audit(uuid, text, text, jsonb) to authenticated, service_role;

alter table public.letters
  add column recipient_id text references public.recipient_directory(id),
  add column round smallint not null default 1,
  add column qc_findings jsonb not null default '[]'::jsonb,
  add column generated_by text;

-- Staff may see the display names of colleagues in their own tenant (case lists, approvals).
create function app.shares_tenant(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships mine join memberships theirs on theirs.tenant_id = mine.tenant_id
                  where mine.user_id = auth.uid() and mine.revoked_at is null and theirs.user_id = p_user
                    and mine.role in ('company_owner','office_manager','credit_manager','credit_agent'))
$$;
revoke execute on function app.shares_tenant(uuid) from public;
grant execute on function app.shares_tenant(uuid) to authenticated, service_role;
create policy user_profiles_read_colleagues on public.user_profiles for select to authenticated
  using (app.shares_tenant(user_id));
