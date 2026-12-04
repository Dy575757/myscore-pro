-- MyScorePro foundation schema (Milestone 1).
-- Conventions:
--   * Every tenant-owned table has tenant_id NOT NULL and composite FKs (tenant_id, id) so a child
--     row can never point at a parent in another tenant.
--   * RLS is enabled on every table in `public`; the app's server uses service_role only inside
--     audited server actions / jobs. Browser clients use the `authenticated` role.
--   * Money is integer cents. 1 wallet credit = 100 cents = $1.
--   * Ledgers and audit logs are append-only (UPDATE/DELETE rejected by trigger).

create extension if not exists pgcrypto;
create schema if not exists app;

-- ───────────────────────────── Enums ─────────────────────────────
create type public.tenant_kind as enum ('platform', 'bureau', 'company');
create type public.member_role as enum (
  'super_admin', 'platform_admin',          -- platform tenant only
  'bureau_owner',                           -- bureau tenant only
  'company_owner', 'office_manager', 'credit_manager', 'credit_agent',
  'referral_partner',                       -- referral/enrollment only: no seat
  'academy_learner'                         -- academy only: no seat
);
create type public.case_stage as enum ('activation', 'intake', 'strategy', 'letters', 'tracker', 'closed');
create type public.consent_type as enum ('report_import', 'tax_data_transfer', 'e_sign', 'monitoring', 'marketing');
create type public.approval_kind as enum ('strategy', 'letter_final');
create type public.letter_status as enum ('draft', 'qc_failed', 'qc_passed', 'approved', 'mailed', 'void');
create type public.mail_status as enum ('reserved', 'submitted', 'accepted', 'failed', 'cancelled');
create type public.wallet_entry as enum ('top_up', 'reserve', 'settle', 'release', 'adjustment');
create type public.fee_state as enum ('contracted', 'earned', 'collected', 'refunded', 'written_off');
create type public.client_scope as enum ('repair', 'monitoring_only', 'post_repair', 'academy_only');
create type public.protocol_status as enum ('draft', 'testing', 'approved', 'active', 'retired');

-- ───────────────────────────── Append-only guard ─────────────────────────────
create function app.reject_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'append_only: % on % is not allowed', tg_op, tg_table_name using errcode = 'P0001';
end $$;

-- ───────────────────────────── Plans & tenants ─────────────────────────────
create table public.plans (
  code            text primary key,
  name            text not null,
  monthly_cents   integer,           -- null = custom (bureau)
  setup_cents     integer,
  agent_seats     integer,
  active_clients  integer,
  is_public       boolean not null default true
);

insert into public.plans values
  ('solo',         'Solo',         9900,  19900,  1,  10, true),
  ('starter',      'Starter',      19900, 39900,  3,  25, true),
  ('growth',       'Growth',       34900, 54900,  7,  50, true),
  ('professional', 'Professional', 59700, 99900,  15, 100, true),
  ('enterprise',   'Enterprise',   149700, 249900, 50, 300, true),
  ('bureau',       'Service Bureau', null, null,  null, null, false);

create table public.tenants (
  id                uuid primary key default gen_random_uuid(),
  kind              public.tenant_kind not null,
  name              text not null,
  parent_bureau_id  uuid references public.tenants(id),
  plan_code         text references public.plans(code),
  seat_limit_override   integer,
  client_limit_override integer,
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  constraint bureau_parent_is_bureau check (parent_bureau_id is null or kind = 'company')
);
create unique index one_platform_tenant on public.tenants ((true)) where kind = 'platform';

create table public.offices (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  name       text not null,
  unique (tenant_id, id)
);

create table public.memberships (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  user_id     uuid not null,
  role        public.member_role not null,
  office_id   uuid,
  mfa_required boolean not null default true,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  unique (tenant_id, user_id, role),
  unique (tenant_id, id),
  foreign key (tenant_id, office_id) references public.offices(tenant_id, id)
);
create index on public.memberships (user_id) where revoked_at is null;

-- ───────────────────────────── Authorization helpers ─────────────────────────────
-- SECURITY DEFINER so policies can read memberships without recursive RLS.
create function app.has_role(p_tenant uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m
    where m.tenant_id = p_tenant and m.user_id = auth.uid()
      and m.revoked_at is null and m.role = any (p_roles)
  )
$$;

create function app.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id
    where t.kind = 'platform' and m.user_id = auth.uid() and m.revoked_at is null
      and m.role in ('super_admin', 'platform_admin')
  )
$$;

-- Company staff who may see every client in the tenant (not just assigned cases).
create function app.is_company_manager(p_tenant uuid) returns boolean
language sql stable as $$
  select app.has_role(p_tenant, array['company_owner','office_manager','credit_manager']::public.member_role[])
$$;

create function app.is_company_staff(p_tenant uuid) returns boolean
language sql stable as $$
  select app.has_role(p_tenant, array['company_owner','office_manager','credit_manager','credit_agent']::public.member_role[])
$$;

-- Seats: only roles that perform agent/management functions consume seats (blueprint §05, §15).
create function app.seat_count(p_tenant uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(distinct user_id)::int from public.memberships
  where tenant_id = p_tenant and revoked_at is null
    and role in ('company_owner','office_manager','credit_manager','credit_agent')
$$;

-- ───────────────────────────── Consumers, consent, cases ─────────────────────────────
create table public.consumers (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete restrict,
  user_id      uuid,                         -- portal login, if enrolled
  first_name   text not null,
  last_name    text not null,
  ssn_last4    char(4),                      -- display only, always masked in UI
  ssn_vault_ref text,                        -- full SSN/DOB live in Vault, never in this table
  scope        public.client_scope not null default 'repair',
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (tenant_id, id)
);

create function app.active_repair_clients(p_tenant uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.consumers
  where tenant_id = p_tenant and archived_at is null and scope = 'repair'
$$;

create function app.client_limit(p_tenant uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(t.client_limit_override, p.active_clients)
  from public.tenants t left join public.plans p on p.code = t.plan_code where t.id = p_tenant
$$;

-- Capacity enforcement: archive frees slots; monitoring/post-repair/academy do not consume them.
create function app.enforce_client_capacity() returns trigger language plpgsql as $$
declare v_limit integer;
begin
  if new.scope <> 'repair' or new.archived_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.scope = 'repair' and old.archived_at is null then return new; end if;
  perform pg_advisory_xact_lock(hashtext('capacity:' || new.tenant_id));
  v_limit := app.client_limit(new.tenant_id);
  if v_limit is not null and app.active_repair_clients(new.tenant_id) >= v_limit then
    raise exception 'capacity_exceeded: active client limit % reached', v_limit using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger consumers_capacity before insert or update of scope, archived_at on public.consumers
  for each row execute function app.enforce_client_capacity();

create table public.consents (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  consumer_id   uuid not null,
  type          public.consent_type not null,
  disclosure_version text not null,         -- which approved disclosure text was shown
  evidence_hash text not null,              -- hash of signed artifact / e-sign envelope
  granted_at    timestamptz not null default now(),
  revoked_at    timestamptz,
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);

create function app.has_active_consent(p_consumer uuid, p_type public.consent_type) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.consents
    where consumer_id = p_consumer and type = p_type and revoked_at is null)
$$;

create table public.cases (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null,
  consumer_id       uuid not null,
  assigned_agent_id uuid,
  stage             public.case_stage not null default 'activation',
  created_at        timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);
create index on public.cases (assigned_agent_id);

create function app.is_assigned_to_consumer(p_consumer uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.cases c
    where c.consumer_id = p_consumer and c.assigned_agent_id = auth.uid()
      and app.has_role(c.tenant_id, array['credit_agent']::public.member_role[])
  )
$$;

-- ───────────────────────────── Reports & scores ─────────────────────────────
create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  consumer_id  uuid not null,
  source       text not null,               -- adapter id, e.g. 'manual_upload', 'mock'
  bureau       text not null check (bureau in ('equifax','experian','transunion','tri_merge')),
  pulled_at    timestamptz not null,
  storage_path text,                        -- private bucket object key
  created_at   timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);

-- Acceptance IC-4: missing consent blocks import.
create function app.report_import_guard() returns trigger language plpgsql as $$
begin
  if not app.has_active_consent(new.consumer_id, 'report_import') then
    raise exception 'consent_required: no active report_import consent for consumer' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reports_consent_guard before insert on public.reports
  for each row execute function app.report_import_guard();

create table public.score_snapshots (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  consumer_id  uuid not null,
  bureau       text not null check (bureau in ('equifax','experian','transunion')),
  score        smallint not null check (score between 300 and 900),
  score_model  text not null,               -- e.g. 'VantageScore 3.0' — always shown with source/date
  source       text not null,
  as_of        date not null,
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);

-- ───────────────────────────── Letters & approvals ─────────────────────────────
create table public.letters (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  case_id       uuid not null,
  recipient     text not null,
  body          text not null,              -- contains placeholders, never raw SSN/DOB
  body_hash     text not null default '',
  status        public.letter_status not null default 'draft',
  protocol_version text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id)
);

create function app.content_hash(p_recipient text, p_body text) returns text
language sql immutable as $$
  select encode(digest(coalesce(p_recipient,'') || E'\x1f' || coalesce(p_body,''), 'sha256'), 'hex')
$$;

create table public.approvals (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  kind          public.approval_kind not null,
  case_id       uuid not null,
  letter_id     uuid,
  content_hash  text not null,              -- hash of exactly what was approved
  approved_by   uuid not null,              -- human reviewer; cannot be null (human review is mandatory)
  approved_at   timestamptz not null default now(),
  invalidated_at timestamptz,
  invalidated_reason text,
  foreign key (tenant_id, case_id) references public.cases(tenant_id, id),
  foreign key (tenant_id, letter_id) references public.letters(tenant_id, id),
  check (kind <> 'letter_final' or letter_id is not null)
);

-- Approver must be an active staff member of the tenant (no system/AI approvals).
create function app.approval_guard() returns trigger language plpgsql
security definer set search_path = public as $$
begin
  if not exists (select 1 from public.memberships m
                 where m.tenant_id = new.tenant_id and m.user_id = new.approved_by and m.revoked_at is null
                   and m.role in ('company_owner','office_manager','credit_manager','credit_agent')) then
    raise exception 'approval_forbidden: approver is not active staff of tenant' using errcode = 'P0001';
  end if;
  if new.kind = 'letter_final' then
    if new.content_hash <> (select app.content_hash(l.recipient, l.body) from public.letters l where l.id = new.letter_id) then
      raise exception 'approval_stale: content hash does not match current letter' using errcode = 'P0001';
    end if;
    if (select status from public.letters where id = new.letter_id) <> 'qc_passed' then
      raise exception 'approval_blocked: letter has not passed QC' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger approvals_guard before insert on public.approvals
  for each row execute function app.approval_guard();

create function app.after_final_approval() returns trigger language plpgsql
security definer set search_path = public as $$
begin
  if new.kind = 'letter_final' then
    update public.letters set status = 'approved' where id = new.letter_id;
  end if;
  return new;
end $$;
create trigger approvals_mark_letter after insert on public.approvals
  for each row execute function app.after_final_approval();

-- Acceptance IC-3: any edit to recipient/body recomputes the hash and invalidates approvals.
create function app.letters_rehash() returns trigger language plpgsql
security definer set search_path = public as $$
begin
  new.body_hash := app.content_hash(new.recipient, new.body);
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.body_hash is distinct from old.body_hash then
    if old.status = 'mailed' then
      raise exception 'letter_locked: mailed letters are immutable' using errcode = 'P0001';
    end if;
    update public.approvals set invalidated_at = now(), invalidated_reason = 'content_changed'
      where letter_id = new.id and invalidated_at is null;
    new.status := 'draft';                    -- must go back through QC and human approval
  end if;
  return new;
end $$;
create trigger letters_rehash before insert or update on public.letters
  for each row execute function app.letters_rehash();

create function app.letter_is_approved(p_letter uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.approvals a join public.letters l on l.id = a.letter_id
    where a.letter_id = p_letter and a.kind = 'letter_final' and a.invalidated_at is null
      and a.content_hash = l.body_hash and l.status = 'approved'
  )
$$;

-- ───────────────────────────── Wallet & mail ─────────────────────────────
create table public.wallets (
  tenant_id        uuid primary key references public.tenants(id),
  available_cents  bigint not null default 0 check (available_cents >= 0),
  reserved_cents   bigint not null default 0 check (reserved_cents >= 0),
  spend_limit_cents_monthly bigint
);

create table public.mail_orders (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  letter_id       uuid not null,
  service         text not null check (service in ('first_class','certified','certified_return_receipt')),
  cost_cents      bigint not null check (cost_cents > 0),
  status          public.mail_status not null default 'reserved',
  provider        text not null,
  provider_ref    text,
  idempotency_key text not null,
  created_at      timestamptz not null default now(),
  unique (tenant_id, idempotency_key),
  unique (tenant_id, id),
  foreign key (tenant_id, letter_id) references public.letters(tenant_id, id)
);
-- One live mail order per letter (prevents duplicate fulfilment).
create unique index one_live_order_per_letter on public.mail_orders (letter_id)
  where status in ('reserved','submitted','accepted');

create table public.wallet_ledger (
  id              bigint generated always as identity primary key,
  tenant_id       uuid not null references public.tenants(id),
  entry           public.wallet_entry not null,
  amount_cents    bigint not null check (amount_cents > 0),
  mail_order_id   uuid,
  idempotency_key text not null,
  note            text,
  created_at      timestamptz not null default now(),
  unique (tenant_id, idempotency_key)
);
create trigger wallet_ledger_append_only before update or delete on public.wallet_ledger
  for each row execute function app.reject_mutation();

-- All wallet mutations go through these functions (service_role only). Each is idempotent on
-- (tenant_id, idempotency_key) and takes a row lock on the wallet, so concurrent calls serialize.

create function app.wallet_top_up(p_tenant uuid, p_cents bigint, p_key text, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into wallets (tenant_id) values (p_tenant) on conflict do nothing;
  insert into wallet_ledger (tenant_id, entry, amount_cents, idempotency_key, note)
    values (p_tenant, 'top_up', p_cents, p_key, p_note)
    on conflict (tenant_id, idempotency_key) do nothing returning id into v_id;
  if v_id is null then  -- replay
    select id into v_id from wallet_ledger where tenant_id = p_tenant and idempotency_key = p_key;
    return v_id;
  end if;
  update wallets set available_cents = available_cents + p_cents where tenant_id = p_tenant;
  return v_id;
end $$;

-- Acceptance IC-5: insufficient credits block mail. Also requires a valid human final approval.
create function app.mail_reserve(p_tenant uuid, p_letter uuid, p_service text, p_cents bigint,
                                 p_provider text, p_key text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_order uuid; v_avail bigint;
begin
  -- Lock the wallet first so concurrent retries with the same key serialize and the replay
  -- check below sees any order committed by the winner.
  select available_cents into v_avail from wallets where tenant_id = p_tenant for update;
  select id into v_order from mail_orders where tenant_id = p_tenant and idempotency_key = p_key;
  if v_order is not null then return v_order; end if;  -- replay

  if not exists (select 1 from letters where id = p_letter and tenant_id = p_tenant) then
    raise exception 'not_found: letter' using errcode = 'P0001';
  end if;
  if not app.letter_is_approved(p_letter) then
    raise exception 'approval_required: letter lacks a valid final human approval' using errcode = 'P0001';
  end if;

  if v_avail is null or v_avail < p_cents then
    raise exception 'insufficient_credits: need % cents, have %', p_cents, coalesce(v_avail,0)
      using errcode = 'P0001';
  end if;

  insert into mail_orders (tenant_id, letter_id, service, cost_cents, provider, idempotency_key)
    values (p_tenant, p_letter, p_service, p_cents, p_provider, p_key) returning id into v_order;
  update wallets set available_cents = available_cents - p_cents,
                     reserved_cents  = reserved_cents + p_cents where tenant_id = p_tenant;
  insert into wallet_ledger (tenant_id, entry, amount_cents, mail_order_id, idempotency_key)
    values (p_tenant, 'reserve', p_cents, v_order, 'reserve:' || v_order);
  return v_order;
end $$;

-- Settle on provider acceptance, or release on eligible failure. Idempotent: a second call
-- for an order no longer in a reservable state is a no-op returning false.
create function app.mail_finalize(p_order uuid, p_accepted boolean, p_provider_ref text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare o mail_orders;
begin
  select * into o from mail_orders where id = p_order for update;
  if o.id is null then raise exception 'not_found: mail order' using errcode = 'P0001'; end if;
  if o.status not in ('reserved','submitted') then return false; end if;

  perform 1 from wallets where tenant_id = o.tenant_id for update;
  update wallets set reserved_cents = reserved_cents - o.cost_cents,
                     available_cents = available_cents + case when p_accepted then 0 else o.cost_cents end
    where tenant_id = o.tenant_id;
  insert into wallet_ledger (tenant_id, entry, amount_cents, mail_order_id, idempotency_key)
    values (o.tenant_id, case when p_accepted then 'settle' else 'release' end::wallet_entry,
            o.cost_cents, o.id, 'final:' || o.id);
  update mail_orders set status = case when p_accepted then 'accepted' else 'failed' end::mail_status,
                         provider_ref = coalesce(p_provider_ref, provider_ref)
    where id = o.id;
  if p_accepted then update letters set status = 'mailed' where id = o.letter_id; end if;
  return true;
end $$;

-- Daily reconciliation: ledger must explain the wallet exactly. Returns mismatching tenants.
create function app.wallet_reconcile() returns table (tenant_id uuid, available_diff bigint, reserved_diff bigint)
language sql stable security definer set search_path = public as $$
  with sums as (
    select l.tenant_id,
      sum(case entry when 'top_up' then amount_cents when 'adjustment' then amount_cents
                     when 'reserve' then -amount_cents when 'release' then amount_cents else 0 end) as avail,
      sum(case entry when 'reserve' then amount_cents when 'settle' then -amount_cents
                     when 'release' then -amount_cents else 0 end) as reserved
    from wallet_ledger l group by l.tenant_id)
  select w.tenant_id, w.available_cents - coalesce(s.avail,0), w.reserved_cents - coalesce(s.reserved,0)
  from wallets w left join sums s using (tenant_id)
  where w.available_cents <> coalesce(s.avail,0) or w.reserved_cents <> coalesce(s.reserved,0)
$$;

-- ───────────────────────────── Webhooks, outbox, idempotency ─────────────────────────────
-- Acceptance IC-2: a duplicate webhook delivery is a no-op (PK on provider + event id).
create table public.webhook_events (
  provider     text not null,
  event_id     text not null,
  payload_sha256 text not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  primary key (provider, event_id)
);

create table public.outbox (
  id              bigint generated always as identity primary key,
  tenant_id       uuid references public.tenants(id),
  topic           text not null,
  payload         jsonb not null,
  idempotency_key text not null unique,
  status          text not null default 'pending' check (status in ('pending','running','done','dead')),
  attempts        integer not null default 0,
  available_at    timestamptz not null default now(),
  last_error      text,
  created_at      timestamptz not null default now()
);
create index outbox_ready on public.outbox (available_at) where status = 'pending';

-- ───────────────────────────── Audit, AI governance ─────────────────────────────
create table public.audit_events (
  id          bigint generated always as identity primary key,
  tenant_id   uuid,
  actor_id    uuid,
  actor_kind  text not null check (actor_kind in ('user','system','support')),
  action      text not null,
  subject     text,
  meta        jsonb not null default '{}',   -- never PII; mask before writing
  at          timestamptz not null default now()
);
create trigger audit_append_only before update or delete on public.audit_events
  for each row execute function app.reject_mutation();

create table public.protocol_versions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,              -- e.g. 'ai_disputer'
  version       text not null,              -- e.g. '2.3.0'
  status        public.protocol_status not null default 'draft',
  content_ref   text not null,              -- reference to server-side secret store; text is NOT stored here
  content_sha256 text not null,
  eval_report_ref text,
  approved_by   uuid,
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (name, version),
  check (status not in ('approved','active') or approved_by is not null)
);
create unique index one_active_protocol on public.protocol_versions (name) where status = 'active';

create table public.feature_flags (
  key        text primary key,
  enabled    boolean not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.feature_flags (key, enabled) values ('ai_generation', true), ('live_mail', false);

create table public.ai_usage (
  id            bigint generated always as identity primary key,
  tenant_id     uuid not null references public.tenants(id),
  case_id       uuid,
  model         text not null,
  input_tokens  integer not null,
  output_tokens integer not null,
  cost_micros   bigint not null,
  at            timestamptz not null default now()
);

-- ───────────────────────────── Fees & compensation ledgers ─────────────────────────────
create table public.consumer_fee_ledger (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null,
  consumer_id  uuid not null,
  state        public.fee_state not null,
  amount_cents bigint not null,
  milestone    text,                        -- CROA: fees only after services performed
  at           timestamptz not null default now(),
  foreign key (tenant_id, consumer_id) references public.consumers(tenant_id, id)
);
create trigger fee_ledger_append_only before update or delete on public.consumer_fee_ledger
  for each row execute function app.reject_mutation();

create table public.compensation_ledger (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null references public.tenants(id),
  payee_id     uuid not null,
  kind         text not null check (kind in ('earned','paid','correction')),
  amount_cents bigint not null,
  source       text not null,
  at           timestamptz not null default now()
);
create trigger comp_ledger_append_only before update or delete on public.compensation_ledger
  for each row execute function app.reject_mutation();

-- ───────────────────────────── Bureau aggregate view ─────────────────────────────
-- Bureaus never read consumer rows (no policy grants them); they get counts only.
create function app.bureau_company_stats(p_bureau uuid)
returns table (company_id uuid, company_name text, active_clients integer, seats integer)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, app.active_repair_clients(t.id), app.seat_count(t.id)
  from tenants t
  where t.parent_bureau_id = p_bureau
    and (app.has_role(p_bureau, array['bureau_owner']::member_role[]) or app.is_platform_admin())
$$;

-- ───────────────────────────── Row-level security ─────────────────────────────
alter table public.plans               enable row level security;
alter table public.tenants             enable row level security;
alter table public.offices             enable row level security;
alter table public.memberships         enable row level security;
alter table public.consumers           enable row level security;
alter table public.consents            enable row level security;
alter table public.cases               enable row level security;
alter table public.reports             enable row level security;
alter table public.score_snapshots     enable row level security;
alter table public.letters             enable row level security;
alter table public.approvals           enable row level security;
alter table public.wallets             enable row level security;
alter table public.mail_orders         enable row level security;
alter table public.wallet_ledger       enable row level security;
alter table public.webhook_events      enable row level security;
alter table public.outbox              enable row level security;
alter table public.audit_events        enable row level security;
alter table public.protocol_versions   enable row level security;
alter table public.feature_flags       enable row level security;
alter table public.ai_usage            enable row level security;
alter table public.consumer_fee_ledger enable row level security;
alter table public.compensation_ledger enable row level security;

-- webhook_events, outbox, protocol_versions, feature_flags: no policies → service_role only.

create policy plans_read on public.plans for select to authenticated using (is_public);

create policy tenants_read on public.tenants for select to authenticated using (
  app.is_platform_admin()
  or exists (select 1 from public.memberships m where m.tenant_id = tenants.id
             and m.user_id = auth.uid() and m.revoked_at is null)
  or (parent_bureau_id is not null and app.has_role(parent_bureau_id, array['bureau_owner']::public.member_role[]))
);

create policy offices_read on public.offices for select to authenticated
  using (app.is_company_staff(tenant_id));

create policy memberships_read on public.memberships for select to authenticated
  using (user_id = auth.uid() or app.is_company_manager(tenant_id) or app.is_platform_admin());

-- Consumer data: managers see the tenant; agents see assigned clients; consumers see themselves.
-- Platform admins do NOT get blanket consumer access: support uses time-boxed, logged grants (M2).
create policy consumers_read on public.consumers for select to authenticated using (
  app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(id) or user_id = auth.uid()
);
create policy consumers_write on public.consumers for insert to authenticated
  with check (app.is_company_staff(tenant_id));
create policy consumers_update on public.consumers for update to authenticated
  using (app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(id))
  with check (app.is_company_staff(tenant_id));

create policy consents_read on public.consents for select to authenticated using (
  app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(consumer_id)
  or exists (select 1 from public.consumers c where c.id = consumer_id and c.user_id = auth.uid())
);

create policy cases_read on public.cases for select to authenticated using (
  app.is_company_manager(tenant_id) or assigned_agent_id = auth.uid()
  or exists (select 1 from public.consumers c where c.id = consumer_id and c.user_id = auth.uid())
);
create policy cases_write on public.cases for insert to authenticated
  with check (app.is_company_manager(tenant_id));
create policy cases_update on public.cases for update to authenticated
  using (app.is_company_manager(tenant_id) or assigned_agent_id = auth.uid())
  with check (app.is_company_staff(tenant_id));

create policy reports_read on public.reports for select to authenticated using (
  app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(consumer_id)
);
create policy scores_read on public.score_snapshots for select to authenticated using (
  app.is_company_manager(tenant_id) or app.is_assigned_to_consumer(consumer_id)
  or exists (select 1 from public.consumers c where c.id = consumer_id and c.user_id = auth.uid())
);

create policy letters_read on public.letters for select to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.cases c where c.id = case_id and c.assigned_agent_id = auth.uid())
);
create policy letters_update on public.letters for update to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.cases c where c.id = case_id and c.assigned_agent_id = auth.uid())
) with check (app.is_company_staff(tenant_id));

create policy approvals_read on public.approvals for select to authenticated using (
  app.is_company_manager(tenant_id)
  or exists (select 1 from public.cases c where c.id = case_id and c.assigned_agent_id = auth.uid())
);

create policy wallets_read on public.wallets for select to authenticated
  using (app.has_role(tenant_id, array['company_owner','office_manager']::public.member_role[]));
create policy wallet_ledger_read on public.wallet_ledger for select to authenticated
  using (app.has_role(tenant_id, array['company_owner','office_manager']::public.member_role[]));
create policy mail_orders_read on public.mail_orders for select to authenticated
  using (app.is_company_staff(tenant_id));

create policy audit_read on public.audit_events for select to authenticated
  using (app.is_platform_admin() or (tenant_id is not null and app.has_role(tenant_id, array['company_owner']::public.member_role[])));

create policy ai_usage_read on public.ai_usage for select to authenticated
  using (app.is_platform_admin() or app.has_role(tenant_id, array['company_owner']::public.member_role[]));

create policy fee_ledger_read on public.consumer_fee_ledger for select to authenticated
  using (app.has_role(tenant_id, array['company_owner','office_manager']::public.member_role[]));
create policy comp_ledger_read on public.compensation_ledger for select to authenticated
  using (payee_id = auth.uid() or app.has_role(tenant_id, array['company_owner']::public.member_role[]));

-- ───────────────────────────── Grants ─────────────────────────────
grant usage on schema public, app to authenticated, service_role;
grant select on all tables in schema public to authenticated;
grant insert, update on public.consumers, public.cases, public.letters to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on all functions in schema app from public;
grant execute on function
  app.has_role(uuid, public.member_role[]), app.is_platform_admin(), app.is_company_manager(uuid),
  app.is_company_staff(uuid), app.is_assigned_to_consumer(uuid), app.bureau_company_stats(uuid),
  app.content_hash(text, text), app.seat_count(uuid), app.active_repair_clients(uuid), app.client_limit(uuid),
  app.has_active_consent(uuid, public.consent_type), app.letter_is_approved(uuid),
  app.enforce_client_capacity(), app.letters_rehash(), app.report_import_guard(),
  app.approval_guard(), app.after_final_approval(), app.reject_mutation()
  to authenticated;
grant execute on all functions in schema app to service_role;
