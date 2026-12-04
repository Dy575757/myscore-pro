-- Agent workspace (V2.3 stages 1–5): structured report accounts, audit findings, intake answers,
-- strategies, recipient directory, and human-approval inserts by the signed-in agent.

-- ── Stage 1: report accounts parsed from an authorized report ──
create table public.report_accounts (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  report_id          uuid not null,
  consumer_id        uuid not null,
  bureau             text not null check (bureau in ('equifax','experian','transunion')),
  creditor           text not null,
  account_ref_masked text not null check (account_ref_masked !~ '\d{6,}'),
  account_type       text not null check (account_type in ('collection','charge_off','late_payment','obsolete','inquiry',
                       'student_loan','repossession','bankruptcy','personal_info','identity_theft')),
  ownership          text not null default 'individual' check (ownership in ('individual','joint','authorized_user')),
  status             text not null,
  balance_cents      bigint,
  credit_limit_cents bigint,
  date_opened        date,
  first_delinquency  date,
  last_reported      date,
  remarks            text,
  unique (tenant_id, id),
  foreign key (tenant_id, report_id) references public.reports(tenant_id, id),
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);

create table public.audit_findings (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null,
  case_id           uuid not null,
  report_account_id uuid,
  issue             text not null,
  basis             public.issue_basis not null,
  priority          text not null check (priority in ('high','moderate','low')),
  evidence_refs     text[] not null default '{}',
  missing_evidence  text[] not null default '{}',
  protocol_version  text not null,
  generated_by      text not null,                -- model id, or 'mock'
  created_at        timestamptz not null default now(),
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id),
  foreign key (tenant_id, report_account_id) references public.report_accounts(tenant_id, id)
);

-- ── Stage 2: intake ──
create type public.intake_answer as enum ('agrees', 'disputes', 'not_recognized', 'paid', 'unknown');

create table public.intake_answers (
  tenant_id         uuid not null,
  case_id           uuid not null,
  report_account_id uuid not null,
  answer            public.intake_answer not null,
  explanation       text,
  prior_dispute     text not null default 'unknown' check (prior_dispute in ('yes','no','unknown')),
  updated_by        uuid not null,
  updated_at        timestamptz not null default now(),
  primary key (case_id, report_account_id),
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id),
  foreign key (tenant_id, report_account_id) references public.report_accounts(tenant_id, id)
);

create table public.case_intake (
  case_id                 uuid primary key,
  tenant_id               uuid not null,
  identity_confirmed      boolean not null default false,  -- name, DOB, current address confirmed with consumer
  authorization_confirmed boolean not null default false,  -- V2.3 §04
  consumer_will_review    boolean not null default false,  -- consumer reviews factual statements
  confirmed_by            uuid,
  confirmed_at            timestamptz,
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id)
);

-- ── Stage 3: strategies ──
create table public.strategies (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  case_id          uuid not null,
  round            smallint not null check (round >= 1),
  option           text not null check (option in ('A','B','C','D')),
  output           jsonb not null,                -- validated StrategyOutput
  content_hash     text not null,
  status           text not null default 'proposed' check (status in ('proposed','approved','superseded')),
  protocol_version text not null,
  generated_by     text not null,
  created_at       timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id)
);
create unique index one_approved_strategy_per_round on public.strategies (case_id, round) where status = 'approved';

alter table public.approvals add column strategy_id uuid;
alter table public.approvals add foreign key (tenant_id, strategy_id) references public.strategies(tenant_id, id);
alter table public.approvals add constraint approvals_strategy_ref check (kind <> 'strategy' or strategy_id is not null);

-- ── Recipient directory (platform-wide) ──
create table public.recipient_directory (
  id          text primary key,                 -- e.g. 'equifax'
  name        text not null,
  type        public.recipient_type not null,
  address     text not null,
  verified_at date,
  source_url  text,
  is_demo     boolean not null default false
);

-- ── Sign-in factors (TOTP). Service role only: no policies. Production uses Supabase Auth MFA. ──
create table public.user_profiles (
  user_id      uuid primary key,
  display_name text not null,
  email        text not null unique
);
create table public.auth_factors (
  user_id     uuid primary key references public.user_profiles(user_id) on delete cascade,
  kind        text not null default 'totp' check (kind = 'totp'),
  secret      text not null,                     -- base32; encrypt with Vault in production
  last_step   bigint not null default 0          -- prevents code reuse within its window
);

-- ── Guards ──
-- Strategy approval must match the stored strategy exactly; approving supersedes other proposals.
create or replace function app.approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_bad text;
begin
  if not exists (select 1 from public.memberships m
                 where m.tenant_id = new.tenant_id and m.user_id = new.approved_by and m.revoked_at is null
                   and m.role in ('company_owner','office_manager','credit_manager','credit_agent')) then
    raise exception 'approval_forbidden: approver is not active staff of tenant' using errcode = 'P0001';
  end if;
  if new.kind = 'strategy' then
    if new.strategy_id is null then
      raise exception 'approvals_strategy_ref: a strategy approval must name the strategy approved' using errcode = 'P0001';
    end if;
    if new.content_hash is distinct from (select content_hash from public.strategies where id = new.strategy_id and case_id = new.case_id) then
      raise exception 'approval_stale: strategy content does not match' using errcode = 'P0001';
    end if;
    if (select status from public.strategies where id = new.strategy_id) <> 'proposed' then
      raise exception 'approval_blocked: strategy is not awaiting approval' using errcode = 'P0001';
    end if;
  end if;
  if new.kind = 'letter_final' then
    if new.content_hash <> (select app.content_hash(l.recipient, l.body) from public.letters l where l.id = new.letter_id) then
      raise exception 'approval_stale: content hash does not match current letter' using errcode = 'P0001';
    end if;
    if (select status from public.letters where id = new.letter_id) <> 'qc_passed' then
      raise exception 'approval_blocked: letter has not passed QC' using errcode = 'P0001';
    end if;
    select string_agg(distinct cid, ', ') into v_bad
      from public.dispute_items d cross join unnest(d.citation_ids) cid
      left join public.legal_citations lc on lc.id = cid
      where d.letter_id = new.letter_id
        and (lc.id is null or lc.verified_at is null or lc.text_sha256 is null or lc.cro_restricted
             or not (d.recipient_type = any (lc.applies_to)));
    if v_bad is not null then
      raise exception 'approval_blocked: cited law not verified or not applicable: %', v_bad using errcode = 'P0001';
    end if;
    new.citation_snapshot := coalesce((
      select jsonb_object_agg(lc.id, lc.text_sha256)
      from (select distinct cid from public.dispute_items d cross join unnest(d.citation_ids) cid
            where d.letter_id = new.letter_id) c
      join public.legal_citations lc on lc.id = c.cid), '{}'::jsonb);
  end if;
  return new;
end $$;

create or replace function app.after_final_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'letter_final' then
    update public.letters set status = 'approved' where id = new.letter_id;
  elsif new.kind = 'strategy' then
    update public.strategies set status = 'superseded'
      where case_id = new.case_id and id <> new.strategy_id and status = 'proposed';
    update public.strategies set status = 'approved' where id = new.strategy_id;
  end if;
  return new;
end $$;

-- ── RLS ──
alter table public.report_accounts     enable row level security;
alter table public.audit_findings      enable row level security;
alter table public.intake_answers      enable row level security;
alter table public.case_intake         enable row level security;
alter table public.strategies          enable row level security;
alter table public.recipient_directory enable row level security;
alter table public.user_profiles       enable row level security;
alter table public.auth_factors        enable row level security;

create function app.can_work_case(p_case uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cases c where c.id = p_case
    and (app.is_company_manager(c.tenant_id)
         or (c.assigned_agent_id = auth.uid() and app.has_role(c.tenant_id, array['credit_agent']::member_role[]))))
$$;

create policy report_accounts_read on public.report_accounts for select to authenticated
  using (app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(consumer_id));
create policy audit_findings_read on public.audit_findings for select to authenticated using (app.can_work_case(case_id));
create policy intake_answers_read on public.intake_answers for select to authenticated using (app.can_work_case(case_id));
create policy intake_answers_write on public.intake_answers for insert to authenticated
  with check (app.can_work_case(case_id) and updated_by = auth.uid());
create policy intake_answers_update on public.intake_answers for update to authenticated
  using (app.can_work_case(case_id)) with check (app.can_work_case(case_id) and updated_by = auth.uid());
create policy case_intake_read on public.case_intake for select to authenticated using (app.can_work_case(case_id));
create policy case_intake_write on public.case_intake for insert to authenticated
  with check (app.can_work_case(case_id) and confirmed_by = auth.uid());
create policy case_intake_update on public.case_intake for update to authenticated
  using (app.can_work_case(case_id)) with check (app.can_work_case(case_id) and confirmed_by = auth.uid());
create policy strategies_read on public.strategies for select to authenticated using (app.can_work_case(case_id));
create policy recipient_directory_read on public.recipient_directory for select to authenticated using (true);
create policy user_profiles_read_self on public.user_profiles for select to authenticated using (user_id = auth.uid());

-- Human approvals are inserted by the signed-in agent as themselves.
create policy approvals_insert on public.approvals for insert to authenticated
  with check (approved_by = auth.uid() and app.can_work_case(case_id));

grant select on public.report_accounts, public.audit_findings, public.intake_answers, public.case_intake,
  public.strategies, public.recipient_directory, public.user_profiles to authenticated;
grant insert, update on public.intake_answers, public.case_intake to authenticated;
grant insert on public.approvals to authenticated;
grant all on public.report_accounts, public.audit_findings, public.intake_answers, public.case_intake, public.strategies,
  public.recipient_directory, public.user_profiles, public.auth_factors to service_role;
revoke execute on function app.can_work_case(uuid) from public;
grant execute on function app.can_work_case(uuid) to authenticated, service_role;

-- ── Case rounds and stage gates (mirrors src/server/cases/stages.ts; the database has the last word) ──
alter table public.cases add column round smallint not null default 1 check (round >= 1);

create function app.case_stage_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  if new.stage is not distinct from old.stage then return new; end if;
  v_ok := case old.stage
    when 'activation' then new.stage in ('intake','closed')
    when 'intake'     then new.stage in ('strategy','closed')
    when 'strategy'   then new.stage in ('letters','intake','closed')
    when 'letters'    then new.stage in ('tracker','strategy','closed')
    when 'tracker'    then new.stage in ('strategy','closed')
    else false end;
  if not v_ok then
    raise exception 'case_stage_invalid: % → % not allowed', old.stage, new.stage using errcode = 'P0001';
  end if;
  if new.stage = 'strategy' and old.stage = 'intake' then
    if not app.has_active_consent(new.consumer_id, 'report_import')
       or not exists (select 1 from reports r where r.consumer_id = new.consumer_id) then
      raise exception 'case_stage_blocked: strategy needs an authorized report on file' using errcode = 'P0001';
    end if;
    if not exists (select 1 from case_intake ci where ci.case_id = new.id
                   and ci.identity_confirmed and ci.authorization_confirmed) then
      raise exception 'case_stage_blocked: intake must confirm identity and authorization' using errcode = 'P0001';
    end if;
  end if;
  if new.stage = 'letters' and not exists (
       select 1 from strategies s where s.case_id = new.id and s.round = new.round and s.status = 'approved') then
    raise exception 'case_stage_blocked: agent must approve the strategy before letters' using errcode = 'P0001';
  end if;
  if new.stage = 'tracker' and (
       not exists (select 1 from letters l where l.case_id = new.id and l.status <> 'void')
       or exists (select 1 from letters l where l.case_id = new.id and l.status not in ('approved','mailed','void'))) then
    raise exception 'case_stage_blocked: every letter needs final human approval before tracking' using errcode = 'P0001';
  end if;
  -- a new strategy after results starts a new round (V2.3 §09: never an automatic repeat)
  if new.stage = 'strategy' and old.stage = 'tracker' then new.round := old.round + 1; end if;
  return new;
end $$;
create trigger cases_stage_guard before update on public.cases
  for each row execute function app.case_stage_guard();

-- Tracker: an item on a letter cannot be marked sent unless that letter has final human approval,
-- and a signed-in user can only record their own confirmation.
create function app.dispute_item_submission_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status not in ('prepared','pending_client_review','ready') and new.letter_id is not null
     and (select status from letters where id = new.letter_id) not in ('approved','mailed') then
    raise exception 'tracker_letter_not_approved: the letter needs final human approval before submission' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and new.submission_confirmed_by is not null
     and new.submission_confirmed_by is distinct from (case when tg_op = 'UPDATE' then old.submission_confirmed_by end)
     and new.submission_confirmed_by <> auth.uid() then
    raise exception 'tracker_confirmation_forged: submission must be confirmed by the signed-in user' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger dispute_items_submission_guard before insert or update on public.dispute_items
  for each row execute function app.dispute_item_submission_guard();

-- Column-level write access for signed-in staff. QC status, hashes, citations and approvals are set by
-- the server's QC step or by triggers, never directly by a browser session.
revoke update on public.letters, public.cases, public.dispute_items from authenticated;
grant update (body, recipient) on public.letters to authenticated;
grant update (stage) on public.cases to authenticated;
grant update (status, method, actual_sent_at, submission_confirmed_by, actual_received_at, tracking_ref,
              deadline_at, deadline_basis, result_date, result_evidence_ref, outcome_source, next_action, notes)
  on public.dispute_items to authenticated;

revoke execute on function app.case_stage_guard(), app.dispute_item_submission_guard() from public;
grant execute on function app.case_stage_guard(), app.dispute_item_submission_guard() to authenticated, service_role;
